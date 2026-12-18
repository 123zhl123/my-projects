import { botNameColorHsl, reserveBotNameColor } from '../../../../shared/bots/bot-name-color'

const KEY = 'orca-bot-name-colors-v1'
let slots: Record<string, number> | null = null

export function botNameColor(id: string): string {
  if (slots === null) {
    slots = Object.create(null)
    try {
      const saved: unknown = JSON.parse(localStorage.getItem(KEY) ?? '{}')
      const used = new Set<number>()
      if (saved && typeof saved === 'object') {
        for (const [key, value] of Object.entries(saved)) {
          if (
            typeof value === 'number' &&
            Number.isSafeInteger(value) &&
            value >= 0 &&
            !used.has(value)
          ) {
            slots![key] = value
            used.add(value)
          }
        }
      }
    } catch {
      /* Storage may be unavailable; the session still keeps stable assignments. */
    }
  }
  const previous = slots![id]
  const slot = reserveBotNameColor(id, slots!)
  if (previous === undefined) {
    try {
      localStorage.setItem(KEY, JSON.stringify(slots))
    } catch {
      /* Keep the in-memory assignment. */
    }
  }
  return botNameColorHsl(slot)
}
