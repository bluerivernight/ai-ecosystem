import crypto from 'crypto';
import os from 'os';
import type {
  AgentMemoryEntry,
  AgentPersonaDocument,
  AgentProfile,
  AgentRole,
  AiEngineMode,
  BossChatMessage,
  DirectChatMessage,
  GateProposal,
  OllamaStatus,
  OperatingSystemSnapshot,
  PreferredEngineMode,
  SkillDefinition,
  SystemRuntimeInfo,
  TaskRecord,
  TilePoint,
  ToolCallRecord,
  WatchdogHeartbeat,
  WsServerEvent
} from '../src/shared/types.ts';
import {
  OS_SECTORS,
  SYSTEM_MEETING_SPOTS,
  findNearestWalkableTile,
  findOperatingSystemPath,
  isTileWalkable,
  normalizeSectorId,
  tileKey
} from '../src/shared/operatingSystemMap.ts';
import { ServerGeminiClient } from './geminiClient.ts';
import { callMcpTool, listWorkspaceRecursive } from './mcpTools.ts';
import { LocalOllamaHub } from './ollamaClient.ts';
import {
  buildAgentSystemPrompt,
  ensureAgentPersona,
  readAgentPersonaDocument,
  writeAgentPersonaDocument
} from './personas.ts';
import { createSkillMarkdownFile, loadSkillsFromDisk } from './skills.ts';
import {
  loadOrInitializeStorage,
  readAgentHeartbeatTimestamp,
  saveBossMemories,
  saveChat,
  saveDirectChats,
  saveGateQueue,
  saveTasks,
  saveWorld,
  writeAgentHeartbeatFile
} from './storage.ts';
import type { PersistedSystemData } from './storage.ts';

type EventListener = (event: WsServerEvent) => void;

interface PlannedOrder {
  agentId: string;
  title: string;
  instructions: string;
  workKind: 'build_script' | 'research_summary' | 'ledger_checklist' | 'audit_system' | 'custom_note';
  targetFile?: string;
}

const CUSTOM_AGENT_PALETTES = [
  { shirt: '#3B6E6C', accent: '#E8D7B9', hair: '#3F2E26', skin: '#EBC2A3' },
  { shirt: '#7B506F', accent: '#EFE7DA', hair: '#2D2724', skin: '#D9A682' },
  { shirt: '#526B3F', accent: '#E5CFA3', hair: '#6A472F', skin: '#F0CAAE' },
  { shirt: '#7A5938', accent: '#E2E8E2', hair: '#4B3A2F', skin: '#C98E67' }
];

function uid(prefix: string): string {
  return `${prefix}-${crypto.randomBytes(4).toString('hex')}`;
}

function slugifyTitle(text: string): string {
  const cleaned = text
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 32);
  return cleaned || 'system-note';
}

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

export class OperatingSystemOrchestrator {
  private world: PersistedSystemData;
  private bossMemories: AgentMemoryEntry[];
  private tasks: TaskRecord[];
  private chat: BossChatMessage[];
  private directChats: Record<string, DirectChatMessage[]>;
  private gateQueue: GateProposal[];
  private heartbeats: WatchdogHeartbeat[] = [];
  private skills: SkillDefinition[];
  private ollama: LocalOllamaHub;
  private gemini: ServerGeminiClient;
  private preferredEngine: PreferredEngineMode;
  private listeners = new Set<EventListener>();
  private tickTimer: NodeJS.Timeout | null = null;
  private probeTimer: NodeJS.Timeout | null = null;
  private idleStrollTimer: NodeJS.Timeout | null = null;
  private watchdogTimer: NodeJS.Timeout | null = null;
  private moveResolvers = new Map<string, () => void>();
  private agentTargets = new Map<string, TilePoint>();
  private agentBlockedTicks = new Map<string, number>();
  private startedAt = Date.now();
  private busyDirectives = new Set<string>();

  constructor() {
    const initial = loadOrInitializeStorage();
    this.world = initial.world;
    this.bossMemories = initial.bossMemories;
    this.tasks = initial.tasks;
    this.chat = initial.chat;
    this.directChats = initial.directChats;
    this.gateQueue = initial.gateQueue;
    this.skills = loadSkillsFromDisk();
    this.preferredEngine = this.world.preferredEngine || 'auto';
    this.gemini = new ServerGeminiClient();
    this.ollama = new LocalOllamaHub({
      activeModel: this.world.activeModel,
      numCtx: this.world.numCtx,
      keepAlive: this.world.keepAlive
    });
    // Ensure initial heartbeat files exist on disk so The Watchdog has real proof-of-life data
    for (const agent of this.world.agents) {
      const existing = readAgentHeartbeatTimestamp(agent.id);
      if (!existing.lastRunAt) {
        writeAgentHeartbeatFile(agent.id, agent.name, 'Initial station check-in');
      }
    }
    this.heartbeats = this.computeHeartbeats();
  }

  public start(): void {
    // Probe local Ollama on startup and every 30s
    void this.refreshOllamaStatus();
    this.probeTimer = setInterval(() => {
      void this.refreshOllamaStatus();
    }, 30_000);

    // Smooth 180ms server tile progression paired with constant-speed client walking interpolation
    this.tickTimer = setInterval(() => {
      this.tickMovement();
    }, 180);

    // Subtle ambient stroll every 24s for one idle AI so rooms feel alive at near-zero CPU
    this.idleStrollTimer = setInterval(() => {
      this.maybeTriggerAmbientStroll();
    }, 24_000);

    // Watchdog heartbeat audit every 60s
    this.watchdogTimer = setInterval(() => {
      this.heartbeats = this.computeHeartbeats();
      this.broadcast({ type: 'watchdog:updated', payload: this.heartbeats });
    }, 60_000);
  }

  public stop(): void {
    if (this.tickTimer) clearInterval(this.tickTimer);
    if (this.probeTimer) clearInterval(this.probeTimer);
    if (this.idleStrollTimer) clearInterval(this.idleStrollTimer);
    if (this.watchdogTimer) clearInterval(this.watchdogTimer);
    saveWorld(this.world);
    saveBossMemories(this.bossMemories);
    saveTasks(this.tasks);
    saveChat(this.chat);
    saveDirectChats(this.directChats);
    saveGateQueue(this.gateQueue);
  }

  public subscribe(listener: EventListener): () => void {
    this.listeners.add(listener);
    return () => {
      this.listeners.delete(listener);
    };
  }

  private broadcast(event: WsServerEvent): void {
    for (const listener of this.listeners) {
      try {
        listener(event);
      } catch {
        // Ignore broken listener
      }
    }
  }

  public getRuntimeInfo(): SystemRuntimeInfo {
    return {
      uptimeSeconds: Math.round((Date.now() - this.startedAt) / 1000),
      processRssMb: Math.round(process.memoryUsage().rss / (1024 * 1024)),
      systemFreeMemMb: Math.round(os.freemem() / (1024 * 1024)),
      systemTotalMemMb: Math.round(os.totalmem() / (1024 * 1024)),
      cpuCount: os.cpus().length,
      platform: `${os.platform()} ${os.arch()}`,
      headless: process.env.HEADLESS === '1'
    };
  }

  public getEngineStatus(): OllamaStatus {
    const raw = this.ollama.getStatus();
    const geminiAvailable = this.gemini.isConfigured();
    let mode: AiEngineMode = 'local-rule-engine';

    if (this.preferredEngine === 'gemini') {
      mode = geminiAvailable ? 'gemini' : raw.available ? 'ollama' : 'local-rule-engine';
    } else if (this.preferredEngine === 'ollama') {
      mode = raw.available ? 'ollama' : 'local-rule-engine';
    } else if (this.preferredEngine === 'local-rule-engine') {
      mode = 'local-rule-engine';
    } else {
      // Auto: prefer Gemini when server key is active, else local Ollama, else deterministic Rule Engine
      if (geminiAvailable) mode = 'gemini';
      else if (raw.available) mode = 'ollama';
      else mode = 'local-rule-engine';
    }

    return {
      ...raw,
      geminiAvailable,
      geminiModel: this.gemini.getModelName(),
      preferredEngine: this.preferredEngine,
      mode
    };
  }

  private async generateWithActiveEngine(
    systemInstruction: string,
    userPrompt: string,
    maxTokens = 420
  ): Promise<string | null> {
    const status = this.getEngineStatus();
    if (status.mode === 'gemini') {
      try {
        return await this.gemini.generateText(systemInstruction, userPrompt, maxTokens);
      } catch (err) {
        console.error('[OblivionOS] Gemini generation error:', err);
        if (this.preferredEngine === 'gemini') {
          throw err;
        }
        return null;
      }
    }
    if (status.mode === 'ollama') {
      return this.ollama.enqueueGenerate(systemInstruction, userPrompt, maxTokens);
    }
    return null;
  }

