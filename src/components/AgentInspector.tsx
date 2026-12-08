import { useEffect, useState } from 'react';
import { Check, FileCode2, MessageCircle, MessageSquare, Save, X } from 'lucide-react';
import { computeAgentMood } from '../shared/agentMood.ts';
import type {
  AgentPersonaDocument,
  AgentProfile,
  SkillDefinition,
  SystemSectorDefinition,
  TaskRecord,
  WatchdogHeartbeat
} from '../shared/types.ts';

interface AgentInspectorProps {
  agent: AgentProfile | null;
  sector: SystemSectorDefinition | null;
  allAgents: AgentProfile[];
  skills: SkillDefinition[];
  tasks: TaskRecord[];
  heartbeats: WatchdogHeartbeat[];
  pendingGateCount: number;
  onClose: () => void;
  onDirectChatAgent: (agentId: string) => void;
  onAskBossAbout: (subject: string) => void;
  onSelectAgent: (agentId: string) => void;
  onReadPersona: (agentId: string) => Promise<AgentPersonaDocument>;
  onSavePersona: (agentId: string, rawMarkdown: string) => Promise<AgentPersonaDocument>;
}

export function AgentInspector({
  agent,
  sector,
  allAgents,
  skills,
  tasks,
  heartbeats,
  pendingGateCount,
  onClose,
  onDirectChatAgent,
  onAskBossAbout,
  onSelectAgent,
  onReadPersona,
  onSavePersona
}: AgentInspectorProps) {
  const [inspectorTab, setInspectorTab] = useState<'overview' | 'persona'>('overview');
  const [personaMode, setPersonaMode] = useState<'raw' | 'compiled'>('raw');
  const [personaDoc, setPersonaDoc] = useState<AgentPersonaDocument | null>(null);
  const [personaDraft, setPersonaDraft] = useState('');
  const [personaLoading, setPersonaLoading] = useState(false);
  const [personaSaving, setPersonaSaving] = useState(false);
  const [personaSaved, setPersonaSaved] = useState(false);
  const [personaError, setPersonaError] = useState<string | null>(null);

  useEffect(() => {
    if (!agent) {
      setPersonaDoc(null);
      setPersonaDraft('');
      setInspectorTab('overview');
      return;
    }
    let cancelled = false;
    setPersonaLoading(true);
    setPersonaError(null);
    setPersonaSaved(false);
    void onReadPersona(agent.id)
      .then((doc) => {
        if (cancelled) return;
        setPersonaDoc(doc);
        setPersonaDraft(doc.rawMarkdown);
      })
      .catch((err) => {
        if (cancelled) return;
        setPersonaError(err instanceof Error ? err.message : 'Failed to load persona.md');
      })
      .finally(() => {
        if (!cancelled) setPersonaLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [agent?.id, onReadPersona]);

  const handleSavePersona = async () => {
    if (!agent) return;
    setPersonaSaving(true);
    setPersonaError(null);
    setPersonaSaved(false);
    try {
      const updated = await onSavePersona(agent.id, personaDraft);
      setPersonaDoc(updated);
      setPersonaDraft(updated.rawMarkdown);
      setPersonaSaved(true);
      window.setTimeout(() => setPersonaSaved(false), 2200);
    } catch (err) {
      setPersonaError(err instanceof Error ? err.message : 'Could not save persona.md');
    } finally {
      setPersonaSaving(false);
    }
  };

  if (!agent && !sector) return null;

  if (sector && !agent) {
    const residents = allAgents.filter(
      (a) =>
        a.buildingId === sector.id ||
        (sector.id === 'workshop-fab' && a.buildingId === 'ops-desk')
    );
    return (
      <div className="absolute top-4 left-4 z-20 w-80 max-h-[calc(100%-5rem)] bg-[#17110F]/95 backdrop-blur-md border border-[#3E322D] rounded-lg shadow-2xl flex flex-col overflow-hidden">
        <div className="px-4 py-3 border-b border-[#2C2320] flex items-start justify-between gap-2">
          <div>
            <h3 className="font-mono text-sm font-bold uppercase tracking-wide text-[#F6F1EE]">
              {sector.name}
            </h3>
            <p className="text-[11px] font-mono text-[#9B8E88]">{sector.subtitle}</p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close sector inspector"
            className="p-1 text-[#8C807B] hover:text-white cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="p-4 space-y-4 overflow-y-auto text-xs">
          <p className="text-[#D4CBC7] leading-relaxed">{sector.description}</p>

          <div>
            <div className="text-[11px] font-mono uppercase tracking-wider text-[#9B8E88] mb-2">
              Stationed Agents
            </div>
            {residents.length === 0 ? (
              <p className="text-xs text-[#8C807B]">No agents assigned to this sector yet.</p>
            ) : (
              <div className="space-y-1.5">
                {residents.map((r) => {
                  const rMood = computeAgentMood(r, tasks, pendingGateCount);
                  return (
                    <button
                      key={r.id}
                      type="button"
                      onClick={() => onSelectAgent(r.id)}
                      className="w-full text-left px-2.5 py-2 rounded-md border border-[#342A26] hover:border-[#FF9838] bg-[#211A18] flex items-center justify-between gap-2 text-xs font-mono transition-colors cursor-pointer"
                    >
                      <span className="flex items-center gap-2 min-w-0">
                        {r.portraitUrl ? (
                          <img
                            src={r.portraitUrl}
                            alt={r.name}
                            referrerPolicy="no-referrer"
                            className="w-6 h-6 rounded-full object-cover object-top border shrink-0"
                            style={{ borderColor: r.accentColor }}
                          />
                        ) : null}
                        <span className="font-semibold text-[#F6F1EE] truncate">
                          {r.name} · {r.title}
                        </span>
                      </span>
                      <span className="flex items-center gap-1.5 shrink-0">
                        <span title={rMood.label}>{rMood.emoji}</span>
                        <span className="text-[#5BE05E] uppercase text-[10px]">{r.state}</span>
                      </span>
                    </button>
                  );
                })}
              </div>
            )}
          </div>
        </div>
      </div>
    );
  }

  if (!agent) return null;

  const recentTasks = tasks
    .filter((t) => t.assignedAgentId === agent.id)
    .slice(-3)
    .reverse();

  const agentSkills = skills.filter((s) => agent.skills.includes(s.id));
  const hb = heartbeats.find((h) => h.agentId === agent.id);
  const mood = computeAgentMood(agent, tasks, pendingGateCount);
  const isPersonaDirty = personaDoc !== null && personaDraft !== personaDoc.rawMarkdown;

  return (
    <div
      className={`absolute top-4 left-4 z-20 max-h-[calc(100%-5rem)] bg-[#17110F]/95 backdrop-blur-md border border-[#3E322D] rounded-lg shadow-2xl flex flex-col overflow-hidden transition-[width] duration-200 ${
        inspectorTab === 'persona' ? 'w-[440px] max-w-[calc(100%-2rem)]' : 'w-84'
      }`}
    >
      {/* Header with Circular Human Avatar Portrait + Live Emoji Mood */}
      <div className="px-4 py-3 border-b border-[#2C2320] flex items-center justify-between gap-3">
        <div className="flex items-center gap-3 min-w-0">
          <div className="relative shrink-0">
            {agent.portraitUrl ? (
              <img
                src={agent.portraitUrl}
                alt={agent.name}
                referrerPolicy="no-referrer"
                className="w-11 h-11 rounded-full object-cover object-top border-2 bg-[#231B19]"
                style={{ borderColor: agent.accentColor }}
              />
            ) : (
              <div
                className="w-11 h-11 rounded-full flex items-center justify-center text-white font-mono font-bold"
                style={{ backgroundColor: agent.shirtColor }}
              >
                {agent.name.slice(0, 1)}
              </div>
            )}
            <span
              title={`${mood.label} (${mood.successRate}% success)`}
              className="absolute -bottom-1 -right-1 w-5 h-5 rounded-full bg-[#120D0C] border border-[#3E322D] flex items-center justify-center text-[11px] leading-none shadow-md"
            >
              {mood.emoji}
            </span>
          </div>
          <div className="min-w-0">
            <h3 className="font-mono text-sm font-bold text-[#F6F1EE] truncate">
              {agent.name}
            </h3>
            <p className="text-[11px] font-mono text-[#9B8E88] truncate">
              {agent.title} · <span className="uppercase text-[#5BE05E]">{agent.state}</span>
            </p>
          </div>
        </div>
        <button
          type="button"
          onClick={onClose}
          aria-label="Close inspector"
          className="p-1 text-[#8C807B] hover:text-white cursor-pointer"
        >
          <X className="w-4 h-4" />
        </button>
      </div>

      {/* Mode Switcher: Overview | persona.md */}
      <div className="px-3 py-1.5 border-b border-[#2C2320] bg-[#130E0D] flex items-center gap-1.5">
        <button
          type="button"
          onClick={() => setInspectorTab('overview')}
          className={`px-2.5 py-1 rounded text-[11px] font-mono transition-colors cursor-pointer ${
            inspectorTab === 'overview'
              ? 'bg-[#281F1C] text-white border border-[#493A34]'
              : 'text-[#9B8E88] hover:text-[#F6F1EE]'
          }`}
        >
          Telemetry
        </button>
        <button
          type="button"
          onClick={() => setInspectorTab('persona')}
          className={`px-2.5 py-1 rounded text-[11px] font-mono transition-colors inline-flex items-center gap-1.5 cursor-pointer ${
            inspectorTab === 'persona'
              ? 'bg-[#281F1C] text-white border border-[#493A34]'
              : 'text-[#9B8E88] hover:text-[#F6F1EE]'
          }`}
        >
          <FileCode2 className="w-3 h-3 text-[#FF9838]" />
          <span>persona.md</span>
        </button>
        {personaDoc && inspectorTab === 'persona' && (
          <span className="ml-auto text-[10px] font-mono text-[#8C807B] truncate">
            {personaDoc.filePath}
          </span>
        )}
      </div>

      {inspectorTab === 'overview' ? (
        <div className="p-4 space-y-4 overflow-y-auto text-xs">
          <div className="grid grid-cols-3 gap-2 pb-3 border-b border-[#2C2320]">
            <div className="px-2.5 py-1.5 rounded-md bg-[#201917] border border-[#322824]">
              <div className="text-[9px] font-mono uppercase text-[#8C807B]">Mood</div>
              <div className="font-mono text-[11px] text-[#F6F1EE] font-semibold truncate mt-0.5">
                {mood.emoji} {mood.label.split(' ')[0]}
              </div>
            </div>
            <div className="px-2.5 py-1.5 rounded-md bg-[#201917] border border-[#322824]">
              <div className="text-[9px] font-mono uppercase text-[#8C807B]">Success</div>
              <div className="font-mono text-[11px] text-[#5BE05E] font-bold tabular-nums mt-0.5">
                {mood.successRate}% ({agent.completedTasks})
              </div>
            </div>
            <div className="px-2.5 py-1.5 rounded-md bg-[#201917] border border-[#322824]">
              <div className="text-[9px] font-mono uppercase text-[#8C807B]">Watchdog</div>
              <div
                className={`font-mono text-[11px] font-semibold mt-0.5 ${
                  hb?.status === 'stale' ? 'text-[#FFB020]' : 'text-[#5BE05E]'
                }`}
              >
                {hb ? hb.status.toUpperCase() : 'OK'}
              </div>
            </div>
          </div>

          <div>
            <div className="font-mono text-[10px] uppercase tracking-wider text-[#9B8E88] mb-1">
              Equipped Skills
            </div>
            <p className="text-[#D4CBC7] leading-relaxed">
              {agentSkills.length > 0
                ? agentSkills.map((s) => s.name).join(' · ')
                : 'No skills assigned yet'}
            </p>
          </div>

          {recentTasks.length > 0 && (
            <div>
              <div className="font-mono text-[10px] uppercase tracking-wider text-[#9B8E88] mb-1.5">
                Recent Sector Execution
              </div>
              <div className="space-y-2">
                {recentTasks.map((t) => (
                  <div key={t.id} className="p-2.5 rounded-md bg-[#201917] border border-[#322824]">
                    <div className="flex items-center justify-between gap-2 mb-1">
                      <span className="font-mono font-medium text-[#F6F1EE] truncate">{t.title}</span>
                      <span
                        className={`font-mono text-[10px] shrink-0 ${
                          t.status === 'failed' ? 'text-[#FF5C6C]' : 'text-[#5BE05E]'
                        }`}
                      >
                        {t.toolCalls.length} tools
                      </span>
                    </div>
                    {t.resultSummary && (
                      <p className="text-[#B8ADA9] leading-snug">{t.resultSummary}</p>
                    )}
                  </div>
                ))}
              </div>
            </div>
          )}

          <div>
            <div className="font-mono text-[10px] uppercase tracking-wider text-[#9B8E88] mb-1.5">
              Persistent Memory
            </div>
            <ul className="space-y-1.5 text-[#D4CBC7]">
              {agent.memories.slice(-4).reverse().map((m) => (
                <li key={m.id} className="leading-snug">
                  • {m.summary}
                </li>
              ))}
            </ul>
          </div>
        </div>
      ) : (
        <div className="p-3.5 flex flex-col gap-2.5 overflow-hidden flex-1 min-h-[290px]">
          <div className="flex items-center justify-between gap-2 text-[10px] font-mono">
            <div className="flex items-center gap-1 bg-[#120D0C] border border-[#2F2522] rounded p-0.5">
              <button
                type="button"
                onClick={() => setPersonaMode('raw')}
                className={`px-2 py-0.5 rounded cursor-pointer ${
                  personaMode === 'raw' ? 'bg-[#2B221F] text-white' : 'text-[#8C807B]'
                }`}
              >
                Edit Markdown
              </button>
              <button
                type="button"
                onClick={() => setPersonaMode('compiled')}
                className={`px-2 py-0.5 rounded cursor-pointer ${
                  personaMode === 'compiled' ? 'bg-[#2B221F] text-white' : 'text-[#8C807B]'
                }`}
              >
                Live Prompt
              </button>
            </div>
            {personaDoc && (
              <span className="text-[#9B8E88]">
                {personaDoc.strippedCommentCount} comment{personaDoc.strippedCommentCount === 1 ? '' : 's'} stripped ·{' '}
                {personaDoc.compiledCharCount} chars
              </span>
            )}
          </div>

          {personaError && (
            <div className="px-2.5 py-1.5 rounded bg-[#3A191B] border border-[#6E2D31] text-[11px] font-mono text-[#FFC8CC]">
              {personaError}
            </div>
          )}

          {personaLoading ? (
            <div className="flex-1 flex items-center justify-center text-xs font-mono text-[#8C807B]">
              Loading persona.md…
            </div>
          ) : personaMode === 'raw' ? (
            <textarea
              value={personaDraft}
              onChange={(e) => setPersonaDraft(e.target.value)}
              spellCheck={false}
              className="flex-1 min-h-[220px] w-full rounded-md border border-[#342A26] bg-[#100C0B] p-2.5 text-[11px] font-mono leading-relaxed text-[#E6DDD9] focus:outline-none focus:border-[#FF9838] resize-none"
            />
          ) : (
            <pre className="flex-1 min-h-[220px] overflow-y-auto rounded-md border border-[#342A26] bg-[#100C0B] p-2.5 text-[11px] font-mono leading-relaxed text-[#C9F2D0] whitespace-pre-wrap">
              {personaDoc?.compiledPrompt || ''}
            </pre>
          )}

          {personaMode === 'raw' && (
            <div className="flex items-center justify-between gap-2">
              <span className="text-[10px] font-mono text-[#8C807B]">
                HTML comments are stripped before inference
              </span>
              <button
                type="button"
                disabled={personaSaving || !isPersonaDirty}
                onClick={handleSavePersona}
                className="px-3 py-1.5 rounded text-[11px] font-mono font-bold uppercase inline-flex items-center gap-1.5 bg-[#FF9838] text-[#120D0C] disabled:opacity-40 cursor-pointer"
              >
                {personaSaved ? <Check className="w-3.5 h-3.5" /> : <Save className="w-3.5 h-3.5" />}
                <span>{personaSaving ? 'Saving…' : personaSaved ? 'Saved' : 'Save persona.md'}</span>
              </button>
            </div>
          )}
        </div>
      )}

      {/* Direct 1-on-1 Chat CTA (+ optional Jarvis Delegation) */}
      <div className="px-4 py-3 border-t border-[#2C2320] bg-[#120D0C] flex flex-col gap-2">
        <button
          type="button"
          onClick={() => onDirectChatAgent(agent.id)}
          className="w-full px-3 py-2 text-xs font-mono font-bold uppercase text-[#120D0C] rounded-md transition-opacity hover:opacity-90 inline-flex items-center justify-center gap-1.5 cursor-pointer"
          style={{ backgroundColor: agent.accentColor || '#FF9838' }}
        >
          <MessageCircle className="w-3.5 h-3.5" />
          <span>Talk to {agent.name} Directly</span>
        </button>

        {!agent.isBoss && (
          <button
            type="button"
            onClick={() => onAskBossAbout(`Coordinate with ${agent.name} to `)}
            className="w-full px-3 py-1.5 text-[11px] font-mono text-[#C4B8B4] hover:text-white bg-[#1D1614] hover:bg-[#2A201D] border border-[#342A26] rounded-md transition-colors inline-flex items-center justify-center gap-1.5 cursor-pointer"
          >
            <MessageSquare className="w-3 h-3" />
            <span>Delegate via Jarvis</span>
          </button>
        )}
      </div>
    </div>
  );
}
