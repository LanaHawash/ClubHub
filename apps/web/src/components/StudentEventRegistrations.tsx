import { useState } from 'react'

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

import {
  Btn,
} from './PaymentUI'

type Props = {
  accessToken: string

  registrations: EventRegistration[] | null

  loading: boolean

  error: string | null

  onRefresh: () => void

  onEvents: () => void

  onClub: (clubId: string) => void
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
}: Props) {
  const [filter, setFilter] =
    useState<StudentEventFilter>('UPCOMING')

  const [selectedId, setSelectedId] =
    useState<string | null>(null)

  const events = filterStudentEvents(
    registrations ?? [],
    filter,
  )

  return (
    <section>

      <div className="mb-5 flex flex-wrap items-center justify-between gap-3">

        <h2 className="font-display text-4xl">
          My events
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

      <div className="space-y-4">

        {events.map(registration => {
          const event = registration.event

          const expanded =
            selectedId === registration.id

          return (
            <article
              key={registration.id}
              className="space-y-4 rounded-3xl border border-ink/10 bg-card p-5 shadow-sm"
            >

              <div className="flex items-start gap-4">

                {event.imageUrl ? (
                  <img
                    src={event.imageUrl}
                    alt=""
                    loading="lazy"
                    className="size-20 rounded-xl object-cover"
                  />
                ) : (
                  <div className="grid size-20 shrink-0 place-items-center rounded-xl bg-lilac">

                    <CalendarDays size={27} />

                  </div>
                )}

                <div className="min-w-0 flex-1">

                  <span
                    className={`inline-flex rounded-full px-3 py-1 text-xs font-semibold ${studentEventStatusTone(registration)}`}
                  >
                    {studentEventStatusLabel(
                      registration,
                    )}
                  </span>

                  <h3 className="mt-2 font-display text-2xl">
                    {event.title}
                  </h3>

                  <button
                    type="button"
                    onClick={() =>
                      onClub(event.club.id)
                    }
                    className="text-sm text-ink-2 hover:underline"
                  >
                    {event.club.name}
                  </button>

                  <p className="mt-1 text-sm text-ink-2">
                    {formatStudentEventDate(
                      event.startsAt,
                    )}
                  </p>

                </div>

              </div>

              <div className="flex flex-wrap items-center justify-between gap-2">

                <span className="rounded-full bg-paper-2 px-3 py-1 text-xs font-semibold">
                  {registration.participationType ===
                    'ORGANIZER'
                    ? 'Organizer'
                    : 'Attendee'}
                </span>

                <Btn
                  type="button"
                  size="sm"
                  v="ghost"
                  aria-expanded={expanded}
                  onClick={() =>
                    setSelectedId(
                      expanded
                        ? null
                        : registration.id,
                    )
                  }
                >
                  {expanded
                    ? 'Hide details'
                    : registration.status ===
                        'PENDING_PAYMENT'
                      ? 'Manage payment'
                      : 'View registration'}
                </Btn>

              </div>

              {expanded && (
                <StudentEventRegistrationDetails
                  key={JSON.stringify([
                    accessToken,
                    registration.id,
                    registration.generation,
                  ])}
                  accessToken={accessToken}
                  registrationId={registration.id}
                  onChanged={onRefresh}
                />
              )}

            </article>
          )
        })}

      </div>

    </section>
  )
}