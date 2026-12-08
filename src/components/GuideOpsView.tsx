import { useState } from 'react';
import { Activity, ArrowRight, CheckSquare, RefreshCw, ShieldCheck, Square } from 'lucide-react';
import type {
  OllamaStatus,
  PreferredEngineMode,
  SystemRuntimeInfo,
  WatchdogHeartbeat
} from '../shared/types.ts';

interface GuideOpsViewProps {
  ollama: OllamaStatus;
  runtime: SystemRuntimeInfo;
  heartbeats: WatchdogHeartbeat[];
  gateEnabled: boolean;
  onToggleGate: (enabled: boolean) => Promise<void>;
  onRunWatchdog: () => Promise<void>;
  onSendStarterPrompt: (prompt: string) => void;
  onProbeOllama: () => Promise<OllamaStatus | null>;
  onUpdateOllamaConfig: (patch: {
    activeModel?: string;
    numCtx?: number;
    keepAlive?: string;
    preferredEngine?: PreferredEngineMode;
  }) => Promise<void>;
}

const RECOMMENDED_MODELS = [
  {
    id: 'ternary-bonsai:8b',
    label: 'Ternary Bonsai 8B (1.58-bit GGUF)',
    ram: '~1.75 GB RAM Â· Free',
    note: 'True 1.58-bit ternary weights (-1, 0, +1). Best intelligence-per-megabyte for 8 GB RAM once imported via Modelfile.'
  },
  {
    id: 'qwen2.5:1.5b',
    label: 'Qwen 2.5 1.5B',
    ram: '~1.1 GB RAM Â· Free',
    note: 'Fastest option on CPU-only laptops. Leaves generous memory for 24/7 background work.'
  },
  {
    id: 'qwen2.5:3b',
    label: 'Qwen 2.5 3B',
    ram: '~2.0 GB RAM Â· Free',
    note: 'Recommended everyday local default for planning room delegations, short scripts, and clean Markdown summaries.'
  },
  {
    id: 'llama3.2:3b',
    label: 'Llama 3.2 3B',
    ram: '~2.0 GB RAM Â· Free',
    note: 'Great natural tone for Jarvis reports; stays fast when context is capped at 2048 tokens.'
  }
];

const FIVE_ROLES = [
  {
    num: '01',
    role: 'Research',
    ai: 'Edith Â· RECON',
    accent: '#00F0FF',
    summary: 'Finds what is worth doing and brings back evidence, not vibes â€” writing findings to workspace Markdown files.',
    hardPart: 'Knowing when a source is worth trusting â€” a good research AI rejects weak leads.'
  },
  {
    num: '02',
    role: 'Production',
    ai: 'Friday Â· WORKSHOP',
    accent: '#48FF3B',
    summary: 'Turns a validated brief into the actual deliverable â€” runnable Node.js utilities, documents, and project files.',
    hardPart: 'Voice & quality â€” templates are easy; crisp, bug-free output takes verification.'
  },
  {
    num: '03',
    role: 'Promotion',
    ai: 'Jocasta Â· BROADCAST',
    accent: '#E040FF',
    summary: 'Prepares outbound summaries, audits, and announcements â€” physically unable to fire externally without The Gate.',
    hardPart: 'Restraint â€” anything touching the outside world must wait for your explicit approval.'
  },
  {
    num: '04',
    role: 'The Gate',
    ai: 'Jarvis + You Â· THE BRIDGE',
    accent: '#FF6A24',
    summary: 'Nothing publishes, writes, or runs irreversible steps without your one-tap âœ“ Approve / âœ— Reject on The Bridge.',
    hardPart: 'Approval lives outside the worker AIs so no agent can bypass your human gate.'
  },
  {
    num: '05',
    role: 'The Watchdog',
    ai: 'Karen Â· WORKSHOP Ops',
    accent: '#B89EFF',
    summary: 'Autonomous agents go quiet instead of crashing loudly. Writes heartbeat files in workspace/heartbeats/ and flags silence.',
    hardPart: 'Silence â€” a dead agent looks identical to an idle one unless you enforce proof-of-life.'
  }
];

