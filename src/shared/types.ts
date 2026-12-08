export type AgentRole = 'boss' | 'builder' | 'librarian' | 'clerk' | 'scout' | 'specialist';

export type AgentActivityState = 'idle' | 'walking' | 'working' | 'reporting';

export interface TilePoint {
  x: number;
  y: number;
}

export interface AgentMemoryEntry {
  id: string;
  timestamp: string;
  summary: string;
  kind: 'task' | 'observation' | 'collaboration' | 'directive';
}

export interface AgentRelationship {
  targetAgentId: string;
  targetName: string;
  trust: number; // 1 to 100
  note: string;
}

export interface AgentProfile {
  id: string;
  name: string;
  title: string;
  role: AgentRole;
  isBoss: boolean;
  portraitUrl: string;
  shirtColor: string;
  accentColor: string;
  hairColor: string;
  skinColor: string;
  buildingId: string;
  desk: TilePoint;
  position: TilePoint;
  path: TilePoint[];
  facing: 'down' | 'up' | 'left' | 'right';
  state: AgentActivityState;
  statusBubble: string;
  currentTaskId: string | null;
  skills: string[];
  memories: AgentMemoryEntry[];
  relationships: AgentRelationship[];
  completedTasks: number;
}

export interface SystemSectorDefinition {
  id: string;
  name: string;
  subtitle: string;
  roleHint: AgentRole;
  x: number;
  y: number;
  width: number;
  height: number;
  roofColor: string;
  roofTrimColor: string;
  door: TilePoint;
  desk: TilePoint;
  description: string;
}

export interface ToolCallRecord {
  id: string;
  toolName: string;
  args: Record<string, unknown>;
  ok: boolean;
  outputPreview: string;
  timestamp: string;
  durationMs: number;
}

export interface TaskRecord {
  id: string;
  directiveId: string;
  title: string;
  instructions: string;
  assignedAgentId: string;
  assignedAgentName: string;
  status: 'queued' | 'walking' | 'in_progress' | 'completed' | 'failed';
  createdAt: string;
  updatedAt: string;
  resultSummary?: string;
  affectedFiles: string[];
  toolCalls: ToolCallRecord[];
}

export type AiEngineMode = 'gemini' | 'ollama' | 'local-rule-engine';
export type PreferredEngineMode = 'auto' | AiEngineMode;

export interface BossChatMessage {
  id: string;
  sender: 'user' | 'boss';
  text: string;
  timestamp: string;
  directiveId?: string;
  delegations?: Array<{
    taskId: string;
    agentId: string;
    agentName: string;
    title: string;
  }>;
  affectedFiles?: string[];
  engineUsed?: AiEngineMode;
}

export interface SkillDefinition {
  id: string;
  name: string;
  description: string;
  preferredRoles: AgentRole[];
  allowedTools: string[];
  instructions: string;
  fileName: string;
}

export interface AgentPersonaDocument {
  agentId: string;
  filePath: string;
  rawMarkdown: string;
  compiledPrompt: string;
  rawCharCount: number;
  compiledCharCount: number;
  strippedCommentCount: number;
  updatedAt: string;
}

export interface OllamaStatus {
  available: boolean;
  url: string;
  activeModel: string;
  installedModels: Array<{
    name: string;
    sizeMb: number;
  }>;
  numCtx: number;
  keepAlive: string;
  queueDepth: number;
  lastCheckedAt: string;
  geminiAvailable: boolean;
  geminiModel: string;
  preferredEngine: PreferredEngineMode;
  mode: AiEngineMode;
}

export interface SystemRuntimeInfo {
  uptimeSeconds: number;
  processRssMb: number;
  systemFreeMemMb: number;
  systemTotalMemMb: number;
  cpuCount: number;
  platform: string;
  headless: boolean;
}

export interface WorkspaceFileEntry {
  relativePath: string;
  name: string;
  sizeBytes: number;
  updatedAt: string;
  isDirectory: boolean;
}

export interface McpToolSchema {
  name: string;
  description: string;
  inputSchema: Record<string, string>;
}

export interface GateOrderDraft {
  agentId: string;
  agentName: string;
  title: string;
  instructions: string;
  workKind: 'build_script' | 'research_summary' | 'ledger_checklist' | 'audit_system' | 'custom_note';
  targetFile?: string;
}

export interface GateProposal {
  id: string;
  directiveId: string;
  originalDirective: string;
  createdAt: string;
  status: 'pending' | 'approved' | 'rejected';
  orders: GateOrderDraft[];
  decidedAt?: string;
}

export interface WatchdogHeartbeat {
  agentId: string;
  agentName: string;
  role: AgentRole;
  lastRunAt: string;
  expectedIntervalMinutes: number;
  status: 'healthy' | 'stale';
  heartbeatFile: string;
  note: string;
}

export interface DirectChatMessage {
  id: string;
  agentId: string;
  sender: 'user' | 'agent';
  text: string;
  timestamp: string;
  affectedFiles?: string[];
  engineUsed?: AiEngineMode;
}

export interface OperatingSystemSnapshot {
  osName: string;
  agents: AgentProfile[];
  sectors: SystemSectorDefinition[];
  tasks: TaskRecord[];
  chat: BossChatMessage[];
  directChats: Record<string, DirectChatMessage[]>;
  bossMemories: AgentMemoryEntry[];
  skills: SkillDefinition[];
  ollama: OllamaStatus;
  runtime: SystemRuntimeInfo;
  workspaceFiles: WorkspaceFileEntry[];
  gateEnabled: boolean;
  gateQueue: GateProposal[];
  heartbeats: WatchdogHeartbeat[];
}

export type WsServerEvent =
  | { type: 'system:init'; payload: OperatingSystemSnapshot }
  | { type: 'agent:updated'; payload: AgentProfile }
  | { type: 'agents:positions'; payload: Array<{ id: string; position: TilePoint; facing: AgentProfile['facing']; state: AgentActivityState; statusBubble: string }> }
  | { type: 'task:updated'; payload: TaskRecord }
  | { type: 'chat:message'; payload: BossChatMessage }
  | { type: 'agent:chat'; payload: DirectChatMessage }
  | { type: 'boss:memory'; payload: AgentMemoryEntry[] }
  | { type: 'ollama:status'; payload: OllamaStatus }
  | { type: 'skills:updated'; payload: SkillDefinition[] }
  | { type: 'workspace:updated'; payload: WorkspaceFileEntry[] }
  | { type: 'runtime:info'; payload: SystemRuntimeInfo }
  | { type: 'gate:updated'; payload: { gateEnabled: boolean; gateQueue: GateProposal[] } }
  | { type: 'watchdog:updated'; payload: WatchdogHeartbeat[] };
