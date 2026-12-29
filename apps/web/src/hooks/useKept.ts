import { useState } from 'react'

/** Holds the last loaded value while a refresh is on its way, so nothing flickers. */
export function useKept<T>(value: T | null | undefined): T | null {
  const [kept, setKept] = useState<T | null>(value ?? null)
  if (value && value !== kept) setKept(value)
  return value ?? kept
}