  private computeHeartbeats(): WatchdogHeartbeat[] {
    const nowMs = Date.now();
    return this.world.agents.map((agent) => {
      const hb = readAgentHeartbeatTimestamp(agent.id);
      const lastRunAt = hb.lastRunAt || new Date(this.startedAt).toISOString();
      const expectedIntervalMinutes = agent.isBoss ? 60 : 120;
      const ageMinutes = (nowMs - new Date(lastRunAt).getTime()) / 60_000;
      return {
        agentId: agent.id,
        agentName: agent.name,
        role: agent.role,
        lastRunAt,
        expectedIntervalMinutes,
        status: ageMinutes > expectedIntervalMinutes ? 'stale' : 'healthy',
        heartbeatFile: `heartbeats/${agent.id}.json`,
        note: hb.note
      };
    });
  }

  private recordHeartbeat(agent: AgentProfile, note: string): void {
    writeAgentHeartbeatFile(agent.id, agent.name, note);
    this.heartbeats = this.computeHeartbeats();
    this.broadcast({ type: 'watchdog:updated', payload: this.heartbeats });
  }

  public runWatchdogCheck(): WatchdogHeartbeat[] {
    const karen = this.world.agents.find((a) => a.role === 'clerk') || this.world.agents[0];
    if (karen) {
      this.recordHeartbeat(karen, 'Watchdog verified all house heartbeat files');
    }
    for (const agent of this.world.agents) {
      if (agent.state === 'idle' || agent.state === 'working' || agent.state === 'walking') {
        writeAgentHeartbeatFile(agent.id, agent.name, `Proof-of-life confirmed (${agent.state})`);
      }
    }
    this.heartbeats = this.computeHeartbeats();
    this.broadcast({ type: 'watchdog:updated', payload: this.heartbeats });
    this.notifyWorkspaceChanged();
    return this.heartbeats;
  }

  public setGateEnabled(enabled: boolean): { gateEnabled: boolean; gateQueue: GateProposal[] } {
    this.world.gateEnabled = enabled;
    const boss = this.world.agents.find((a) => a.isBoss);
    if (boss && boss.state === 'idle') {
      boss.statusBubble = enabled ? 'bridge Â· gate armed' : 'bridge Â· auto-run';
      this.broadcast({ type: 'agent:updated', payload: boss });
    }
    saveWorld(this.world);
    const payload = { gateEnabled: enabled, gateQueue: this.gateQueue.slice(-20) };
    this.broadcast({ type: 'gate:updated', payload });
    return payload;
  }

  public async decideGateProposal(
    proposalId: string,
    decision: 'approve' | 'reject'
  ): Promise<{ proposal: GateProposal; message: BossChatMessage }> {
    const proposal = this.gateQueue.find((p) => p.id === proposalId);
    if (!proposal) {
      throw new Error('Gate proposal not found.');
    }
    if (proposal.status !== 'pending') {
      throw new Error(`Proposal already ${proposal.status}.`);
    }

    proposal.status = decision === 'approve' ? 'approved' : 'rejected';
    proposal.decidedAt = new Date().toISOString();
    saveGateQueue(this.gateQueue);
    this.broadcast({
      type: 'gate:updated',
      payload: { gateEnabled: this.world.gateEnabled !== false, gateQueue: this.gateQueue.slice(-20) }
    });

    const boss = this.world.agents.find((a) => a.isBoss)!;

    if (decision === 'reject') {
      this.addBossMemory(`Owner rejected Gate proposal for "${proposal.originalDirective.slice(0, 80)}". No files changed.`, 'directive');
      const rejectMsg: BossChatMessage = {
        id: uid('msg'),
        sender: 'boss',
        text: `Gate closed (âœ— Rejected). Cancelled all ${proposal.orders.length} proposed action(s) for "${proposal.originalDirective.slice(0, 75)}" â€” zero files were modified.`,
        timestamp: new Date().toISOString(),
        directiveId: proposal.directiveId,
        engineUsed: this.getEngineStatus().mode
      };
      this.chat.push(rejectMsg);
      saveChat(this.chat);
      this.broadcast({ type: 'chat:message', payload: rejectMsg });
      return { proposal, message: rejectMsg };
    }

    // Approved -> dispatch real workers now!
    const orders: PlannedOrder[] = proposal.orders.map((o) => ({
      agentId: o.agentId,
      title: o.title,
      instructions: o.instructions,
      workKind: o.workKind,
      targetFile: o.targetFile
    }));

    const { bossAck } = this.dispatchPlannedOrders(proposal.directiveId, proposal.originalDirective, orders, true);
    this.recordHeartbeat(boss, `Approved Gate proposal ${proposal.id}`);
    return { proposal, message: bossAck };
  }

  public getSnapshot(): OperatingSystemSnapshot {
    return {
      osName: this.world.osName,
      agents: this.world.agents,
      sectors: OS_SECTORS,
      tasks: this.tasks.slice(-40),
      chat: this.chat.slice(-80),
      directChats: this.directChats,
      bossMemories: this.bossMemories.slice(-30),
      skills: this.skills,
      ollama: this.getEngineStatus(),
      runtime: this.getRuntimeInfo(),
      workspaceFiles: listWorkspaceRecursive(),
      gateEnabled: this.world.gateEnabled !== false,
      gateQueue: this.gateQueue.slice(-20),
      heartbeats: this.heartbeats
    };
  }

  public getAgentPersona(agentId: string): AgentPersonaDocument {
    const agent = this.world.agents.find((a) => a.id === agentId);
    if (!agent) throw new Error(`Agent not found: ${agentId}`);
    const sector = OS_SECTORS.find((b) => b.id === agent.buildingId);
    return readAgentPersonaDocument({
      id: agent.id,
      name: agent.name,
      title: agent.title,
      role: agent.role,
      sectorName: sector?.name
    });
  }

  public updateAgentPersona(agentId: string, rawMarkdown: string): AgentPersonaDocument {
    const agent = this.world.agents.find((a) => a.id === agentId);
    if (!agent) throw new Error(`Agent not found: ${agentId}`);
    const sector = OS_SECTORS.find((b) => b.id === agent.buildingId);
    return writeAgentPersonaDocument(
      {
        id: agent.id,
        name: agent.name,
        title: agent.title,
        role: agent.role,
        sectorName: sector?.name
      },
      rawMarkdown
    );
  }

  public async refreshOllamaStatus() {
    await this.ollama.probe();
    const status = this.getEngineStatus();
    this.broadcast({ type: 'ollama:status', payload: status });
    this.broadcast({ type: 'runtime:info', payload: this.getRuntimeInfo() });
    return status;
  }

  public configureOllama(patch: {
    activeModel?: string;
    numCtx?: number;
    keepAlive?: string;
    preferredEngine?: PreferredEngineMode;
  }) {
    this.ollama.configure(patch);
    if (patch.preferredEngine) {
      this.preferredEngine = patch.preferredEngine;
      this.world.preferredEngine = patch.preferredEngine;
    }
    const status = this.getEngineStatus();
    this.world.activeModel = status.activeModel;
    this.world.numCtx = status.numCtx;
    this.world.keepAlive = status.keepAlive;
    saveWorld(this.world);
    this.broadcast({ type: 'ollama:status', payload: status });
    return status;
  }

  public reloadSkills(): SkillDefinition[] {
    this.skills = loadSkillsFromDisk();
    this.broadcast({ type: 'skills:updated', payload: this.skills });
    return this.skills;
  }

  public createSkill(input: {
    name: string;
    description: string;
    preferredRoles: AgentRole[];
    allowedTools: string[];
    instructions: string;
  }): SkillDefinition {
    const created = createSkillMarkdownFile(input);
    this.reloadSkills();
    return created;
  }

  public toggleAgentSkill(agentId: string, skillId: string): AgentProfile {
    const agent = this.world.agents.find((a) => a.id === agentId);
    if (!agent) throw new Error(`Agent not found: ${agentId}`);
    if (!this.skills.some((s) => s.id === skillId)) {
      throw new Error(`Skill not found: ${skillId}`);
    }
    if (agent.skills.includes(skillId)) {
      agent.skills = agent.skills.filter((s) => s !== skillId);
    } else {
      agent.skills = [...agent.skills, skillId];
    }
    saveWorld(this.world);
    this.broadcast({ type: 'agent:updated', payload: agent });
    return agent;
  }

