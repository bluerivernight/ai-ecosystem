import fs from 'fs';
import path from 'path';
import type {
  AgentMemoryEntry,
  AgentProfile,
  BossChatMessage,
  DirectChatMessage,
  GateProposal,
  TaskRecord
} from '../src/shared/types.ts';
import {
  OS_SECTORS,
  findNearestWalkableTile,
  normalizeSectorId,
  tileKey
} from '../src/shared/operatingSystemMap.ts';
import { seedStarterPersonas } from './personas.ts';

export const DATA_DIR = path.resolve(process.cwd(), 'data');
export const WORKSPACE_DIR = path.resolve(process.cwd(), 'workspace');
export const SKILLS_DIR = path.resolve(process.cwd(), 'skills');
export const HEARTBEATS_DIR = path.join(WORKSPACE_DIR, 'heartbeats');

const WORLD_FILE = path.join(DATA_DIR, 'world.json');
const BOSS_MEMORY_FILE = path.join(DATA_DIR, 'boss-memory.json');
const TASKS_FILE = path.join(DATA_DIR, 'tasks.json');
const CHAT_FILE = path.join(DATA_DIR, 'chat.json');
const DIRECT_CHATS_FILE = path.join(DATA_DIR, 'direct-chats.json');
const GATE_QUEUE_FILE = path.join(DATA_DIR, 'gate-queue.json');

export interface PersistedSystemData {
  osName: string;
  activeModel: string;
  numCtx: number;
  keepAlive: string;
  preferredEngine?: 'auto' | 'gemini' | 'ollama' | 'local-rule-engine';
  gateEnabled?: boolean;
  agents: AgentProfile[];
}

function ensureDir(dirPath: string): void {
  if (!fs.existsSync(dirPath)) {
    fs.mkdirSync(dirPath, { recursive: true });
  }
}

/**
 * Atomic JSON write (temp file + rename) so sudden power loss during 24/7 operation
 * never leaves half-written corrupted JSON state files.
 */
export function writeJsonAtomic(filePath: string, data: unknown): void {
  ensureDir(path.dirname(filePath));
  const tempPath = `${filePath}.${process.pid}.${Date.now()}.tmp`;
  fs.writeFileSync(tempPath, JSON.stringify(data, null, 2), 'utf8');
  fs.renameSync(tempPath, filePath);
}

function readJsonSafe<T>(filePath: string, fallback: T): T {
  try {
    if (!fs.existsSync(filePath)) return fallback;
    const raw = fs.readFileSync(filePath, 'utf8');
    return JSON.parse(raw) as T;
  } catch {
    return fallback;
  }
}

const LEGACY_NAME_REPLACEMENTS: Array<[RegExp, string]> = [
  [/\bAlder\b/g, 'Jarvis'],
  [/\bPip\b/g, 'Friday'],
  [/\bMaren\b/g, 'Edith'],
  [/\bToby\b/g, 'Karen'],
  [/\bKestrel\b/g, 'Jocasta']
];

function migrateLegacyNames(text: string): string {
  let out = text;
  for (const [pattern, replacement] of LEGACY_NAME_REPLACEMENTS) {
    out = out.replace(pattern, replacement);
  }
  return out;
}

const STARTER_ID_MIGRATION: Record<string, string> = {
  alder: 'jarvis',
  pip: 'friday',
  maren: 'edith',
  toby: 'karen',
  kestrel: 'jocasta'
};

