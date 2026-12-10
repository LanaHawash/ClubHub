import { useEffect, useMemo, useState } from 'react'

import EventModal from '../components/EventModal'

import { useRequestState } from '../hooks/useRequestState'
import {
  getPublicEvents,
} from '../api/events'

import {
  toFeedEvent,
} from '../utils/toFeedEvent'

import EventFeed, {
  type EventFeedData,
} from '../components/EventFeed'

type Period = 'upcoming' | 'past'



export default function Events({
  isSignedIn,
  onSignIn,
  accessToken = null,
  onClubClick,
}: {
  isSignedIn: boolean
  onSignIn: () => void
  accessToken?: string | null
  onClubClick?: (clubId: string) => void
}) {
      const [period, setPeriod] = useState<Period>('upcoming')
      const [selectedEventId, setSelectedEventId] = useState<string | null>(null)
    const [retry, setRetry] = useState(0)

    const requestKey = JSON.stringify([
      period,
      retry,
    ])

    const {
      data,
      loading,
      error,
      succeed,
      fail,
    } = useRequestState<EventFeedData[]>(requestKey)

    const events = data ?? []

 useEffect(() => {
  const controller = new AbortController()

  getPublicEvents(
    { period },
    controller.signal,
  )
    .then(data => {
      if (!Array.isArray(data)) {
        throw new Error('Unexpected events response')
      }

      if (!controller.signal.aborted) {
        succeed(data.map(toFeedEvent))
      }
    })
    .catch((err: unknown) => {
      if (!controller.signal.aborted) {
        fail(
          err instanceof Error
            ? err.message
            : 'Unable to load events',
        )
      }
    })

  return () => controller.abort()
}, [
  period,
  retry,
  succeed,
  fail,
])

  const periodLabel = useMemo(() => period === 'upcoming' ? 'Upcoming events' : 'Past events', [period])

  return (
    <div className="min-h-screen bg-paper text-ink">
      <main className="mx-auto max-w-7xl px-5 pb-24 pt-14 sm:px-8">
        <p className="mb-3 font-mono text-xs uppercase tracking-[0.2em] text-rose">Calendar</p>
        <h1 className="mb-10 font-display text-6xl leading-[0.95] sm:text-8xl">
          What's <em className="text-rose">on</em>
        </h1>

        <div className="mb-8 flex flex-wrap gap-2" role="group" aria-label="Event period">
          {(['upcoming', 'past'] as const).map((item) => (
            <button key={item} type="button" aria-pressed={period === item}onClick={() => {
              setSelectedEventId(null)
              setPeriod(item)
            }}
              className={`rounded-full border px-5 py-2.5 text-sm font-semibold transition ${period === item ? 'border-ink bg-ink text-paper' : 'border-ink/20 hover:border-ink'}`}>
              {item === 'upcoming' ? 'Upcoming Events' : 'Past Events'}
            </button>
          ))}
        </div>

        {loading ? (
          <p role="status" className="rounded-3xl border border-dashed border-ink/25 p-10 text-center text-ink-2">Loading {periodLabel.toLowerCase()}â€¦</p>
        ) : error ? (
          <div role="alert" className="rounded-3xl border border-rose/30 bg-rose-soft p-8 text-ink">
            <p className="font-semibold">Couldn't load events.</p>
            <p className="mt-2 text-sm">{error}</p>
            <button type="button" onClick={() => setRetry((value) => value + 1)} className="mt-4 rounded-full bg-ink px-5 py-2 text-sm font-semibold text-paper">Retry</button>
          </div>
        ) : (
          <EventFeed key={period} onEventClick={setSelectedEventId} events={events} limit={Number.POSITIVE_INFINITY} accessToken={accessToken} sortOrder={period === 'upcoming' ? 'asc' : 'desc'} isPast={period === 'past'}
            emptyMessage={period === 'upcoming' ? 'No upcoming events have been published yet. Explore Past Events to see university activities.' : 'Nopast events are available yet.'} />
        )}
        <EventModal
          event={events.find((event) => event.id === selectedEventId) ?? null}
          isPast={period === 'past'}
          isSignedIn={isSignedIn}
          onSignIn={onSignIn}
          onClose={() => setSelectedEventId(null)}
          accessToken={accessToken}
onClubClick={onClubClick}
        />
      </main>
    </div>
  )
}
