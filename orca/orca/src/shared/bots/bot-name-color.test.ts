import { expect, it } from 'vitest'
import { botNameColorHsl, reserveBotNameColor } from './bot-name-color'

it('persists unique reservations even for hash collisions and retains them after roster growth or reorder', () => {
  const slots: Record<string, number> = {}
  const ids = Array.from({ length: 200 }, (_, index) => `local:bot-${index}`)
  const colors = ids.map((id) => botNameColorHsl(reserveBotNameColor(id, slots)))
  expect(new Set(colors).size).toBe(200)
  const restored: Record<string, number> = JSON.parse(JSON.stringify(slots))
  reserveBotNameColor('runtime:other:bot-0', restored)
  expect(ids.toReversed().map((id) => botNameColorHsl(reserveBotNameColor(id, restored)))).toEqual(
    colors.toReversed()
  )
})
