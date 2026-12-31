import { PageWaiting } from '../components/PageLoading'
import { useCallback, useState } from 'react'
import { ArrowLeft, Check } from 'lucide-react'

import { getManagedEvent } from '../api/events'
import type { ManagementEvent } from '../api/events.types'
import { useEventAdminResource } from '../hooks/useEventAdminResource'
import { useEventAttendance } from '../hooks/useEventAttendance'
import { isAwaitingDeanshipDecision, useEventCancellation } from '../hooks/useEventCancellation'
import { useKept } from '../hooks/useKept'
import { useMemberPhotos } from '../hooks/useMemberPhotos'
import { useWholeRoster } from '../hooks/useWholeRoster'
import { EVENT_TIME_ZONE, eventLocalDate, formatEventDate, formatEventTime, hasEventEnded, isPastEvent } from '../utils/eventDates'
import { listText, momentText, priceText, reviewerName, seatsText, withCoHosts } from '../utils/staffRequests'
import { DateTile, Pill } from './ClubAdminUI'
import { ApprovalHistoryDialog, CancelDialog, CancellationNews, ChangeNews, roseOutline } from './StaffEventDecisions'
import StaffEventMoney from './StaffEventMoney'
import { Attendance, Certificates, Registrations } from './StaffEventPeople'
import { LoadFailed, StaffEventChip } from './StaffEventUI'

const longDay = new Intl.DateTimeFormat('en-GB', {
  timeZone: EVENT_TIME_ZONE, weekday: 'long', day: 'numeric', month: 'long', year: 'numeric',
})

/** "Wednesday 16 December 2026, 10:00 to 13:00" */
function whenText(event: ManagementEvent) {
  if (!event.startsAt) return `${formatEventDate(event)}, ${formatEventTime(event)}`
  const start = new Date(event.startsAt)
  const text = `${longDay.format(start)}, ${formatEventTime(event)}`
  if (!event.endsAt) return text
  const end = new Date(event.endsAt)
  return eventLocalDate(start) === eventLocalDate(end)
    ? `${text} to ${formatEventTime({ startsAt: event.endsAt, startDate: null })}`
    : `${text} to ${momentText(event.endsAt)}`
}

function approvedText(event: ManagementEvent) {
  const approved = event.currentApprovals.filter(item => item.status === 'APPROVED')
  const names = [...new Set(approved
    .filter(item => item.reviewerType === 'SUPERVISOR')
    .map(reviewerName))]
    .map(name => (name === 'Supervisor' ? 'the supervisor' : name))
  if (approved.some(item => item.reviewerType === 'DEANSHIP')) names.push('the Deanship')
  return names.length ? `Approved by ${listText(names)}` : ''
}

function goTo(id: string) {
  const section = document.getElementById(id)
  section?.scrollIntoView({
    behavior: window.matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth',
  })
  section?.focus({ preventScroll: true })
}

