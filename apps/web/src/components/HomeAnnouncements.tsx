import { useEffect, useState } from 'react'

import {
  ANNOUNCEMENT_CATEGORY_LABELS,
} from '../api/announcements.types'

import {
  safeAnnouncementLink,
} from '../api/announcements'

import {
  usePublicAnnouncements,
} from '../hooks/useAnnouncements'

type Props = {
  accessToken: string | null
}

const CARD_COLORS = [
  'bg-butter',
  'bg-lilac',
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

function AnnouncementFeed({
  accessToken,
}: Props) {
  const [page, setPage] = useState(1)

  const [now, setNow] = useState(
    () => Date.now(),
  )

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

  return (
    <section
      aria-labelledby="home-announcements-heading"
      className="space-y-5"
    >
      <div>
        <h2
          id="home-announcements-heading"
          className="font-display text-4xl leading-tight text-ink sm:text-5xl"
        >
          Announcements
        </h2>

        <p className="mt-2 text-sm text-ink-2">
          Stay informed about university news,
          important dates and opportunities.
        </p>
      </div>

      {resource.loading && (
        <p
          role="status"
          className="rounded-2xl bg-card p-5 text-sm text-ink-2"
        >
          Loading announcements…
        </p>
      )}

      {resource.error && (
        <div className="rounded-2xl bg-paper-2 p-5">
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
          <p className="rounded-2xl bg-paper-2 p-5 text-sm text-ink-2">
            No active announcements at the moment.
          </p>
        )}

      {!resource.error &&
        announcements.length > 0 && (
          <div
            aria-label="University announcements"
            tabIndex={0}
            className="no-scrollbar flex items-stretch gap-4 overflow-x-auto pb-3 focus-visible:outline-2 focus-visible:outline-plum"
          >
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
                    className={`flex w-[min(85vw,340px)] min-w-0 shrink-0 flex-col rounded-3xl p-5 sm:p-6 ${
                      CARD_COLORS[
                        index % CARD_COLORS.length
                      ]
                    }`}
                  >
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="rounded-full bg-white/50 px-3 py-1 text-xs font-semibold text-ink">
                        {
                          ANNOUNCEMENT_CATEGORY_LABELS[
                            announcement.category
                          ]
                        }
                      </span>

                      {important && (
                        <span className="rounded-full bg-ink px-3 py-1 text-xs font-semibold text-paper">
                          Important
                        </span>
                      )}
                    </div>

                    <h3 className="mt-4 font-display text-2xl leading-tight text-ink [overflow-wrap:anywhere]">
                      {announcement.title}
                    </h3>

                    <p className="mt-3 whitespace-pre-wrap text-sm leading-relaxed text-ink [overflow-wrap:anywhere]">
                      {announcement.content}
                    </p>

                    {link && (
                      <a
                        href={link}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="mt-4 self-start text-sm font-semibold text-ink underline underline-offset-4 focus-visible:outline-2 focus-visible:outline-plum"
                      >
                        Learn more
                      </a>
                    )}

                    <div className="mt-auto pt-5 text-xs text-ink/70">
                      <time
                        dateTime={
                          announcement.publishedAt
                        }
                      >
                        {formatDate(
                          announcement.publishedAt,
                        )}
                      </time>
                    </div>
                  </article>
                )
              },
            )}
          </div>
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