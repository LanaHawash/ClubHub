import EmptyScene from './EmptyScene'
import { useEffect, useState } from 'react'

import {
  ANNOUNCEMENT_CATEGORY_LABELS,
} from '../api/announcements.types'

import {
  safeAnnouncementLink,
} from '../api/announcements'

import { Megaphone } from 'lucide-react'

import AnnouncementDialog from './AnnouncementDialog'
import AnnouncementStrip from './AnnouncementStrip'

import {
  usePublicAnnouncements,
} from '../hooks/useAnnouncements'

type Props = {
  accessToken: string | null
}

const CARD_COLORS = [
  'bg-butter',
  'bg-lilac',
  'bg-rose-soft',
  'bg-mint',
] as const

function formatDate(value: string): string {
  const date = new Date(value)

  if (!Number.isFinite(date.getTime())) {
    return ''
  }

  return date.toLocaleDateString('en-GB', {
    day: 'numeric',
    month: 'short',
    year: 'numeric',
  })
}

/** "2h ago", "Yesterday", "3 days ago", then the date itself. */
function formatAge(value: string, now: number): string {
  const time = Date.parse(value)
  if (!Number.isFinite(time)) return ''

  const minutes = Math.floor((now - time) / 60_000)
  if (minutes < 1) return 'Just now'
  if (minutes < 60) return `${minutes} min ago`

  const midnight = (stamp: number) => new Date(stamp).setHours(0, 0, 0, 0)
  const days = Math.round((midnight(now) - midnight(time)) / 86_400_000)
  if (days < 1) return `${Math.floor(minutes / 60)}h ago`
  if (days === 1) return 'Yesterday'
  if (days < 7) return `${days} days ago`
  return formatDate(value)
}

