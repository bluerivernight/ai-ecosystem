import { execFile } from 'child_process';
import fs from 'fs';
import os from 'os';
import path from 'path';
import { promisify } from 'util';
import type { McpToolSchema, WorkspaceFileEntry } from '../src/shared/types.ts';
import { WORKSPACE_DIR } from './storage.ts';

const execFileAsync = promisify(execFile);

const MAX_READ_BYTES = 32_768;
const MAX_WRITE_BYTES = 65_536;
const MAX_SHELL_OUTPUT = 8_192;
const SHELL_TIMEOUT_MS = 5_000;

/**
 * Resolves a user/agent relative path strictly inside WORKSPACE_DIR.
 * Enforces path.resolve + trailing path.sep boundary to block path traversal.
 */
export function resolveSandboxedPath(relativePath: string): string {
  const cleaned = String(relativePath || '').replace(/^\/+/, '').trim();
  const baseWithSep = WORKSPACE_DIR.endsWith(path.sep) ? WORKSPACE_DIR : WORKSPACE_DIR + path.sep;
  if (!cleaned || cleaned === '.') {
    return WORKSPACE_DIR;
  }
  const resolved = path.resolve(WORKSPACE_DIR, cleaned);
  if (resolved !== WORKSPACE_DIR && !resolved.startsWith(baseWithSep)) {
    throw new Error('Blocked: requested path escapes the sandboxed workspace directory.');
  }
  return resolved;
}

export function listWorkspaceRecursive(baseDir = WORKSPACE_DIR, prefix = ''): WorkspaceFileEntry[] {
  if (!fs.existsSync(baseDir)) return [];
  const entries = fs.readdirSync(baseDir, { withFileTypes: true }).sort((a, b) => a.name.localeCompare(b.name));
  const results: WorkspaceFileEntry[] = [];

  for (const entry of entries) {
    if (entry.name.startsWith('.')) continue;
    const rel = prefix ? `${prefix}/${entry.name}` : entry.name;
    const full = path.join(baseDir, entry.name);
    const stat = fs.statSync(full);

    if (entry.isDirectory()) {
      results.push({
        relativePath: rel,
        name: entry.name,
        sizeBytes: 0,
        updatedAt: stat.mtime.toISOString(),
        isDirectory: true
      });
      results.push(...listWorkspaceRecursive(full, rel));
    } else {
      results.push({
        relativePath: rel,
        name: entry.name,
        sizeBytes: stat.size,
        updatedAt: stat.mtime.toISOString(),
        isDirectory: false
      });
    }
  }
  return results;
}

export const MCP_TOOLS: McpToolSchema[] = [
  {
    name: 'fs_list',
    description: 'List files and subdirectories inside the sandboxed workspace.',
    inputSchema: { subdir: 'optional relative directory path inside workspace' }
  },
  {
    name: 'fs_read',
    description: 'Read UTF-8 text contents of a file inside the sandboxed workspace.',
    inputSchema: { path: 'relative file path inside workspace' }
  },
  {
    name: 'fs_write',
    description: 'Create or overwrite a file inside the sandboxed workspace.',
    inputSchema: { path: 'relative file path', content: 'UTF-8 text content' }
  },
  {
    name: 'fs_append',
    description: 'Append text to an existing or new file inside the sandboxed workspace.',
    inputSchema: { path: 'relative file path', content: 'text to append' }
  },
  {
    name: 'fs_search',
    description: 'Search case-insensitively for a keyword across workspace text files.',
    inputSchema: { query: 'search keyword' }
  },
  {
    name: 'shell_safe',
    description: 'Run an allowlisted, non-destructive local command (system-info, node-version, run-workspace-script, line-count).',
    inputSchema: {
      action: 'system-info | node-version | run-workspace-script | line-count',
      targetPath: 'optional relative workspace file path for run-workspace-script or line-count'
    }
  }
];

export interface McpToolExecutionResult {
  ok: boolean;
  output: string;
  affectedFile?: string;
  durationMs: number;
}