export function createStarterAgents(): AgentProfile[] {
  const now = new Date().toISOString();
  const hall = OS_SECTORS.find((b) => b.id === 'bridge-core')!;
  const forge = OS_SECTORS.find((b) => b.id === 'workshop-fab')!;
  const library = OS_SECTORS.find((b) => b.id === 'recon-lab')!;
  const counting = OS_SECTORS.find((b) => b.id === 'ops-desk')!;
  const tower = OS_SECTORS.find((b) => b.id === 'broadcast-relay')!;

  return [
    {
      id: 'jarvis',
      name: 'Jarvis',
      title: 'Lead AI Â· The Gate',
      role: 'boss',
      isBoss: true,
      portraitUrl: '/src/assets/images/human_avatar_jarvis_1795267211345.jpg',
      shirtColor: '#2A2D34',
      accentColor: '#FF6A24',
      hairColor: '#4A3425',
      skinColor: '#EBC2A3',
      buildingId: hall.id,
      desk: { ...hall.desk },
      position: { ...hall.desk },
      path: [],
      facing: 'down',
      state: 'idle',
      statusBubble: 'bridge Â· gate armed',
      currentTaskId: null,
      skills: ['daily-briefing'],
      memories: [
        {
          id: 'mem-jarvis-1',
          timestamp: now,
          summary: 'Initialized the AI House command deck on The Bridge with Human Gate & Watchdog active.',
          kind: 'directive'
        }
      ],
      relationships: [
        { targetAgentId: 'friday', targetName: 'Friday', trust: 95, note: 'Primary Production AI running the Workshop fabricator.' },
        { targetAgentId: 'edith', targetName: 'Edith', trust: 94, note: 'Sharp Research & Optics AI stationed in the Recon wing.' },
        { targetAgentId: 'karen', targetName: 'Karen', trust: 92, note: 'Dependable Watchdog & Operations AI monitoring heartbeats and ledgers.' },
        { targetAgentId: 'jocasta', targetName: 'Jocasta', trust: 93, note: 'Vigilant Promotion & Diagnostics AI watching the Broadcast beacon.' }
      ],
      completedTasks: 0
    },
    {
      id: 'friday',
      name: 'Friday',
      title: 'Production Builder AI',
      role: 'builder',
      isBoss: false,
      portraitUrl: '/src/assets/images/human_avatar_friday_1795267211053.jpg',
      shirtColor: '#194D3B',
      accentColor: '#48FF3B',
      hairColor: '#4E2A22',
      skinColor: '#F0C7A8',
      buildingId: forge.id,
      desk: { ...forge.desk },
      position: { ...forge.desk },
      path: [],
      facing: 'down',
      state: 'idle',
      statusBubble: 'workshop Â· fabricator idle',
      currentTaskId: null,
      skills: ['code-craft'],
      memories: [
        {
          id: 'mem-friday-1',
          timestamp: now,
          summary: 'Calibrated the Workshop fabricator and verified the starter Node.js utility.',
          kind: 'observation'
        }
      ],
      relationships: [
        { targetAgentId: 'jarvis', targetName: 'Jarvis', trust: 96, note: 'Receives approved production briefs directly from Jarvis.' },
        { targetAgentId: 'jocasta', targetName: 'Jocasta', trust: 88, note: 'Runs sandbox diagnostics alongside Jocasta after scripting.' }
      ],
      completedTasks: 0
    },
    {
      id: 'edith',
      name: 'Edith',
      title: 'Recon & Research AI',
      role: 'librarian',
      isBoss: false,
      portraitUrl: '/src/assets/images/human_avatar_edith_1795267210295.jpg',
      shirtColor: '#2B3A42',
      accentColor: '#00F0FF',
      hairColor: '#261D19',
      skinColor: '#F2CCB1',
      buildingId: library.id,
      desk: { ...library.desk },
      position: { ...library.desk },
      path: [],
      facing: 'down',
      state: 'idle',
      statusBubble: 'recon Â· archive synced',
      currentTaskId: null,
      skills: ['research-notes'],
      memories: [
        {
          id: 'mem-edith-1',
          timestamp: now,
          summary: 'Indexed the AI House Charter inside the cyan Recon lab.',
          kind: 'observation'
        }
      ],
      relationships: [
        { targetAgentId: 'jarvis', targetName: 'Jarvis', trust: 95, note: 'Supplies evidence-backed research briefs directly to Jarvis.' },
        { targetAgentId: 'karen', targetName: 'Karen', trust: 90, note: 'Shares structured references for Karenâ€™s ops ledgers.' }
      ],
      completedTasks: 0
    },
    {
      id: 'karen',
      name: 'Karen',
      title: 'Watchdog & Ops AI',
      role: 'clerk',
      isBoss: false,
      portraitUrl: '/src/assets/images/human_avatar_karen_1795267210860.jpg',
      shirtColor: '#44354F',
      accentColor: '#B89EFF',
      hairColor: '#211918',
      skinColor: '#EFC6A8',
      buildingId: counting.id,
      desk: { ...counting.desk },
      position: { ...counting.desk },
      path: [],
      facing: 'down',
      state: 'idle',
      statusBubble: 'watchdog Â· heartbeats ok',
      currentTaskId: null,
      skills: ['ledger-clerk'],
      memories: [
        {
          id: 'mem-karen-1',
          timestamp: now,
          summary: 'Initialized Watchdog heartbeat files under workspace/heartbeats/ and daily log.',
          kind: 'observation'
        }
      ],
      relationships: [
        { targetAgentId: 'jarvis', targetName: 'Jarvis', trust: 93, note: 'Monitors proof-of-life heartbeats and checklists for Jarvis.' },
        { targetAgentId: 'edith', targetName: 'Edith', trust: 89, note: 'Cross-checks mission notes with Edith in Recon.' }
      ],
      completedTasks: 0
    },
    {
      id: 'jocasta',
      name: 'Jocasta',
      title: 'Broadcast & Audit AI',
      role: 'scout',
      isBoss: false,
      portraitUrl: '/src/assets/images/human_avatar_jocasta_1795267210954.jpg',
      shirtColor: '#1E1B26',
      accentColor: '#E040FF',
      hairColor: '#161215',
      skinColor: '#7A4E36',
      buildingId: tower.id,
      desk: { ...tower.desk },
      position: { ...tower.desk },
      path: [],
      facing: 'down',
      state: 'idle',
      statusBubble: 'broadcast Â· standing by',
      currentTaskId: null,
      skills: ['workspace-audit'],
      memories: [
        {
          id: 'mem-jocasta-1',
          timestamp: now,
          summary: 'Verified sandbox boundaries and system memory headroom from the Broadcast beacon.',
          kind: 'observation'
        }
      ],
      relationships: [
        { targetAgentId: 'jarvis', targetName: 'Jarvis', trust: 94, note: 'Queues outbound promotion drafts & diagnostics through Jarvis at The Gate.' },
        { targetAgentId: 'friday', targetName: 'Friday', trust: 88, note: 'Verifies newly fabricated scripts inside the sandbox.' }
      ],
      completedTasks: 0
    }
  ];
}

