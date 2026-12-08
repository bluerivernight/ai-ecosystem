import { GoogleGenAI, ThinkingLevel, Type } from '@google/genai';

export const GEMINI_MODEL = 'gemini-4-hydrogen';

export interface GeminiPlannedOrder {
  agentId: string;
  title: string;
  instructions: string;
  workKind: 'build_script' | 'research_summary' | 'ledger_checklist' | 'audit_system' | 'custom_note';
  targetFile?: string;
}

function getApiKey(): string | null {
  const key = process.env.GEMINI_API_KEY?.trim();
  if (!key || key === 'MY_GEMINI_API_KEY') return null;
  return key;
}

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function isTransientError(err: unknown): boolean {
  if (!err || typeof err !== 'object') return false;
  const status = (err as { status?: number }).status;
  if (status === 429 || status === 500 || status === 503 || status === 504) return true;
  const msg = String((err as { message?: string }).message || '');
  return /(429|503|500|timeout|network|UNAVAILABLE|RESOURCE_EXHAUSTED)/i.test(msg);
}

/**
 * Server-side Gemini client using the @google/genai SDK (free-tier gemini-4-hydrogen).
 * Never exposes API keys to the browser; runs strictly in server.ts / orchestrator.ts.
 */
export class ServerGeminiClient {
  private client: GoogleGenAI | null = null;
  private cachedKey: string | null = null;

  public isConfigured(): boolean {
    return getApiKey() !== null;
  }

  public getModelName(): string {
    return GEMINI_MODEL;
  }

  private getClient(): GoogleGenAI {
    const key = getApiKey();
    if (!key) {
      throw new Error('GEMINI_API_KEY is not configured in the server environment.');
    }
    if (!this.client || this.cachedKey !== key) {
      this.cachedKey = key;
      this.client = new GoogleGenAI({
        apiKey: key,
        httpOptions: {
          headers: {
            'User-Agent': 'aistudio-build'
          }
        }
      });
    }
    return this.client;
  }

  private async withRetry<T>(fn: () => Promise<T>): Promise<T> {
    let lastError: unknown;
    for (let attempt = 0; attempt < 2; attempt++) {
      try {
        return await fn();
      } catch (err) {
        lastError = err;
        if (attempt === 0 && isTransientError(err)) {
          await sleep(600);
          continue;
        }
        throw err;
      }
    }
    throw lastError;
  }

  public async generateText(
    systemInstruction: string,
    prompt: string,
    maxOutputTokens = 480
  ): Promise<string> {
    const ai = this.getClient();
    return this.withRetry(async () => {
      const response = await ai.models.generateContent({
        model: GEMINI_MODEL,
        contents: prompt,
        config: {
          systemInstruction,
          maxOutputTokens,
          httpOptions: {
            timeout: 15_000
          },
          thinkingConfig: {
            thinkingLevel: ThinkingLevel.LOW
          }
        }
      });
      const text = response.text?.trim();
      if (!text) {
        throw new Error('Gemini returned an empty response.');
      }
      return text;
    });
  }

  public async planDelegations(
    rosterSummary: string,
    workspaceFilesSummary: string,
    directiveText: string
  ): Promise<GeminiPlannedOrder[]> {
    const ai = this.getClient();
    const systemInstruction = [
      'You are Jarvis (J.A.R.V.I.S.), the main Lead AI (Boss) of the AI House stationed in THE BRIDGE.',
      'Decompose the user directive into 1 to 3 concrete work orders for your fellow resident AIs (such as Friday in WORKSHOP, Edith in RESEARCH, Karen at WORKSHOP Ops Desk, and Jocasta in BROADCAST).',
      'Only pick agentId values from the provided roster.',
      'Choose workKind accurately:',
      '- build_script: creating a runnable zero-dependency Node.js script under scripts/*.js',
      '- research_summary: reading workspace files and writing a Markdown brief under notes/*.md',
      '- ledger_checklist: creating an actionable Markdown plan/checklist under ledgers/*.md',
      '- audit_system: checking workspace files, host hardware headroom, and starter script health',
      '- custom_note: general specialist note under notes/*.md',
      'Always provide clean relative workspace paths for targetFile (no leading slash, no "..").'
    ].join('\n');

    const prompt = `Operative Roster:\n${rosterSummary}\n\nCurrent Workspace Files:\n${workspaceFilesSummary}\n\nOwner Directive:\n${directiveText}`;

    return this.withRetry(async () => {
      const response = await ai.models.generateContent({
        model: GEMINI_MODEL,
        contents: prompt,
        config: {
          systemInstruction,
          httpOptions: {
            timeout: 15_000
          },
          responseMimeType: 'application/json',
          responseSchema: {
            type: Type.ARRAY,
            items: {
              type: Type.OBJECT,
              properties: {
                agentId: { type: Type.STRING },
                title: { type: Type.STRING },
                instructions: { type: Type.STRING },
                workKind: {
                  type: Type.STRING,
                  enum: [
                    'build_script',
                    'research_summary',
                    'ledger_checklist',
                    'audit_system',
                    'custom_note'
                  ]
                },
                targetFile: { type: Type.STRING }
              },
              required: ['agentId', 'title', 'instructions', 'workKind']
            }
          },
          thinkingConfig: {
            thinkingLevel: ThinkingLevel.LOW
          }
        }
      });

      const raw = response.text?.trim();
      if (!raw) return [];
      const parsed = JSON.parse(raw) as GeminiPlannedOrder[];
      return Array.isArray(parsed) ? parsed : [];
    });
  }
}
