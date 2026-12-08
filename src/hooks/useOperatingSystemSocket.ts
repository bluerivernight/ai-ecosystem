import { useCallback, useEffect, useRef, useState } from 'react';
import type {
  AgentPersonaDocument,
  AgentProfile,
  AgentRole,
  BossChatMessage,
  DirectChatMessage,
  OllamaStatus,
  OperatingSystemSnapshot,
  PreferredEngineMode,
  SkillDefinition,
  TaskRecord,
  WsServerEvent
} from '../shared/types.ts';

interface UseOperatingSystemSocketResult {
  system: OperatingSystemSnapshot | null;
  connected: boolean;
  loading: boolean;
  error: string | null;
  sendingDirective: boolean;
  sendingDirect: boolean;
  sendBossDirective: (text: string) => Promise<void>;
  sendDirectAgentMessage: (agentId: string, text: string) => Promise<void>;
  readAgentPersona: (agentId: string) => Promise<AgentPersonaDocument>;
  saveAgentPersona: (agentId: string, rawMarkdown: string) => Promise<AgentPersonaDocument>;
  probeOllama: () => Promise<OllamaStatus | null>;
  updateOllamaConfig: (patch: {
    activeModel?: string;
    numCtx?: number;
    keepAlive?: string;
    preferredEngine?: PreferredEngineMode;
  }) => Promise<void>;
  readWorkspaceFile: (relativePath: string) => Promise<string>;
  writeWorkspaceFile: (relativePath: string, content: string) => Promise<void>;
  refreshWorkspace: () => Promise<void>;
  reloadSkills: () => Promise<void>;
  createSkill: (input: {
    name: string;
    description: string;
    preferredRoles: AgentRole[];
    allowedTools: string[];
    instructions: string;
  }) => Promise<void>;
  toggleAgentSkill: (agentId: string, skillId: string) => Promise<void>;
  hireAgent: (input: {
    name: string;
    title: string;
    role: AgentRole;
    buildingId: string;
    skills: string[];
  }) => Promise<void>;
  toggleGate: (enabled: boolean) => Promise<void>;
  decideGateProposal: (proposalId: string, decision: 'approve' | 'reject') => Promise<void>;
  runWatchdogCheck: () => Promise<void>;
}

function upsertById<T extends { id: string }>(list: T[], item: T): T[] {
  const idx = list.findIndex((x) => x.id === item.id);
  if (idx === -1) return [...list, item];
  const next = list.slice();
  next[idx] = item;
  return next;
}

