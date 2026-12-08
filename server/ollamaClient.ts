import type { OllamaStatus } from '../src/shared/types.ts';

interface QueuedRequest<T> {
  run: () => Promise<T>;
  resolve: (value: T) => void;
  reject: (err: unknown) => void;
}

/**
 * Lightweight Ollama client designed strictly for 8 GB RAM / 4-core CPU systems:
 * - Auto-detects local Ollama at OLLAMA_URL (default http://127.0.0.1:11434)
 * - Enforces maxConcurrency = 1 so multiple agents never trigger parallel RAM spikes
 * - Uses small context windows (num_ctx) and short keep_alive for 24/7 idle friendliness
 */
export class LocalOllamaHub {
  private url: string;
  private activeModel: string;
  private numCtx: number;
  private keepAlive: string;
  private available = false;
  private installedModels: Array<{ name: string; sizeMb: number }> = [];
  private lastCheckedAt = new Date().toISOString();
  private queue: Array<QueuedRequest<string | null>> = [];
  private running = false;

  constructor(options: { url?: string; activeModel: string; numCtx: number; keepAlive: string }) {
    this.url = (options.url || process.env.OLLAMA_URL || 'http://127.0.0.1:11434').replace(/\/+$/, '');
    this.activeModel = options.activeModel;
    this.numCtx = options.numCtx;
    this.keepAlive = options.keepAlive;
  }

  public getStatus(): OllamaStatus {
    return {
      available: this.available,
      url: this.url,
      activeModel: this.activeModel,
      installedModels: this.installedModels,
      numCtx: this.numCtx,
      keepAlive: this.keepAlive,
      queueDepth: this.queue.length + (this.running ? 1 : 0),
      lastCheckedAt: this.lastCheckedAt,
      geminiAvailable: false,
      geminiModel: 'gemini-4-hydrogen',
      preferredEngine: 'auto',
      mode: this.available ? 'ollama' : 'local-rule-engine'
    };
  }

  public configure(patch: { activeModel?: string; numCtx?: number; keepAlive?: string }): OllamaStatus {
    if (patch.activeModel && patch.activeModel.trim()) {
      this.activeModel = patch.activeModel.trim().slice(0, 80);
    }
    if (typeof patch.numCtx === 'number' && patch.numCtx >= 512 && patch.numCtx <= 8192) {
      this.numCtx = Math.round(patch.numCtx);
    }
    if (patch.keepAlive && /^\d+[smh]$/.test(patch.keepAlive.trim())) {
      this.keepAlive = patch.keepAlive.trim();
    }
    return this.getStatus();
  }

  public async probe(): Promise<OllamaStatus> {
    this.lastCheckedAt = new Date().toISOString();
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 1600);
    try {
      const res = await fetch(`${this.url}/api/tags`, {
        method: 'GET',
        signal: controller.signal
      });
      if (!res.ok) {
        this.available = false;
        this.installedModels = [];
        return this.getStatus();
      }
      const data = (await res.json()) as {
        models?: Array<{ name?: string; size?: number }>;
      };
      this.installedModels = (data.models || [])
        .filter((m) => typeof m.name === 'string')
        .map((m) => ({
          name: m.name!,
          sizeMb: Math.round((m.size || 0) / (1024 * 1024))
        }));
      this.available = true;
      // If active model isn't installed yet but at least one local model exists, pick the smallest suitable one
      if (
        this.installedModels.length > 0 &&
        !this.installedModels.some((m) => m.name === this.activeModel)
      ) {
        this.activeModel = this.installedModels[0].name;
      }
      return this.getStatus();
    } catch {
      this.available = false;
      this.installedModels = [];
      return this.getStatus();
    } finally {
      clearTimeout(timer);
    }
  }

  /**
   * Serialized text generation (maxConcurrency = 1).
   * Returns null gracefully if Ollama is offline or times out so callers can fall back seamlessly.
   */
  public enqueueGenerate(systemPrompt: string, userPrompt: string, maxTokens = 320): Promise<string | null> {
    if (!this.available) {
      return Promise.resolve(null);
    }
    return new Promise<string | null>((resolve, reject) => {
      this.queue.push({
        run: () => this.executeGenerate(systemPrompt, userPrompt, maxTokens),
        resolve,
        reject
      });
      void this.drainQueue();
    });
  }

  private async drainQueue(): Promise<void> {
    if (this.running) return;
    this.running = true;
    while (this.queue.length > 0) {
      const item = this.queue.shift()!;
      try {
        const result = await item.run();
        item.resolve(result);
      } catch (err) {
        item.reject(err);
      }
    }
    this.running = false;
  }

  private async executeGenerate(
    systemPrompt: string,
    userPrompt: string,
    maxTokens: number
  ): Promise<string | null> {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 28_000);
    try {
      const res = await fetch(`${this.url}/api/chat`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        signal: controller.signal,
        body: JSON.stringify({
          model: this.activeModel,
          stream: false,
          keep_alive: this.keepAlive,
          options: {
            num_ctx: this.numCtx,
            num_predict: maxTokens,
            temperature: 0.3
          },
          messages: [
            { role: 'system', content: systemPrompt },
            { role: 'user', content: userPrompt }
          ]
        })
      });
      if (!res.ok) {
        this.available = false;
        return null;
      }
      const data = (await res.json()) as { message?: { content?: string } };
      return data.message?.content?.trim() || null;
    } catch {
      return null;
    } finally {
      clearTimeout(timer);
    }
  }
}
