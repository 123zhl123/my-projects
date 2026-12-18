type MatterListItem = { id: string }

export function reconcileMatterSelection(
  previousItems: readonly MatterListItem[],
  items: readonly MatterListItem[],
  selectedId: string | null
): string | null {
  if (selectedId && items.some((item) => item.id === selectedId)) {
    return selectedId
  }
  const previousIndex = previousItems.findIndex((item) => item.id === selectedId)
  return items[Math.min(Math.max(previousIndex, 0), items.length - 1)]?.id ?? null
}
