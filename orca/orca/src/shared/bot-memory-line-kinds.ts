// What a MEMORY.md line says it is, by its first word after the date ("Rule:", "Prefers:", …), and
// whether an untyped line still reads like a standing instruction from the owner.

export const BOT_MEMORY_KINDS = ['rule', 'preference', 'decision', 'lesson', 'fact'] as const
export type BotMemoryKind = (typeof BOT_MEMORY_KINDS)[number]

export const BOT_MEMORY_KIND_WORDS: Record<BotMemoryKind, string> = {
  rule: 'Rule',
  preference: 'Prefers',
  decision: 'Decided',
  lesson: 'Lesson',
  fact: 'Fact'
}

const KIND_OF_WORD = new Map<string, BotMemoryKind>(
  BOT_MEMORY_KINDS.map((kind) => [BOT_MEMORY_KIND_WORDS[kind].toLowerCase(), kind])
)
for (const [word, kind] of Object.entries({
  规则: 'rule',
  偏好: 'preference',
  决定: 'decision',
  决策: 'decision',
  经验: 'lesson',
  事实: 'fact'
} as const)) {
  KIND_OF_WORD.set(word, kind)
}

const KIND_PREFIX =
  /^(rule|prefers|decided|lesson|fact|\u89c4\u5219|\u504f\u597d|\u51b3\u5b9a|\u51b3\u7b56|\u7ecf\u9a8c|\u4e8b\u5b9e)(?:\s*[\uff08(]([^()\uff08\uff09]{1,40})[)\uff09])?\s*[:\uff1a]\s*/i

/** A fact's kind and project scope from its leading word; null kind: an untyped (legacy) line. */
export function botMemoryLineKind(text: string): {
  kind: BotMemoryKind | null
  scope: string | null
} {
  const typed = KIND_PREFIX.exec(text.trim())
  return typed
    ? { kind: KIND_OF_WORD.get(typed[1].toLowerCase()) ?? null, scope: typed[2]?.trim() || null }
    : { kind: null, scope: null }
}

/** Kinds only the owner's own words may change or retire. */
export function isOwnerKind(kind: BotMemoryKind | null): boolean {
  return kind === 'rule' || kind === 'preference' || kind === 'decision'
}

const STANDING_WORDS =
  /\b(always|never|from now on|don['\u2019]?t|do not|stop|must|only|instead of|use \S+ instead)\b/i

/** Words that make an instruction standing rather than one-off. */
export function hasStandingWords(text: string): boolean {
  return (
    STANDING_WORDS.test(text) ||
    /\u59cb\u7ec8|\u6c38\u8fdc|\u7edd\u4e0d|\u4e0d\u5f97|\u4e0d\u8981|\u5fc5\u987b|\u53ea\u80fd|\u4ec5\u5141\u8bb8|\u4ece\u73b0\u5728\u5f00\u59cb|\u4ee5\u540e\u90fd/.test(
      text
    )
  )
}

const OWNER_RULE_MARKS =
  /\bowner rule\b|\bfrom now on\b|\bgoing forward\b|\bfor all future\b|\binstead of\b|\buse\b[^.;]*\binstead\b|\bowner (?:said|says|wants|prefers|decided)\b|\u7528\u6237(?:\u89c4\u5219|\u8981\u6c42|\u504f\u597d|\u51b3\u5b9a|\u51b3\u7b56|\u660e\u786e\u8981\u6c42)|\u4ece\u4eca\u4ee5\u540e|\u4eca\u540e\u90fd/i

// "Never merge … while CI is red", also after a clause break ("PR #4417 pending: never merge",
// "…, please **don't** merge", "_never_ force push"): a standing word that starts a clause, with
// any Markdown or "please" around it, is shaped as a rule; one inside a clause ("CI never went
// green") is not. "only" counts too: keeping a descriptive "only N are red" in MEMORY.md is the
// safe side of the line.
const RULE_OPENING =
  /(?:^|[:;.!?,(\u2013\u2014]\s*|\s-\s+)[*_]{0,2}(?:please[*_]{0,2}\s+[*_]{0,2})?(?:always|never|don['\u2019]?t|do not|must|only|stop|from now on)(?![a-z0-9])/i
const CHINESE_RULE_OPENING =
  /(?:^|[\uff1a\uff1b\u3002\uff01\uff1f\u3001\uff0c(\uff08\u2014]\s*)[*_]{0,2}(?:\u8bf7[*_]{0,2}\s*)?(?:\u59cb\u7ec8|\u6c38\u8fdc|\u7edd\u4e0d|\u4e0d\u5f97|\u4e0d\u8981|\u5fc5\u987b|\u53ea\u80fd|\u4ec5\u5141\u8bb8|\u4ece\u73b0\u5728\u5f00\u59cb|\u4ee5\u540e\u90fd)/

/** A line a status cleanup must never move: typed as the owner's, marked as an owner rule, or
 *  opening with a standing word. */
export function isOwnerRuleLine(text: string): boolean {
  return (
    isOwnerKind(botMemoryLineKind(text).kind) ||
    OWNER_RULE_MARKS.test(text) ||
    RULE_OPENING.test(text.trim().replace(/^\d{4}-\d{2}-\d{2}\s+/, '')) ||
    CHINESE_RULE_OPENING.test(text.trim().replace(/^\d{4}-\d{2}-\d{2}\s+/, ''))
  )
}

/** A line consolidation may only change with the owner's words: the owner's kinds, or an untyped
 *  line that reads like a standing instruction until it is typed. */
export function isProtectedBotMemoryLine(text: string): boolean {
  const { kind } = botMemoryLineKind(text)
  return isOwnerRuleLine(text) || (kind === null && hasStandingWords(text))
}