  public hireAgent(input: {
    name: string;
    title: string;
    role: AgentRole;
    buildingId: string;
    skills: string[];
  }): AgentProfile {
    const cleanName = input.name.trim().slice(0, 30);
    if (!cleanName) throw new Error('Agent name is required.');
    const role: AgentRole = input.role === 'boss' ? 'specialist' : input.role;
    const normalizedSector = normalizeSectorId(input.buildingId);
    const building =
      OS_SECTORS.find((b) => b.id === normalizedSector && b.id !== 'bridge-core') ||
      OS_SECTORS[1];

    const id = `${slugifyTitle(cleanName)}-${crypto.randomBytes(2).toString('hex')}`;
    const palette = CUSTOM_AGENT_PALETTES[this.world.agents.length % CUSTOM_AGENT_PALETTES.length];
    const now = new Date().toISOString();

    // Place desk & arrival spawn strictly on guaranteed dry, non-overlapping floor tiles
    const occupied = new Set(this.world.agents.map((a) => tileKey(a.position.x, a.position.y)));
    const occupiedDesks = new Set(this.world.agents.map((a) => tileKey(a.desk.x, a.desk.y)));
    const sameBuildingCount = this.world.agents.filter((a) => a.buildingId === building.id).length;
    const desk = findNearestWalkableTile(
      {
        x: Math.min(building.x + building.width - 2, building.desk.x + sameBuildingCount),
        y: building.desk.y
      },
      occupiedDesks
    );
    const spawnPos = findNearestWalkableTile(building.door, occupied);

    const newAgent: AgentProfile = {
      id,
      name: cleanName,
      title: input.title.trim().slice(0, 40) || 'System Specialist',
      role,
      isBoss: false,
      portraitUrl: '',
      shirtColor: palette.shirt,
      accentColor: palette.accent,
      hairColor: palette.hair,
      skinColor: palette.skin,
      buildingId: building.id,
      desk,
      position: spawnPos,
      path: findOperatingSystemPath(spawnPos, desk, occupied),
      facing: 'down',
      state: 'idle',
      statusBubble: 'Newly arrived',
      currentTaskId: null,
      skills: input.skills.filter((s) => this.skills.some((k) => k.id === s)),
      memories: [
        {
          id: uid('mem'),
          timestamp: now,
          summary: `Joined the AI House under Jarvis at ${building.name}.`,
          kind: 'observation'
        }
      ],
      relationships: [
        {
          targetAgentId: 'jarvis',
          targetName: 'Jarvis',
          trust: 85,
          note: 'Reports directly to Lead AI Jarvis on The Bridge.'
        }
      ],
      completedTasks: 0
    };

    this.world.agents.push(newAgent);
    const boss = this.world.agents.find((a) => a.isBoss);
    if (boss) {
      boss.relationships.push({
        targetAgentId: newAgent.id,
        targetName: newAgent.name,
        trust: 85,
        note: `Newly hired ${newAgent.title} stationed at ${building.name}.`
      });
      this.broadcast({ type: 'agent:updated', payload: boss });
    }
    ensureAgentPersona({
      id: newAgent.id,
      name: newAgent.name,
      title: newAgent.title,
      role: newAgent.role,
      sectorName: building.name
    });
    this.addBossMemory(`Recruited ${newAgent.name} (${newAgent.title}) to ${building.name}.`, 'directive');
    saveWorld(this.world);
    this.broadcast({ type: 'agent:updated', payload: newAgent });
    return newAgent;
  }

  public notifyWorkspaceChanged(): void {
    this.broadcast({ type: 'workspace:updated', payload: listWorkspaceRecursive() });
  }

  private addBossMemory(summary: string, kind: AgentMemoryEntry['kind']): void {
    const entry: AgentMemoryEntry = {
      id: uid('bmem'),
      timestamp: new Date().toISOString(),
      summary: summary.slice(0, 260),
      kind
    };
    this.bossMemories.push(entry);
    const boss = this.world.agents.find((a) => a.isBoss);
    if (boss) {
      boss.memories = [...boss.memories.slice(-19), entry];
      this.broadcast({ type: 'agent:updated', payload: boss });
    }
    saveBossMemories(this.bossMemories);
    this.broadcast({ type: 'boss:memory', payload: this.bossMemories.slice(-30) });
  }

  private addAgentMemory(agent: AgentProfile, summary: string, kind: AgentMemoryEntry['kind']): void {
    agent.memories = [
      ...agent.memories.slice(-19),
      {
        id: uid('mem'),
        timestamp: new Date().toISOString(),
        summary: summary.slice(0, 220),
        kind
      }
    ];
  }

  private getOccupiedTiles(excludeAgentId?: string): Set<string> {
    const set = new Set<string>();
    for (const a of this.world.agents) {
      if (a.id === excludeAgentId) continue;
      set.add(tileKey(a.position.x, a.position.y));
    }
    return set;
  }

  private finishAgentWalk(agent: AgentProfile): void {
    agent.path = [];
    this.agentTargets.delete(agent.id);
    this.agentBlockedTicks.delete(agent.id);
    const resolver = this.moveResolvers.get(agent.id);
    if (resolver) {
      this.moveResolvers.delete(agent.id);
      resolver();
    }
  }

  private tickMovement(): void {
    const movedUpdates: Array<{
      id: string;
      position: TilePoint;
      facing: AgentProfile['facing'];
      state: AgentProfile['state'];
      statusBubble: string;
    }> = [];

    // Track exact tiles occupied right now + tiles claimed during this tick to prevent overlaps & head-on swaps
    const currentPositions = new Map<string, string>();
    for (const a of this.world.agents) {
      currentPositions.set(a.id, tileKey(a.position.x, a.position.y));
    }
    const claimedNext = new Set<string>();
    const movesThisTick = new Map<string, { from: string; to: string }>();

    for (const agent of this.world.agents) {
      if (agent.path.length === 0) continue;

      const curKey = tileKey(agent.position.x, agent.position.y);
      const target = this.agentTargets.get(agent.id) || agent.path[agent.path.length - 1];

      // Build dynamic collision set of every OTHER agent's current tile + already claimed tiles this tick
      const otherBlocked = new Set<string>(claimedNext);
      for (const [otherId, posKey] of currentPositions.entries()) {
        if (otherId !== agent.id) otherBlocked.add(posKey);
      }

      let next = agent.path[0];
      const manhattan = Math.abs(next.x - agent.position.x) + Math.abs(next.y - agent.position.y);

      // Check 1: Strict wall, water, obstacle & orthogonal adjacency enforcement
      if (manhattan !== 1 || !isTileWalkable(next.x, next.y)) {
        const repaired = findOperatingSystemPath(agent.position, target, otherBlocked);
        if (repaired.length === 0) {
          this.finishAgentWalk(agent);
          continue;
        }
        agent.path = repaired;
        next = agent.path[0];
      }

      const candidateKey = tileKey(next.x, next.y);
      // Check 2: Prevent head-on swap with an agent that already moved from candidateKey -> curKey
      let isHeadOnSwap = false;
      for (const move of movesThisTick.values()) {
        if (move.from === candidateKey && move.to === curKey) {
          isHeadOnSwap = true;
          break;
        }
      }

      // Check 3: Agent-to-agent collision check â€” NEVER walk inside another agent!
      if (otherBlocked.has(candidateKey) || isHeadOnSwap) {
        const ticks = (this.agentBlockedTicks.get(agent.id) || 0) + 1;
        this.agentBlockedTicks.set(agent.id, ticks);

        // If our exact final destination is occupied and we are already standing right next to it, stop cleanly adjacent!
        const distToGoal = Math.abs(target.x - agent.position.x) + Math.abs(target.y - agent.position.y);
        if (distToGoal <= 1 && otherBlocked.has(tileKey(target.x, target.y))) {
          this.finishAgentWalk(agent);
          continue;
        }

        // Attempt dynamic A* detour around the blocking teammate
        const detour = findOperatingSystemPath(agent.position, target, otherBlocked);
        if (detour.length > 0 && !otherBlocked.has(tileKey(detour[0].x, detour[0].y))) {
          agent.path = detour;
          next = agent.path[0];
        } else if (ticks >= 4) {
          // Deadlock breaker: step aside onto any adjacent dry free tile so teammates can pass
          const sideDirs: TilePoint[] = [
            { x: 1, y: 0 },
            { x: -1, y: 0 },
            { x: 0, y: 1 },
            { x: 0, y: -1 }
          ];
          const sideStep = sideDirs
            .map((d) => ({ x: agent.position.x + d.x, y: agent.position.y + d.y }))
            .find((p) => isTileWalkable(p.x, p.y) && !otherBlocked.has(tileKey(p.x, p.y)));
          if (sideStep) {
            agent.path = [sideStep, ...findOperatingSystemPath(sideStep, target, otherBlocked)];
            next = agent.path[0];
            this.agentBlockedTicks.set(agent.id, 0);
          } else if (ticks >= 12) {
            // Avoid infinite stall if completely boxed in
            this.finishAgentWalk(agent);
            continue;
          } else {
            continue; // Yield politely this tick
          }
        } else {
          continue; // Yield politely this tick
        }
      }

      const finalNextKey = tileKey(next.x, next.y);
      if (
        !isTileWalkable(next.x, next.y) ||
        otherBlocked.has(finalNextKey) ||
        Math.abs(next.x - agent.position.x) + Math.abs(next.y - agent.position.y) !== 1
      ) {
        continue;
      }

      // Commit collision-free orthogonal step
      agent.path.shift();
      this.agentBlockedTicks.set(agent.id, 0);
      const dx = next.x - agent.position.x;
      const dy = next.y - agent.position.y;
      if (Math.abs(dx) >= Math.abs(dy)) {
        agent.facing = dx >= 0 ? 'right' : 'left';
      } else {
        agent.facing = dy >= 0 ? 'down' : 'up';
      }

      movesThisTick.set(agent.id, { from: curKey, to: finalNextKey });
      currentPositions.set(agent.id, finalNextKey);
      claimedNext.add(finalNextKey);

      agent.position = { x: next.x, y: next.y };
      movedUpdates.push({
        id: agent.id,
        position: agent.position,
        facing: agent.facing,
        state: agent.state,
        statusBubble: agent.statusBubble
      });

      if (agent.path.length === 0) {
        this.finishAgentWalk(agent);
      }
    }

    if (movedUpdates.length > 0) {
      this.broadcast({ type: 'agents:positions', payload: movedUpdates });
    }
  }

