import { useState } from 'react'
import type { CollectedMatter } from '../../../../../shared/work-items/matter-collection-types'
import { reconcileMatterSelection } from './matter-list-selection'

export function useMatterListSelection(items: readonly CollectedMatter[]) {
  const [selected, setSelected] = useState<string | null>(null)
  const [previousItems, setPreviousItems] = useState(items)
  if (previousItems !== items) {
    setPreviousItems(items)
    setSelected(reconcileMatterSelection(previousItems, items, selected))
  }
  return [selected, setSelected] as const
}
