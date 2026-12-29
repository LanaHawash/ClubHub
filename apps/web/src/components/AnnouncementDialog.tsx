import { useEffect, useRef } from 'react'
import { ArrowUpRight, X } from 'lucide-react'

import { safeAnnouncementLink } from '../api/announcements'
import {
  ANNOUNCEMENT_CATEGORY_LABELS,
  type PublicAnnouncement,
} from '../api/announcements.types'

/** The whole announcement, for when the card on the home page is cut short. */
export default function AnnouncementDialog({ announcement, color, date, onClose }: {
  announcement: PublicAnnouncement
  color: string
  date: string
  onClose: () => void
}) {
  const dialog = useRef<HTMLDialogElement>(null)
  const link = safeAnnouncementLink(announcement.linkUrl)

  useEffect(() => {
    const element = dialog.current
    if (!element) return
    const overflow = document.body.style.overflow
    document.body.style.overflow = 'hidden'
    element.showModal()
    return () => {
      document.body.style.overflow = overflow
      element.close()
    }
  }, [])

  return (
    <dialog
      ref={dialog}
      aria-labelledby="announcement-dialog-title"
      onCancel={event => {
        event.preventDefault()
        onClose()
      }}
      onClick={event => {
        if (event.target === event.currentTarget) onClose()
      }}
      className="m-auto w-[min(calc(100vw-2rem),36rem)] overflow-hidden rounded-3xl bg-card p-0 text-ink shadow-2xl backdrop:bg-ink/60"
    >
      <div className="flex max-h-[85dvh] flex-col">
        <div className={`shrink-0 p-6 sm:px-8 ${color}`}>
          <div className="flex items-start justify-between gap-4">
            <p className="pt-2.5 text-xs font-bold uppercase tracking-wider">
              {ANNOUNCEMENT_CATEGORY_LABELS[announcement.category]}
              {announcement.priority === 'IMPORTANT' && (
                <span className="ml-2 rounded-full bg-ink px-2.5 py-1 text-paper">Important</span>
              )}
            </p>
            <button
              type="button"
              aria-label="Close"
              onClick={onClose}
              className="grid size-10 shrink-0 place-items-center rounded-full bg-card text-ink transition-colors hover:bg-ink hover:text-paper focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-plum"
            >
              <X size={18} aria-hidden="true" />
            </button>
          </div>
          <h2
            id="announcement-dialog-title"
            className="mt-3 max-h-[30dvh] overflow-y-auto font-display text-3xl leading-tight [overflow-wrap:anywhere]"
          >
            {announcement.title}
          </h2>
          <p className="mt-3 text-xs text-ink/70">{date}</p>
        </div>

        <div
          tabIndex={0}
          role="region"
          aria-label="Announcement text"
          className="payment-history-scroll min-h-0 overflow-y-auto p-6 focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-plum sm:px-8"
        >
          <p className="whitespace-pre-wrap leading-relaxed [overflow-wrap:anywhere]">
            {announcement.content}
          </p>
        </div>

        {link && (
          <div className="shrink-0 border-t border-ink/10 px-6 py-4 sm:px-8">
            <a
              href={link}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center gap-2 rounded-full bg-ink px-5 py-2.5 text-sm font-semibold text-paper hover:bg-plum focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-plum"
            >
              Open link
              <ArrowUpRight size={16} aria-hidden="true" />
            </a>
          </div>
        )}
      </div>
    </dialog>
  )
}