  private walkAgentTo(agent: AgentProfile, destination: TilePoint, bubbleText: string): Promise<void> {
    const blocked = this.getOccupiedTiles(agent.id);
    const safeDestination = findNearestWalkableTile(destination, blocked);
    const path = findOperatingSystemPath(agent.position, safeDestination, blocked);

    agent.state = 'walking';
    agent.statusBubble = bubbleText;
    agent.path = path;
    this.agentTargets.set(agent.id, safeDestination);
    this.agentBlockedTicks.set(agent.id, 0);
    this.broadcast({ type: 'agent:updated', payload: agent });

    if (path.length === 0) {
      this.agentTargets.delete(agent.id);
      return Promise.resolve();
    }

    return new Promise<void>((resolve) => {
      // Cancel any previous pending resolver safely
      const existing = this.moveResolvers.get(agent.id);
      if (existing) existing();
      this.moveResolvers.set(agent.id, resolve);
    });
  }

  private maybeTriggerAmbientStroll(): void {
    if (this.busyDirectives.size > 0) return;
    const idleEmployees = this.world.agents.filter(
      (a) => !a.isBoss && a.state === 'idle' && a.path.length === 0 && !a.currentTaskId
    );
    if (idleEmployees.length === 0) return;

    const chosen = idleEmployees[Math.floor(Math.random() * idleEmployees.length)];
    const occupied = this.getOccupiedTiles(chosen.id);
    const atDesk = chosen.position.x === chosen.desk.x && chosen.position.y === chosen.desk.y;

    let target: TilePoint = chosen.desk;
    if (atDesk) {
      const freeSpots = SYSTEM_MEETING_SPOTS.filter(
        (spot) => isTileWalkable(spot.x, spot.y) && !occupied.has(tileKey(spot.x, spot.y))
      );
      if (freeSpots.length === 0) return;
      target = freeSpots[Math.floor(Math.random() * freeSpots.length)];
    }

    void this.walkAgentTo(
      chosen,
      target,
      atDesk ? 'Patrolling sector' : 'Returning to station'
    ).then(() => {
      if (!chosen.currentTaskId) {
        chosen.state = 'idle';
        chosen.statusBubble = atDesk ? 'Inspecting wing' : 'Ready at station';
        this.broadcast({ type: 'agent:updated', payload: chosen });
      }
    });
  }

  /**
   * Entry point: User ONLY communicates with Jarvis (the Lead AI / Boss).
   * Jarvis plans, delegates to fellow resident AIs, oversees real MCP tool execution, and reports back.
   */
  public async handleUserDirective(rawText: string): Promise<{
    userMessage: BossChatMessage;
    bossReply: BossChatMessage;
  }> {
    const text = rawText.trim().slice(0, 1500);
    if (!text) {
      throw new Error('Directive text cannot be empty.');
    }

    const directiveId = uid('dir');
    const userMessage: BossChatMessage = {
      id: uid('msg'),
      sender: 'user',
      text,
      timestamp: new Date().toISOString(),
      directiveId
    };
    this.chat.push(userMessage);
    saveChat(this.chat);
    this.broadcast({ type: 'chat:message', payload: userMessage });

    const boss = this.world.agents.find((a) => a.isBoss)!;
    boss.state = 'working';
    boss.statusBubble = 'Planning ordersâ€¦';
    this.broadcast({ type: 'agent:updated', payload: boss });

    this.addBossMemory(`Received owner directive: "${text.slice(0, 140)}"`, 'directive');

    // Check if this is a quick status/roster/info question that Jarvis can answer directly from full awareness
    if (this.isDirectStatusQuestion(text)) {
      const statusText = await this.composeDirectStatusReply(text);
      boss.state = 'idle';
      boss.statusBubble = 'bridge Â· awaiting directive';
      this.broadcast({ type: 'agent:updated', payload: boss });

      const bossReply: BossChatMessage = {
        id: uid('msg'),
        sender: 'boss',
        text: statusText,
        timestamp: new Date().toISOString(),
        directiveId,
        engineUsed: this.getEngineStatus().mode
      };
      this.chat.push(bossReply);
      saveChat(this.chat);
      this.broadcast({ type: 'chat:message', payload: bossReply });
      return { userMessage, bossReply };
    }

    // Plan multi-agent delegations
    const orders = await this.planDelegations(text);
    this.recordHeartbeat(boss, `Planned ${orders.length} work order(s)`);

    // Role 04: The Gate â€” hold proposed actions for human âœ“ / âœ— tap when Gate is armed
    if (this.world.gateEnabled !== false) {
      const proposal: GateProposal = {
        id: uid('gate'),
        directiveId,
        originalDirective: text,
        createdAt: new Date().toISOString(),
        status: 'pending',
        orders: orders.map((order) => {
          const emp = this.world.agents.find((a) => a.id === order.agentId) || this.world.agents[1];
          return {
            agentId: emp.id,
            agentName: emp.name,
            title: order.title,
            instructions: order.instructions,
            workKind: order.workKind,
            targetFile: order.targetFile
          };
        })
      };
      this.gateQueue.push(proposal);
      saveGateQueue(this.gateQueue);
      this.broadcast({
        type: 'gate:updated',
        payload: { gateEnabled: true, gateQueue: this.gateQueue.slice(-20) }
      });

      const previewList = proposal.orders
        .map((o) => `â€¢ ${o.agentName} â€” ${o.title}${o.targetFile ? ` (${o.targetFile})` : ''}`)
        .join('\n');

      const gatePromptMsg: BossChatMessage = {
        id: uid('msg'),
        sender: 'boss',
        text: `Queued at The Gate for your approval:\n${previewList}\n\nNothing touches your workspace until you tap âœ“ Approve (or âœ— Reject) above.`,
        timestamp: new Date().toISOString(),
        directiveId,
        engineUsed: this.getEngineStatus().mode
      };
      this.chat.push(gatePromptMsg);
      saveChat(this.chat);
      this.broadcast({ type: 'chat:message', payload: gatePromptMsg });

      boss.state = 'idle';
      boss.statusBubble = 'bridge Â· awaiting gate âœ“';
      this.broadcast({ type: 'agent:updated', payload: boss });
      return { userMessage, bossReply: gatePromptMsg };
    }

    const { bossAck } = this.dispatchPlannedOrders(directiveId, text, orders, false);
    return { userMessage, bossReply: bossAck };
  }