function EventPage({ accessToken, event, refreshVersion, onChanged }: {
  accessToken: string
  event: ManagementEvent
  refreshVersion: number
  onChanged: () => void
}) {
  const [asking, setAsking] = useState(false)
  const [showHistory, setShowHistory] = useState(false)
  const cancellation = useEventCancellation({ accessToken, eventId: event.id, onChanged })
  const photoOf = useMemberPhotos(accessToken, event.club.id)
  const roster = useWholeRoster(accessToken, event.id, refreshVersion)

  const certified = event.status === 'PUBLISHED' && !event.legacyHistorical &&
    event.registrationOpen && event.issuesCertificate
  const hasAttendance = certified && event.deliveryMode !== null && isPastEvent(event)
  const hasCertificates = certified && !event.cancelledAt && hasEventEnded(event)
  const attendance = useEventAttendance(accessToken, event.id, hasAttendance)
  const attendanceData = useKept(attendance.data)

  const registered = roster.data?.summary.confirmedAttendeeCount ?? null
  // A waiting request is answered in its own box, which can also cancel the event.
  const cancelAsked = cancellation.data?.items.some(isAwaitingDeanshipDecision) ?? false
  const canCancel = !cancelAsked &&
    (cancellation.deanship ? cancellation.canCancelDirectly : cancellation.canRequest)
  const approved = approvedText(event)
  const facts = [
    ['When', whenText(event)],
    [event.deliveryMode === 'ONLINE' ? 'Platform' : 'Place', event.location || 'Not set'],
    ['Seats', seatsText(event)],
    ['Price', priceText(event)],
    ['Certificates', event.issuesCertificate ? 'Yes' : 'No'],
  ]
  const jumps = [
    ['event-registrations', 'Registrations'],
    ...(hasAttendance ? [['event-attendance', 'Attendance']] : []),
    ...(hasCertificates ? [['event-certificates', 'Certificates']] : []),
    ['event-money', 'Money'],
  ]

  return (
    <>
      <section aria-label="About this event" className="rounded-[26px] border border-ink/10 bg-card px-5 py-6 sm:px-7">
        <div className="flex flex-wrap items-start gap-[22px]">
          <DateTile eventId={event.id} date={event.startsAt ?? event.startDate} size={96} />
          <div className="min-w-0 flex-[1_1_340px] max-sm:basis-full">
            <p><StaffEventChip event={event} /></p>
            <h1 className="mt-2.5 break-words font-display text-[clamp(2.5rem,6vw,3.125rem)] leading-none">{event.title}</h1>
            <p className="mt-2 text-ink-2">
              {withCoHosts({
                clubName: event.club.name,
                coHosts: event.collaborators.filter(item => item.status === 'ACCEPTED').map(item => item.club.name),
              })}
            </p>
          </div>
          {canCancel && (
            <Pill tone="ghost" className={roseOutline} onClick={() => setAsking(true)}>
              {cancellation.deanship ? 'Cancel this event' : 'Recommend cancelling'}
            </Pill>
          )}
        </div>
        {event.description.trim() && (
          <p className="mt-5 max-w-[760px] whitespace-pre-wrap break-words text-base">{event.description}</p>
        )}
        <dl className="mt-5 grid grid-cols-[repeat(auto-fit,minmax(min(160px,100%),1fr))] gap-x-7 gap-y-4 border-t border-ink/10 pt-[18px]">
          {facts.map(([label, value]) => (
            <div key={label} className="min-w-0">
              <dt className="text-[13px] text-ink-2">{label}</dt>
              <dd className="mt-0.5 break-words font-bold">{value}</dd>
            </div>
          ))}
        </dl>
        {(approved || event.approvalRound > 0) && (
          <div className="mt-[18px] flex flex-wrap items-center gap-x-4 gap-y-1 border-t border-ink/10 pt-3">
            {approved && (
              <p className="flex items-center gap-2 font-semibold">
                <span className="grid size-[26px] shrink-0 place-items-center rounded-full bg-mint text-[#16342a]">
                  <Check size={14} aria-hidden="true" />
                </span>
                {approved}
              </p>
            )}
            {event.approvalRound > 0 && (
              <button
                type="button"
                className="min-h-11 font-semibold underline underline-offset-4 focus-visible:outline-3 focus-visible:outline-rose"
                onClick={() => setShowHistory(true)}
              >
                Approval history
              </button>
            )}
          </div>
        )}
      </section>

      <CancellationNews event={event} cancellation={cancellation} registered={registered} asking={asking} />
      <ChangeNews accessToken={accessToken} event={event} refreshVersion={refreshVersion} onChanged={onChanged} />

      <nav aria-label="On this page" className="mt-6 flex flex-wrap items-center gap-2">
        <span className="mr-1.5 font-mono text-[11px] uppercase tracking-[0.12em] text-rose">On this page</span>
        {jumps.map(([id, label]) => (
          <Pill key={id} tone="ghost" onClick={() => goTo(id)}>{label}</Pill>
        ))}
      </nav>

      <Registrations accessToken={accessToken} eventId={event.id} roster={roster} photoOf={photoOf} />
      {hasAttendance && <Attendance resource={attendance} photoOf={photoOf} />}
      {hasCertificates && (
        <Certificates accessToken={accessToken} eventId={event.id} attendance={attendanceData} photoOf={photoOf} />
      )}
      <StaffEventMoney accessToken={accessToken} event={event} roster={roster} refreshVersion={refreshVersion} />

      <CancelDialog open={asking} cancellation={cancellation} registered={registered} onClose={() => setAsking(false)} />
      <ApprovalHistoryDialog
        open={showHistory}
        onClose={() => setShowHistory(false)}
        accessToken={accessToken}
        eventId={event.id}
      />
    </>
  )
}

/** One event as Deanship and supervisors see it. */
export default function StaffEventDetail({ accessToken, eventId, backLabel = 'All club events', onBack, onChanged }: {
  accessToken: string
  eventId: string
  backLabel?: string
  /** Left out where the page around it already has a way back. */
  onBack?: () => void
  onChanged?: () => void
}) {
  const [refreshVersion, setRefreshVersion] = useState(0)
  const load = useCallback(
    async (signal: AbortSignal) => {
      const event = await getManagedEvent(accessToken, eventId, signal)
      if (
        event.id !== eventId ||
        (event.managementRole !== 'SUPERVISOR' && event.managementRole !== 'DEANSHIP') ||
        (event.status !== 'PUBLISHED' && event.status !== 'CANCELLED')
      ) throw new Error('This event is not available here.')
      return event
    },
    [accessToken, eventId],
  )
  const { data, loading, error, refresh } = useEventAdminResource(JSON.stringify([accessToken, eventId]), load)
  // Stays in place during a refresh, so nothing being read or typed is lost.
  const event = useKept(data)

  return (
    <div>
      {onBack && (
        <Pill tone="ghost" className="mb-5" onClick={onBack}>
          <ArrowLeft size={16} aria-hidden="true" /> {backLabel}
        </Pill>
      )}
      {loading && !event && <PageWaiting page="staff" />}
      {error && <LoadFailed message={error} onRetry={refresh} />}
      {event && !error && (
        <EventPage
          accessToken={accessToken}
          event={event}
          refreshVersion={refreshVersion}
          onChanged={() => {
            setRefreshVersion(version => version + 1)
            refresh()
            onChanged?.()
          }}
        />
      )}
    </div>
  )
}
