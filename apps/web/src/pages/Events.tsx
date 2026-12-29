import EmptyScene from '../components/EmptyScene'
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
  startWithPast = false,
}: {
  isSignedIn: boolean
  onSignIn: () => void
  accessToken?: string | null
  onClubClick?: (clubId: string) => void
  /** Opens on Past Events. */
  startWithPast?: boolean
}) {
      const [period, setPeriod] = useState<Period>(startWithPast ? 'past' : 'upcoming')
      const [selectedEventId, setSelectedEventId] = useState<string | null>(null)
    const [retry, setRetry] = useState(0)
    const [refreshVersion, setRefreshVersion] =
  useState(0)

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
    } = useRequestState<EventFeedData[]>(
  requestKey,
  true,
)

    const events = data ?? []

 useEffect(() => {
  const controller = new AbortController()

let inProgress = false

async function loadEvents() {
  if (
    inProgress ||
    controller.signal.aborted
  ) {
    return
  }

  inProgress = true

  try {
    const result = await getPublicEvents(
      { period },
      controller.signal,
    )

    if (!Array.isArray(result)) {
      throw new Error(
        'Unexpected events response',
      )
    }

    if (!controller.signal.aborted) {
      succeed(result.map(toFeedEvent))
    }
  } catch (cause) {
    if (!controller.signal.aborted) {
      fail(
        cause instanceof Error
          ? cause.message
          : 'Unable to load events',
      )
    }
  } finally {
    inProgress = false
  }
}

void loadEvents()

function refreshVisible() {
  if (
    document.visibilityState === 'visible'
  ) {
    void loadEvents()
  }
}

const interval = period === 'upcoming'
  ? window.setInterval(refreshVisible, 30_000)
  : null

window.addEventListener(
  'focus',
  refreshVisible,
)

return () => {
  controller.abort()

  if (interval !== null) {
    window.clearInterval(interval)
  }

  window.removeEventListener(
    'focus',
    refreshVisible,
  )
}
}, [
  period,
  retry,
  refreshVersion,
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
       ) : error && data === null ? (
          <div role="alert" className="rounded-3xl border border-rose/30 bg-rose-soft p-8 text-ink">
            <p className="font-semibold">Couldn't load events.</p>
            <p className="mt-2 text-sm">{error}</p>
            <button type="button" onClick={() => setRetry((value) => value + 1)} className="mt-4 rounded-full bg-ink px-5 py-2 text-sm font-semibold text-paper">Retry</button>
          </div>
        ) : (
          <EventFeed
  key={period}
  onEventClick={setSelectedEventId}
  events={events}
  limit={Number.POSITIVE_INFINITY}
  accessToken={accessToken}
  refreshVersion={refreshVersion}
  sortOrder={period === 'upcoming' ? 'asc' : 'desc'}
  isPast={period === 'past'}
  empty={
    period === 'upcoming' ? (
      <EmptyScene
        scene="excited"
        size="lg"
        title="No events yet. That is okay!"
        text="The clubs are planning. New events show up here first."
      />
    ) : (
      <EmptyScene
        scene="album"
        size="lg"
        title="The album is still empty"
        text="Once events have happened, you can look back at them here."
      />
    )
  }
/>
        )}

        {error && data !== null && (
  <p
    role="status"
    className="mt-4 rounded-xl bg-butter/30 p-3 text-sm text-ink"
  >
    Event information could not be refreshed.
    Displayed availability may be outdated.
  </p>
)}

        <EventModal
          event={events.find((event) => event.id === selectedEventId) ?? null}
          isPast={period === 'past'}
          isSignedIn={isSignedIn}
          onSignIn={onSignIn}
          onClose={() => setSelectedEventId(null)}
          accessToken={accessToken}
         onRegistrationChanged={() => {
  setRefreshVersion(current => current + 1)
}}
onClubClick={onClubClick}
        />
      </main>
    </div>
  )
}