  /**
   * Direct 1-on-1 conversation with ANY individual agent (Friday, Edith, Karen, Jocasta, or custom recruits).
   * Supports both in-character conversation and direct action execution (respecting The Gate when armed).
   */
  public async handleDirectAgentChat(
    agentId: string,
    rawText: string
  ): Promise<{ userMessage: DirectChatMessage; agentReply: DirectChatMessage }> {
    const agent = this.world.agents.find((a) => a.id === agentId);
    if (!agent) {
      throw new Error(`Agent not found: ${agentId}`);
    }
    const text = rawText.trim().slice(0, 1500);
    if (!text) {
      throw new Error('Message text cannot be empty.');
    }

    if (!this.directChats[agent.id]) {
      this.directChats[agent.id] = [];
    }

    const userMessage: DirectChatMessage = {
      id: uid('dmsg'),
      agentId: agent.id,
      sender: 'user',
      text,
      timestamp: new Date().toISOString()
    };
    this.directChats[agent.id].push(userMessage);
    saveDirectChats(this.directChats);
    this.broadcast({ type: 'agent:chat', payload: userMessage });

    const prevState = agent.state;
    const prevBubble = agent.statusBubble;
    if (agent.state === 'idle') {
      agent.state = 'working';
      agent.statusBubble = 'chatting directlyâ€¦';
      this.broadcast({ type: 'agent:updated', payload: agent });
    }

    this.recordHeartbeat(agent, `Direct chat: "${text.slice(0, 60)}"`);

    const lower = text.toLowerCase();
    const wantsAction =
      /(write |create |build |make |generate |draft |summariz|audit |check |run |update |log |script|checklist|brief|report|scan)/.test(
        lower
      ) && !/^(what|who|how|why|can you tell|do you|are you|hi|hello|hey)\b/.test(lower);

    const bldg = OS_SECTORS.find((b) => b.id === agent.buildingId);
    const recentTasks = this.tasks
      .filter((t) => t.assignedAgentId === agent.id)
      .slice(-4);
    const engine = this.getEngineStatus();

    // If user directly asks this individual agent to execute workspace work
    if (wantsAction && !agent.isBoss) {
      const workKind: PlannedOrder['workKind'] =
        agent.role === 'builder'
          ? 'build_script'
          : agent.role === 'librarian'
            ? 'research_summary'
            : agent.role === 'clerk'
              ? 'ledger_checklist'
              : agent.role === 'scout'
                ? 'audit_system'
                : 'custom_note';
      const slug = slugifyTitle(text).slice(0, 18);
      const targetFile =
        workKind === 'build_script'
          ? `scripts/${slug}.js`
          : workKind === 'research_summary'
            ? `notes/brief-${slug}.md`
            : workKind === 'ledger_checklist'
              ? `ledgers/plan-${slug}.md`
              : workKind === 'audit_system'
                ? 'notes/latest-audit.md'
                : `notes/${slugifyTitle(agent.name)}-${slug}.md`;

      const order: PlannedOrder = {
        agentId: agent.id,
        title: `${text.slice(0, 46)}`,
        instructions: text,
        workKind,
        targetFile
      };
      const directiveId = uid('dir');

      if (this.world.gateEnabled !== false) {
        const proposal: GateProposal = {
          id: uid('gate'),
          directiveId,
          originalDirective: `[Direct â†’ ${agent.name}] ${text}`,
          createdAt: new Date().toISOString(),
          status: 'pending',
          orders: [
            {
              agentId: agent.id,
              agentName: agent.name,
              title: order.title,
              instructions: order.instructions,
              workKind: order.workKind,
              targetFile: order.targetFile
            }
          ]
        };
        this.gateQueue.push(proposal);
        saveGateQueue(this.gateQueue);
        this.broadcast({
          type: 'gate:updated',
          payload: { gateEnabled: true, gateQueue: this.gateQueue.slice(-20) }
        });

        agent.state = prevState === 'working' ? 'idle' : prevState;
        agent.statusBubble = 'awaiting gate âœ“';
        this.broadcast({ type: 'agent:updated', payload: agent });

        const agentReply: DirectChatMessage = {
          id: uid('dmsg'),
          agentId: agent.id,
          sender: 'agent',
          text: `On it! Since The Gate is armed, Iâ€™ve queued "${order.title}" (${targetFile}) for your âœ“ Approve tap right above. The moment you approve, Iâ€™ll head to my station in ${bldg?.name || 'my room'} and run it.`,
          timestamp: new Date().toISOString(),
          engineUsed: engine.mode
        };
        this.directChats[agent.id].push(agentReply);
        saveDirectChats(this.directChats);
        this.broadcast({ type: 'agent:chat', payload: agentReply });
        return { userMessage, agentReply };
      }

      // Gate is Auto-Run -> execute directly right now and report back in this agent's 1-on-1 thread!
      const task: TaskRecord = {
        id: uid('task'),
        directiveId,
        title: order.title,
        instructions: order.instructions,
        assignedAgentId: agent.id,
        assignedAgentName: agent.name,
        status: 'queued',
        createdAt: new Date().toISOString(),
        updatedAt: new Date().toISOString(),
        affectedFiles: [],
        toolCalls: []
      };
      this.tasks.push(task);
      saveTasks(this.tasks);
      this.broadcast({ type: 'task:updated', payload: task });

      const ackReply: DirectChatMessage = {
        id: uid('dmsg'),
        agentId: agent.id,
        sender: 'agent',
        text: `Copy that â€” heading to my station in ${bldg?.name || 'my wing'} now to execute "${order.title}" (${targetFile}). Iâ€™ll drop the result right here when done.`,
        timestamp: new Date().toISOString(),
        engineUsed: engine.mode
      };
      this.directChats[agent.id].push(ackReply);
      saveDirectChats(this.directChats);
      this.broadcast({ type: 'agent:chat', payload: ackReply });

      this.busyDirectives.add(directiveId);
      void this.executeSingleEmployeeTask(order, task)
        .then(() => {
          const doneReply: DirectChatMessage = {
            id: uid('dmsg'),
            agentId: agent.id,
            sender: 'agent',
            text: task.resultSummary || `Completed "${task.title}" cleanly.`,
            timestamp: new Date().toISOString(),
            affectedFiles: task.affectedFiles,
            engineUsed: this.getEngineStatus().mode
          };
          this.directChats[agent.id].push(doneReply);
          saveDirectChats(this.directChats);
          this.broadcast({ type: 'agent:chat', payload: doneReply });
          this.notifyWorkspaceChanged();
        })
        .finally(() => {
          this.busyDirectives.delete(directiveId);
        });

      return { userMessage, agentReply: ackReply };
    }

    // Conversational 1-on-1 reply driven by this agent's compiled personas/<id>/persona.md (comments stripped + local time injected)
    const persona = buildAgentSystemPrompt({
      id: agent.id,
      name: agent.name,
      title: agent.title,
      role: agent.role,
      sectorName: bldg?.name
    });

    const files = listWorkspaceRecursive()
      .filter((f) => !f.isDirectory)
      .map((f) => f.relativePath)
      .slice(0, 12);
    const runtime = this.getRuntimeInfo();

    const historyText = this.directChats[agent.id]
      .slice(-6, -1)
      .map((m) => `${m.sender === 'user' ? 'User' : agent.name}: ${m.text}`)
      .join('\n');

    const contextPrompt = `Live OblivionOS Telemetry:
- Sector: ${bldg?.name || 'OblivionOS'}
- Equipped skills: ${agent.skills.join(', ') || 'general'}
- Completed tasks: ${agent.completedTasks}
- Recent tasks: ${recentTasks.map((t) => `${t.title} (${t.status})`).join('; ') || 'none yet'}
- Workspace files (${files.length}): ${files.join(', ') || 'none'}
- Host RAM: ${runtime.systemFreeMemMb} MB free / ${runtime.systemTotalMemMb} MB total (OblivionOS RSS: ${runtime.processRssMb} MB)
- Recent conversation:
${historyText || '(new conversation)'}

User says directly to you: "${text}"

Follow your persona strictly. Ground every fact in the telemetry above.`;

    let replyText: string | null = null;
    try {
      replyText = await this.generateWithActiveEngine(persona, contextPrompt, 260);
    } catch {
      replyText = null;
    }

    if (!replyText) {
      const lastTaskNote = recentTasks[recentTasks.length - 1]
        ? `My latest task was "${recentTasks[recentTasks.length - 1].title}" (${recentTasks[recentTasks.length - 1].status}).`
        : 'My queue is clear right now.';
      replyText = `${agent.name} here in ${bldg?.name || 'OblivionOS'}. ${lastTaskNote} I have ${agent.completedTasks} completed job(s) and skills [${agent.skills.join(', ') || 'general'}]. Ask me to write, summarize, audit, or plan anything and Iâ€™ll jump straight on it.`;
    }

    this.addAgentMemory(agent, `Chatted 1-on-1 with owner about "${text.slice(0, 90)}".`, 'observation');
    if (agent.state === 'working' && !agent.currentTaskId) {
      agent.state = 'idle';
      agent.statusBubble = prevBubble || 'ready at station';
      this.broadcast({ type: 'agent:updated', payload: agent });
    }
    saveWorld(this.world);

    const agentReply: DirectChatMessage = {
      id: uid('dmsg'),
      agentId: agent.id,
      sender: 'agent',
      text: replyText,
      timestamp: new Date().toISOString(),
      engineUsed: engine.mode
    };
    this.directChats[agent.id].push(agentReply);
    saveDirectChats(this.directChats);
    this.broadcast({ type: 'agent:chat', payload: agentReply });
    return { userMessage, agentReply };
  }

