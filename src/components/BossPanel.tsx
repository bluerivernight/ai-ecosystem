import React, { useEffect, useRef, useState } from 'react';
import { ArrowUpRight, Check, FileText, Send, ShieldCheck, X } from 'lucide-react';
import { computeAgentMood } from '../shared/agentMood.ts';
import type {
  AgentProfile,
  BossChatMessage,
  DirectChatMessage,
  GateProposal,
  OllamaStatus,
  TaskRecord
} from '../shared/types.ts';

interface BossPanelProps {
  agents: AgentProfile[];
  activeChatAgentId: string;
  onSelectChatAgent: (agentId: string) => void;
  chat: BossChatMessage[];
  directChats: Record<string, DirectChatMessage[]>;
  tasks: TaskRecord[];
  ollama: OllamaStatus;
  connected: boolean;
  sending: boolean;
  draftText: string;
  gateEnabled: boolean;
  gateQueue: GateProposal[];
  onToggleGate: (enabled: boolean) => Promise<void>;
  onDecideGate: (proposalId: string, decision: 'approve' | 'reject') => Promise<void>;
  onDraftChange: (text: string) => void;
  onSendBoss: (text: string) => Promise<void>;
  onSendDirect: (agentId: string, text: string) => Promise<void>;
  onOpenWorkspaceFile: (path: string) => void;
  onSelectAgent: (agentId: string) => void;
  inputRef: React.RefObject<HTMLTextAreaElement | null>;
}

const QUICK_PROMPTS_BY_AGENT: Record<string, string[]> = {
  jarvis: [
    'Audit our workspace and check free RAM',
    'Summarize os-charter.md and write a daily checklist',
    'Build a Node script to count words in workspace notes',
    'Give me a status update on all sectors'
  ],
  friday: [
    'Build a Node script to list workspace stats',
    'What are you fabricating in Workshop?',
    'Review scripts/hello-oblivion.js'
  ],
  edith: [
    'Summarize os-charter.md into key takeaways',
    'What docs are currently in workspace?',
    'Draft a quick research brief on local-first AI'
  ],
  karen: [
    'Create a focused 3-step daily ops checklist',
    'How are all Watchdog heartbeats looking?',
    'Organize our workspace priorities'
  ],
  jocasta: [
    'Audit workspace health and free RAM',
    'What is the Broadcast beacon monitoring?',
    'Verify our sandbox scripts'
  ]
};

function formatShortTime(iso: string): string {
  try {
    return new Date(iso).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', hour12: false });
  } catch {
    return '';
  }
}

