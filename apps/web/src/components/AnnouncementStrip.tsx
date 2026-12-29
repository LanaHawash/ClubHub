import { useEffect, useRef, useState, type ReactNode } from 'react'
import { ChevronLeft, ChevronRight, Pause, Play } from 'lucide-react'

const GAP = 16
const PIXELS_PER_SECOND = 40
const REST_AFTER_TOUCH = 4000

/**
 * One row of announcements. When they do not all fit, the row moves slowly
 * from right to left without end: a card that has left on the left side is
 * placed after the last one, so every announcement exists only once.
 */
export default function AnnouncementStrip({ heading, still, children }: {
  heading: ReactNode
  /** Holds the row, for example while an announcement is open. */
  still: boolean
  children: ReactNode
}) {
  const section = useRef<HTMLDivElement>(null)
  const strip = useRef<HTMLDivElement>(null)
  const [loop, setLoop] = useState(0)
  const [stopped, setStopped] = useState(
    () => window.matchMedia('(prefers-reduced-motion: reduce)').matches,
  )

  // The length of one full round, or 0 while everything fits.
  useEffect(() => {
    const element = strip.current
    if (!element) return
    const measure = () => {
      const last = element.querySelector<HTMLElement>('article:last-of-type')
      const width = last ? last.offsetLeft + last.offsetWidth : 0
      setLoop(width > element.clientWidth + 1 ? width + GAP : 0)
    }
    measure()
    const observer = new ResizeObserver(measure)
    observer.observe(element)
    element.querySelectorAll('article').forEach(card => observer.observe(card))
    return () => observer.disconnect()
  }, [children])

  useEffect(() => {
    const element = strip.current
    if (!element) return
    const cards = Array.from(element.querySelectorAll<HTMLElement>('article'))
    const place = () => cards.forEach(card => {
      const right = card.offsetLeft + card.offsetWidth
      const rounds = loop ? Math.max(0, Math.ceil((element.scrollLeft - right) / loop)) : 0
      card.style.transform = rounds ? `translateX(${rounds * loop}px)` : ''
    })
    place()
    element.addEventListener('scroll', place, { passive: true })
    return () => element.removeEventListener('scroll', place)
  }, [children, loop])

  useEffect(() => {
    const element = strip.current
    const area = section.current
    if (!element || !area || !loop || stopped || still) return

    let frame = 0
    let before: number | null = null
    let position = element.scrollLeft
    let restUntil = 0
    const rest = () => { restUntil = performance.now() + REST_AFTER_TOUCH }

    const move = (now: number) => {
      // A long pause, such as another browser tab, must not cause a jump.
      const elapsed = before === null ? 0 : Math.min(now - before, 100)
      before = now
      const reading = area.matches(':hover') || area.querySelector(':focus-visible') !== null
      if (!reading && now >= restUntil) {
        // The visitor may have moved the row since the last step.
        if (Math.abs(element.scrollLeft - position) > 2) position = element.scrollLeft
        position += (elapsed / 1000) * PIXELS_PER_SECOND
        if (position >= loop) position -= loop
        element.scrollLeft = position
      }
      frame = requestAnimationFrame(move)
    }
    frame = requestAnimationFrame(move)
    area.addEventListener('touchstart', rest, { passive: true })
    area.addEventListener('touchmove', rest, { passive: true })
    return () => {
      cancelAnimationFrame(frame)
      area.removeEventListener('touchstart', rest)
      area.removeEventListener('touchmove', rest)
    }
  }, [loop, stopped, still])

  function step(direction: 1 | -1) {
    const element = strip.current
    const card = element?.querySelector('article')
    if (!element || !card || !loop) return
    const distance = card.offsetWidth + GAP
    // Same picture, one round earlier or later, so there is always room to move.
    let start = element.scrollLeft % loop
    if (direction < 0 && start < distance) start += loop
    element.scrollLeft = start
    const calm = window.matchMedia('(prefers-reduced-motion: reduce)').matches
    element.scrollBy({ left: direction * distance, behavior: calm ? 'auto' : 'smooth' })
  }

  const button = '-my-3 size-9 place-items-center rounded-full border border-ink/20 text-ink transition-colors hover:bg-ink hover:text-paper focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-plum'

  return (
    <div ref={section}>
      <div className="flex items-center justify-between gap-3">
        {heading}
        {loop > 0 && (
          <div className="flex shrink-0 gap-2">
            <button type="button" className={`hidden sm:grid ${button}`} aria-label="Earlier cards" onClick={() => step(-1)}>
              <ChevronLeft size={16} aria-hidden="true" />
            </button>
            <button
              type="button"
              className={`grid ${button}`}
              aria-label={stopped ? 'Move the row' : 'Stop the row'}
              onClick={() => setStopped(!stopped)}
            >
              {stopped ? <Play size={14} aria-hidden="true" /> : <Pause size={14} aria-hidden="true" />}
            </button>
            <button type="button" className={`hidden sm:grid ${button}`} aria-label="Later cards" onClick={() => step(1)}>
              <ChevronRight size={16} aria-hidden="true" />
            </button>
          </div>
        )}
      </div>
      <div
        ref={strip}
        aria-label="University announcements"
        tabIndex={0}
        className="no-scrollbar relative mt-3 flex items-stretch gap-4 overflow-x-auto overflow-y-hidden pb-1 pt-1 focus-visible:outline-2 focus-visible:outline-plum"
      >
        {children}
        {loop > 0 && (
          <span aria-hidden="true" className="absolute top-0 h-px w-px" style={{ left: loop * 3 }} />
        )}
      </div>
    </div>
  )
}