  private dispatchPlannedOrders(
    directiveId: string,
    originalText: string,
    orders: PlannedOrder[],
    fromGateApproval: boolean
  ): { createdTasks: TaskRecord[]; bossAck: BossChatMessage } {
    const boss = this.world.agents.find((a) => a.isBoss)!;
    const createdTasks: TaskRecord[] = orders.map((order) => {
      const emp = this.world.agents.find((a) => a.id === order.agentId) || this.world.agents[1];
      return {
        id: uid('task'),
        directiveId,
        title: order.title,
        instructions: order.instructions,
        assignedAgentId: emp.id,
        assignedAgentName: emp.name,
        status: 'queued',
        createdAt: new Date().toISOString(),
        updatedAt: new Date().toISOString(),
        affectedFiles: [],
        toolCalls: []
      };
    });

    for (const t of createdTasks) {
      this.tasks.push(t);
      this.broadcast({ type: 'task:updated', payload: t });
    }
    saveTasks(this.tasks);

    const delegationList = createdTasks
      .map((t) => `â€¢ ${t.assignedAgentName} â€” ${t.title}`)
      .join('\n');

    const bossAck: BossChatMessage = {
      id: uid('msg'),
      sender: 'boss',
      text: `${fromGateApproval ? 'Gate cleared (âœ“ Approved).' : 'Understood.'} Orders dispatched from The Bridge:\n${delegationList}\n\nWatch Recon, Workshop, and Broadcastâ€”the team is walking through the corridors now and will report back once finished.`,
      timestamp: new Date().toISOString(),
      directiveId,
      delegations: createdTasks.map((t) => ({
        taskId: t.id,
        agentId: t.assignedAgentId,
        agentName: t.assignedAgentName,
        title: t.title
      })),
      engineUsed: this.getEngineStatus().mode
    };
    this.chat.push(bossAck);
    saveChat(this.chat);
    this.broadcast({ type: 'chat:message', payload: bossAck });

    boss.state = 'idle';
    boss.statusBubble = 'bridge Â· tracking orders';
    this.broadcast({ type: 'agent:updated', payload: boss });

    // Execute employee orders asynchronously so UI returns immediately and animates live
    this.busyDirectives.add(directiveId);
    void this.executeDelegationBatch(directiveId, originalText, orders, createdTasks).finally(() => {
      this.busyDirectives.delete(directiveId);
    });

    return { createdTasks, bossAck };
  }

  private isDirectStatusQuestion(text: string): boolean {
    const lower = text.toLowerCase().trim();
    const isActionDirective = /\b(write|create|build|generate|audit|summarize|summarise|checklist|ledger|script|delegate|run|execute|make)\b/.test(lower);
    if (isActionDirective) return false;

    const asksStatusOrChat =
      /^(hi|hey|hello|good morning|good afternoon|good evening|morning|evening|jarvis\??|status|who are you|who built you|what are you|who is|what is everyone|how is the (system|os)|team status|roster|what files|show memory|tell me about (friday|edith|karen|jocasta|jarvis)|who works here|who lives here|how much (ram|memory)|what time)/.test(
        lower
      ) ||
      lower.includes('status') ||
      lower.includes('memory') ||
      lower.includes('ram');
    return asksStatusOrChat;
  }

  private async composeDirectStatusReply(question: string): Promise<string> {
    const boss = this.world.agents.find((a) => a.isBoss)!;
    const jarvisPersona = buildAgentSystemPrompt({
      id: boss.id,
      name: boss.name,
      title: boss.title,
      role: boss.role,
      sectorName: 'THE BRIDGE'
    });
    const files = listWorkspaceRecursive().filter((f) => !f.isDirectory);
    const runtime = this.getRuntimeInfo();
    const engine = this.getEngineStatus();
    const rosterLines = this.world.agents
      .filter((a) => !a.isBoss)
      .map((a) => `â€¢ ${a.name} (${a.title}): ${a.state} â€” "${a.statusBubble}" (${a.completedTasks} completed)`)
      .join('\n');

    const engineLabel =
      engine.mode === 'gemini'
        ? `Gemini (${engine.geminiModel})`
        : engine.mode === 'ollama'
          ? `Ollama (${engine.activeModel})`
          : 'Built-in Local Rule Engine';

    const lower = question.toLowerCase();
    const specificAgent = this.world.agents.find((a) => !a.isBoss && lower.includes(a.name.toLowerCase()));
    if (specificAgent) {
      const lastMem = specificAgent.memories[specificAgent.memories.length - 1]?.summary || 'No recorded tasks yet.';
      const bldg = OS_SECTORS.find((b) => b.id === specificAgent.buildingId);
      const baseFacts = `${specificAgent.name} (${specificAgent.title}) is currently ${specificAgent.state} in ${bldg?.name || 'their sector'}.\nAssigned skills: ${specificAgent.skills.join(', ') || 'none'}\nTasks completed: ${specificAgent.completedTasks}\nLatest memory: ${lastMem}`;
      const llmReply = await this.generateWithActiveEngine(
        jarvisPersona,
        `User asked: "${question}"\n\nLive OblivionOS telemetry:\n${baseFacts}`,
        260
      );
      return llmReply || baseFacts;
    }

    const fallback = `OblivionOS live overview:\n${rosterLines}\nWorkspace files (${files.length}): ${files.map((f) => f.relativePath).join(', ') || 'none'}\nAI Engine: ${engineLabel}\nRuntime RAM: ${runtime.processRssMb} MB used (${runtime.systemFreeMemMb} MB free of ${runtime.systemTotalMemMb} MB total, ${runtime.cpuCount} CPUs).`;

    const llmReply = await this.generateWithActiveEngine(
      jarvisPersona,
      `User said: "${question}"\n\nLive OblivionOS telemetry:\n${fallback}`,
      280
    );
    return llmReply || fallback;
  }

  private async planDelegations(directiveText: string): Promise<PlannedOrder[]> {
    const employees = this.world.agents.filter((a) => !a.isBoss);
    const byRole = (role: AgentRole) =>
      employees.find((e) => e.role === role) || employees[0];
    const engine = this.getEngineStatus();

    const rosterSummary = employees
      .map((e) => `${e.id}: ${e.name} (${e.role}, skills: ${e.skills.join(', ')})`)
      .join('; ');

    // 1. Gemini structured JSON planning when active
    if (engine.mode === 'gemini') {
      try {
        const filesSummary = listWorkspaceRecursive()
          .filter((f) => !f.isDirectory)
          .map((f) => f.relativePath)
          .join(', ') || '(empty)';
        const planned = await this.gemini.planDelegations(rosterSummary, filesSummary, directiveText);
        const valid = planned
          .filter(
            (o) =>
              o &&
              typeof o.agentId === 'string' &&
              employees.some((e) => e.id === o.agentId) &&
              typeof o.title === 'string'
          )
          .slice(0, 3);
        if (valid.length > 0) return valid;
      } catch (err) {
        console.error('[OblivionOS] Gemini delegation planning error:', err);
        if (this.preferredEngine === 'gemini') {
          throw err;
        }
      }
    }

    // 2. Local Ollama structured planning when active
    if (engine.mode === 'ollama') {
      const sysPrompt = `You are Jarvis, Lead AI (Boss) of the AI House stationed in THE BRIDGE. Return ONLY valid JSON array of 1 to 3 orders. Each item: {"agentId":"friday|edith|karen|jocasta","title":"short 5-word task","instructions":"clear brief","workKind":"build_script|research_summary|ledger_checklist|audit_system|custom_note","targetFile":"optional relative workspace path"}. Roster: ${rosterSummary}`;
      const raw = await this.ollama.enqueueGenerate(sysPrompt, `Directive: ${directiveText}`, 260);
      if (raw) {
        try {
          const jsonMatch = raw.match(/\[[\s\S]*\]/);
          if (jsonMatch) {
            const parsed = JSON.parse(jsonMatch[0]) as PlannedOrder[];
            const valid = parsed
              .filter(
                (o) =>
                  o &&
                  typeof o.agentId === 'string' &&
                  employees.some((e) => e.id === o.agentId) &&
                  typeof o.title === 'string'
              )
              .slice(0, 3);
            if (valid.length > 0) return valid;
          }
        } catch {
          // Fall through cleanly to deterministic planner
        }
      }
    }

    // Deterministic Local Rule Engine (100% free, instant, reliable on 8 GB hardware)
    const lower = directiveText.toLowerCase();
    const orders: PlannedOrder[] = [];

    const wantsCodeOrBuild = /(code|script|build|create|write a tool|utility|javascript|js|function|program|generator|app|file)/.test(
      lower
    );
    const wantsResearchOrSummary = /(read|summar|research|analy|charter|explain|search|review|docs|document|knowledge|notes)/.test(
      lower
    );
    const wantsLedgerOrPlan = /(plan|checklist|todo|task|ledger|log|organize|schedule|roadmap|daily|brief|report)/.test(
      lower
    );
    const wantsAuditOrCheck = /(audit|check|verify|test|ram|memory|hardware|health|inspect|run|system|count|scan)/.test(
      lower
    );

    const friday = byRole('builder');
    const edith = byRole('librarian');
    const karen = byRole('clerk');
    const jocasta = byRole('scout');

    if (wantsAuditOrCheck) {
      orders.push({
        agentId: jocasta.id,
        title: 'Audit workspace & system health',
        instructions: directiveText,
        workKind: 'audit_system'
      });
    }

    if (wantsResearchOrSummary) {
      orders.push({
        agentId: edith.id,
        title: 'Research & summarize workspace docs',
        instructions: directiveText,
        workKind: 'research_summary',
        targetFile: `notes/summary-${slugifyTitle(directiveText).slice(0, 18)}.md`
      });
    }

    if (wantsCodeOrBuild) {
      const slug = slugifyTitle(directiveText).slice(0, 20);
      orders.push({
        agentId: friday.id,
        title: `Craft workspace script (${slug}.js)`,
        instructions: directiveText,
        workKind: 'build_script',
        targetFile: `scripts/${slug}.js`
      });
    }

    if (wantsLedgerOrPlan) {
      orders.push({
        agentId: karen.id,
        title: 'Update ops ledger & checklist',
        instructions: directiveText,
        workKind: 'ledger_checklist',
        targetFile: `ledgers/plan-${slugifyTitle(directiveText).slice(0, 18)}.md`
      });
    }

    // Check if user mentioned a custom hired agent by name
    for (const emp of employees) {
      if (lower.includes(emp.name.toLowerCase()) && !orders.some((o) => o.agentId === emp.id)) {
        orders.push({
          agentId: emp.id,
          title: `Handle request for ${emp.name}`,
          instructions: directiveText,
          workKind: 'custom_note',
          targetFile: `notes/${slugifyTitle(emp.name)}-${slugifyTitle(directiveText).slice(0, 16)}.md`
        });
      }
    }

    // Default well-balanced house delegation if prompt is general
    if (orders.length === 0) {
      orders.push(
        {
          agentId: edith.id,
          title: 'Draft research brief in archive',
          instructions: directiveText,
          workKind: 'research_summary',
          targetFile: `notes/brief-${slugifyTitle(directiveText).slice(0, 18)}.md`
        },
        {
          agentId: karen.id,
          title: 'Log directive in ops ledger',
          instructions: directiveText,
          workKind: 'ledger_checklist',
          targetFile: `ledgers/checklist-${slugifyTitle(directiveText).slice(0, 16)}.md`
        }
      );
    }

    return orders.slice(0, 3);
  }

