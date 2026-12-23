import { useEffect, useState } from 'react'

import {
  CalendarDays,
} from 'lucide-react'

import type {
  EventRegistration,
} from '../api/eventRegistrations.types.ts'

import {
  filterStudentEvents,
  studentEventStatusLabel,
  studentEventStatusTone,
  formatStudentEventDate,
} from '../utils/studentEventPresentation'

import type {
  StudentEventFilter,
} from '../utils/studentEventPresentation'

import StudentEventRegistrationDetails
  from './StudentEventRegistrationDetails'

import { Btn, Chip, Eyebrow } from './FigmaUI'
import { EVENT_TIME_ZONE } from '../utils/eventDates'
import { cx } from '../utils/uiStyles'

const dayFormat = new Intl.DateTimeFormat('en-GB', {
  timeZone: EVENT_TIME_ZONE, weekday: 'short', day: 'numeric', month: 'short',
})
const timeFormat = new Intl.DateTimeFormat('en-GB', {
  timeZone: EVENT_TIME_ZONE, hour: '2-digit', minute: '2-digit',
})

type Props = {
  accessToken: string

  registrations: EventRegistration[] | null

  loading: boolean

  error: string | null

  onRefresh: () => void

  onEvents: () => void

  onClub: (clubId: string) => void
  paymentSelection?: { id: string } | null
}

const filters: {
  value: StudentEventFilter
  label: string
}[] = [
  {
    value: 'UPCOMING',
    label: 'Upcoming',
  },
  {
    value: 'PAST',
    label: 'Past',
  },
  {
    value: 'INACTIVE',
    label: 'Cancelled / expired',
  },
  {
    value: 'ALL',
    label: 'All',
  },
]

export default function StudentEventRegistrations({
  accessToken,
  registrations,
  loading,
  error,
  onRefresh,
  onEvents,
  onClub,
  paymentSelection,
}: Props) {
  const [filter, setFilter] =
    useState<StudentEventFilter>('UPCOMING')

  const [selectedId, setSelectedId] =
    useState<string | null>(null)

  useEffect(() => {
    if (!paymentSelection) return
    setFilter('ALL')
    setSelectedId(paymentSelection.id)
    document.getElementById('student-event-registrations')?.scrollIntoView({ block: 'start' })
  }, [paymentSelection])

  const events = filterStudentEvents(
    registrations ?? [],
    filter,
  )

  return (
    <section id="student-event-registrations" className="scroll-mt-24">

      <div className="mb-5 flex flex-wrap items-center justify-between gap-3">

        <h2 className="font-display text-4xl">
          {filter === 'UPCOMING' ? 'My upcoming events' : 'My events'}
        </h2>

        <Btn
          type="button"
          v="ghost"
          size="sm"
          onClick={onEvents}
        >
          Explore events
        </Btn>

      </div>

      <div className="mb-5 flex flex-wrap gap-2">

        {filters.map(item => (
          <button
            key={item.value}
            type="button"
            aria-pressed={filter === item.value}
            onClick={() => {
              setFilter(item.value)
              setSelectedId(null)
            }}
            className={`rounded-full px-4 py-2 text-sm font-semibold ${
              filter === item.value
                ? 'bg-ink text-paper'
                : 'border border-ink/20 hover:bg-paper-2'
            }`}
          >
            {item.label}
          </button>
        ))}

      </div>

      {loading && (
        <p
          role="status"
          className="rounded-3xl border border-dashed border-ink/25 p-8 text-center"
        >
          Loading your events…
        </p>
      )}

      {error && (
        <div className="mb-4 rounded-xl bg-rose-soft p-4">

          <p
            role="alert"
            className="text-sm"
          >
            {error}
          </p>

          {registrations && (
            <p className="mt-1 text-sm">
              Displayed information may be outdated.
            </p>
          )}

          <Btn
            type="button"
            v="ghost"
            size="sm"
            className="mt-3"
            onClick={onRefresh}
          >
            Try again
          </Btn>

        </div>
      )}

      {!loading &&
        registrations !== null &&
        events.length === 0 && (
          <div className="rounded-3xl border border-dashed border-ink/25 p-8 text-center">

            <CalendarDays
              size={32}
              className="mx-auto mb-3 text-ink-2"
            />

            <p className="text-ink-2">
              No events match this filter.
            </p>

            <Btn
              type="button"
              className="mt-4"
              onClick={onEvents}
            >
              Discover events
            </Btn>

          </div>
        )}

      <ol className="relative ml-3 space-y-8 border-l-2 border-ink/15 pl-8">
        {events.map(registration => {
          const { event, status, id } = registration
          const expanded = selectedId === id
          const toggle = () => setSelectedId(expanded ? null : id)
          const confirmed = status === 'CONFIRMED'
          const pending = status === 'PENDING_PAYMENT'
          const start = new Date(event.startsAt ?? '')

          return (
            <li key={id} className="relative">
              <span className={cx(
                'absolute -left-[2.6rem] top-1 size-4 rounded-full border-4 border-paper',
                confirmed ? 'bg-rose' : pending ? 'bg-butter' : 'bg-ink/30',
              )} />
              <Eyebrow>
                {Number.isFinite(start.getTime())
                  ? `${dayFormat.format(start)} · ${timeFormat.format(start)}`
                  : formatStudentEventDate(event.startsAt)}
              </Eyebrow>
              <button
                type="button"
                className="group mt-1 block w-full text-left"
                aria-expanded={expanded}
                onClick={toggle}
              >
                <span className="block break-words font-display text-3xl leading-tight group-hover:underline group-hover:decoration-rose group-hover:underline-offset-4">
                  {event.title}
                </span>
              </button>
              <div className="mt-0.5 flex flex-wrap items-center gap-x-3 gap-y-1 text-sm text-ink-2">
                <button type="button" className="hover:underline" onClick={() => onClub(event.club.id)}>
                  {event.club.name}
                </button>
                <Chip className={confirmed ? 'bg-mint text-[#16342a]' : studentEventStatusTone(registration)}>
                  {confirmed ? 'Confirmed' : pending ? 'Payment pending' : studentEventStatusLabel(registration)}
                </Chip>
                <Chip className="bg-paper-2 text-ink">
                  {registration.participationType === 'ORGANIZER' ? 'Organizer' : 'Attendee'}
                </Chip>
                <button type="button" className="font-semibold hover:underline" aria-expanded={expanded} onClick={toggle}>
                  {expanded ? 'Hide details' : pending ? 'Manage payment' : 'View registration'}
                </button>
              </div>

              {expanded && (
                <div className="mt-4">
                  <StudentEventRegistrationDetails
                    key={JSON.stringify([accessToken, id, registration.generation])}
                    accessToken={accessToken}
                    registrationId={id}
                    initialPaymentOpen={paymentSelection?.id === id}
                    onChanged={onRefresh}
                  />
                </div>
              )}
            </li>
          )
        })}
      </ol>

    </section>
  )
}