export function BossPanel({
  agents,
  activeChatAgentId,
  onSelectChatAgent,
  chat,
  directChats,
  tasks,
  ollama,
  connected,
  sending,
  draftText,
  gateEnabled,
  gateQueue,
  onToggleGate,
  onDecideGate,
  onDraftChange,
  onSendBoss,
  onSendDirect,
  onOpenWorkspaceFile,
  onSelectAgent,
  inputRef
}: BossPanelProps) {
  const scrollRef = useRef<HTMLDivElement | null>(null);
  const [decidingId, setDecidingId] = useState<string | null>(null);

  const boss = agents.find((a) => a.isBoss) || agents[0];
  const activeAgent = agents.find((a) => a.id === activeChatAgentId) || boss;
  const isBossChannel = !activeAgent || activeAgent.isBoss;

  const pendingProposals = gateQueue.filter((p) => p.status === 'pending');
  const activeMood = activeAgent
    ? computeAgentMood(activeAgent, tasks, pendingProposals.length)
    : null;

  const directThread = activeAgent && !isBossChannel ? directChats[activeAgent.id] || [] : [];

  useEffect(() => {
    if (scrollRef.current) {
      scrollRef.current.scrollTop = scrollRef.current.scrollHeight;
    }
  }, [chat.length, directThread.length, activeChatAgentId, tasks.length, pendingProposals.length]);

  const activeTasks = tasks.filter(
    (t) => t.status === 'queued' || t.status === 'walking' || t.status === 'in_progress'
  );

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = draftText.trim();
    if (!trimmed || sending || !activeAgent) return;
    onDraftChange('');
    if (isBossChannel) {
      await onSendBoss(trimmed);
    } else {
      await onSendDirect(activeAgent.id, trimmed);
    }
  };

  const handleKeyDown = (e: React.KeyboardEvent<HTMLTextAreaElement>) => {
    if (e.key === 'Enter' && !e.shiftKey) {
      e.preventDefault();
      void handleSubmit(e);
    }
  };

  const handleDecision = async (proposalId: string, decision: 'approve' | 'reject') => {
    setDecidingId(proposalId);
    try {
      await onDecideGate(proposalId, decision);
    } finally {
      setDecidingId(null);
    }
  };

  const quickPrompts =
    (activeAgent && QUICK_PROMPTS_BY_AGENT[activeAgent.id]) || [
      `Hey ${activeAgent?.name || 'there'}, what are you working on?`,
      `Write a quick workspace summary note`,
      `Check your recent memories`
    ];

  const accentHex = activeAgent?.accentColor || '#FF9838';

  return (
    <aside className="w-full lg:w-[400px] xl:w-[430px] h-full bg-[#15100F] border-l border-[#2C2320] flex flex-col shrink-0">
      {/* Individual Agent Channel Switcher Strip (Talk to Jarvis OR any individual agent 1-on-1!) */}
      <div className="px-3 py-2 bg-[#110C0B] border-b border-[#261E1B] flex items-center gap-1.5 overflow-x-auto shrink-0">
        {agents.map((a) => {
          const isActive = activeAgent?.id === a.id;
          const m = computeAgentMood(a, tasks, pendingProposals.length);
          return (
            <button
              key={a.id}
              type="button"
              onClick={() => onSelectChatAgent(a.id)}
              title={`Chat with ${a.name} (${m.emoji} ${m.label})`}
              className={`pl-1 pr-2.5 py-1 rounded-full border text-[11px] font-mono transition-all inline-flex items-center gap-1.5 shrink-0 cursor-pointer ${
                isActive
                  ? 'bg-[#261D1A] text-white shadow-sm'
                  : 'bg-[#181210] border-[#2C2320] text-[#9B8E88] hover:text-[#F2ECEA] hover:border-[#4A3B35]'
              }`}
              style={isActive ? { borderColor: a.accentColor } : undefined}
            >
              <span className="relative shrink-0">
                {a.portraitUrl ? (
                  <img
                    src={a.portraitUrl}
                    alt={a.name}
                    referrerPolicy="no-referrer"
                    className="w-5 h-5 rounded-full object-cover object-top border"
                    style={{ borderColor: a.accentColor }}
                  />
                ) : (
                  <span
                    className="w-5 h-5 rounded-full flex items-center justify-center text-[10px] font-bold text-white"
                    style={{ backgroundColor: a.shirtColor }}
                  >
                    {a.name.slice(0, 1)}
                  </span>
                )}
              </span>
              <span className="font-medium">{a.name}</span>
              <span className="text-[10px] leading-none">{m.emoji}</span>
            </button>
          );
        })}
      </div>

      {/* Active Agent Comms Header */}
      <div className="px-4 py-3 border-b border-[#2C2320] flex items-center gap-3 shrink-0">
        <div className="relative shrink-0">
          {activeAgent?.portraitUrl ? (
            <img
              src={activeAgent.portraitUrl}
              alt={activeAgent.name}
              referrerPolicy="no-referrer"
              className="w-11 h-11 rounded-full object-cover object-top border-2 bg-[#231B19]"
              style={{ borderColor: accentHex }}
            />
          ) : (
            <div
              className="w-11 h-11 rounded-full text-[#141112] flex items-center justify-center font-mono font-bold"
              style={{ backgroundColor: accentHex }}
            >
              {activeAgent?.name.slice(0, 1) || 'J'}
            </div>
          )}
          {activeMood && (
            <span
              title={`${activeMood.label} · ${activeMood.successRate}% success`}
              className="absolute -bottom-1 -right-1 w-5 h-5 rounded-full bg-[#120D0C] border border-[#3E322D] flex items-center justify-center text-[11px] leading-none"
            >
              {activeMood.emoji}
            </span>
          )}
        </div>

        <div className="min-w-0 flex-1">
          <div className="flex items-center justify-between gap-2">
            <h2 className="font-mono text-sm font-bold uppercase tracking-wide text-[#F6F1EE] truncate">
              {activeAgent?.name} · {isBossChannel ? 'The Bridge' : 'Direct Comms'}
            </h2>
            <button
              type="button"
              onClick={() => void onToggleGate(!gateEnabled)}
              title="Toggle Role 04 Human Approval Gate"
              className={`px-2 py-0.5 text-[10px] font-mono font-semibold uppercase rounded border transition-colors whitespace-nowrap shrink-0 cursor-pointer inline-flex items-center gap-1 ${
                gateEnabled
                  ? 'bg-[#261913] text-[#FF9838] border-[#FF9838]/60 hover:bg-[#332119]'
                  : 'bg-[#201A18] text-[#9B8E88] border-[#382E2A] hover:text-white'
              }`}
            >
              <ShieldCheck className="w-3 h-3" />
              <span>{gateEnabled ? 'Gate On' : 'Auto-Run'}</span>
            </button>
          </div>
          <p className="text-[11px] font-mono text-[#9B8E88] truncate mt-0.5">
            {connected ? 'Live' : 'Syncing'} · {activeMood ? `${activeMood.successRate}% success` : '100%'} ·{' '}
            {ollama.mode === 'gemini'
              ? `Gemini (${ollama.geminiModel})`
              : ollama.mode === 'ollama'
                ? `Ollama (${ollama.activeModel})`
                : 'Local Rule Engine'}
          </p>
        </div>
      </div>

      {/* Role 04: The Gate — Pending Human Approval Queue */}
      {pendingProposals.length > 0 && (
        <div className="px-4 py-3 bg-[#221714] border-b border-[#5A3222] space-y-2.5 shrink-0 max-h-[220px] overflow-y-auto">
          <div className="flex items-center justify-between gap-2">
            <span className="text-[11px] font-mono font-bold uppercase tracking-wider text-[#FF9838]">
              🛡️ The Gate · Awaiting Approval ({pendingProposals.length})
            </span>
          </div>
          {pendingProposals.map((proposal) => {
            const busy = decidingId === proposal.id;
            return (
              <div
                key={proposal.id}
                className="p-2.5 rounded-md bg-[#16100E] border border-[#3E2A22] space-y-2"
              >
                <div className="text-xs font-mono text-[#F6F1EE] font-medium leading-snug">
                  “{proposal.originalDirective.slice(0, 96)}”
                </div>
                <ul className="space-y-1 text-[11px] font-mono text-[#C4B8B4]">
                  {proposal.orders.map((o, idx) => (
                    <li key={`${proposal.id}-${idx}`} className="truncate">
                      <span className="text-[#5BE05E] font-semibold">{o.agentName}</span> · {o.title}
                      {o.targetFile ? <span className="text-[#8C807B]"> ({o.targetFile})</span> : null}
                    </li>
                  ))}
                </ul>
                <div className="flex items-center gap-2 pt-1">
                  <button
                    type="button"
                    disabled={busy}
                    onClick={() => void handleDecision(proposal.id, 'approve')}
                    className="flex-1 py-1.5 px-2.5 text-xs font-mono font-bold uppercase rounded bg-[#5BE05E] hover:bg-[#77F27A] disabled:opacity-50 text-[#110D0C] inline-flex items-center justify-center gap-1 cursor-pointer"
                  >
                    <Check className="w-3.5 h-3.5" />
                    <span>Approve</span>
                  </button>
                  <button
                    type="button"
                    disabled={busy}
                    onClick={() => void handleDecision(proposal.id, 'reject')}
                    className="flex-1 py-1.5 px-2.5 text-xs font-mono font-semibold uppercase rounded bg-[#291A1C] hover:bg-[#3B2326] border border-[#5C343A] disabled:opacity-50 text-[#FFB4BC] inline-flex items-center justify-center gap-1 cursor-pointer"
                  >
                    <X className="w-3.5 h-3.5" />
                    <span>Reject</span>
                  </button>
                </div>
              </div>
            );
          })}
        </div>
      )}

      {/* Live Active Sector Tasks */}
      {activeTasks.length > 0 && (
        <div className="px-4 py-2.5 bg-[#1C1614] border-b border-[#2C2320] shrink-0">
          <div className="text-[10px] font-mono uppercase tracking-wider text-[#FF9838] mb-1.5">
            Active Sector Orders ({activeTasks.length})
          </div>
          <div className="space-y-1.5">
            {activeTasks.slice(0, 3).map((t) => (
              <button
                key={t.id}
                type="button"
                onClick={() => onSelectAgent(t.assignedAgentId)}
                className="w-full text-left flex items-center justify-between gap-2 text-xs font-mono text-[#E5DDD9] hover:text-[#5BE05E] transition-colors cursor-pointer"
              >
                <span className="truncate">
                  <span className="font-semibold text-white">{t.assignedAgentName}</span> — {t.title}
                </span>
                <span className="text-[10px] text-[#5BE05E] whitespace-nowrap shrink-0">
                  {t.status === 'walking' ? 'WALKING' : t.status === 'in_progress' ? 'RUNNING' : 'QUEUED'}
                </span>
              </button>
            ))}
          </div>
        </div>
      )}

      {/* Conversation Log (Jarvis Bridge Command OR Selected Agent Direct 1-on-1) */}
      <div ref={scrollRef} className="flex-1 overflow-y-auto px-4 py-4 space-y-4">
        {isBossChannel
          ? chat.map((msg) => {
              const isUser = msg.sender === 'user';
              return (
                <div key={msg.id} className={`flex flex-col ${isUser ? 'items-end' : 'items-start'}`}>
                  <div className="flex items-center gap-2 text-[10px] font-mono text-[#8C807B] mb-1">
                    <span className="font-semibold text-[#C4B8B4] uppercase">
                      {isUser ? 'YOU' : 'JARVIS'}
                    </span>
                    <span aria-hidden="true">·</span>
                    <span>{formatShortTime(msg.timestamp)}</span>
                  </div>

                  <div
                    className={`max-w-[92%] rounded-md px-3.5 py-2.5 text-[13px] leading-relaxed whitespace-pre-wrap ${
                      isUser
                        ? 'bg-[#FF9838] text-[#120D0C] font-medium'
                        : 'bg-[#1E1816] text-[#F6F1EE] border border-[#322824]'
                    }`}
                  >
                    {msg.text}

                    {msg.affectedFiles && msg.affectedFiles.length > 0 && (
                      <div className="mt-2.5 pt-2 border-t border-[#382E2A] flex flex-wrap gap-2">
                        {msg.affectedFiles.map((filePath) => (
                          <button
                            key={filePath}
                            type="button"
                            onClick={() => onOpenWorkspaceFile(filePath)}
                            className="inline-flex items-center gap-1 text-[11px] font-mono text-[#5BE05E] hover:underline cursor-pointer"
                          >
                            <FileText className="w-3 h-3 shrink-0" />
                            <span>{filePath}</span>
                            <ArrowUpRight className="w-3 h-3 shrink-0" />
                          </button>
                        ))}
                      </div>
                    )}
                  </div>
                </div>
              );
            })
          : directThread.map((msg) => {
              const isUser = msg.sender === 'user';
              return (
                <div key={msg.id} className={`flex flex-col ${isUser ? 'items-end' : 'items-start'}`}>
                  <div className="flex items-center gap-2 text-[10px] font-mono text-[#8C807B] mb-1">
                    <span className="font-semibold text-[#C4B8B4] uppercase">
                      {isUser ? 'YOU' : activeAgent?.name.toUpperCase()}
                    </span>
                    <span aria-hidden="true">·</span>
                    <span>{formatShortTime(msg.timestamp)}</span>
                  </div>

                  <div
                    className={`max-w-[92%] rounded-md px-3.5 py-2.5 text-[13px] leading-relaxed whitespace-pre-wrap ${
                      isUser
                        ? 'text-[#120D0C] font-medium'
                        : 'bg-[#1E1816] text-[#F6F1EE] border border-[#322824]'
                    }`}
                    style={isUser ? { backgroundColor: accentHex } : undefined}
                  >
                    {msg.text}

                    {msg.affectedFiles && msg.affectedFiles.length > 0 && (
                      <div className="mt-2.5 pt-2 border-t border-[#382E2A] flex flex-wrap gap-2">
                        {msg.affectedFiles.map((filePath) => (
                          <button
                            key={filePath}
                            type="button"
                            onClick={() => onOpenWorkspaceFile(filePath)}
                            className="inline-flex items-center gap-1 text-[11px] font-mono text-[#5BE05E] hover:underline cursor-pointer"
                          >
                            <FileText className="w-3 h-3 shrink-0" />
                            <span>{filePath}</span>
                            <ArrowUpRight className="w-3 h-3 shrink-0" />
                          </button>
                        ))}
                      </div>
                    )}
                  </div>
                </div>
              );
            })}
      </div>

      {/* Tailored Quick Prompts for Active Agent */}
      <div className="px-4 py-2 border-t border-[#2C2320] bg-[#120D0C] shrink-0">
        <div className="flex items-center gap-1.5 overflow-x-auto pb-1">
          {quickPrompts.map((prompt) => (
            <button
              key={prompt}
              type="button"
              onClick={() => {
                onDraftChange(prompt);
                inputRef.current?.focus();
              }}
              className="px-2.5 py-1 text-[11px] font-mono text-[#B8ADA9] hover:text-white bg-[#1D1614] border border-[#322824] hover:border-[#FF9838] rounded-md whitespace-nowrap shrink-0 transition-colors cursor-pointer"
            >
              {prompt}
            </button>
          ))}
        </div>
      </div>

      {/* Unified Direct Message / Boss Directive Input */}
      <form onSubmit={handleSubmit} className="p-3.5 border-t border-[#2C2320] bg-[#15100F] shrink-0">
        <div className="flex items-end gap-2">
          <textarea
            ref={inputRef}
            rows={2}
            value={draftText}
            onChange={(e) => onDraftChange(e.target.value)}
            onKeyDown={handleKeyDown}
            placeholder={
              isBossChannel
                ? 'Command Jarvis on The Bridge (delegates across OblivionOS)...'
                : `Talk directly with ${activeAgent?.name} (${activeAgent?.title})...`
            }
            className="flex-1 resize-none rounded-md border border-[#382E2A] bg-[#0F0B0A] px-3 py-2 text-xs font-mono text-[#F6F1EE] placeholder:text-[#6E635E] focus:outline-none focus:border-[#FF9838] transition-colors"
          />
          <button
            type="submit"
            disabled={sending || !draftText.trim()}
            aria-label={`Send message to ${activeAgent?.name || 'Jarvis'}`}
            className="h-9 px-3.5 rounded-md disabled:opacity-45 text-[#120D0C] text-xs font-mono font-bold uppercase inline-flex items-center gap-1.5 transition-opacity hover:opacity-90 shrink-0 cursor-pointer"
            style={{ backgroundColor: accentHex }}
          >
            <Send className="w-3.5 h-3.5" />
            <span>{sending ? '…' : 'Send'}</span>
          </button>
        </div>
      </form>
    </aside>
  );
}
