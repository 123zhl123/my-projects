import { describe, expect, it } from 'vitest'
import { reconcileMatterSelection } from './matter-list-selection'

const items = ['first', 'second', 'third', 'fourth'].map((id) => ({ id }))

describe('matter list selection', () => {
  it('keeps the visible index after removing a middle item and clamps at the end', () => {
    expect(reconcileMatterSelection(items, [items[0], items[2], items[3]], 'second')).toBe('third')
    expect(reconcileMatterSelection(items, items.slice(0, -1), 'fourth')).toBe('third')
  })

  it('advances the stored selection through consecutive removals until the list is empty', () => {
    let visible = items
    let selected: string | null = 'second'
    for (const [nextIds, expected] of [
      [['first', 'third', 'fourth'], 'third'],
      [['first', 'fourth'], 'fourth'],
      [['first'], 'first'],
      [[], null]
    ] as const) {
      const next = nextIds.map((id) => ({ id }))
      selected = reconcileMatterSelection(visible, next, selected)
      expect(selected).toBe(expected)
      visible = next
    }
  })

  it.each(['delete', 'archive', 'restore', 'recategorize'] as const)(
    'uses the filtered visible order when %s removes the current mail',
    (operation) => {
      const previous = items.map((item) => ({
        ...item,
        status: 'pending',
        deleted: operation === 'restore',
        category: 'feature',
        matchesSearch: true
      }))
      const updated = previous.map((item) =>
        item.id !== 'third'
          ? item
          : {
              ...item,
              deleted: operation === 'delete' || (item.deleted && operation !== 'restore'),
              status: operation === 'archive' ? 'confirmed' : item.status,
              category: operation === 'recategorize' ? 'memo' : item.category,
              matchesSearch: operation !== 'recategorize'
            }
      )
      const visible = updated.filter(
        (item) =>
          item.deleted === (operation === 'restore') &&
          item.status === 'pending' &&
          item.category === 'feature' &&
          item.matchesSearch
      )
      expect(reconcileMatterSelection(previous, visible, 'third')).toBe('fourth')
    }
  )

  it('retains a surviving selection across refresh, insertion and reorder', () => {
    expect(reconcileMatterSelection(items, items.toReversed(), 'third')).toBe('third')
    expect(reconcileMatterSelection(items, [{ id: 'new' }, ...items], 'third')).toBe('third')
    expect(
      reconcileMatterSelection(
        items,
        items.filter((item) => item.id !== 'first'),
        'third'
      )
    ).toBe('third')
  })

  it('selects the first result for a reset or newly populated list', () => {
    expect(reconcileMatterSelection([], items, null)).toBe('first')
    expect(reconcileMatterSelection(items, items.slice(2), null)).toBe('third')
    expect(reconcileMatterSelection(items, [], 'third')).toBeNull()
    expect(reconcileMatterSelection([], items.slice(1), null)).toBe('second')
  })
})