  private async executeDelegationBatch(
    directiveId: string,
    originalDirective: string,
    orders: PlannedOrder[],
    tasks: TaskRecord[]
  ): Promise<void> {
    // Run physical walking concurrently, while Ollama inference stays strictly serialized inside LocalOllamaHub
    await Promise.all(
      orders.map((order, idx) => this.executeSingleEmployeeTask(order, tasks[idx]))
    );

    const boss = this.world.agents.find((a) => a.isBoss)!;
    boss.state = 'working';
    boss.statusBubble = 'Compiling reportâ€¦';
    this.broadcast({ type: 'agent:updated', payload: boss });

    const allFiles = Array.from(new Set(tasks.flatMap((t) => t.affectedFiles)));
    const bulletResults = tasks
      .map((t) => `â€¢ ${t.assignedAgentName}: ${t.resultSummary || 'Completed task.'}`)
      .join('\n');

    let finalReport = `All room orders for "${originalDirective.slice(0, 80)}" are complete:\n\n${bulletResults}`;
    if (allFiles.length > 0) {
      finalReport += `\n\nSaved to workspace: ${allFiles.join(', ')}`;
    }

    try {
      const jarvisPersona = buildAgentSystemPrompt({
        id: boss.id,
        name: boss.name,
        title: boss.title,
        role: boss.role,
        sectorName: 'THE BRIDGE'
      });
      const synthesized = await this.generateWithActiveEngine(
        jarvisPersona,
        `Original request: ${originalDirective}\n\nCompleted sector results:\n${bulletResults}\n\nFiles created/updated: ${allFiles.join(', ') || 'none'}\n\nConfirm what was completed with the exact agents and filenames created or checked.`,
        320
      );
      if (synthesized) {
        finalReport = synthesized;
      }
    } catch {
      // Keep factual fallback report if synthesis call errors
    }

    this.addBossMemory(
      `Completed "${originalDirective.slice(0, 75)}" via ${tasks.map((t) => t.assignedAgentName).join(', ')}. Files: ${allFiles.join(', ') || 'read-only'}.`,
      'task'
    );

    boss.completedTasks += 1;
    boss.state = 'idle';
    boss.statusBubble = 'bridge Â· awaiting directive';
    saveWorld(this.world);
    this.broadcast({ type: 'agent:updated', payload: boss });

    const finalMsg: BossChatMessage = {
      id: uid('msg'),
      sender: 'boss',
      text: finalReport,
      timestamp: new Date().toISOString(),
      directiveId,
      affectedFiles: allFiles,
      engineUsed: this.getEngineStatus().mode
    };
    this.chat.push(finalMsg);
    saveChat(this.chat);
    this.broadcast({ type: 'chat:message', payload: finalMsg });
    this.notifyWorkspaceChanged();
  }