export function seedStarterWorkspace(): void {
  ensureDir(WORKSPACE_DIR);
  ensureDir(path.join(WORKSPACE_DIR, 'notes'));
  ensureDir(path.join(WORKSPACE_DIR, 'scripts'));
  ensureDir(path.join(WORKSPACE_DIR, 'ledgers'));
  ensureDir(HEARTBEATS_DIR);

  const charterContent = `# OblivionOS Architecture Charter

Welcome to **OblivionOS** â€” a VisionQuest-inspired local-first autonomous operating system where **Jarvis** coordinates fellow AIs across dedicated modular sectors for 24/7 operation on 8 GB RAM hardware.

## Resident AI Roster
- **Jarvis (Lead AI / Boss)** â€” Commands **THE BRIDGE**, holding proposed actions at The Gate for your approval and compiling executive briefs.
- **Friday (Production Builder AI)** â€” Operates **WORKSHOP Â· Production**, crafting and testing zero-dependency scripts and code artifacts.
- **Edith (Recon & Research AI)** â€” Runs the **RECON** sector, reading, searching, and distilling workspace documents into clean briefs.
- **Karen (Watchdog & Ops AI)** â€” Manages **WORKSHOP Â· Watchdog & Ops**, maintaining daily checklists, heartbeats, and structured ledgers.
- **Jocasta (Broadcast & Audit AI)** â€” Monitors the **BROADCAST** relay, auditing files, verifying scripts, and tracking host hardware headroom.

## Safety Covenant
All AI work executes strictly inside this sandboxed \`workspace/\` folder using allowlisted tools. Each agent's behavior is governed by its own \`personas/<agent>/persona.md\`.
`;

  const charterPath = path.join(WORKSPACE_DIR, 'os-charter.md');
  if (!fs.existsSync(charterPath)) {
    fs.writeFileSync(charterPath, charterContent, 'utf8');
  }

  const logPath = path.join(WORKSPACE_DIR, 'notes', 'os-log.md');
  if (!fs.existsSync(logPath)) {
    fs.writeFileSync(
      logPath,
      `# OblivionOS Operations Log

- [${new Date().toISOString().slice(0, 10)}] OblivionOS online. Jarvis, Friday, Edith, Karen, and Jocasta ready for directives.
`,
      'utf8'
    );
  }

  const scriptPath = path.join(WORKSPACE_DIR, 'scripts', 'hello-oblivion.js');
  if (!fs.existsSync(scriptPath)) {
    fs.writeFileSync(
      scriptPath,
      `// Starter zero-dependency script inside the OblivionOS sandbox
const now = new Date().toISOString();
console.log("OblivionOS Workshop Check OK @ " + now);
`,
      'utf8'
    );
  }
}

