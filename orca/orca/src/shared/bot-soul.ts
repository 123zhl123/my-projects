// SOUL.md: who a bot is. Seeded with a starter line the owner replaces; its first paragraph describes the bot.

export function starterSoul(name: string): string {
  return `# ${name}

在这里描述 ${name}：用途、说话方式，以及绝不能做的事。
`
}

const STARTER_LINE =
  /^(?:Describe .+ here: what it is for, how it talks, and what it must never do\.|\u5728\u8fd9\u91cc\u63cf\u8ff0 .+\uff1a\u7528\u9014\u3001\u8bf4\u8bdd\u65b9\u5f0f\uff0c\u4ee5\u53ca\u7edd\u4e0d\u80fd\u505a\u7684\u4e8b\u3002)$/

// Its paragraphs, each on one line.
const paragraphsOf = (soul: string): string[] =>
  soul
    .replace(/\r\n/g, '\n')
    .trim()
    .split(/\n\s*\n/)
    .map((paragraph) => paragraph.replace(/\s*\n\s*/g, ' ').trim())
    .filter(Boolean)

/** The first paragraph that isn't a heading, or null while there is none or it is the starter line. */
export function soulDescription(soul: string): string | null {
  // The starter line keeps the name the bot was created with, so a renamed bot's is matched by shape.
  const paragraph = paragraphsOf(soul).find((entry) => !entry.startsWith('#'))
  return paragraph && !STARTER_LINE.test(paragraph) ? paragraph : null
}
