import { useState } from 'react'

import type { ManagementEvent } from '../api/events.types'
import EmptyScene from '../components/EmptyScene'
import { useStaffClubEvents } from '../hooks/useStaffClubEvents'
import { eventSortTime, formatEventTime, hasEventEnded } from '../utils/eventDates'
import { Choice, DateTile, Pill, SeatBar } from './ClubAdminUI'
import { Chip } from './EventAdminUI'
import { StaffEventChip } from './StaffEventUI'

type Tab = 'upcoming' | 'finished' | 'cancelled'

const TABS: [Tab, string, string][] = [
  ['upcoming', 'Coming up', 'No events are coming up.'],
  ['finished', 'Finished', 'No events have finished yet.'],
  ['cancelled', 'Cancelled', 'No events were cancelled.'],
]
const STEP = 20

function tabOf(event: ManagementEvent): Tab {
  if (event.status === 'CANCELLED') return 'cancelled'
  return hasEventEnded(event) ? 'finished' : 'upcoming'
}

function Seats({ event }: { event: ManagementEvent }) {
  if (event.status === 'CANCELLED') return <span className="text-ink-2">Did not take place</span>
  if (!event.registrationOpen) return <span className="text-ink-2">No registration needed</span>
  const taken = event.confirmedAttendeeCount ?? null
  if (event.capacity === null) {
    return <span><strong>{taken ?? '—'}</strong> registered, no seat limit</span>
  }
  return (
    <>
      <SeatBar taken={taken} capacity={event.capacity} tone="bg-rose" />
      <span className="mt-2 block"><strong>{taken ?? '—'}</strong> of {event.capacity} seats taken</span>
    </>
  )
}

/** The events of one club, for Deanship and supervisors. */
export default function StaffClubEvents({ accessToken, clubId, cancelAsked, onOpenEvent }: {
  accessToken: string
  clubId: string
  /** Events the signed-in person is asked to cancel. */
  cancelAsked: string[]
  onOpenEvent: (eventId: string) => void
}) {
  const [tab, setTab] = useState<Tab>('upcoming')
  const [shown, setShown] = useState(STEP)
  const { events, loading, error, refresh } = useStaffClubEvents(accessToken, clubId)

  const listed = (events ?? []).filter(event => tabOf(event) === tab).sort((a, b) =>
    tab === 'upcoming' ? eventSortTime(a) - eventSortTime(b) : eventSortTime(b) - eventSortTime(a))

  return (
    <section aria-label="Club events">
      <div role="group" aria-label="Which events" className="flex flex-wrap gap-2">
        {TABS.map(([value, label]) => (
          <Choice key={value} active={tab === value} onClick={() => {
            setTab(value)
            setShown(STEP)
          }}>
            {label}{events && ` · ${events.filter(event => tabOf(event) === value).length}`}
          </Choice>
        ))}
      </div>

      {error && (
        <div role="alert" className="mt-4 flex flex-wrap items-center gap-3 rounded-[22px] bg-rose-soft px-5 py-3 text-[#6e1630]">
          <p className="min-w-0 flex-1">{error}</p>
          <Pill tone="ghost" onClick={refresh}>Try again</Pill>
        </div>
      )}
      {loading && !events && <p role="status" className="mt-4 text-ink-2">Loading events…</p>}
      {events && listed.length === 0 && (
        <EmptyScene
          className="mt-4"
          scene={tab === 'cancelled' ? 'tea' : 'album'}
          title={tab === 'cancelled' ? 'Nothing was cancelled' : 'Nothing here yet'}
          text={TABS.find(item => item[0] === tab)?.[2]}
        />
      )}

      <ul className="mt-4 space-y-3.5">
        {listed.slice(0, shown).map(event => (
          <li
            key={event.id}
            className="flex flex-wrap items-center gap-x-6 gap-y-3.5 rounded-[26px] border border-ink/10 bg-card py-[18px] pl-[18px] pr-6"
          >
            <DateTile eventId={event.id} date={event.startsAt ?? event.startDate} size={84} />
            <div className="min-w-0 flex-[1_1_220px]">
              <p className="flex flex-wrap gap-1.5">
                <StaffEventChip event={event} />
                {cancelAsked.includes(event.id) && (
                  <Chip className="bg-butter text-ink">Asks to cancel</Chip>
                )}
                {event.registrationFrozenAt && event.status === 'PUBLISHED' && (
                  <Chip className="bg-butter text-ink">Asks for a change</Chip>
                )}
              </p>
              <h3 className="mt-2 break-words text-xl font-bold leading-tight">{event.title}</h3>
              <p className="mt-0.5 break-words text-sm text-ink-2">
                {[formatEventTime(event), event.location].filter(Boolean).join(', ')}
              </p>
            </div>
            <div className="min-w-0 flex-[0_1_200px] text-sm max-sm:basis-full">
              <Seats event={event} />
            </div>
            <Pill tone="ghost" aria-label={`View event: ${event.title}`} onClick={() => onOpenEvent(event.id)}>
              View event
            </Pill>
          </li>
        ))}
      </ul>
      {listed.length > shown && (
        <Pill tone="ghost" className="mt-4" onClick={() => setShown(shown + STEP)}>
          Show {Math.min(STEP, listed.length - shown)} more
        </Pill>
      )}
    </section>
  )
}