export function loadOrInitializeStorage(): {
  world: PersistedSystemData;
  bossMemories: AgentMemoryEntry[];
  tasks: TaskRecord[];
  chat: BossChatMessage[];
  directChats: Record<string, DirectChatMessage[]>;
  gateQueue: GateProposal[];
} {
  ensureDir(DATA_DIR);
  ensureDir(SKILLS_DIR);
  seedStarterWorkspace();

  const starterTemplates = createStarterAgents();
  const starterById = new Map(starterTemplates.map((a) => [a.id, a]));

  const defaultWorld: PersistedSystemData = {
    osName: 'OblivionOS',
    activeModel: process.env.OLLAMA_MODEL || 'qwen2.5:3b',
    numCtx: Number(process.env.OBLIVION_NUM_CTX || process.env.OblivionOS_NUM_CTX || 2048),
    keepAlive: process.env.OBLIVION_KEEP_ALIVE || process.env.OblivionOS_KEEP_ALIVE || '5m',
    preferredEngine: 'auto',
    gateEnabled: true,
    agents: starterTemplates
  };

  const world = readJsonSafe<PersistedSystemData & { villageName?: string }>(WORLD_FILE, defaultWorld);
  world.osName = 'OblivionOS';
  delete world.villageName;
  if (!world.agents || world.agents.length === 0) {
    world.agents = starterTemplates;
  }
  if (typeof world.gateEnabled !== 'boolean') {
    world.gateEnabled = true;
  }

  // Migrate any persisted legacy starter IDs/names & sync human avatar portraits, colors, and dry non-overlapping stations
  const buildingCounts = new Map<string, number>();
  const occupiedTiles = new Set<string>();
  for (const agent of world.agents) {
    const mappedId = STARTER_ID_MIGRATION[agent.id] || agent.id;
    const template = starterById.get(mappedId);
    if (template) {
      agent.id = template.id;
      agent.name = template.name;
      agent.title = template.title;
      agent.portraitUrl = template.portraitUrl;
      agent.shirtColor = template.shirtColor;
      agent.accentColor = template.accentColor;
      agent.hairColor = template.hairColor;
      agent.skinColor = template.skinColor;
    }

    // Migrate relationship references & memory summaries
    agent.relationships = (agent.relationships || []).map((rel) => {
      const nextTargetId = STARTER_ID_MIGRATION[rel.targetAgentId] || rel.targetAgentId;
      const nextTargetTemplate = starterById.get(nextTargetId);
      return {
        ...rel,
        targetAgentId: nextTargetId,
        targetName: nextTargetTemplate ? nextTargetTemplate.name : migrateLegacyNames(rel.targetName),
        note: migrateLegacyNames(rel.note)
      };
    });
    agent.memories = (agent.memories || []).map((m) => ({
      ...m,
      summary: migrateLegacyNames(m.summary)
    }));

    agent.buildingId = normalizeSectorId(agent.buildingId);
    const bldg = OS_SECTORS.find((b) => b.id === agent.buildingId);
    if (bldg) {
      const idx = buildingCounts.get(bldg.id) || 0;
      buildingCounts.set(bldg.id, idx + 1);
      const desiredDesk = {
        x: Math.min(bldg.x + bldg.width - 2, bldg.desk.x + idx),
        y: bldg.desk.y
      };
      agent.desk = findNearestWalkableTile(desiredDesk, occupiedTiles);
    } else {
      agent.desk = findNearestWalkableTile(agent.desk || { x: 23, y: 23 }, occupiedTiles);
    }
    occupiedTiles.add(tileKey(agent.desk.x, agent.desk.y));
    agent.position = { ...agent.desk };
    agent.path = [];
    agent.state = 'idle';
    agent.statusBubble = agent.isBoss
      ? world.gateEnabled
        ? 'bridge Â· gate armed'
        : 'bridge Â· awaiting directive'
      : agent.role === 'builder'
        ? 'workshop Â· fabricator idle'
        : agent.role === 'librarian'
          ? 'recon Â· archive synced'
          : agent.role === 'clerk'
            ? 'watchdog Â· heartbeats ok'
            : 'broadcast Â· standing by';
    agent.currentTaskId = null;
  }
  seedStarterPersonas(world.agents);
  saveWorld(world);

  const defaultBossMemories: AgentMemoryEntry[] = [
    {
      id: 'boss-mem-init-1',
      timestamp: new Date().toISOString(),
      summary: 'AI House roster online: Friday (Production), Edith (Recon), Karen (Watchdog & Ops), and Jocasta (Broadcast) report directly to Jarvis.',
      kind: 'directive'
    },
    {
      id: 'boss-mem-init-2',
      timestamp: new Date().toISOString(),
      summary: 'The Gate (human approval) and The Watchdog (heartbeat proof-of-life) are active for 100% free local-first operations.',
      kind: 'observation'
    }
  ];

  const welcomeText =
    'Welcome back to OblivionOS. I am Jarvis, commanding THE BRIDGE. You can give me multi-room directives right hereâ€”protected by The Gate (your âœ“ / âœ— approval)â€”or switch to Friday, Edith, Karen, or Jocasta above to speak with any agent 1-on-1.';

  const defaultChat: BossChatMessage[] = [
    {
      id: 'chat-welcome-1',
      sender: 'boss',
      text: welcomeText,
      timestamp: new Date().toISOString(),
      engineUsed: 'local-rule-engine'
    }
  ];

  const bossMemories = readJsonSafe<AgentMemoryEntry[]>(BOSS_MEMORY_FILE, defaultBossMemories).map((m) => ({
    ...m,
    summary: migrateLegacyNames(m.summary)
  }));

  const tasks = readJsonSafe<TaskRecord[]>(TASKS_FILE, []).map((t) => {
    const nextAgentId = STARTER_ID_MIGRATION[t.assignedAgentId] || t.assignedAgentId;
    const nextTpl = starterById.get(nextAgentId);
    return {
      ...t,
      assignedAgentId: nextAgentId,
      assignedAgentName: nextTpl ? nextTpl.name : migrateLegacyNames(t.assignedAgentName),
      resultSummary: t.resultSummary ? migrateLegacyNames(t.resultSummary) : t.resultSummary
    };
  });

  const chat = readJsonSafe<BossChatMessage[]>(CHAT_FILE, defaultChat).map((msg) => {
    if (msg.id === 'chat-welcome-1' && (msg.text.includes('Alder') || !msg.text.includes('OblivionOS'))) {
      return { ...msg, text: welcomeText };
    }
    return {
      ...msg,
      text: migrateLegacyNames(msg.text),
      delegations: msg.delegations?.map((d) => {
        const nextId = STARTER_ID_MIGRATION[d.agentId] || d.agentId;
        const nextTpl = starterById.get(nextId);
        return {
          ...d,
          agentId: nextId,
          agentName: nextTpl ? nextTpl.name : migrateLegacyNames(d.agentName)
        };
      })
    };
  });

  const nowIso = new Date().toISOString();
  const defaultDirectChats: Record<string, DirectChatMessage[]> = {
    friday: [
      {
        id: 'dchat-friday-init',
        agentId: 'friday',
        sender: 'agent',
        text: 'Friday online at the Workshop fabricator. Want me to build a utility script, debug workspace code, or brainstorm architecture directly?',
        timestamp: nowIso,
        engineUsed: 'local-rule-engine'
      }
    ],
    edith: [
      {
        id: 'dchat-edith-init',
        agentId: 'edith',
        sender: 'agent',
        text: 'E.D.I.T.H. active in Recon. Optics are calibratedâ€”ask me anything about your workspace docs or have me synthesize a research brief.',
        timestamp: nowIso,
        engineUsed: 'local-rule-engine'
      }
    ],
    karen: [
      {
        id: 'dchat-karen-init',
        agentId: 'karen',
        sender: 'agent',
        text: 'Hi! Karen here at the Workshop Ops Desk. All OblivionOS Watchdog heartbeats are greenâ€”let me know if you want a checklist, roadmap, or heartbeat check.',
        timestamp: nowIso,
        engineUsed: 'local-rule-engine'
      }
    ],
    jocasta: [
      {
        id: 'dchat-jocasta-init',
        agentId: 'jocasta',
        sender: 'agent',
        text: 'Jocasta reporting from Broadcast. Beacon telemetry is nominalâ€”talk to me directly for system audits, security verification, or launch drafts.',
        timestamp: nowIso,
        engineUsed: 'local-rule-engine'
      }
    ]
  };

  const directChats = readJsonSafe<Record<string, DirectChatMessage[]>>(
    DIRECT_CHATS_FILE,
    defaultDirectChats
  );
  for (const [aid, msgs] of Object.entries(defaultDirectChats)) {
    if (!Array.isArray(directChats[aid]) || directChats[aid].length === 0) {
      directChats[aid] = msgs;
    }
  }

  const gateQueue = readJsonSafe<GateProposal[]>(GATE_QUEUE_FILE, []);

  // Persist migrated / initial files cleanly
  writeJsonAtomic(BOSS_MEMORY_FILE, bossMemories);
  writeJsonAtomic(TASKS_FILE, tasks);
  writeJsonAtomic(CHAT_FILE, chat);
  writeJsonAtomic(DIRECT_CHATS_FILE, directChats);
  writeJsonAtomic(GATE_QUEUE_FILE, gateQueue);

  return { world, bossMemories, tasks, chat, directChats, gateQueue };
}

