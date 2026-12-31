import { useEffect, useState } from 'react'

export type FoldingItem<T> = { item: T; leaving: boolean }

const FOLD_MS = 350

/**
 * Keeps items that have just gone for a moment, marked as leaving, so they can
 * fold away in place. `items` is null while nothing new has arrived yet.
 */
export function useFoldingItems<T extends { id: string }>(
  items: T[] | null,
  resetKey: string,
  order: (a: T, b: T) => number,
): FoldingItem<T>[] {
  const [state, setState] = useState<{
    items: T[] | null
    resetKey: string
    rows: FoldingItem<T>[]
  }>({ items: null, resetKey, rows: [] })

  if (items !== null && items !== state.items) {
    const staying = new Set(items.map(item => item.id))
    const gone = state.resetKey === resetKey
      ? state.rows.filter(row => !staying.has(row.item.id))
      : []
    setState({
      items,
      resetKey,
      rows: gone.length === 0
        ? items.map(item => ({ item, leaving: false }))
        : [
            ...items.map(item => ({ item, leaving: false })),
            ...gone.map(row => ({ item: row.item, leaving: true })),
          ].sort((a, b) => order(a.item, b.item)),
    })
  }

  const leaving = state.rows.some(row => row.leaving)

  useEffect(() => {
    if (!leaving) return
    const timer = window.setTimeout(() => {
      setState(current => ({
        ...current,
        rows: current.rows.filter(row => !row.leaving),
      }))
    }, FOLD_MS)
    return () => window.clearTimeout(timer)
  }, [leaving, state.items])

  return state.rows
}
