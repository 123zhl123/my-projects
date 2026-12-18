export function reserveBotNameColor(id: string, slots: Record<string, number>): number {
  const known = slots[id]
  if (known !== undefined) {
    return known
  }
  let hash = 2166136261
  for (const char of id) {
    hash = Math.imul(hash ^ char.charCodeAt(0), 16777619) >>> 0
  }
  const used = new Set(Object.values(slots))
  for (let offset = 0; offset < 12; offset += 1) {
    const slot = ((hash % 12) + offset * 5) % 12
    if (!used.has(slot)) {
      slots[id] = slot
      return slot
    }
  }
  let slot = 12
  while (used.has(slot)) {
    slot += 1
  }
  slots[id] = slot
  return slot
}

export function botNameColorHsl(slot: number): string {
  const hue =
    slot < 216
      ? (slot % 12) * 30 + (Math.floor(slot / 12) % 2) * 15
      : ((slot - 215) * 137.508) % 360
  const saturation = 60 + (Math.floor(slot / 24) % 3) * 15
  const lightness = 60 + (Math.floor(slot / 72) % 3) * 10
  return `hsl(${hue} ${saturation}% ${lightness}%)`
}
