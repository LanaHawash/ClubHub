import type { CSSProperties } from 'react'

/** Column names for tables that turn into a list on a phone (see .stack-rows). */
export function stackLabels(labels: string[]) {
  return Object.fromEntries(
    labels.map((label, index) => [`--c${index + 1}`, JSON.stringify(label ? `${label} ` : '')]),
  ) as CSSProperties
}