export async function callMcpTool(
  toolName: string,
  args: Record<string, unknown>
): Promise<McpToolExecutionResult> {
  const started = Date.now();
  try {
    switch (toolName) {
      case 'fs_list': {
        const subdir = typeof args.subdir === 'string' ? args.subdir : '';
        const targetDir = resolveSandboxedPath(subdir);
        if (!fs.existsSync(targetDir)) {
          return { ok: true, output: 'Directory is empty or does not exist yet.', durationMs: Date.now() - started };
        }
        const files = listWorkspaceRecursive(targetDir, subdir.replace(/^\/+|\/+$/g, ''));
        const formatted = files
          .filter((f) => !f.isDirectory)
          .map((f) => `${f.relativePath} (${f.sizeBytes} bytes)`)
          .join('\n');
        return {
          ok: true,
          output: formatted || '(no files in workspace)',
          durationMs: Date.now() - started
        };
      }

      case 'fs_read': {
        const rel = typeof args.path === 'string' ? args.path : '';
        if (!rel) throw new Error('Missing required "path" argument.');
        const target = resolveSandboxedPath(rel);
        if (!fs.existsSync(target) || fs.statSync(target).isDirectory()) {
          throw new Error(`File not found: ${rel}`);
        }
        const buf = fs.readFileSync(target);
        const sliced = buf.subarray(0, MAX_READ_BYTES).toString('utf8');
        const note = buf.length > MAX_READ_BYTES ? `\n... [truncated ${buf.length - MAX_READ_BYTES} bytes]` : '';
        return {
          ok: true,
          output: sliced + note,
          durationMs: Date.now() - started
        };
      }

      case 'fs_write': {
        const rel = typeof args.path === 'string' ? args.path : '';
        const content = typeof args.content === 'string' ? args.content : '';
        if (!rel) throw new Error('Missing required "path" argument.');
        if (Buffer.byteLength(content, 'utf8') > MAX_WRITE_BYTES) {
          throw new Error(`Content exceeds ${MAX_WRITE_BYTES} byte sandbox limit.`);
        }
        const target = resolveSandboxedPath(rel);
        if (target === WORKSPACE_DIR) {
          throw new Error('Target must be a file path inside workspace.');
        }
        fs.mkdirSync(path.dirname(target), { recursive: true });
        fs.writeFileSync(target, content, 'utf8');
        const normalizedRel = path.relative(WORKSPACE_DIR, target).replace(/\\/g, '/');
        return {
          ok: true,
          output: `Wrote ${Buffer.byteLength(content, 'utf8')} bytes to ${normalizedRel}`,
          affectedFile: normalizedRel,
          durationMs: Date.now() - started
        };
      }

      case 'fs_append': {
        const rel = typeof args.path === 'string' ? args.path : '';
        const content = typeof args.content === 'string' ? args.content : '';
        if (!rel) throw new Error('Missing required "path" argument.');
        const target = resolveSandboxedPath(rel);
        if (target === WORKSPACE_DIR) {
          throw new Error('Target must be a file path inside workspace.');
        }
        fs.mkdirSync(path.dirname(target), { recursive: true });
        const prefix = fs.existsSync(target) && fs.readFileSync(target, 'utf8').endsWith('\n') ? '' : '\n';
        fs.appendFileSync(target, prefix + content + (content.endsWith('\n') ? '' : '\n'), 'utf8');
        const normalizedRel = path.relative(WORKSPACE_DIR, target).replace(/\\/g, '/');
        return {
          ok: true,
          output: `Appended entry to ${normalizedRel}`,
          affectedFile: normalizedRel,
          durationMs: Date.now() - started
        };
      }

      case 'fs_search': {
        const query = typeof args.query === 'string' ? args.query.trim().toLowerCase() : '';
        if (!query) throw new Error('Missing required "query" argument.');
        const files = listWorkspaceRecursive().filter((f) => !f.isDirectory);
        const hits: string[] = [];
        for (const f of files) {
          if (f.sizeBytes > MAX_READ_BYTES) continue;
          const full = resolveSandboxedPath(f.relativePath);
          const lines = fs.readFileSync(full, 'utf8').split('\n');
          lines.forEach((line, idx) => {
            if (line.toLowerCase().includes(query) && hits.length < 25) {
              hits.push(`${f.relativePath}:${idx + 1}: ${line.trim().slice(0, 120)}`);
            }
          });
        }
        return {
          ok: true,
          output: hits.length > 0 ? hits.join('\n') : `No matches found for "${query}".`,
          durationMs: Date.now() - started
        };
      }

      case 'shell_safe': {
        const action = typeof args.action === 'string' ? args.action : 'system-info';
        if (action === 'system-info') {
          const totalMb = Math.round(os.totalmem() / (1024 * 1024));
          const freeMb = Math.round(os.freemem() / (1024 * 1024));
          const rssMb = Math.round(process.memoryUsage().rss / (1024 * 1024));
          return {
            ok: true,
            output: `Host RAM: ${freeMb} MB free / ${totalMb} MB total · OblivionOS RSS: ${rssMb} MB · CPUs: ${os.cpus().length} · Node: ${process.version}`,
            durationMs: Date.now() - started
          };
        }

        if (action === 'node-version') {
          const { stdout } = await execFileAsync(process.execPath, ['-v'], {
            shell: false,
            timeout: SHELL_TIMEOUT_MS,
            maxBuffer: MAX_SHELL_OUTPUT
          });
          return {
            ok: true,
            output: `Node runtime verified: ${stdout.trim()}`,
            durationMs: Date.now() - started
          };
        }

        if (action === 'line-count') {
          const targetRel = typeof args.targetPath === 'string' ? args.targetPath : '';
          if (!targetRel) throw new Error('line-count requires targetPath.');
          const full = resolveSandboxedPath(targetRel);
          if (!fs.existsSync(full) || fs.statSync(full).isDirectory()) {
            throw new Error(`File not found: ${targetRel}`);
          }
          const text = fs.readFileSync(full, 'utf8');
          const lines = text.split('\n').length;
          const words = text.trim() ? text.trim().split(/\s+/).length : 0;
          return {
            ok: true,
            output: `${targetRel}: ${lines} lines, ${words} words, ${Buffer.byteLength(text, 'utf8')} bytes`,
            durationMs: Date.now() - started
          };
        }

        if (action === 'run-workspace-script') {
          const targetRel = typeof args.targetPath === 'string' ? args.targetPath : '';
          if (!targetRel || !/\.(js|mjs|cjs)$/i.test(targetRel)) {
            throw new Error('run-workspace-script only allows .js/.mjs/.cjs files inside workspace.');
          }
          const full = resolveSandboxedPath(targetRel);
          if (!fs.existsSync(full) || fs.statSync(full).isDirectory()) {
            throw new Error(`Script not found: ${targetRel}`);
          }
          const { stdout, stderr } = await execFileAsync(process.execPath, [full], {
            cwd: WORKSPACE_DIR,
            shell: false,
            timeout: SHELL_TIMEOUT_MS,
            maxBuffer: MAX_SHELL_OUTPUT,
            env: { NODE_ENV: 'sandbox', PATH: process.env.PATH || '' }
          });
          const combined = (stdout || stderr || '(script exited cleanly with no output)').trim().slice(0, 1200);
          return {
            ok: true,
            output: combined,
            durationMs: Date.now() - started
          };
        }

        throw new Error(`Disallowed shell_safe action "${action}". Allowed: system-info, node-version, line-count, run-workspace-script.`);
      }

      default:
        throw new Error(`Unknown MCP tool: ${toolName}`);
    }
  } catch (err) {
    return {
      ok: false,
      output: err instanceof Error ? err.message : 'Tool execution error',
      durationMs: Date.now() - started
    };
  }
}