function AnnouncementFeed({
  accessToken,
}: Props) {
  const [page, setPage] = useState(1)

  const [now, setNow] = useState(
    () => Date.now(),
  )

  const [openId, setOpenId] = useState<string | null>(null)

  const resource = usePublicAnnouncements(
    accessToken,
    page,
  )

  useEffect(() => {
    let timer: number | undefined

    function updateClock() {
      window.clearTimeout(timer)
      const current = Date.now()
      setNow(current)
      let delay = 1000
      for (const item of resource.data?.items ?? []) {
        for (const value of [item.publishedAt, item.displayUntil]) {
          if (typeof value !== 'string' || !value.trim()) continue
          const boundary = Date.parse(value)
          if (boundary > current) delay = Math.min(delay, boundary - current)
        }
      }
      timer = window.setTimeout(updateClock, delay)
    }

    updateClock()

    window.addEventListener(
      'focus',
      updateClock,
    )

    document.addEventListener(
      'visibilitychange',
      updateClock,
    )

    return () => {
      window.clearTimeout(timer)

      window.removeEventListener(
        'focus',
        updateClock,
      )

      document.removeEventListener(
        'visibilitychange',
        updateClock,
      )
    }
  }, [resource.data])

  useEffect(() => {
    if (
      resource.data &&
      page > 1 &&
      resource.data.items.length === 0
    ) {
      const lastPage = Math.max(
        1,
        Math.ceil(
          resource.data.total /
          resource.data.limit,
        ),
      )

      setPage(Math.min(page - 1, lastPage))
    }
  }, [resource.data, page])

  const announcements = (
    resource.data?.items ?? []
  ).filter(announcement => {
    if (typeof announcement.publishedAt !== 'string' || !announcement.publishedAt.trim()) return false

    const publishedAt = new Date(
      announcement.publishedAt,
    ).getTime()

    if (
      !Number.isFinite(publishedAt) ||
      publishedAt > now
    ) {
      return false
    }

    if (!announcement.displayUntil) {
      return true
    }

    const expiration = new Date(
      announcement.displayUntil,
    ).getTime()

    return (
      Number.isFinite(expiration) &&
      expiration > now
    )
  })

  const showCards =
    !resource.error && announcements.length > 0

  const openIndex = showCards
    ? announcements.findIndex(item => item.id === openId)
    : -1
  const opened = announcements[openIndex]

  const heading = (
    <h2
      id="home-announcements-heading"
      className="flex items-center gap-2 font-mono text-[11px] uppercase tracking-[0.18em] text-ink/70"
    >
      <Megaphone size={14} aria-hidden="true" />
      Announcements
    </h2>
  )

  return (
    <section
      aria-labelledby="home-announcements-heading"
      className="space-y-4"
    >
      {!showCards && heading}

      {resource.loading && (
        <p
          role="status"
          className="rounded-2xl bg-card p-5 text-sm text-ink-2"
        >
          Loading announcements…
        </p>
      )}

      {resource.error && (
        <div className="rounded-2xl bg-card p-5">
          <p
            role="alert"
            className="text-sm text-ink-2"
          >
            Announcements are temporarily unavailable.
          </p>

          <button
            type="button"
            onClick={resource.refresh}
            className="mt-3 rounded-full border border-ink/15 px-4 py-2 text-sm font-semibold hover:bg-paper focus-visible:outline-2 focus-visible:outline-plum"
          >
            Retry
          </button>
        </div>
      )}

      {!resource.loading &&
        !resource.error &&
        resource.data &&
        announcements.length === 0 && (
          <EmptyScene
            scene="megaphone"
            size="sm"
            beside
            bare
            title="Nothing to announce today"
            text="No active announcements at the moment."
          />
        )}

      {showCards && (
          <AnnouncementStrip heading={heading} still={Boolean(opened)}>
            {announcements.map(
              (announcement, index) => {
                const link = safeAnnouncementLink(
                  announcement.linkUrl,
                )

                const important =
                  announcement.priority ===
                  'IMPORTANT'

                return (
                  <article
                    key={announcement.id}
                    className={`relative flex w-72 max-w-full shrink-0 flex-col rounded-2xl p-5 text-ink transition hover:-translate-y-0.5 ${
                      CARD_COLORS[index % CARD_COLORS.length]
                    }`}
                  >
                    <div className="flex items-center justify-between gap-2 text-xs font-bold uppercase tracking-wider">
                      <span>
                        {ANNOUNCEMENT_CATEGORY_LABELS[announcement.category]}
                      </span>

                      {important && (
                        <span className="-my-1 shrink-0 rounded-full bg-ink px-2.5 py-1 text-[10px] text-paper">
                          Important
                        </span>
                      )}
                    </div>

                    {/* The button covers the whole card. */}
                    <h3 className="mt-3 font-display text-2xl leading-tight">
                      <button
                        type="button"
                        aria-haspopup="dialog"
                        onClick={() => setOpenId(announcement.id)}
                        className="cursor-pointer text-left after:absolute after:inset-0 after:rounded-2xl focus-visible:outline-none focus-visible:after:outline-2 focus-visible:after:-outline-offset-4 focus-visible:after:outline-plum"
                      >
                        <span className="line-clamp-2 [overflow-wrap:anywhere]">
                          {announcement.title}
                        </span>
                      </button>
                    </h3>

                    <p className="mt-2 line-clamp-2 whitespace-pre-wrap text-sm leading-relaxed [overflow-wrap:anywhere]">
                      {announcement.content}
                    </p>

                    <div className="mt-auto flex items-center justify-between gap-3 pt-4 text-xs">
                      <time
                        dateTime={announcement.publishedAt}
                        title={formatDate(announcement.publishedAt)}
                        className="text-ink/70"
                      >
                        {formatAge(announcement.publishedAt, now)}
                      </time>

                      {link && (
                        <a
                          href={link}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="relative z-10 font-semibold underline underline-offset-4 focus-visible:outline-2 focus-visible:outline-plum"
                        >
                          Learn more
                        </a>
                      )}
                    </div>
                  </article>
                )
              },
            )}
          </AnnouncementStrip>
        )}

      {opened && (
        <AnnouncementDialog
          key={opened.id}
          announcement={opened}
          color={CARD_COLORS[openIndex % CARD_COLORS.length]}
          date={formatDate(opened.publishedAt)}
          onClose={() => setOpenId(null)}
        />
      )}

      {!resource.error &&
        resource.data &&
        (
          page > 1 ||
          resource.data.hasMore
        ) && (
          <div className="flex flex-wrap items-center justify-between gap-3">
            <button
              type="button"
              disabled={
                page <= 1 ||
                resource.loading
              }
              onClick={() =>
                setPage(previous =>
                  Math.max(1, previous - 1),
                )
              }
              className="rounded-full border border-ink/15 px-4 py-2 text-sm font-semibold hover:bg-paper-2 disabled:opacity-40"
            >
              Previous
            </button>

            <span className="text-xs text-ink-2">
              Page {page} of{' '}
              {Math.max(
                1,
                Math.ceil(
                  resource.data.total /
                  resource.data.limit,
                ),
              )}
            </span>

            <button
              type="button"
              disabled={
                !resource.data.hasMore ||
                resource.loading
              }
              onClick={() =>
                setPage(previous => previous + 1)
              }
              className="rounded-full border border-ink/15 px-4 py-2 text-sm font-semibold hover:bg-paper-2 disabled:opacity-40"
            >
              Next
            </button>
          </div>
        )}
    </section>
  )
}

export default function HomeAnnouncements({
  accessToken,
}: Props) {
  return (
    <AnnouncementFeed
      key={JSON.stringify([accessToken])}
      accessToken={accessToken}
    />
  )
}