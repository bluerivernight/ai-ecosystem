/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */
import { useRef, useState } from 'react';
import { AgentInspector } from './components/AgentInspector.tsx';
import { BootSplash } from './components/BootSplash.tsx';
import { BossPanel } from './components/BossPanel.tsx';
import { GuideOpsView } from './components/GuideOpsView.tsx';
import { OperatingSystemCanvas } from './components/OperatingSystemCanvas.tsx';
import { SkillsRosterView } from './components/SkillsRosterView.tsx';
import { TopBar, type ActiveTab } from './components/TopBar.tsx';
import { WorkspaceView } from './components/WorkspaceView.tsx';
import { useOperatingSystemSocket } from './hooks/useOperatingSystemSocket.ts';
import { computeAgentMood } from './shared/agentMood.ts';

function formatTickerTime(iso?: string): string {
  try {
    const d = iso ? new Date(iso) : new Date();
    return d.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', hour12: false });
  } catch {
    return '--:--';
  }
}

export default function App() {
  const {
    system,
    connected,
    loading,
    error,
    sendingDirective,
    sendingDirect,
    sendBossDirective,
    sendDirectAgentMessage,
    readAgentPersona,
    saveAgentPersona,
    probeOllama,
    updateOllamaConfig,
    readWorkspaceFile,
    writeWorkspaceFile,
    refreshWorkspace,
    reloadSkills,
    createSkill,
    toggleAgentSkill,
    hireAgent,
    toggleGate,
    decideGateProposal,
    runWatchdogCheck
  } = useOperatingSystemSocket();

  const [bootFinished, setBootFinished] = useState(false);
  const [activeTab, setActiveTab] = useState<ActiveTab>('map');
  const [activeChatAgentId, setActiveChatAgentId] = useState<string>('jarvis');
  const [selectedAgentId, setSelectedAgentId] = useState<string | null>(null);
  const [selectedSectorId, setSelectedSectorId] = useState<string | null>(null);
  const [workspaceSelectedFile, setWorkspaceSelectedFile] = useState<string | null>(null);
  const [bossDraft, setBossDraft] = useState('');
  const bossInputRef = useRef<HTMLTextAreaElement | null>(null);

  const handleNewDirective = () => {
    setActiveTab('map');
    setActiveChatAgentId('jarvis');
    window.setTimeout(() => {
      bossInputRef.current?.focus();
    }, 60);
  };

  const handleOpenWorkspaceFile = (filePath: string) => {
    setWorkspaceSelectedFile(filePath);
    setActiveTab('workspace');
  };

  const handleAskBoss = (prefill: string) => {
    setActiveTab('map');
    setActiveChatAgentId('jarvis');
    setBossDraft(prefill);
    window.setTimeout(() => {
      bossInputRef.current?.focus();
    }, 60);
  };

  const handleDirectChatAgent = (agentId: string) => {
    setActiveTab('map');
    setActiveChatAgentId(agentId);
    setSelectedAgentId(agentId);
    setSelectedSectorId(null);
    window.setTimeout(() => {
      bossInputRef.current?.focus();
    }, 60);
  };

  const isSystemReady = !loading && Boolean(system);

  if (!system) {
    return (
      <div className="h-screen w-screen bg-[#0B0807] flex flex-col items-center justify-center p-6 text-center">
        {!bootFinished && <BootSplash ready={false} onFinished={() => setBootFinished(true)} />}
        {!loading && (
          <div className="relative z-10">
            <h1
              className="text-xl font-bold text-[#F6F1EE]"
              style={{ fontFamily: 'var(--font-display)' }}
            >
              Unable to Reach Oblivion<span className="text-[#FF9838]">OS</span>
            </h1>
            <p className="mt-2 text-xs font-mono text-[#8C807B] max-w-md">
              {error || 'Start the local OblivionOS runtime and refresh this page.'}
            </p>
          </div>
        )}
      </div>
    );
  }

  const selectedAgent = selectedAgentId
    ? system.agents.find((a) => a.id === selectedAgentId) || null
    : null;
  const selectedSector = selectedSectorId
    ? system.sectors.find((b) => b.id === selectedSectorId) || null
    : null;

  const activeAgentsCount = system.agents.filter((a) => a.state !== 'idle').length;
  const pendingGateCount = (system.gateQueue || []).filter((g) => g.status === 'pending').length;
  const pendingOrdersCount = system.tasks.filter(
    (t) => t.status === 'queued' || t.status === 'walking' || t.status === 'in_progress'
  ).length;
  const latestTask = system.tasks[system.tasks.length - 1];
  const engineTag =
    system.ollama.mode === 'gemini'
      ? `GEMINI · ${system.ollama.geminiModel}`
      : system.ollama.mode === 'ollama'
        ? `OLLAMA · ${system.ollama.activeModel}`
        : 'LOCAL_RULE_ENGINE';

  const tickerText = latestTask
    ? `${formatTickerTime(latestTask.updatedAt)} ${latestTask.status} — ${latestTask.assignedAgentName.toUpperCase()}: ${latestTask.title} (${engineTag})`
    : `${formatTickerTime()} nominal — OblivionOS online · ${system.agents.length} agents · Gate ${system.gateEnabled ? 'ARMED' : 'AUTO'} · $0 stack (${engineTag})`;

  return (
    <div className="h-screen w-screen overflow-hidden flex flex-col bg-[#0D0908] text-[#F6F1EE]">
      {!bootFinished && (
        <BootSplash ready={isSystemReady} onFinished={() => setBootFinished(true)} />
      )}

      <TopBar
        activeTab={activeTab}
        onSelectTab={setActiveTab}
        onNewDirective={handleNewDirective}
      />

      {error && (
        <div className="px-5 py-2 bg-[#3A191B] border-b border-[#6E2D31] text-xs font-mono text-[#FFC8CC]">
          {error}
        </div>
      )}

      {activeTab === 'map' && (
        <div className="flex-1 min-h-0 flex flex-col lg:flex-row overflow-hidden">
          {/* Left/Center: Top Status Bar + 1:1 High-Res Operating System Map Canvas */}
          <div className="flex-1 min-h-[360px] lg:min-h-0 flex flex-col overflow-hidden">
            <div className="bg-[#140F0E] border-b border-[#2C2320] px-4 py-2 flex items-center gap-3 overflow-x-auto shrink-0">
              <div className="px-3 py-1.5 bg-[#1B1513] border border-[#342A26] rounded-md shrink-0">
                <div className="text-[9px] font-mono uppercase tracking-wider text-[#8C807B]">
                  Active AIs
                </div>
                <div className="text-xs font-mono font-bold tabular-nums text-[#5BE05E] mt-0.5">
                  {activeAgentsCount}/{system.agents.length}
                </div>
              </div>

              <div className="px-3 py-1.5 bg-[#1B1513] border border-[#342A26] rounded-md shrink-0">
                <div className="text-[9px] font-mono uppercase tracking-wider text-[#8C807B]">
                  Gate Queue
                </div>
                <div className="text-xs font-mono font-bold tabular-nums text-[#FF9838] mt-0.5">
                  {pendingGateCount}
                </div>
              </div>

              <div className="px-3 py-1.5 bg-[#1B1513] border border-[#342A26] rounded-md shrink-0">
                <div className="text-[9px] font-mono uppercase tracking-wider text-[#8C807B]">
                  Running
                </div>
                <div className="text-xs font-mono font-bold tabular-nums text-[#FFB020] mt-0.5">
                  {pendingOrdersCount}
                </div>
              </div>

              <div className="flex-1 min-w-[180px] px-3 py-2 bg-[#0F0B0A] border border-[#2C2320] rounded-md text-[11px] font-mono text-[#C4B8B4] truncate">
                {tickerText}
              </div>

              {/* Quick clickable circular human avatar buttons with live mood icon */}
              <div className="hidden xl:flex items-center gap-1.5 shrink-0">
                {system.agents.map((agent) => {
                  const isSel = selectedAgentId === agent.id;
                  const isBusy = agent.state !== 'idle';
                  const mood = computeAgentMood(agent, system.tasks, pendingGateCount);
                  return (
                    <button
                      key={agent.id}
                      type="button"
                      onClick={() => {
                        setSelectedAgentId(agent.id);
                        setSelectedSectorId(null);
                        setActiveChatAgentId(agent.id);
                      }}
                      title={`${agent.name} · ${mood.emoji} ${mood.label} (${mood.successRate}% success)`}
                      className={`pl-1 pr-2.5 py-1 rounded-full border text-[11px] font-mono transition-colors inline-flex items-center gap-1.5 cursor-pointer ${
                        isSel
                          ? 'bg-[#2A1D18] border-[#FF9838] text-white'
                          : 'bg-[#1B1513] border-[#342A26] hover:border-[#63544E] text-[#C4B8B4]'
                      }`}
                    >
                      {agent.portraitUrl ? (
                        <img
                          src={agent.portraitUrl}
                          alt={agent.name}
                          referrerPolicy="no-referrer"
                          className="w-5 h-5 rounded-full object-cover object-top border shrink-0"
                          style={{ borderColor: agent.accentColor }}
                        />
                      ) : null}
                      <span className={isBusy ? 'text-[#5BE05E]' : 'text-[#F6F1EE]'}>{agent.name}</span>
                      <span className="text-[10px] leading-none">{mood.emoji}</span>
                    </button>
                  );
                })}
              </div>
            </div>

            {/* 1:1 High-Resolution Modular Neon Operating System Canvas + Inspector */}
            <div className="relative flex-1 min-h-0">
              <OperatingSystemCanvas
                agents={system.agents}
                sectors={system.sectors}
                tasks={system.tasks}
                pendingGateCount={pendingGateCount}
                selectedAgentId={selectedAgentId}
                selectedSectorId={selectedSectorId}
                onSelectAgent={(id) => {
                  setSelectedAgentId(id);
                  setSelectedSectorId(null);
                  if (id) setActiveChatAgentId(id);
                }}
                onSelectSector={(id) => {
                  setSelectedSectorId(id);
                  setSelectedAgentId(null);
                }}
              />

              <AgentInspector
                agent={selectedAgent}
                sector={selectedSector}
                allAgents={system.agents}
                skills={system.skills}
                tasks={system.tasks}
                heartbeats={system.heartbeats || []}
                pendingGateCount={pendingGateCount}
                onClose={() => {
                  setSelectedAgentId(null);
                  setSelectedSectorId(null);
                }}
                onDirectChatAgent={handleDirectChatAgent}
                onAskBossAbout={handleAskBoss}
                onSelectAgent={(id) => {
                  setSelectedAgentId(id);
                  setSelectedSectorId(null);
                  setActiveChatAgentId(id);
                }}
                onReadPersona={readAgentPersona}
                onSavePersona={saveAgentPersona}
              />
            </div>
          </div>

          {/* Right-hand OblivionOS Comms Console (Jarvis Bridge + Direct 1-on-1 Agent Chat + The Gate) */}
          <BossPanel
            agents={system.agents}
            activeChatAgentId={activeChatAgentId}
            onSelectChatAgent={(id) => {
              setActiveChatAgentId(id);
              setSelectedAgentId(id);
              setSelectedSectorId(null);
            }}
            chat={system.chat}
            directChats={system.directChats || {}}
            tasks={system.tasks}
            ollama={system.ollama}
            connected={connected}
            sending={sendingDirective || sendingDirect}
            draftText={bossDraft}
            gateEnabled={system.gateEnabled !== false}
            gateQueue={system.gateQueue || []}
            onToggleGate={toggleGate}
            onDecideGate={decideGateProposal}
            onDraftChange={setBossDraft}
            onSendBoss={sendBossDirective}
            onSendDirect={sendDirectAgentMessage}
            onOpenWorkspaceFile={handleOpenWorkspaceFile}
            onSelectAgent={(id) => {
              setSelectedAgentId(id);
              setSelectedSectorId(null);
              setActiveChatAgentId(id);
            }}
            inputRef={bossInputRef}
          />
        </div>
      )}

      {activeTab === 'workspace' && (
        <WorkspaceView
          files={system.workspaceFiles}
          initialSelectedPath={workspaceSelectedFile}
          onReadFile={readWorkspaceFile}
          onWriteFile={writeWorkspaceFile}
          onRefresh={refreshWorkspace}
          onAskBossAboutFile={(path) =>
            handleAskBoss(`Read and summarize ${path}, and suggest improvements.`)
          }
        />
      )}

      {activeTab === 'skills' && (
        <SkillsRosterView
          agents={system.agents}
          sectors={system.sectors}
          skills={system.skills}
          onReloadSkills={reloadSkills}
          onCreateSkill={createSkill}
          onToggleAgentSkill={toggleAgentSkill}
          onHireAgent={hireAgent}
        />
      )}

      {activeTab === 'guide' && (
        <GuideOpsView
          ollama={system.ollama}
          runtime={system.runtime}
          heartbeats={system.heartbeats || []}
          gateEnabled={system.gateEnabled !== false}
          onToggleGate={toggleGate}
          onRunWatchdog={runWatchdogCheck}
          onSendStarterPrompt={(prompt) => handleAskBoss(prompt)}
          onProbeOllama={probeOllama}
          onUpdateOllamaConfig={updateOllamaConfig}
        />
      )}
    </div>
  );
}
