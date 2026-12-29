import { useLayoutEffect, useRef, useState } from 'react'

/** One event opened over a club page, coming back to the same spot afterwards. */
export function useOpenEvent() {
  const [eventId, setEventId] = useState<string | null>(null)
  const scrollY = useRef(0)

  useLayoutEffect(() => {
    window.scrollTo(0, eventId ? 0 : scrollY.current)
  }, [eventId])

  return {
    eventId,
    open(id: string) {
      scrollY.current = window.scrollY
      setEventId(id)
    },
    close: () => setEventId(null),
  }
}