const SEVEN_DAY_STEPS = [
  {
    id: 'day12',
    days: 'Day 1â€“2',
    title: 'Pick ONE job and run your Recon (Research) agent',
    detail: 'Use the sentence builder below so Edith investigates one real problem and writes findings to ./workspace/notes/.'
  },
  {
    id: 'day34',
    days: 'Day 3â€“4',
    title: 'Keep The Gate armed before anything acts',
    detail: 'Every directive queues in ./data/gate-queue.json and waits for your âœ“ Approve / âœ— Reject tap in Jarvisâ€™s console.'
  },
  {
    id: 'day5',
    days: 'Day 5',
    title: 'Verify The Watchdog heartbeat files',
    detail: 'Inspect ./workspace/heartbeats/*.json and run a Watchdog Check below to confirm live proof-of-life timestamps.'
  },
  {
    id: 'day6',
    days: 'Day 6',
    title: 'Run unattended 24/7 with Free Local Ollama',
    detail: 'Launch ./scripts/start.sh --24-7 (or scripts/start.bat on Windows) â€” $0/month, zero paid subscriptions.'
  },
  {
    id: 'day7',
    days: 'Day 7',
    title: 'Review output in Obsidian or Workspace, then add Production',
    detail: 'Point free Obsidian at ./workspace/ to read every brief, then let Friday build deliverables on top of proven research.'
  }
];

