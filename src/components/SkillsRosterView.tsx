import React, { useState } from 'react';
import { BookPlus, RefreshCw, UserPlus } from 'lucide-react';
import type {
  AgentProfile,
  AgentRole,
  SkillDefinition,
  SystemSectorDefinition
} from '../shared/types.ts';

interface SkillsRosterViewProps {
  agents: AgentProfile[];
  sectors: SystemSectorDefinition[];
  skills: SkillDefinition[];
  onReloadSkills: () => Promise<void>;
  onCreateSkill: (input: {
    name: string;
    description: string;
    preferredRoles: AgentRole[];
    allowedTools: string[];
    instructions: string;
  }) => Promise<void>;
  onToggleAgentSkill: (agentId: string, skillId: string) => Promise<void>;
  onHireAgent: (input: {
    name: string;
    title: string;
    role: AgentRole;
    buildingId: string;
    skills: string[];
  }) => Promise<void>;
}

const TOOL_OPTIONS = ['fs_list', 'fs_read', 'fs_write', 'fs_append', 'fs_search', 'shell_safe'];

export function SkillsRosterView({
  agents,
  sectors,
  skills,
  onReloadSkills,
  onCreateSkill,
  onToggleAgentSkill,
  onHireAgent
}: SkillsRosterViewProps) {
  const [skillName, setSkillName] = useState('');
  const [skillDesc, setSkillDesc] = useState('');
  const [skillRole, setSkillRole] = useState<AgentRole>('librarian');
  const [skillTools, setSkillTools] = useState<string[]>(['fs_list', 'fs_read', 'fs_write']);
  const [skillBody, setSkillBody] = useState('');
  const [skillFeedback, setSkillFeedback] = useState<string | null>(null);

  const [empName, setEmpName] = useState('');
  const [empTitle, setEmpTitle] = useState('');
  const [empRole, setEmpRole] = useState<AgentRole>('specialist');
  const [empBuilding, setEmpBuilding] = useState('workshop-fab');
  const [empSkills, setEmpSkills] = useState<string[]>(['research-notes']);
  const [empFeedback, setEmpFeedback] = useState<string | null>(null);

  const handleAddSkill = async (e: React.FormEvent) => {
    e.preventDefault();
    setSkillFeedback(null);
    try {
      await onCreateSkill({
        name: skillName,
        description: skillDesc || 'Custom Markdown operative skill.',
        preferredRoles: [skillRole],
        allowedTools: skillTools,
        instructions: skillBody || 'Complete the task cleanly inside workspace/ and report back to Jarvis.'
      });
      setSkillName('');
      setSkillDesc('');
      setSkillBody('');
      setSkillFeedback('Saved new Markdown skill file to ./skills/ and reloaded catalog.');
    } catch (err) {
      setSkillFeedback(err instanceof Error ? err.message : 'Could not save skill.');
    }
  };

  const handleHire = async (e: React.FormEvent) => {
    e.preventDefault();
    setEmpFeedback(null);
    try {
      await onHireAgent({
        name: empName,
        title: empTitle || 'Room Specialist',
        role: empRole,
        buildingId: empBuilding,
        skills: empSkills
      });
      setEmpName('');
      setEmpTitle('');
      setEmpFeedback('Added new AI resident! They are now live in their assigned room reporting to Jarvis.');
    } catch (err) {
      setEmpFeedback(err instanceof Error ? err.message : 'Could not recruit operative.');
    }
  };

  const toggleTool = (tool: string) => {
    setSkillTools((prev) => (prev.includes(tool) ? prev.filter((t) => t !== tool) : [...prev, tool]));
  };

  return (
    <main className="flex-1 overflow-y-auto">
      <div className="max-w-[1440px] mx-auto px-6 py-6 space-y-8">
        <div className="flex flex-wrap items-end justify-between gap-4 pb-5 border-b border-[#2D2627]">
          <div>
            <h1 className="font-mono text-xl font-bold uppercase tracking-wide text-[#F2ECEA]">
              Rooms, Operatives & Skills
            </h1>
            <p className="text-xs font-mono text-[#9B918D] mt-1">
              Manage Markdown skills in <code className="bg-[#241E20] px-1.5 py-0.5 rounded text-[#48FF3B]">./skills/</code> and assign room operatives reporting to The Bridge.
            </p>
          </div>
          <button
            type="button"
            onClick={() => void onReloadSkills()}
            className="px-3.5 py-2 text-xs font-mono text-[#F2ECEA] bg-[#201B1C] border border-[#383031] hover:border-[#FF6A24] rounded inline-flex items-center gap-1.5 whitespace-nowrap cursor-pointer"
          >
            <RefreshCw className="w-3.5 h-3.5" />
            Reload Skills
          </button>
        </div>

        <section className="space-y-4">
          <h2 className="font-mono text-sm font-bold uppercase tracking-wider text-[#F2ECEA]">
            Active Operatives ({agents.length})
          </h2>
          <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4">
            {agents.map((agent) => {
              const bldg = sectors.find((b) => b.id === agent.buildingId);
              return (
                <div
                  key={agent.id}
                  className="bg-[#1D1819] border border-[#342C2D] rounded p-4 flex flex-col gap-3"
                >
                  <div className="flex items-center gap-3">
                    {agent.portraitUrl ? (
                      <img
                        src={agent.portraitUrl}
                        alt={agent.name}
                        referrerPolicy="no-referrer"
                        className="w-12 h-12 rounded-full object-cover object-top border-2 shrink-0 bg-[#241E20]"
                        style={{ borderColor: agent.accentColor }}
                      />
                    ) : (
                      <div
                        className="w-12 h-12 rounded-full flex items-center justify-center text-white font-mono font-bold shrink-0"
                        style={{ backgroundColor: agent.shirtColor }}
                      >
                        {agent.name.slice(0, 1)}
                      </div>
                    )}
                    <div className="min-w-0">
                      <div className="text-[10px] font-mono uppercase text-[#FF6A24]">
                        {bldg?.name || 'Complex'}
                      </div>
                      <div className="text-sm font-mono font-semibold text-[#F2ECEA] truncate">
                        {agent.name} · {agent.title}
                      </div>
                      <div className="text-xs font-mono text-[#9B918D] truncate">
                        <span className="text-[#48FF3B] uppercase">{agent.state}</span> · <span className="tabular-nums">{agent.completedTasks} jobs</span>
                      </div>
                    </div>
                  </div>

                  <div className="pt-2 border-t border-[#2D2627]">
                    <div className="text-[10px] font-mono uppercase text-[#8C817E] mb-2">Toggle Skills</div>
                    <div className="flex flex-wrap gap-1.5">
                      {skills.map((skill) => {
                        const assigned = agent.skills.includes(skill.id);
                        return (
                          <button
                            key={skill.id}
                            type="button"
                            onClick={() => void onToggleAgentSkill(agent.id, skill.id)}
                            className={`px-2.5 py-1 text-xs font-mono rounded border transition-colors cursor-pointer ${
                              assigned
                                ? 'bg-[#FF6A24] text-[#141112] font-semibold border-[#FF6A24]'
                                : 'bg-[#141112] text-[#B8ADA9] border-[#342C2D] hover:border-[#FF6A24] hover:text-white'
                            }`}
                          >
                            {skill.name}
                          </button>
                        );
                      })}
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
        </section>

        <section className="space-y-4">
          <h2 className="font-mono text-sm font-bold uppercase tracking-wider text-[#F2ECEA]">
            Loaded Skill Files ({skills.length})
          </h2>
          <div className="bg-[#1D1819] border border-[#342C2D] rounded divide-y divide-[#292224]">
            {skills.map((skill) => (
              <div key={skill.id} className="p-4 flex flex-col md:flex-row md:items-start justify-between gap-3">
                <div className="space-y-1">
                  <div className="flex items-center gap-2 text-sm font-mono font-semibold text-[#F2ECEA]">
                    <span>{skill.name}</span>
                    <span className="text-xs font-normal text-[#48FF3B]">
                      skills/{skill.fileName}
                    </span>
                  </div>
                  <p className="text-xs text-[#D4CBC7]">{skill.description}</p>
                  <p className="text-xs text-[#8C817E] font-mono">
                    Tools: {skill.allowedTools.join(', ')} · Roles: {skill.preferredRoles.join(', ')}
                  </p>
                </div>
              </div>
            ))}
          </div>
        </section>

        <section className="grid grid-cols-1 lg:grid-cols-2 gap-6">
          <form
            onSubmit={handleAddSkill}
            className="bg-[#1D1819] border border-[#342C2D] rounded p-5 space-y-4"
          >
            <div className="flex items-center gap-2">
              <BookPlus className="w-4 h-4 text-[#FF6A24]" />
              <h3 className="font-mono text-sm font-bold uppercase text-[#F2ECEA]">
                Create Markdown Skill
              </h3>
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <label className="block text-xs font-mono text-[#F2ECEA]">
                Skill Name
                <input
                  type="text"
                  required
                  value={skillName}
                  onChange={(e) => setSkillName(e.target.value)}
                  placeholder="e.g. Market Research"
                  className="mt-1 w-full rounded border border-[#383031] px-3 py-2 text-xs font-mono bg-[#120F10] text-[#F2ECEA] focus:outline-none focus:border-[#FF6A24]"
                />
              </label>
              <label className="block text-xs font-mono text-[#F2ECEA]">
                Preferred Role
                <select
                  value={skillRole}
                  onChange={(e) => setSkillRole(e.target.value as AgentRole)}
                  className="mt-1 w-full rounded border border-[#383031] px-3 py-2 text-xs font-mono bg-[#120F10] text-[#F2ECEA] focus:outline-none focus:border-[#FF6A24]"
                >
                  <option value="builder">Builder</option>
                  <option value="librarian">Librarian</option>
                  <option value="clerk">Clerk</option>
                  <option value="scout">Scout</option>
                  <option value="specialist">Specialist</option>
                </select>
              </label>
            </div>
            <label className="block text-xs font-mono text-[#F2ECEA]">
              Short Description
              <input
                type="text"
                required
                value={skillDesc}
                onChange={(e) => setSkillDesc(e.target.value)}
                placeholder="What should this skill help an operative accomplish?"
                className="mt-1 w-full rounded border border-[#383031] px-3 py-2 text-xs font-mono bg-[#120F10] text-[#F2ECEA] focus:outline-none focus:border-[#FF6A24]"
              />
            </label>
            <div>
              <div className="text-xs font-mono text-[#F2ECEA] mb-1.5">Allowed Sandbox Tools</div>
              <div className="flex flex-wrap gap-1.5">
                {TOOL_OPTIONS.map((t) => (
                  <button
                    key={t}
                    type="button"
                    onClick={() => toggleTool(t)}
                    className={`px-2 py-1 text-xs font-mono rounded border cursor-pointer ${
                      skillTools.includes(t)
                        ? 'bg-[#FF6A24] text-[#141112] font-semibold border-[#FF6A24]'
                        : 'bg-[#141112] text-[#B8ADA9] border-[#342C2D]'
                    }`}
                  >
                    {t}
                  </button>
                ))}
              </div>
            </div>
            <label className="block text-xs font-mono text-[#F2ECEA]">
              Skill Instructions
              <textarea
                rows={3}
                required
                value={skillBody}
                onChange={(e) => setSkillBody(e.target.value)}
                placeholder="Step-by-step instructions written into skills/<name>.md"
                className="mt-1 w-full rounded border border-[#383031] px-3 py-2 text-xs font-mono bg-[#120F10] text-[#F2ECEA] focus:outline-none focus:border-[#FF6A24]"
              />
            </label>
            {skillFeedback && <p className="text-xs font-mono text-[#48FF3B]">{skillFeedback}</p>}
            <button
              type="submit"
              className="px-4 py-2 text-xs font-mono font-bold uppercase text-[#141112] bg-[#FF6A24] hover:bg-[#FF8142] rounded cursor-pointer"
            >
              Save Skill File
            </button>
          </form>

          <form
            onSubmit={handleHire}
            className="bg-[#1D1819] border border-[#342C2D] rounded p-5 space-y-4"
          >
            <div className="flex items-center gap-2">
              <UserPlus className="w-4 h-4 text-[#48FF3B]" />
              <h3 className="font-mono text-sm font-bold uppercase text-[#F2ECEA]">
                Recruit Room Operative
              </h3>
            </div>
            <p className="text-xs font-mono text-[#9B918D]">
              New AIs automatically report to Jarvis on The Bridge and spawn inside their assigned room.
            </p>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <label className="block text-xs font-mono text-[#F2ECEA]">
                Name
                <input
                  type="text"
                  required
                  value={empName}
                  onChange={(e) => setEmpName(e.target.value)}
                  placeholder="e.g. Nova"
                  className="mt-1 w-full rounded border border-[#383031] px-3 py-2 text-xs font-mono bg-[#120F10] text-[#F2ECEA] focus:outline-none focus:border-[#FF6A24]"
                />
              </label>
              <label className="block text-xs font-mono text-[#F2ECEA]">
                Title
                <input
                  type="text"
                  required
                  value={empTitle}
                  onChange={(e) => setEmpTitle(e.target.value)}
                  placeholder="e.g. Forge Engineer"
                  className="mt-1 w-full rounded border border-[#383031] px-3 py-2 text-xs font-mono bg-[#120F10] text-[#F2ECEA] focus:outline-none focus:border-[#FF6A24]"
                />
              </label>
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <label className="block text-xs font-mono text-[#F2ECEA]">
                Specialty Role
                <select
                  value={empRole}
                  onChange={(e) => setEmpRole(e.target.value as AgentRole)}
                  className="mt-1 w-full rounded border border-[#383031] px-3 py-2 text-xs font-mono bg-[#120F10] text-[#F2ECEA] focus:outline-none focus:border-[#FF6A24]"
                >
                  <option value="builder">Builder</option>
                  <option value="librarian">Librarian</option>
                  <option value="clerk">Clerk</option>
                  <option value="scout">Scout</option>
                  <option value="specialist">Specialist</option>
                </select>
              </label>
              <label className="block text-xs font-mono text-[#F2ECEA]">
                Assigned Room
                <select
                  value={empBuilding}
                  onChange={(e) => setEmpBuilding(e.target.value)}
                  className="mt-1 w-full rounded border border-[#383031] px-3 py-2 text-xs font-mono bg-[#120F10] text-[#F2ECEA] focus:outline-none focus:border-[#FF6A24]"
                >
                  {sectors
                    .filter((b) => b.id !== 'bridge-core')
                    .map((b) => (
                      <option key={b.id} value={b.id}>
                        {b.name}
                      </option>
                    ))}
                </select>
              </label>
            </div>
            <div>
              <div className="text-xs font-mono text-[#F2ECEA] mb-1.5">Starter Skills</div>
              <div className="flex flex-wrap gap-1.5">
                {skills.map((s) => {
                  const picked = empSkills.includes(s.id);
                  return (
                    <button
                      key={s.id}
                      type="button"
                      onClick={() =>
                        setEmpSkills((prev) =>
                          prev.includes(s.id) ? prev.filter((x) => x !== s.id) : [...prev, s.id]
                        )
                      }
                      className={`px-2 py-1 text-xs font-mono rounded border cursor-pointer ${
                        picked
                          ? 'bg-[#FF6A24] text-[#141112] font-semibold border-[#FF6A24]'
                          : 'bg-[#141112] text-[#B8ADA9] border-[#342C2D]'
                      }`}
                    >
                      {s.name}
                    </button>
                  );
                })}
              </div>
            </div>
            {empFeedback && <p className="text-xs font-mono text-[#48FF3B]">{empFeedback}</p>}
            <button
              type="submit"
              className="px-4 py-2 text-xs font-mono font-bold uppercase text-[#141112] bg-[#48FF3B] hover:bg-[#6BFF5E] rounded cursor-pointer"
            >
              Add Operative
            </button>
          </form>
        </section>
      </div>
    </main>
  );
}