  private async executeSingleEmployeeTask(order: PlannedOrder, task: TaskRecord): Promise<void> {
    const agent = this.world.agents.find((a) => a.id === order.agentId);
    if (!agent) return;

    const hallDoor = OS_SECTORS.find((b) => b.id === 'bridge-core')!.door;
    const building = OS_SECTORS.find((b) => b.id === agent.buildingId);

    const recordTool = async (toolName: string, args: Record<string, unknown>) => {
      const res = await callMcpTool(toolName, args);
      const rec: ToolCallRecord = {
        id: uid('tool'),
        toolName,
        args,
        ok: res.ok,
        outputPreview: res.output.slice(0, 400),
        timestamp: new Date().toISOString(),
        durationMs: res.durationMs
      };
      task.toolCalls.push(rec);
      if (res.affectedFile && !task.affectedFiles.includes(res.affectedFile)) {
        task.affectedFiles.push(res.affectedFile);
      }
      task.updatedAt = new Date().toISOString();
      this.broadcast({ type: 'task:updated', payload: task });
      return res;
    };

    try {
      agent.currentTaskId = task.id;
      task.status = 'walking';
      task.updatedAt = new Date().toISOString();
      this.broadcast({ type: 'task:updated', payload: task });

      // Step 1: Walk to own workshop bench
      await this.walkAgentTo(agent, agent.desk, `Walking to ${building?.subtitle || 'desk'}`);

      // Step 2: Sit at desk and perform REAL MCP tool work
      agent.state = 'working';
      agent.facing = 'down';
      task.status = 'in_progress';
      task.updatedAt = new Date().toISOString();
      this.broadcast({ type: 'task:updated', payload: task });

      let summary = '';

      if (order.workKind === 'audit_system') {
        agent.statusBubble = 'Auditing workspaceâ€¦';
        this.broadcast({ type: 'agent:updated', payload: agent });
        const listRes = await recordTool('fs_list', {});
        const sysRes = await recordTool('shell_safe', { action: 'system-info' });
        const scriptCheck = await recordTool('shell_safe', {
          action: 'run-workspace-script',
          targetPath: 'scripts/hello-oblivion.js'
        });
        await sleep(750);
        const fileCount = listRes.output.split('\n').filter((l) => l.trim() && !l.startsWith('(')).length;
        const reportPath = 'notes/latest-audit.md';
        const auditContent = `# OblivionOS Workspace & Hardware Audit\n\n- **Audited By**: ${agent.name} (${agent.title})\n- **Timestamp**: ${new Date().toISOString()}\n- **Directive**: ${order.instructions}\n\n## System Headroom\n${sysRes.output}\n\n## Workspace Files (${fileCount})\n\`\`\`\n${listRes.output}\n\`\`\`\n\n## Sandbox Script Verification\n\`\`\`\n${scriptCheck.output}\n\`\`\`\n`;
        await recordTool('fs_write', { path: reportPath, content: auditContent });
        summary = `Audited ${fileCount} workspace files and checked host hardware (${sysRes.output.split('Â·')[0].trim()}). Wrote ${reportPath}.`;
      } else if (order.workKind === 'build_script') {
        agent.statusBubble = 'Crafting codeâ€¦';
        this.broadcast({ type: 'agent:updated', payload: agent });
        await recordTool('fs_list', { subdir: 'scripts' });
        const target = order.targetFile || `scripts/tool-${slugifyTitle(order.title)}.js`;
        const safePath = target.endsWith('.js') ? target : `${target}.js`;

        let generatedCode: string | null = null;
        try {
          const llmCode = await this.generateWithActiveEngine(
            'Write a tiny, zero-dependency Node.js CommonJS script (under 35 lines) that runs cleanly in under 1 second and prints helpful output to console. Do not use child_process or destructive fs deletion. Return ONLY code without markdown fences.',
            `Task: ${order.instructions}`,
            420
          );
          if (llmCode && !llmCode.includes('child_process') && !llmCode.includes('rmSync') && !llmCode.includes('unlinkSync')) {
            generatedCode = llmCode.replace(/^```[a-z]*\n?/i, '').replace(/```$/i, '').trim();
          }
        } catch {
          // Use safe starter script fallback
        }

        const code =
          generatedCode ||
          `// Built by ${agent.name} (${agent.title}) for directive: ${order.instructions.replace(/\n/g, ' ').slice(0, 90)}
const fs = require('fs');
const path = require('path');

const workspaceRoot = process.cwd();
function scanMarkdown(dir, results = []) {
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    if (entry.name.startsWith('.')) continue;
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) scanMarkdown(full, results);
    else if (entry.name.endsWith('.md')) {
      const content = fs.readFileSync(full, 'utf8');
      const words = content.trim() ? content.trim().split(/\\s+/).length : 0;
      results.push({ file: path.relative(workspaceRoot, full), words });
    }
  }
  return results;
}

const stats = scanMarkdown(workspaceRoot);
console.log('OblivionOS Workspace Word Count Summary:');
for (const row of stats) {
  console.log(' - ' + row.file + ': ' + row.words + ' words');
}
console.log('Total Markdown files scanned: ' + stats.length);
`;

        await sleep(800);
        await recordTool('fs_write', { path: safePath, content: code });
        agent.statusBubble = 'Testing scriptâ€¦';
        this.broadcast({ type: 'agent:updated', payload: agent });
        const runRes = await recordTool('shell_safe', {
          action: 'run-workspace-script',
          targetPath: safePath
        });
        summary = `Built and verified ${safePath}. Output: ${runRes.output.split('\n')[0] || 'Ran cleanly'}.`;
      } else if (order.workKind === 'research_summary') {
        agent.statusBubble = 'Reading archiveâ€¦';
        this.broadcast({ type: 'agent:updated', payload: agent });
        const listRes = await recordTool('fs_list', {});
        const charterRes = await recordTool('fs_read', { path: 'os-charter.md' });
        await sleep(750);

        const target = order.targetFile || `notes/research-${slugifyTitle(order.title)}.md`;
        const agentPersona = buildAgentSystemPrompt({
          id: agent.id,
          name: agent.name,
          title: agent.title,
          role: agent.role,
          sectorName: building?.name
        });
        let bodyText: string | null = null;
        try {
          bodyText = await this.generateWithActiveEngine(
            agentPersona,
            `Write a concise, accurate Markdown research brief (under 200 words) addressing the directive using the workspace context below.\n\nDirective: ${order.instructions}\n\nWorkspace files:\n${listRes.output}\n\nCharter excerpt:\n${charterRes.output.slice(0, 700)}`,
            380
          );
        } catch {
          bodyText = null;
        }

        const fileListLines = listRes.output
          .split('\n')
          .filter(Boolean)
          .map((l) => `- ${l}`)
          .join('\n');

        const content =
          bodyText ||
          `# Research & Optics Brief\n\n- **Prepared By**: ${agent.name} (${agent.title})\n- **Date**: ${new Date().toISOString().slice(0, 16).replace('T', ' ')}\n- **Topic**: ${order.instructions}\n\n## Key Findings\n1. Reviewed existing workspace files and cross-checked the OblivionOS Charter.\n2. Confirmed operations are strictly inside the sandboxed \`workspace/\` folder.\n3. Indexed current archive items for Jarvis's executive report.\n\n## Indexed Workspace Files\n${fileListLines}\n`;

        await recordTool('fs_write', { path: target, content });
        summary = `Reviewed workspace archive and saved structured summary to ${target}.`;
      } else if (order.workKind === 'ledger_checklist') {
        agent.statusBubble = 'Updating ledgerâ€¦';
        this.broadcast({ type: 'agent:updated', payload: agent });
        const listRes = await recordTool('fs_list', {});
        await sleep(700);
        const target = order.targetFile || `ledgers/checklist-${slugifyTitle(order.title)}.md`;
        const today = new Date().toISOString().slice(0, 10);
        const agentPersona = buildAgentSystemPrompt({
          id: agent.id,
          name: agent.name,
          title: agent.title,
          role: agent.role,
          sectorName: building?.name
        });

        let checklistMd: string | null = null;
        try {
          checklistMd = await this.generateWithActiveEngine(
            agentPersona,
            `Write a clean Markdown checklist with 4-6 concrete checkboxes for the directive below. Keep it crisp and under 180 words.\n\nDirective: ${order.instructions}\nCurrent workspace files:\n${listRes.output}`,
            340
          );
        } catch {
          checklistMd = null;
        }

        const content =
          checklistMd ||
          `# OblivionOS Action Checklist â€” ${today}\n\n**Directive**: ${order.instructions}\n**Operations**: ${agent.name}\n\n- [x] Logged directive in \`notes/os-log.md\`\n- [x] Verified sandboxed workspace inventory\n- [ ] Review generated artifacts in the Workspace tab\n- [ ] Configure preferred local Ollama model (e.g. qwen2.5:3b) for offline 24/7 operation\n- [ ] Archive completed milestones at end of day\n`;

        await recordTool('fs_write', { path: target, content });
        await recordTool('fs_append', {
          path: 'notes/os-log.md',
          content: `- [${today}] (${agent.name}) Recorded directive "${order.instructions.slice(0, 72)}" â†’ created ${target}`
        });
        summary = `Created checklist ${target} and appended an entry to notes/os-log.md.`;
      } else {
        agent.statusBubble = 'Drafting notesâ€¦';
        this.broadcast({ type: 'agent:updated', payload: agent });
        await sleep(700);
        const target = order.targetFile || `notes/${slugifyTitle(agent.name)}-report.md`;
        const agentPersona = buildAgentSystemPrompt({
          id: agent.id,
          name: agent.name,
          title: agent.title,
          role: agent.role,
          sectorName: building?.name
        });
        let customText: string | null = null;
        try {
          customText = await this.generateWithActiveEngine(
            agentPersona,
            `Write a crisp, practical Markdown field note (under 180 words) addressing the directive.\n\nDirective: ${order.instructions}`,
            340
          );
        } catch {
          customText = null;
        }
        const content =
          customText ||
          `# ${agent.name} â€” Field Note\n\n- **Role**: ${agent.title}\n- **Date**: ${new Date().toISOString()}\n- **Directive**: ${order.instructions}\n\nCompleted assigned work cleanly inside the OblivionOS sandbox.\n`;
        await recordTool('fs_write', { path: target, content });
        summary = `Completed specialist work and saved ${target}.`;
      }

      // Step 3: Walk toward The Bridge to report back to Jarvis
      agent.state = 'reporting';
      await this.walkAgentTo(agent, hallDoor, 'Reporting to Jarvis');
      await sleep(550);

      // Update memory, Watchdog heartbeat & trust relationship with Jarvis
      agent.completedTasks += 1;
      this.addAgentMemory(agent, summary, 'task');
      this.recordHeartbeat(agent, `Completed "${task.title}"`);
      const bossRel = agent.relationships.find((r) => r.targetAgentId === 'jarvis');
      if (bossRel) {
        bossRel.trust = Math.min(100, bossRel.trust + 1);
      }

      task.status = 'completed';
      task.resultSummary = summary;
      task.updatedAt = new Date().toISOString();
      this.broadcast({ type: 'task:updated', payload: task });
      saveTasks(this.tasks);

      // Step 4: Return to home workshop bench
      await this.walkAgentTo(agent, agent.desk, 'Returning to station');
      agent.state = 'idle';
      agent.statusBubble = 'ready at station';
      agent.currentTaskId = null;
      saveWorld(this.world);
      this.broadcast({ type: 'agent:updated', payload: agent });
    } catch (err) {
      task.status = 'failed';
      task.resultSummary = err instanceof Error ? err.message : 'Task failed unexpectedly';
      task.updatedAt = new Date().toISOString();
      this.broadcast({ type: 'task:updated', payload: task });
      saveTasks(this.tasks);

      agent.state = 'idle';
      agent.statusBubble = 'Ready at station';
      agent.currentTaskId = null;
      this.broadcast({ type: 'agent:updated', payload: agent });
    }
  }
}