export function GuideOpsView({
  ollama,
  runtime,
  heartbeats,
  gateEnabled,
  onToggleGate,
  onRunWatchdog,
  onSendStarterPrompt,
  onProbeOllama,
  onUpdateOllamaConfig
}: GuideOpsViewProps) {
  const [probing, setProbing] = useState(false);
  const [checkingWatchdog, setCheckingWatchdog] = useState(false);
  const [modelInput, setModelInput] = useState(ollama.activeModel);
  const [saving, setSaving] = useState(false);
  const [savedNotice, setSavedNotice] = useState<string | null>(null);

  // Page 3 Interactive First-Agent Sentence Builder
  const [oneJob, setOneJob] = useState('scans our workspace notes and summarizes top action items');
  const [schedule, setSchedule] = useState<'morning' | 'night' | 'Monday'>('morning');

  // Page 4 Interactive 7-Day Roadmap check state
  const [checkedDays, setCheckedDays] = useState<Record<string, boolean>>(() => {
    try {
      const saved =
        window.localStorage.getItem('oblivionos_7day_progress') ||
        window.localStorage.getItem('OblivionOS_7day_progress');
      return saved ? (JSON.parse(saved) as Record<string, boolean>) : { day34: true };
    } catch {
      return { day34: true };
    }
  });

  const toggleDay = (id: string) => {
    setCheckedDays((prev) => {
      const next = { ...prev, [id]: !prev[id] };
      try {
        window.localStorage.setItem('oblivionos_7day_progress', JSON.stringify(next));
      } catch {
        // ignore storage errors
      }
      return next;
    });
  };

  const generatedSentence = `Build me an agent workflow that ${oneJob.trim() || 'summarizes our workspace notes'} every ${schedule} and writes what it found to a file for me to review.`;

  const handleProbe = async () => {
    setProbing(true);
    await onProbeOllama();
    setProbing(false);
  };

  const handleWatchdog = async () => {
    setCheckingWatchdog(true);
    await onRunWatchdog();
    setCheckingWatchdog(false);
  };

  const handleSaveModel = async (model: string, numCtx?: number, keepAlive?: string) => {
    setSaving(true);
    setSavedNotice(null);
    await onUpdateOllamaConfig({
      activeModel: model,
      numCtx: numCtx ?? ollama.numCtx,
      keepAlive: keepAlive ?? ollama.keepAlive
    });
    setModelInput(model);
    setSaving(false);
    setSavedNotice(`Saved settings (${model}, ctx ${numCtx ?? ollama.numCtx}, idle unload ${keepAlive ?? ollama.keepAlive}).`);
  };

  return (
    <main className="flex-1 overflow-y-auto">
      <div className="max-w-[1160px] mx-auto px-6 py-6 space-y-8">
        {/* Header */}
        <div className="flex flex-wrap items-end justify-between gap-4 pb-5 border-b border-[#2D2627]">
          <div>
            <h1 className="font-mono text-xl font-bold uppercase tracking-wide text-[#F2ECEA]">
              Starter Map Â· 100% Free Local Agent Ecosystem
            </h1>
            <p className="text-xs font-mono text-[#9B918D] mt-1">
              Full 5-role Starter Map (Research â†’ Production â†’ Promotion â†’ The Gate + The Watchdog) running at $0/mo â€” no paid Claude Code or subscriptions required.
            </p>
          </div>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => void onToggleGate(!gateEnabled)}
              className={`px-3 py-2 text-xs font-mono font-bold uppercase rounded border inline-flex items-center gap-1.5 whitespace-nowrap cursor-pointer ${
                gateEnabled
                  ? 'bg-[#261A16] text-[#FF6A24] border-[#FF6A24]/70'
                  : 'bg-[#201B1C] text-[#9B918D] border-[#383031]'
              }`}
            >
              <ShieldCheck className="w-3.5 h-3.5" />
              {gateEnabled ? 'The Gate: Armed' : 'The Gate: Auto-Run'}
            </button>
            <button
              type="button"
              onClick={() => void handleProbe()}
              disabled={probing}
              className="px-3.5 py-2 text-xs font-mono font-bold uppercase text-[#141112] bg-[#FF6A24] hover:bg-[#FF8142] rounded inline-flex items-center gap-1.5 whitespace-nowrap cursor-pointer"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${probing ? 'animate-spin' : ''}`} />
              {probing ? 'Checking Ollamaâ€¦' : 'Detect Local Ollama'}
            </button>
          </div>
        </div>

        {/* 100% Free Stack Summary */}
        <section className="grid grid-cols-1 md:grid-cols-3 gap-4">
          <div className="bg-[#1D1819] border border-[#342C2D] rounded p-4">
            <div className="text-[10px] font-mono uppercase text-[#8C817E]">Active Free AI Engine ($0/mo)</div>
            <div className="mt-1 text-base font-mono font-bold text-[#F2ECEA]">
              {ollama.mode === 'gemini'
                ? 'Gemini Connected (Free)'
                : ollama.mode === 'ollama'
                  ? 'Local Ollama Connected ($0)'
                  : 'Built-in Local Rule Engine ($0)'}
            </div>
            <p className="mt-1 text-xs text-[#48FF3B] font-mono">
              {ollama.mode === 'gemini'
                ? `${ollama.geminiModel} Â· switches to free Ollama offline`
                : ollama.mode === 'ollama'
                  ? `${ollama.activeModel} Â· 100% offline`
                  : 'Zero API cost Â· works offline anytime'}
            </p>
          </div>

          <div className="bg-[#1D1819] border border-[#342C2D] rounded p-4">
            <div className="text-[10px] font-mono uppercase text-[#8C817E]">Memory Floor (Obsidian Ready)</div>
            <div className="mt-1 text-base font-mono font-bold tabular-nums text-[#F2ECEA]">
              ./workspace/ Markdown Vault
            </div>
            <p className="mt-1 text-xs text-[#9B918D] font-mono">
              Open <code className="text-[#48FF3B]">./workspace/</code> directly in free Obsidian â€” shared floor for all 5 AIs.
            </p>
          </div>

          <div className="bg-[#1D1819] border border-[#342C2D] rounded p-4">
            <div className="text-[10px] font-mono uppercase text-[#8C817E]">8 GB RAM Guardrail</div>
            <div className="mt-1 text-base font-mono font-bold tabular-nums text-[#F2ECEA]">
              {runtime.processRssMb} MB RSS Â· {runtime.cpuCount} threads
            </div>
            <p className="mt-1 text-xs text-[#9B918D] font-mono tabular-nums">
              Host free: {runtime.systemFreeMemMb} MB / {runtime.systemTotalMemMb} MB Â· 1-at-a-time queue
            </p>
          </div>
        </section>

        {/* Page 1 & 2: The Five Roles Architecture */}
        <section className="bg-[#1D1819] border border-[#342C2D] rounded p-5 space-y-4">
          <div className="flex flex-wrap items-baseline justify-between gap-2">
            <div>
              <h2 className="font-mono text-sm font-bold uppercase text-[#F2ECEA]">
                The Five Roles Â· One Agent, One Job
              </h2>
              <p className="text-xs font-mono text-[#9B918D] mt-1">
                Memory isnâ€™t a role â€” itâ€™s the shared <code className="text-[#48FF3B]">./workspace/</code> folder all five stand on.
              </p>
            </div>
            <span className="text-[11px] font-mono text-[#FF6A24]">
              Research â†’ Production â†’ Promotion â†’ The Gate â†’ Outside World
            </span>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-3.5">
            {FIVE_ROLES.map((item) => (
              <div
                key={item.num}
                className="p-3.5 rounded bg-[#141112] border border-[#2D2627] space-y-2"
              >
                <div className="flex items-baseline justify-between gap-2">
                  <span className="font-mono text-xs font-bold" style={{ color: item.accent }}>
                    {item.num}. {item.role}
                  </span>
                  <span className="text-[11px] font-mono text-[#9B918D]">{item.ai}</span>
                </div>
                <p className="text-xs text-[#E3DBD7] leading-relaxed">{item.summary}</p>
                <p className="text-[11px] text-[#9B918D] leading-snug pt-1 border-t border-[#262022]">
                  <span className="text-[#C4B8B4] font-semibold">Where it gets hard:</span> {item.hardPart}
                </p>
              </div>
            ))}
          </div>
        </section>

        {/* Role 05: Live Watchdog Heartbeat Proof-of-Life */}
        <section className="bg-[#1D1819] border border-[#342C2D] rounded p-5 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <h2 className="font-mono text-sm font-bold uppercase text-[#F2ECEA] flex items-center gap-2">
                <Activity className="w-4 h-4 text-[#B89EFF]" />
                <span>Role 05 Â· The Watchdog (Live Heartbeats)</span>
              </h2>
              <p className="text-xs font-mono text-[#9B918D] mt-1">
                Karen checks every AIâ€™s real heartbeat JSON inside <code className="text-[#48FF3B]">workspace/heartbeats/</code> so silent failures never go unnoticed.
              </p>
            </div>
            <button
              type="button"
              onClick={() => void handleWatchdog()}
              disabled={checkingWatchdog}
              className="px-3.5 py-2 text-xs font-mono font-bold uppercase text-[#141112] bg-[#48FF3B] hover:bg-[#6BFF5E] rounded cursor-pointer whitespace-nowrap"
            >
              {checkingWatchdog ? 'Checkingâ€¦' : 'Run Watchdog Check'}
            </button>
          </div>

          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse text-xs font-mono">
              <thead>
                <tr className="border-b border-[#2D2627] text-[#8C817E] text-[10px] uppercase">
                  <th className="py-2 pr-4">AI Resident</th>
                  <th className="py-2 pr-4">Heartbeat File</th>
                  <th className="py-2 pr-4">Last Proof-of-Life</th>
                  <th className="py-2 pr-4">Status</th>
                  <th className="py-2">Latest Note</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#262022]">
                {heartbeats.map((hb) => (
                  <tr key={hb.agentId}>
                    <td className="py-2.5 pr-4 font-semibold text-[#F2ECEA]">{hb.agentName}</td>
                    <td className="py-2.5 pr-4 text-[#9B918D]">{hb.heartbeatFile}</td>
                    <td className="py-2.5 pr-4 tabular-nums text-[#D4CBC7]">
                      {new Date(hb.lastRunAt).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', second: '2-digit', hour12: false })}
                    </td>
                    <td className="py-2.5 pr-4">
                      <span className={hb.status === 'healthy' ? 'text-[#48FF3B] font-bold' : 'text-[#FFB020] font-bold'}>
                        {hb.status.toUpperCase()}
                      </span>
                    </td>
                    <td className="py-2.5 text-[#B8ADA9]">{hb.note}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>

        {/* Page 3: Interactive First-Agent Sentence Builder */}
        <section className="bg-[#1D1819] border border-[#342C2D] rounded p-5 space-y-4">
          <div>
            <h2 className="font-mono text-sm font-bold uppercase text-[#F2ECEA]">
              Pick Your First Agent Â· One-Sentence Builder
            </h2>
            <p className="text-xs font-mono text-[#9B918D] mt-1">
              If you canâ€™t describe the job in one sentence, split it. Fill in your recurring job and send it directly to Jarvis at The Gate.
            </p>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-4 gap-3">
            <label className="md:col-span-3 block text-xs font-mono text-[#F2ECEA]">
              The One Job (what you repeat manually)
              <input
                type="text"
                value={oneJob}
                onChange={(e) => setOneJob(e.target.value)}
                className="mt-1 w-full rounded border border-[#383031] px-3 py-2 text-xs font-mono bg-[#120F10] text-[#F2ECEA] focus:outline-none focus:border-[#FF6A24]"
              />
            </label>
            <label className="block text-xs font-mono text-[#F2ECEA]">
              Cadence
              <select
                value={schedule}
                onChange={(e) => setSchedule(e.target.value as 'morning' | 'night' | 'Monday')}
                className="mt-1 w-full rounded border border-[#383031] px-3 py-2 text-xs font-mono bg-[#120F10] text-[#F2ECEA] focus:outline-none focus:border-[#FF6A24]"
              >
                <option value="morning">Every morning</option>
                <option value="night">Every night</option>
                <option value="Monday">Every Monday</option>
              </select>
            </label>
          </div>

          <div className="p-3.5 rounded bg-[#120F10] border border-[#2D2627] flex flex-wrap items-center justify-between gap-3">
            <p className="text-xs font-mono text-[#EBE3DF] flex-1 min-w-[240px] leading-relaxed">
              â€œ{generatedSentence}â€
            </p>
            <button
              type="button"
              onClick={() => onSendStarterPrompt(generatedSentence)}
              className="px-3.5 py-2 text-xs font-mono font-bold uppercase text-[#141112] bg-[#FF6A24] hover:bg-[#FF8142] rounded inline-flex items-center gap-1.5 whitespace-nowrap cursor-pointer"
            >
              <span>Send to Jarvis</span>
              <ArrowRight className="w-3.5 h-3.5" />
            </button>
          </div>
        </section>

        {/* Page 4: Your First 7 Days Interactive Checklist */}
        <section className="bg-[#1D1819] border border-[#342C2D] rounded p-5 space-y-3">
          <h2 className="font-mono text-sm font-bold uppercase text-[#F2ECEA]">
            Your First 7 Days Â· Free Launch Checklist
          </h2>
          <p className="text-xs font-mono text-[#9B918D]">
            The minimum loop is one Research agent + The Gate + The Watchdog. Everything runs locally for $0 â€” no paid memberships needed.
          </p>
          <div className="divide-y divide-[#262022]">
            {SEVEN_DAY_STEPS.map((step) => {
              const done = Boolean(checkedDays[step.id]);
              return (
                <button
                  key={step.id}
                  type="button"
                  onClick={() => toggleDay(step.id)}
                  className="w-full text-left py-3 flex items-start gap-3 hover:bg-[#231D1E] px-2 rounded transition-colors cursor-pointer"
                >
                  {done ? (
                    <CheckSquare className="w-4 h-4 text-[#48FF3B] shrink-0 mt-0.5" />
                  ) : (
                    <Square className="w-4 h-4 text-[#6E6461] shrink-0 mt-0.5" />
                  )}
                  <div className="min-w-0 flex-1">
                    <div className="flex flex-wrap items-baseline gap-2">
                      <span className="text-[11px] font-mono font-bold uppercase text-[#FF6A24]">
                        {step.days}
                      </span>
                      <span className={`text-xs font-mono font-semibold ${done ? 'line-through text-[#8C817E]' : 'text-[#F2ECEA]'}`}>
                        {step.title}
                      </span>
                    </div>
                    <p className="text-xs text-[#9B918D] mt-0.5 leading-relaxed">{step.detail}</p>
                  </div>
                </button>
              );
            })}
          </div>
        </section>

        {/* Engine Routing & Free Local Ollama Settings */}
        <section className="bg-[#1D1819] border border-[#342C2D] rounded p-5 space-y-5">
          <div>
            <h2 className="font-mono text-sm font-bold uppercase text-[#F2ECEA]">
              Free Local AI Routing & 8 GB RAM Settings
            </h2>
            <p className="text-xs font-mono text-[#9B918D] mt-1">
              Uses Gemini here and automatically connects to free local Ollama (<code className="text-[#48FF3B]">{ollama.url}</code>) when self-hosted on your own PC/Mac with zero monthly bills.
            </p>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-4 gap-4">
            <label className="block text-xs font-mono text-[#F2ECEA]">
              AI Engine Mode
              <select
                value={ollama.preferredEngine}
                onChange={(e) => {
                  const next = e.target.value as PreferredEngineMode;
                  void onUpdateOllamaConfig({ preferredEngine: next }).then(() => {
                    setSavedNotice(`Switched AI engine mode to "${next}".`);
                  });
                }}
                className="mt-1 w-full rounded border border-[#383031] px-3 py-2 text-xs font-mono bg-[#120F10] text-[#F2ECEA] focus:outline-none focus:border-[#FF6A24]"
              >
                <option value="auto">Auto (Gemini â†’ Ollama â†’ Local)</option>
                <option value="gemini" disabled={!ollama.geminiAvailable}>
                  Gemini ({ollama.geminiModel})
                </option>
                <option value="ollama">Local Ollama ($0 Offline 24/7)</option>
                <option value="local-rule-engine">Local Rule Engine Only ($0)</option>
              </select>
            </label>

            <label className="block text-xs font-mono text-[#F2ECEA]">
              Local Ollama Model
              <input
                type="text"
                value={modelInput}
                onChange={(e) => setModelInput(e.target.value)}
                className="mt-1 w-full rounded border border-[#383031] px-3 py-2 text-xs font-mono bg-[#120F10] text-[#F2ECEA] focus:outline-none focus:border-[#FF6A24]"
              />
            </label>

            <label className="block text-xs font-mono text-[#F2ECEA]">
              Context Cap (num_ctx)
              <select
                value={ollama.numCtx}
                onChange={(e) => void handleSaveModel(modelInput, Number(e.target.value), ollama.keepAlive)}
                className="mt-1 w-full rounded border border-[#383031] px-3 py-2 text-xs font-mono bg-[#120F10] text-[#F2ECEA] focus:outline-none focus:border-[#FF6A24]"
              >
                <option value={1024}>1024 (Ultra-Low RAM)</option>
                <option value={2048}>2048 (Recommended for 8 GB)</option>
                <option value={4096}>4096 (Longer Boss Memory)</option>
              </select>
            </label>

            <label className="block text-xs font-mono text-[#F2ECEA]">
              Idle Model Unload
              <select
                value={ollama.keepAlive}
                onChange={(e) => void handleSaveModel(modelInput, ollama.numCtx, e.target.value)}
                className="mt-1 w-full rounded border border-[#383031] px-3 py-2 text-xs font-mono bg-[#120F10] text-[#F2ECEA] focus:outline-none focus:border-[#FF6A24]"
              >
                <option value="2m">2 minutes</option>
                <option value="5m">5 minutes (Recommended)</option>
                <option value="15m">15 minutes</option>
              </select>
            </label>
          </div>

          <div className="flex flex-wrap items-center gap-3">
            <button
              type="button"
              disabled={saving}
              onClick={() => void handleSaveModel(modelInput)}
              className="px-4 py-2 text-xs font-mono font-bold uppercase text-[#141112] bg-[#FF6A24] hover:bg-[#FF8142] rounded cursor-pointer"
            >
              {saving ? 'Savingâ€¦' : 'Save Local Settings'}
            </button>
            {savedNotice && <span className="text-xs font-mono text-[#48FF3B]">{savedNotice}</span>}
          </div>

          {ollama.installedModels.length > 0 && (
            <div className="pt-3 border-t border-[#2D2627]">
              <div className="text-xs font-mono font-semibold text-[#F2ECEA] mb-2">
                Detected Locally in Your Ollama ({ollama.installedModels.length})
              </div>
              <div className="flex flex-wrap gap-2">
                {ollama.installedModels.map((m) => (
                  <button
                    key={m.name}
                    type="button"
                    onClick={() => void handleSaveModel(m.name)}
                    className={`px-3 py-1.5 text-xs font-mono rounded border cursor-pointer ${
                      ollama.activeModel === m.name
                        ? 'bg-[#FF6A24] text-[#141112] font-bold border-[#FF6A24]'
                        : 'bg-[#141112] text-[#F2ECEA] border-[#342C2D] hover:border-[#FF6A24]'
                    }`}
                  >
                    {m.name} ({m.sizeMb} MB)
                  </button>
                ))}
              </div>
            </div>
          )}

          <div className="pt-3 border-t border-[#2D2627]">
            <div className="text-xs font-mono font-semibold text-[#F2ECEA] mb-2.5">
              Recommended 100% Free Local Models (8 GB RAM)
            </div>
            <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
              {RECOMMENDED_MODELS.map((rec) => (
                <button
                  key={rec.id}
                  type="button"
                  onClick={() => void handleSaveModel(rec.id)}
                  className="text-left p-3 rounded border border-[#342C2D] hover:border-[#FF6A24] bg-[#141112] transition-colors cursor-pointer"
                >
                  <div className="flex items-baseline justify-between gap-2">
                    <span className="text-xs font-mono font-semibold text-[#F2ECEA]">{rec.label}</span>
                    <span className="text-[11px] font-mono text-[#48FF3B] shrink-0">{rec.ram}</span>
                  </div>
                  <p className="mt-1 text-xs text-[#9B918D] leading-relaxed">{rec.note}</p>
                </button>
              ))}
            </div>
          </div>
        </section>
      </div>
    </main>
  );
}