export function saveWorld(world: PersistedSystemData): void {
  writeJsonAtomic(WORLD_FILE, world);
}

export function saveBossMemories(memories: AgentMemoryEntry[]): void {
  writeJsonAtomic(BOSS_MEMORY_FILE, memories.slice(-80));
}

export function saveTasks(tasks: TaskRecord[]): void {
  writeJsonAtomic(TASKS_FILE, tasks.slice(-120));
}

export function saveChat(chat: BossChatMessage[]): void {
  writeJsonAtomic(CHAT_FILE, chat.slice(-150));
}

export function saveDirectChats(directChats: Record<string, DirectChatMessage[]>): void {
  const trimmed: Record<string, DirectChatMessage[]> = {};
  for (const [k, list] of Object.entries(directChats)) {
    trimmed[k] = list.slice(-80);
  }
  writeJsonAtomic(DIRECT_CHATS_FILE, trimmed);
}

export function saveGateQueue(queue: GateProposal[]): void {
  writeJsonAtomic(GATE_QUEUE_FILE, queue.slice(-40));
}

export function writeAgentHeartbeatFile(
  agentId: string,
  agentName: string,
  note: string
): { filePath: string; relativePath: string; timestamp: string } {
  ensureDir(HEARTBEATS_DIR);
  const safeId = agentId.replace(/[^a-z0-9-_]/gi, '');
  const timestamp = new Date().toISOString();
  const filePath = path.join(HEARTBEATS_DIR, `${safeId}.json`);
  writeJsonAtomic(filePath, {
    agentId: safeId,
    agentName,
    lastRunAt: timestamp,
    note
  });
  return {
    filePath,
    relativePath: `heartbeats/${safeId}.json`,
    timestamp
  };
}

export function readAgentHeartbeatTimestamp(agentId: string): { lastRunAt: string | null; note: string } {
  const safeId = agentId.replace(/[^a-z0-9-_]/gi, '');
  const filePath = path.join(HEARTBEATS_DIR, `${safeId}.json`);
  const parsed = readJsonSafe<{ lastRunAt?: string; note?: string } | null>(filePath, null);
  return {
    lastRunAt: parsed?.lastRunAt || null,
    note: parsed?.note || 'Standing by on station'
  };
}