export function useOperatingSystemSocket(): UseOperatingSystemSocketResult {
  const [system, setSystem] = useState<OperatingSystemSnapshot | null>(null);
  const [connected, setConnected] = useState(false);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [sendingDirective, setSendingDirective] = useState(false);
  const [sendingDirect, setSendingDirect] = useState(false);
  const socketRef = useRef<WebSocket | null>(null);
  const reconnectTimerRef = useRef<number | null>(null);

  const applyServerEvent = useCallback((event: WsServerEvent) => {
    setSystem((prev) => {
      if (event.type === 'system:init') {
        return event.payload;
      }
      if (!prev) return prev;

      switch (event.type) {
        case 'agent:updated':
          return {
            ...prev,
            agents: upsertById<AgentProfile>(prev.agents, event.payload)
          };
        case 'agents:positions': {
          const patchMap = new Map(event.payload.map((u) => [u.id, u]));
          return {
            ...prev,
            agents: prev.agents.map((a) => {
              const patch = patchMap.get(a.id);
              if (!patch) return a;
              return {
                ...a,
                position: patch.position,
                facing: patch.facing,
                state: patch.state,
                statusBubble: patch.statusBubble
              };
            })
          };
        }
        case 'task:updated':
          return {
            ...prev,
            tasks: upsertById<TaskRecord>(prev.tasks, event.payload).slice(-50)
          };
        case 'chat:message':
          if (prev.chat.some((m) => m.id === event.payload.id)) {
            return prev;
          }
          return {
            ...prev,
            chat: [...prev.chat, event.payload].slice(-100)
          };
        case 'agent:chat': {
          const aid = event.payload.agentId;
          const existing = prev.directChats?.[aid] || [];
          if (existing.some((m) => m.id === event.payload.id)) {
            return prev;
          }
          return {
            ...prev,
            directChats: {
              ...(prev.directChats || {}),
              [aid]: [...existing, event.payload].slice(-80)
            }
          };
        }
        case 'boss:memory':
          return {
            ...prev,
            bossMemories: event.payload
          };
        case 'ollama:status':
          return {
            ...prev,
            ollama: event.payload
          };
        case 'skills:updated':
          return {
            ...prev,
            skills: event.payload
          };
        case 'workspace:updated':
          return {
            ...prev,
            workspaceFiles: event.payload
          };
        case 'runtime:info':
          return {
            ...prev,
            runtime: event.payload
          };
        case 'gate:updated':
          return {
            ...prev,
            gateEnabled: event.payload.gateEnabled,
            gateQueue: event.payload.gateQueue
          };
        case 'watchdog:updated':
          return {
            ...prev,
            heartbeats: event.payload
          };
        default:
          return prev;
      }
    });
  }, []);

  useEffect(() => {
    let disposed = false;

    async function fetchInitialSystem() {
      try {
        const res = await fetch('/api/system');
        if (!res.ok) throw new Error('Could not reach OblivionOS server.');
        const snap = (await res.json()) as OperatingSystemSnapshot;
        if (!disposed) {
          setSystem(snap);
          setLoading(false);
          setError(null);
        }
      } catch (err) {
        if (!disposed) {
          setError(err instanceof Error ? err.message : 'Unable to load OblivionOS.');
          setLoading(false);
        }
      }
    }

    function connectWebSocket() {
      if (disposed) return;
      const proto = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
      const ws = new WebSocket(`${proto}//${window.location.host}/ws`);
      socketRef.current = ws;

      ws.onopen = () => {
        if (!disposed) {
          setConnected(true);
          setError(null);
        }
      };

      ws.onmessage = (evt) => {
        try {
          const parsed = JSON.parse(String(evt.data)) as WsServerEvent;
          applyServerEvent(parsed);
          setLoading(false);
        } catch {
          // Ignore malformed frame
        }
      };

      ws.onclose = () => {
        if (disposed) return;
        setConnected(false);
        reconnectTimerRef.current = window.setTimeout(connectWebSocket, 2200);
      };

      ws.onerror = () => {
        ws.close();
      };
    }

    void fetchInitialSystem();
    connectWebSocket();

    return () => {
      disposed = true;
      if (reconnectTimerRef.current !== null) {
        window.clearTimeout(reconnectTimerRef.current);
      }
      socketRef.current?.close();
    };
  }, [applyServerEvent]);

  const sendBossDirective = useCallback(async (text: string) => {
    setSendingDirective(true);
    setError(null);
    try {
      const res = await fetch('/api/boss/directive', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ text })
      });
      const data = await res.json();
      if (!res.ok) {
        throw new Error(data.error || 'Jarvis could not accept the directive.');
      }
      if (data.userMessage) {
        applyServerEvent({ type: 'chat:message', payload: data.userMessage as BossChatMessage });
      }
      if (data.bossReply) {
        applyServerEvent({ type: 'chat:message', payload: data.bossReply as BossChatMessage });
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to send directive.');
    } finally {
      setSendingDirective(false);
    }
  }, [applyServerEvent]);

  const sendDirectAgentMessage = useCallback(
    async (agentId: string, text: string) => {
      setSendingDirect(true);
      setError(null);
      try {
        const res = await fetch(`/api/agents/${encodeURIComponent(agentId)}/chat`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ text })
        });
        const data = await res.json();
        if (!res.ok) {
          throw new Error(data.error || 'Agent could not respond right now.');
        }
        if (data.userMessage) {
          applyServerEvent({ type: 'agent:chat', payload: data.userMessage as DirectChatMessage });
        }
        if (data.agentReply) {
          applyServerEvent({ type: 'agent:chat', payload: data.agentReply as DirectChatMessage });
        }
      } catch (err) {
        setError(err instanceof Error ? err.message : 'Failed to message agent.');
      } finally {
        setSendingDirect(false);
      }
    },
    [applyServerEvent]
  );

  const readAgentPersona = useCallback(async (agentId: string): Promise<AgentPersonaDocument> => {
    const res = await fetch(`/api/agents/${encodeURIComponent(agentId)}/persona`);
    const data = await res.json();
    if (!res.ok) throw new Error(data.error || 'Could not load persona.md');
    return data.persona as AgentPersonaDocument;
  }, []);

  const saveAgentPersona = useCallback(
    async (agentId: string, rawMarkdown: string): Promise<AgentPersonaDocument> => {
      const res = await fetch(`/api/agents/${encodeURIComponent(agentId)}/persona`, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ rawMarkdown })
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Could not save persona.md');
      return data.persona as AgentPersonaDocument;
    },
    []
  );

  const probeOllama = useCallback(async (): Promise<OllamaStatus | null> => {
    const res = await fetch('/api/ollama/probe', { method: 'POST' });
    if (!res.ok) return null;
    const data = (await res.json()) as { ollama: OllamaStatus };
    applyServerEvent({ type: 'ollama:status', payload: data.ollama });
    return data.ollama;
  }, [applyServerEvent]);

  const updateOllamaConfig = useCallback(
    async (patch: {
      activeModel?: string;
      numCtx?: number;
      keepAlive?: string;
      preferredEngine?: PreferredEngineMode;
    }) => {
      const res = await fetch('/api/ollama/config', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(patch)
      });
      if (res.ok) {
        const data = (await res.json()) as { ollama: OllamaStatus };
        applyServerEvent({ type: 'ollama:status', payload: data.ollama });
      }
    },
    [applyServerEvent]
  );

  const readWorkspaceFile = useCallback(async (relativePath: string): Promise<string> => {
    const res = await fetch(`/api/workspace/file?path=${encodeURIComponent(relativePath)}`);
    const data = await res.json();
    if (!res.ok) throw new Error(data.error || 'Cannot read file');
    return String(data.content ?? '');
  }, []);

  const writeWorkspaceFile = useCallback(async (relativePath: string, content: string) => {
    const res = await fetch('/api/workspace/file', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ path: relativePath, content })
    });
    const data = await res.json();
    if (!res.ok) throw new Error(data.error || 'Cannot write file');
  }, []);

  const refreshWorkspace = useCallback(async () => {
    const res = await fetch('/api/workspace/files');
    if (res.ok) {
      const data = await res.json();
      applyServerEvent({ type: 'workspace:updated', payload: data.files });
    }
  }, [applyServerEvent]);

  const reloadSkills = useCallback(async () => {
    const res = await fetch('/api/skills');
    if (res.ok) {
      const data = (await res.json()) as { skills: SkillDefinition[] };
      applyServerEvent({ type: 'skills:updated', payload: data.skills });
    }
  }, [applyServerEvent]);

  const createSkill = useCallback(
    async (input: {
      name: string;
      description: string;
      preferredRoles: AgentRole[];
      allowedTools: string[];
      instructions: string;
    }) => {
      const res = await fetch('/api/skills', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(input)
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Failed to create skill');
      await reloadSkills();
    },
    [reloadSkills]
  );

  const toggleAgentSkill = useCallback(async (agentId: string, skillId: string) => {
    const res = await fetch(`/api/agents/${encodeURIComponent(agentId)}/skills/toggle`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ skillId })
    });
    if (res.ok) {
      const data = (await res.json()) as { agent: AgentProfile };
      applyServerEvent({ type: 'agent:updated', payload: data.agent });
    }
  }, [applyServerEvent]);

  const hireAgent = useCallback(
    async (input: {
      name: string;
      title: string;
      role: AgentRole;
      buildingId: string;
      skills: string[];
    }) => {
      const res = await fetch('/api/agents', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(input)
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Failed to recruit agent');
      applyServerEvent({ type: 'agent:updated', payload: data.agent as AgentProfile });
    },
    [applyServerEvent]
  );

  const toggleGate = useCallback(async (enabled: boolean) => {
    const res = await fetch('/api/gate/toggle', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ enabled })
    });
    if (res.ok) {
      const data = await res.json();
      applyServerEvent({ type: 'gate:updated', payload: data });
    }
  }, [applyServerEvent]);

  const decideGateProposal = useCallback(async (proposalId: string, decision: 'approve' | 'reject') => {
    const res = await fetch(`/api/gate/${encodeURIComponent(proposalId)}/decide`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ decision })
    });
    const data = await res.json();
    if (!res.ok) {
      setError(data.error || 'Could not process Gate decision.');
      return;
    }
    if (data.message) {
      applyServerEvent({ type: 'chat:message', payload: data.message as BossChatMessage });
    }
  }, [applyServerEvent]);

  const runWatchdogCheck = useCallback(async () => {
    const res = await fetch('/api/watchdog/check', { method: 'POST' });
    if (res.ok) {
      const data = await res.json();
      applyServerEvent({ type: 'watchdog:updated', payload: data.heartbeats });
    }
  }, [applyServerEvent]);

  return {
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
  };
}
