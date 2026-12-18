// The skill folders a chat loads beside the agent's own: Orca's visuals skill, then each linked project's.

/** One skills folder, in the shapes the agents take it. */
export type NativeChatSkillRoot = {
  /** Holds <skill>/SKILL.md; Codex and OpenCode take this. */
  skillsRoot: string
  /** A folder whose skills/ is skillsRoot; Grok and OMP plugin folders take this. */
  pluginDir: string
  /** Its skills are links, which Grok plugin folders skip. */
  linksOut?: true
}

export type LinkedProjectSkill = {
  name: string
  description: string
  /** The SKILL.md with links resolved, so an agent that reads it from the index finds it. */
  skillFile: string
}

/** A project a bot links for skills, as a chat about to start loads it. */
export type LinkedSkillProject = {
  name: string
  repoPath: string
  skills: readonly LinkedProjectSkill[]
}

/** A bot chat's linked skills: the bot's one folder of links to every linked project's admitted
 *  skills (skills/ for plugin-folder agents and Codex, .claude/skills for Claude as an added
 *  directory), which Orca keeps current so a running Claude or Codex picks changes up; null for a
 *  chat that isn't a bot's. */
export type LinkedSkills = {
  root: (NativeChatSkillRoot & { linksOut: true }) | null
  projects: readonly LinkedSkillProject[]
}

export const NO_LINKED_SKILLS: LinkedSkills = { root: null, projects: [] }

/** A linked project's skills as a list names them. */
export type LinkedSkillListing = Pick<LinkedSkillProject, 'name' | 'skills'>

// Codex budgets its skill list at 2% of context; the whole index stays well under that.
const INDEX_MAX_CHARS = 12_000

function skillIndex(projects: readonly LinkedSkillListing[]): string[] {
  const lines = ['这些尚未作为你的技能加载。适用时先读取对应 SKILL.md：']
  let size = lines[0]!.length
  const fits = (line: string): boolean => size + line.length + 1 <= INDEX_MAX_CHARS
  for (const [projectIndex, project] of projects.entries()) {
    const header = `- ${project.name}:`
    if (!fits(header)) {
      lines.push(`- 另有 ${projects.length - projectIndex} 个项目未列出`)
      break
    }
    lines.push(header)
    size += header.length + 1
    for (const [index, skill] of project.skills.entries()) {
      const line = `  - ${skill.name}: ${skill.description} → ${skill.skillFile}`
      if (!fits(line)) {
        lines.push(`  - 另有 ${project.skills.length - index} 项未列出`)
        size += 30
        break
      }
      lines.push(line)
      size += line.length + 1
    }
  }
  return lines
}

/** How the bot uses linked skills, with an index of those its agent didn't load (or, `named`, the
 *  names of those it did, which a running agent's own list may not show yet); null without any. */
export function linkedSkillsSection(
  projects: readonly LinkedSkillListing[],
  unloaded: readonly LinkedSkillListing[],
  named = false
): string | null {
  if (projects.length === 0) {
    return null
  }
  const names = projects.map((project) => project.name).join(', ')
  return [
    '## 关联项目的技能',
    '',
    `来自 ${names} 的技能：可用于规划和推进该项目工作；代码工作仍应交给该项目的 worker，它也拥有这些技能。任务说明中要写明所用技能。`,
    ...(named
      ? [
          '',
          ...projects
            .filter((project) => !unloaded.includes(project))
            .map(
              (project) =>
                `- ${project.name}: ${project.skills.map((skill) => skill.name).join(', ')}`
            )
        ]
      : []),
    ...(unloaded.length > 0 ? ['', ...skillIndex(unloaded)] : [])
  ].join('\n')
}
