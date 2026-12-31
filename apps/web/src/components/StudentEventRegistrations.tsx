import EmptyScene from './EmptyScene'
import { useEffect, useState } from 'react'

import { Wallet } from 'lucide-react'

import type {
  EventRegistration,
} from '../api/eventRegistrations.types.ts'

import {
  filterStudentEvents,
  studentEventPeriod,
  studentEventStatusLabel,
  studentEventStatusTone,
  formatStudentEventDate,
  eventEndReasonLabel,
} from '../utils/studentEventPresentation'

import type {
  StudentEventFilter,
} from '../utils/studentEventPresentation'

import StudentEventRegistrationDetails
  from './StudentEventRegistrationDetails'

import { Btn, Chip, Eyebrow } from './FigmaUI'
import { SectionHeading } from './DashboardParts'
import { EVENT_TIME_ZONE } from '../utils/eventDates'
import { cx } from '../utils/uiStyles'

const dayFormat = new Intl.DateTimeFormat('en-GB', {
  timeZone: EVENT_TIME_ZONE, weekday: 'short', day: 'numeric', month: 'short',
})
const timeFormat = new Intl.DateTimeFormat('en-GB', {
  timeZone: EVENT_TIME_ZONE, hour: '2-digit', minute: '2-digit',
})

const stubDay = new Intl.DateTimeFormat('en-GB', {
  timeZone: EVENT_TIME_ZONE, day: 'numeric',
})
const stubMonth = new Intl.DateTimeFormat('en-GB', {
  timeZone: EVENT_TIME_ZONE, month: 'short',
})

/** What happened to the money, for a registration that ended. */
function moneyLine(registration: EventRegistration): string | null {
  const amount = Number(registration.amountDue)
  if (!(amount > 0)) return null
  const price = `${amount.toLocaleString('en-US')} ${registration.currency}`
  switch (registration.paymentStatus) {
    case 'REFUNDED':
      return `${price} was returned to you`
    case 'PAID':
      return `You paid ${price}. Open it to follow your refund`
    case 'PENDING':
    case 'FAILED':
      return 'Nothing was paid'
    default:
      return null
  }
}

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
    label: 'Cancelled and expired',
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

      <SectionHeading
        title={filter === 'UPCOMING' ? 'My upcoming events' : 'My events'}
        mini="stroll"
        walks
      >
        <Btn type="button" v="ghost" className="min-h-11" onClick={onEvents}>
          Explore events
        </Btn>
      </SectionHeading>

      <div role="group" aria-label="Which events" className="mb-6 flex flex-wrap gap-2">

        {filters.map(item => (
          <button
            key={item.value}
            type="button"
            aria-pressed={filter === item.value}
            onClick={() => {
              setFilter(item.value)
              setSelectedId(null)
            }}
            className={`min-h-11 rounded-full px-5 text-sm font-semibold transition-colors ${
              filter === item.value
                ? 'bg-plum text-paper'
                : 'border border-ink/20 bg-card hover:bg-paper-2'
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
          <EmptyScene
            scene="excited"
            size="sm"
            beside
            title={filter === 'UPCOMING' ? 'Your next one goes here' : 'Nothing in this list'}
          >
            <Btn type="button" onClick={onEvents}>Discover events</Btn>
          </EmptyScene>
        )}

      <ol className="relative ml-3 space-y-8 border-l-2 border-ink/15 pl-8">
        {events.map(registration => {
          const { event, status, id } = registration
          const expanded = selectedId === id
          const toggle = () => setSelectedId(expanded ? null : id)
          const confirmed = status === 'CONFIRMED'
          const pending = status === 'PENDING_PAYMENT'
          const start = new Date(event.startsAt ?? '')
          const dated = Number.isFinite(start.getTime())
          const details = expanded && (
            <div className="mt-4">
              <StudentEventRegistrationDetails
                key={JSON.stringify([accessToken, id, registration.generation])}
                accessToken={accessToken}
                registrationId={id}
                initialPaymentOpen={paymentSelection?.id === id}
                onChanged={onRefresh}
              />
            </div>
          )

          if (studentEventPeriod(registration) === 'INACTIVE') {
            const lapsed = status === 'EXPIRED'
            const piece = lapsed ? 'bg-paper-2 text-ink-2' : 'bg-rose-soft text-[#5e1228]'
            const reason = event.status === 'CANCELLED'
              ? eventEndReasonLabel('EVENT_CANCELLED')
              : eventEndReasonLabel(registration.endReason)
            const money = moneyLine(registration)

            return (
              <li key={id} className="relative">
                <span className={cx(
                  'absolute -left-[2.6rem] top-1 size-4 rounded-full border-4 border-paper',
                  lapsed ? 'bg-ink/40' : 'bg-rose',
                )} />
                <div className="flex gap-[5px]">
                  <div className={cx('torn-stub grid w-[72px] shrink-0 -rotate-3 place-content-center rounded-l-[18px] text-center font-display sm:w-[92px]', piece)}>
                    <s className="text-[46px] leading-none decoration-[3px]">{dated ? stubDay.format(start) : '?'}</s>
                    <span className="mt-0.5 text-xl italic leading-none">{dated ? stubMonth.format(start) : 'No date'}</span>
                  </div>
                  <div className={cx('torn-body min-w-0 flex-1 rounded-r-[18px] py-4 pl-7 pr-[18px]', piece)}>
                    <div className="flex flex-wrap items-start justify-between gap-2">
                      <button
                        type="button"
                        aria-expanded={expanded}
                        onClick={toggle}
                        className="min-w-0 break-words text-left font-display text-[27px] leading-none text-ink hover:underline hover:decoration-rose hover:underline-offset-4"
                      >
                        {event.title}
                      </button>
                      <Chip className={cx('px-3 text-[13px]', lapsed ? 'bg-card text-ink-2' : 'bg-rose text-white')}>
                        {lapsed ? 'Expired' : 'Cancelled'}
                      </Chip>
                    </div>
                    {reason && <p className="mt-2 font-bold">{reason.replace(/\.$/, '')}</p>}
                    {money && (
                      <p className="mt-1.5 flex items-center gap-2 text-sm text-ink">
                        <Wallet size={16} className="shrink-0" aria-hidden="true" />
                        {money}
                      </p>
                    )}
                    <div className="mt-1 flex flex-wrap items-center gap-x-4 text-sm text-ink">
                      <button
                        type="button"
                        aria-expanded={expanded}
                        onClick={toggle}
                        className="min-h-11 font-bold underline underline-offset-4"
                      >
                        {expanded ? 'Hide details' : 'View registration'}
                      </button>
                      <button type="button" className="min-h-11 text-left hover:underline" onClick={() => onClub(event.club.id)}>
                        {event.club.name}
                      </button>
                      {registration.participationType === 'ORGANIZER' && <span>Organizer</span>}
                    </div>
                  </div>
                </div>
                {details}
              </li>
            )
          }

          return (
            <li key={id} className="relative">
              <span className={cx(
                'absolute -left-[2.6rem] top-1 size-4 rounded-full border-4 border-paper',
                confirmed ? 'bg-rose' : pending ? 'bg-butter' : 'bg-ink/30',
              )} />
              <Eyebrow>
                {dated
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
                <button type="button" className="text-left hover:underline" onClick={() => onClub(event.club.id)}>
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

              {details}
            </li>
          )
        })}
      </ol>

    </section>
  )
}
