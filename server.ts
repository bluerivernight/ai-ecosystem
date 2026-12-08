import 'dotenv/config';
import express from 'express';
import fs from 'fs';
import http from 'http';
import path from 'path';
import { WebSocket, WebSocketServer } from 'ws';
import { MCP_TOOLS, callMcpTool, listWorkspaceRecursive, resolveSandboxedPath } from './server/mcpTools.ts';
import { OperatingSystemOrchestrator } from './server/orchestrator.ts';
import { Updater } from './server/updater.ts';
import * as crashLog from './server/crashLog.ts';
import type { AgentRole } from './src/shared/types.ts';

const PORT = Number(process.env.PORT || 3000);
const IS_PROD = process.env.NODE_ENV === 'production';
const IS_HEADLESS = process.env.HEADLESS === '1';

async function bootstrap() {
  const app = express();
  app.use(express.json({ limit: '256kb' }));

  const orchestrator = new OperatingSystemOrchestrator();
  orchestrator.start();

  const updater = new Updater();
  updater.start();

  // Crash logging
  process.on('uncaughtException', (err) => {
    const file = crashLog.writeCrash('uncaughtException', err);
    console.error(`[OblivionOS] uncaught exception${file ? ` (report: ${file})` : ''}:`, err);
    process.exit(1);
  });
  process.on('unhandledRejection', (err) => {
    const file = crashLog.writeCrash('unhandledRejection', err);
    console.error(`[OblivionOS] unhandled rejection (keeps running)${file ? ` (report: ${file})` : ''}:`, err);
  });

  // --- REST API ---

  app.get('/api/health', (_req, res) => {
    res.json({
      ok: true,
      runtime: orchestrator.getRuntimeInfo(),
      ollama: orchestrator.getSnapshot().ollama
    });
  });

  app.get('/api/update', (_req, res) => {
    res.json(updater.get());
  });

  app.get('/api/diagnostics', (_req, res) => {
    res.json({
      version: updater.get().current,
      uptimeSeconds: Math.round(process.uptime()),
      node: process.version,
      platform: `${process.platform} ${process.arch}`,
      memoryRssMb: Math.round(process.memoryUsage().rss / 1048576),
      update: updater.get(),
      crashFiles: crashLog.crashFiles(),
      recentLog: crashLog.recentLogLines(80)
    });
  });

  app.get('/api/system', (_req, res) => {
    res.json(orchestrator.getSnapshot());
  });

  app.get('/api/world', (_req, res) => {
    res.json(orchestrator.getSnapshot());
  });

  // Single point of contact: All user directives go strictly to Jarvis (Lead AI)
  app.post('/api/boss/directive', async (req, res) => {
    try {
      const text = typeof req.body?.text === 'string' ? req.body.text : '';
      if (!text.trim()) {
        res.status(400).json({ error: 'Directive text is required.' });
        return;
      }
      const result = await orchestrator.handleUserDirective(text);
      res.json(result);
    } catch (err) {
      res.status(400).json({ error: err instanceof Error ? err.message : 'Failed to process directive.' });
    }
  });

  // Role 04: The Gate — human approval lives outside the agents
  app.post('/api/gate/toggle', (req, res) => {
    const enabled = Boolean(req.body?.enabled);
    const state = orchestrator.setGateEnabled(enabled);
    res.json(state);
  });

  app.post('/api/gate/:proposalId/decide', async (req, res) => {
    try {
      const decision = req.body?.decision === 'reject' ? 'reject' : 'approve';
      const result = await orchestrator.decideGateProposal(req.params.proposalId, decision);
      res.json(result);
    } catch (err) {
      res.status(400).json({ error: err instanceof Error ? err.message : 'Failed to process Gate decision.' });
    }
  });

  // Role 05: The Watchdog — verify proof-of-life heartbeat files
  app.post('/api/watchdog/check', (_req, res) => {
    const heartbeats = orchestrator.runWatchdogCheck();
    res.json({ heartbeats });
  });

  // Workspace sandbox inspection & safe starter note creation
  app.get('/api/workspace/files', (_req, res) => {
    res.json({ files: listWorkspaceRecursive() });
  });

  app.get('/api/workspace/file', (req, res) => {
    try {
      const rel = typeof req.query.path === 'string' ? req.query.path : '';
      if (!rel) {
        res.status(400).json({ error: 'Query parameter "path" is required.' });
        return;
      }
      const target = resolveSandboxedPath(rel);
      if (!fs.existsSync(target) || fs.statSync(target).isDirectory()) {
        res.status(404).json({ error: 'File not found in workspace.' });
        return;
      }
      const content = fs.readFileSync(target, 'utf8').slice(0, 65_536);
      res.json({ path: rel, content });
    } catch (err) {
      res.status(400).json({ error: err instanceof Error ? err.message : 'Cannot read workspace file.' });
    }
  });

  app.post('/api/workspace/file', async (req, res) => {
    try {
      const rel = typeof req.body?.path === 'string' ? req.body.path : '';
      const content = typeof req.body?.content === 'string' ? req.body.content : '';
      const result = await callMcpTool('fs_write', { path: rel, content });
      if (!result.ok) {
        res.status(400).json({ error: result.output });
        return;
      }
      orchestrator.notifyWorkspaceChanged();
      res.json({ ok: true, path: result.affectedFile, output: result.output });
    } catch (err) {
      res.status(400).json({ error: err instanceof Error ? err.message : 'Cannot write workspace file.' });
    }
  });

  // Skills folder management
  app.get('/api/skills', (_req, res) => {
    res.json({ skills: orchestrator.reloadSkills() });
  });

  app.post('/api/skills', (req, res) => {
    try {
      const name = typeof req.body?.name === 'string' ? req.body.name : '';
      const description = typeof req.body?.description === 'string' ? req.body.description : '';
      const instructions = typeof req.body?.instructions === 'string' ? req.body.instructions : '';
      const preferredRoles = Array.isArray(req.body?.preferredRoles)
        ? (req.body.preferredRoles as AgentRole[])
        : (['specialist'] as AgentRole[]);
      const allowedTools = Array.isArray(req.body?.allowedTools)
        ? req.body.allowedTools.map(String)
        : ['fs_list', 'fs_read', 'fs_write'];

      const skill = orchestrator.createSkill({
        name,
        description,
        preferredRoles,
        allowedTools,
        instructions
      });
      res.status(201).json({ skill });
    } catch (err) {
      res.status(400).json({ error: err instanceof Error ? err.message : 'Failed to create skill.' });
    }
  });

  // Guild roster management (assign skills, hire custom employee under the Boss)
  app.post('/api/agents/:agentId/skills/toggle', (req, res) => {
    try {
      const skillId = typeof req.body?.skillId === 'string' ? req.body.skillId : '';
      const updated = orchestrator.toggleAgentSkill(req.params.agentId, skillId);
      res.json({ agent: updated });
    } catch (err) {
      res.status(400).json({ error: err instanceof Error ? err.message : 'Failed to toggle skill.' });
    }
  });

  // Direct 1-on-1 chat with any individual agent (Friday, Edith, Karen, Jocasta, etc.)
  app.post('/api/agents/:agentId/chat', async (req, res) => {
    try {
      const text = typeof req.body?.text === 'string' ? req.body.text : '';
      if (!text.trim()) {
        res.status(400).json({ error: 'Message text is required.' });
        return;
      }
      const result = await orchestrator.handleDirectAgentChat(req.params.agentId, text);
      res.json(result);
    } catch (err) {
      res.status(400).json({ error: err instanceof Error ? err.message : 'Failed to message agent.' });
    }
  });

  // Per-agent persona.md read & live edit endpoints (HTML comments auto-stripped before LLM calls)
  app.get('/api/agents/:agentId/persona', (req, res) => {
    try {
      const persona = orchestrator.getAgentPersona(req.params.agentId);
      res.json({ persona });
    } catch (err) {
      res.status(404).json({ error: err instanceof Error ? err.message : 'Persona not found.' });
    }
  });

  app.put('/api/agents/:agentId/persona', (req, res) => {
    try {
      const rawMarkdown = typeof req.body?.rawMarkdown === 'string' ? req.body.rawMarkdown : '';
      const persona = orchestrator.updateAgentPersona(req.params.agentId, rawMarkdown);
      res.json({ persona });
    } catch (err) {
      res.status(400).json({ error: err instanceof Error ? err.message : 'Failed to update persona.' });
    }
  });

  app.post('/api/agents', (req, res) => {
    try {
      const name = typeof req.body?.name === 'string' ? req.body.name : '';
      const title = typeof req.body?.title === 'string' ? req.body.title : 'System Specialist';
      const role = (typeof req.body?.role === 'string' ? req.body.role : 'specialist') as AgentRole;
      const buildingId = typeof req.body?.buildingId === 'string' ? req.body.buildingId : 'workshop-fab';
      const skills = Array.isArray(req.body?.skills) ? req.body.skills.map(String) : [];

      const agent = orchestrator.hireAgent({ name, title, role, buildingId, skills });
      res.status(201).json({ agent });
    } catch (err) {
      res.status(400).json({ error: err instanceof Error ? err.message : 'Failed to recruit agent.' });
    }
  });

  // Local Ollama auto-detect & low-RAM settings
  app.post('/api/ollama/probe', async (_req, res) => {
    const status = await orchestrator.refreshOllamaStatus();
    res.json({ ollama: status });
  });

  app.post('/api/ollama/config', (req, res) => {
    const activeModel = typeof req.body?.activeModel === 'string' ? req.body.activeModel : undefined;
    const numCtx = typeof req.body?.numCtx === 'number' ? req.body.numCtx : undefined;
    const keepAlive = typeof req.body?.keepAlive === 'string' ? req.body.keepAlive : undefined;
    const rawEngine = typeof req.body?.preferredEngine === 'string' ? req.body.preferredEngine : undefined;
    const preferredEngine =
      rawEngine === 'auto' || rawEngine === 'gemini' || rawEngine === 'ollama' || rawEngine === 'local-rule-engine'
        ? rawEngine
        : undefined;
    const status = orchestrator.configureOllama({ activeModel, numCtx, keepAlive, preferredEngine });
    res.json({ ollama: status });
  });

  // MCP-compatible JSON-RPC 2.0 tool endpoint (list_tools & call_tool)
  app.post('/api/mcp', async (req, res) => {
    const { id = null, method, params } = req.body || {};
    if (method === 'tools/list') {
      res.json({ jsonrpc: '2.0', id, result: { tools: MCP_TOOLS } });
      return;
    }
    if (method === 'tools/call') {
      const toolName = typeof params?.name === 'string' ? params.name : '';
      const args = params?.arguments && typeof params.arguments === 'object' ? params.arguments : {};
      const execResult = await callMcpTool(toolName, args);
      if (execResult.affectedFile) {
        orchestrator.notifyWorkspaceChanged();
      }
      res.json({
        jsonrpc: '2.0',
        id,
        result: {
          isError: !execResult.ok,
          content: [{ type: 'text', text: execResult.output }],
          durationMs: execResult.durationMs
        }
      });
      return;
    }
    res.status(400).json({
      jsonrpc: '2.0',
      id,
      error: { code: -32601, message: 'Unsupported MCP method. Use tools/list or tools/call.' }
    });
  });

  // --- Single HTTP + WebSocket Server on Port 3000 ---
  const server = http.createServer(app);
  const wss = new WebSocketServer({ noServer: true });

  server.on('upgrade', (request, socket, head) => {
    try {
      const pathname = new URL(request.url || '/', 'http://localhost').pathname;
      if (pathname === '/ws') {
        wss.handleUpgrade(request, socket, head, (ws) => {
          wss.emit('connection', ws, request);
        });
      }
    } catch {
      socket.destroy();
    }
  });

  // --- Frontend Serving (Static dist in prod/headless, Vite middleware in dev) ---
  const distDir = path.resolve(process.cwd(), 'dist');
  if (IS_PROD || IS_HEADLESS) {
    if (fs.existsSync(distDir)) {
      app.use(express.static(distDir));
      app.get('*', (_req, res) => {
        res.sendFile(path.join(distDir, 'index.html'));
      });
    } else {
      app.get('/', (_req, res) => {
        res.json({
          name: 'OblivionOS Headless Agent Runtime',
          status: 'running',
          tip: 'Run "npm run build" to serve the web Map UI alongside headless mode.'
        });
      });
    }
  } else {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: {
        middlewareMode: true,
        hmr: false,
        ws: false
      },
      appType: 'spa'
    });
    app.use(vite.middlewares);
  }

  const unsubscribe = orchestrator.subscribe((event) => {
    const serialized = JSON.stringify(event);
    for (const client of wss.clients) {
      if (client.readyState === WebSocket.OPEN) {
        client.send(serialized);
      }
    }
  });

  wss.on('connection', (socket) => {
    // Immediate authoritative initial sync
    socket.send(
      JSON.stringify({
        type: 'system:init',
        payload: orchestrator.getSnapshot()
      })
    );
  });

  const gracefulShutdown = () => {
    updater.stop();
    unsubscribe();
    orchestrator.stop();
    wss.close();
    server.close(() => process.exit(0));
  };

  process.on('SIGINT', gracefulShutdown);
  process.on('SIGTERM', gracefulShutdown);

  server.listen(PORT, '0.0.0.0', () => {
    console.log(
      `[OblivionOS] Listening on http://0.0.0.0:${PORT} (${IS_HEADLESS ? 'headless 24/7 mode' : IS_PROD ? 'production' : 'development'})`
    );
  });
}

bootstrap().catch((err) => {
  console.error('[OblivionOS] Fatal startup error:', err);
  process.exit(1);
});
