import fs from 'fs';
import path from 'path';
import type { AgentRole, SkillDefinition } from '../src/shared/types.ts';
import { SKILLS_DIR } from './storage.ts';

const VALID_ROLES = new Set<AgentRole>(['boss', 'builder', 'librarian', 'clerk', 'scout', 'specialist']);

function parseSkillMarkdown(fileName: string, raw: string): SkillDefinition | null {
  const fmMatch = raw.match(/^---\s*\n([\s\S]*?)\n---\s*\n?([\s\S]*)$/);
  const fallbackId = fileName.replace(/\.md$/i, '').toLowerCase().replace(/[^a-z0-9-_]/g, '-');

  if (!fmMatch) {
    return {
      id: fallbackId,
      name: fallbackId,
      description: 'Custom local skill file.',
      preferredRoles: ['specialist'],
      allowedTools: ['fs_list', 'fs_read', 'fs_write'],
      instructions: raw.trim(),
      fileName
    };
  }

  const headerLines = fmMatch[1].split('\n');
  const meta: Record<string, string> = {};
  for (const line of headerLines) {
    const idx = line.indexOf(':');
    if (idx > 0) {
      const key = line.slice(0, idx).trim();
      const val = line.slice(idx + 1).trim();
      meta[key] = val;
    }
  }

  const preferredRoles = (meta.preferredRoles || 'specialist')
    .split(',')
    .map((r) => r.trim().toLowerCase() as AgentRole)
    .filter((r) => VALID_ROLES.has(r));

  const allowedTools = (meta.allowedTools || 'fs_list, fs_read')
    .split(',')
    .map((t) => t.trim())
    .filter(Boolean);

  return {
    id: (meta.id || fallbackId).toLowerCase().replace(/[^a-z0-9-_]/g, '-'),
    name: meta.name || fallbackId,
    description: meta.description || 'Local guild skill.',
    preferredRoles: preferredRoles.length > 0 ? preferredRoles : ['specialist'],
    allowedTools,
    instructions: fmMatch[2].trim(),
    fileName
  };
}

export function loadSkillsFromDisk(): SkillDefinition[] {
  if (!fs.existsSync(SKILLS_DIR)) {
    fs.mkdirSync(SKILLS_DIR, { recursive: true });
  }
  const files = fs
    .readdirSync(SKILLS_DIR)
    .filter((f) => f.endsWith('.md'))
    .sort();

  const skills: SkillDefinition[] = [];
  for (const fileName of files) {
    const resolved = path.resolve(SKILLS_DIR, fileName);
    if (!resolved.startsWith(SKILLS_DIR + path.sep)) continue;
    try {
      const raw = fs.readFileSync(resolved, 'utf8');
      const parsed = parseSkillMarkdown(fileName, raw);
      if (parsed) skills.push(parsed);
    } catch {
      // Skip malformed skill file safely
    }
  }
  return skills;
}

export function createSkillMarkdownFile(input: {
  name: string;
  description: string;
  preferredRoles: AgentRole[];
  allowedTools: string[];
  instructions: string;
}): SkillDefinition {
  const slug = input.name
    .toLowerCase()
    .trim()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 40);

  if (!slug) {
    throw new Error('Skill name must contain letters or numbers.');
  }

  const fileName = `${slug}.md`;
  const targetPath = path.resolve(SKILLS_DIR, fileName);
  if (!targetPath.startsWith(SKILLS_DIR + path.sep)) {
    throw new Error('Invalid skill file path.');
  }

  const roles = input.preferredRoles.filter((r) => VALID_ROLES.has(r));
  const safeRoles = roles.length > 0 ? roles : (['specialist'] as AgentRole[]);
  const safeTools = input.allowedTools
    .map((t) => t.trim())
    .filter((t) => /^[a-z_]+$/.test(t));

  const content = `---
id: ${slug}
name: ${input.name.trim().slice(0, 60)}
description: ${input.description.trim().slice(0, 200)}
preferredRoles: ${safeRoles.join(', ')}
allowedTools: ${(safeTools.length > 0 ? safeTools : ['fs_list', 'fs_read', 'fs_write']).join(', ')}
---
${input.instructions.trim().slice(0, 2000)}
`;

  fs.mkdirSync(SKILLS_DIR, { recursive: true });
  fs.writeFileSync(targetPath, content, 'utf8');

  return {
    id: slug,
    name: input.name.trim().slice(0, 60),
    description: input.description.trim().slice(0, 200),
    preferredRoles: safeRoles,
    allowedTools: safeTools.length > 0 ? safeTools : ['fs_list', 'fs_read', 'fs_write'],
    instructions: input.instructions.trim().slice(0, 2000),
    fileName
  };
}
