import { PageWaiting } from '../components/PageLoading'
import {
  type ReactNode,
  useCallback,
  useEffect,
  useRef,
  useState,
} from 'react'

import { ArrowLeft, Bell, CheckCheck, ChevronRight, Pencil } from 'lucide-react'

import {
  getManagedEvent,
  updateEventMeetingLink,
  EventApiError,
} from '../api/events'

import type {
  ManagementEvent,
} from '../api/events.types'

import { useEventAttendance } from '../hooks/useEventAttendance'
import { useEventFinancialSummary } from '../hooks/useEventFinancialSummary'
import { useEventRefundRequests } from '../hooks/useEventRefundRequests'
import { useEventRegistrationStats } from '../hooks/useEventRegistrationStats'
import { useKept } from '../hooks/useKept'
import { useMemberPhotos } from '../hooks/useMemberPhotos'
import { useRequestState } from '../hooks/useRequestState'
import { useConfirmation } from '../components/ConfirmationProvider'
import { canShowAttendance } from '../utils/attendanceStat'
import { adminInput, amountText, formatAdminDate, toAmount } from '../utils/clubAdminFormat'
import type { EventTab } from '../utils/clubAdminNavigation'
import {
  formatEventDate,
  formatEventTime,
  formatEventDeadline,
  isPastEvent,
} from '../utils/eventDates'
import { cx } from '../utils/uiStyles'

import {
  AdminDialog,
  Choice,
  DateTile,
  MoneyBreakdown,
  MoneyEquation,
  Pill,
} from './ClubAdminUI'
import { Btn, Chip, Empty, StatusChip } from './EventAdminUI'
import ClubEventAttendance from './ClubEventAttendance'
import ClubEventCertificates from './ClubEventCertificates'
import ClubEventRegistrations from './ClubEventRegistrations'
import EventApprovalTracking from './EventApprovalTracking'
import EventCancelRequest from './EventCancelRequest'
import EventCashPaymentsPanel from './EventCashPaymentsPanel'
import EventCollaborations from './EventCollaborations'
import ExpensesPanel from './EventExpensesPanel'
import EventHistory from './EventHistory'
import EventMinorEditPanel from './EventMinorEditPanel'
import EventPlanChange from './EventPlanChange'
import EventRefundRequests from './EventRefundRequests'
import EventSubmissionBlockers from './EventSubmissionBlockers'


type Props = {
  accessToken: string
  eventId: string
  onBack: () => void
  onEdit?: (event: ManagementEvent) => void

  /** Where the back button leads. */
  backLabel?: string

  initialTab?: EventTab

  /** The club being managed, when it is not the organizer. */
  clubId?: string
}



type Window = 'edit' | 'details' | 'plan' | 'cancel' | 'history'

const figure = 'min-w-0 flex-[1_1_180px] rounded-[22px] px-5 py-5 text-left'
const onNavy = 'border border-paper/40 !text-paper'

export default function ClubAdminEventDetail({
  accessToken,
  eventId,
  onBack,
  onEdit,
  backLabel = 'Events',
  initialTab = 'summary',
  clubId,
}: Props) {
  const confirmAction = useConfirmation()
 const [retry, setRetry] =
  useState(0)

const {
  data: event,
  loading,
  error,
  succeed: setEvent,
  fail: setEventFailure,
} = useRequestState<ManagementEvent>(
  JSON.stringify([
    accessToken,
    eventId,
    retry,
  ]),
)

 const [registrationRefresh, setRegistrationRefresh] =
  useState(0)


  const [eventRefreshVersion, setEventRefreshVersion] =
  useState(0)

function refreshPublishedEvent() {
  setEventRefreshVersion(n => n + 1)
  setRegistrationRefresh(n => n + 1)
}

function refreshRegistrations() {
  setRegistrationRefresh(n => n + 1)
}
const {
  data: registrationStats,
  loading: registrationStatsLoading,
  error: registrationStatsError,
  refresh: refreshRegistrationStats,
} = useEventRegistrationStats(
  accessToken,
  eventId,
  event?.status === 'PUBLISHED' ||
    event?.status === 'CANCELLED',
  registrationRefresh,
)

const attendanceEnabled = canShowAttendance(event)
const attendance = useEventAttendance(accessToken, eventId, attendanceEnabled)
const marks = useKept(attendance.data)

const financialAccess =
  !!event &&
  (
    event.status === 'PUBLISHED' ||
    event.status === 'CANCELLED'
  ) &&
  (
    event.managementRole === 'ORGANIZER' ||
    (
      event.managementRole === 'COLLABORATOR' &&
      event.invitationStatus === 'ACCEPTED'
    )
  )

const financialResource =
  useEventFinancialSummary(
    accessToken,
    eventId,
    financialAccess,
    registrationRefresh,
  )



  const [link, setLink] =
    useState('')

  const [linkErr, setLinkErr] =
    useState<string | null>(null)

  const [linkBusy, setLinkBusy] =
    useState(false)
const linkLock = useRef(false)

const [linkSuccess, setLinkSuccess] =
  useState('')

const [linkVersion, setLinkVersion] =
  useState<{
    revision: number
    updatedAt: string
  } | null>(null)
    const [inviting, setInviting] =
    useState(false)
  const [tab, setTab] = useState<EventTab>(initialTab)
  const [openWindow, setWindow] = useState<Window | null>(null)
  const closeWindow = useCallback(() => setWindow(null), [])
  const [editingLink, setEditingLink] = useState(false)
  const [cash, setCash] = useState({ count: 0, amount: 0 })
  const updateCash = useCallback((count: number, amount: number) => {
    setCash(previous => previous.count === count && previous.amount === amount
      ? previous
      : { count, amount })
  }, [])
  const organizer = event?.managementRole === 'ORGANIZER'
  const photoOf = useMemberPhotos(
    accessToken,
    organizer ? event?.clubId : clubId,
  )
  const refunds = useEventRefundRequests(
    accessToken,
    eventId,
    organizer && financialAccess,
    registrationRefresh,
  )
 useEffect(() => {
  const controller = new AbortController()

  let inProgress = false

  async function load() {
    if (
      controller.signal.aborted ||
      inProgress
    ) {
      return
    }

    inProgress = true

    try {
      const data = await getManagedEvent(
        accessToken,
        eventId,
        controller.signal,
      )

      if (!controller.signal.aborted) {
        setEvent(data)
      }
    } catch (cause) {
      if (!controller.signal.aborted) {
        setEventFailure(
          cause instanceof Error
            ? cause.message
            : 'Unable to load event.',
        )
      }
    } finally {
      inProgress = false
    }
  }

  void load()

  const interval = window.setInterval(() => {
    if (document.visibilityState === 'visible') {
      void load()
    }
  }, 15000)

  function onFocus() {
    void load()
  }

  window.addEventListener('focus', onFocus)

  return () => {
    controller.abort()
    window.clearInterval(interval)
    window.removeEventListener('focus', onFocus)
  }
}, [
  accessToken,
  eventId,
  retry,
  eventRefreshVersion,
  setEvent,
  setEventFailure,
])

  const back = (
    <Pill tone="ghost" className="mb-6" onClick={onBack}>
      <ArrowLeft size={16} aria-hidden="true" />
      {backLabel}
    </Pill>
  )

  if (loading) {
    return (
      <>
        {back}

        <PageWaiting page="staff" />
      </>
    )
  }

  if (error || !event) {
    return (
      <>
        {back}

        <Empty
          title="Event not found"
          body={
            error ||
            'It may belong to another club or was deleted.'
          }
          action={
            <Btn onClick={() => setRetry(n => n + 1)}>
              Retry
            </Btn>
          }
        />
      </>
    )
  }

  const e = event
  const st = e.status

  const started = isPastEvent(e)

  const unlimited =
    e.registrationOpen && e.capacity === null

  const currentLink = e.meetingLink ?? ''

  const rules = [
    ...(e.eligibility === 'CLUB_MEMBERS'
      ? ['Club members only']
      : []),

    ...e.eligibleFaculties.map(item => item.name),

    ...e.eligibleMajors.map(item => item.name),
  ]



async function saveLink(
  meetingLink: string | null,
) {
  if (
    !e.permissions.canUpdateMeetingLink ||
    linkLock.current
  ) {
    return
  }

  setLinkErr(null)
  setLinkSuccess('')

  const normalized =
    meetingLink === null
      ? null
      : meetingLink.trim()

  if (normalized !== null) {
    if (
      normalized.length === 0 ||
      normalized.length > 2048
    ) {
      setLinkErr(
        'Enter a valid meeting link.',
      )
      return
    }

    try {
      const url = new URL(normalized)

      if (
        url.protocol !== 'https:' ||
        !url.hostname ||
        url.username ||
        url.password
      ) {
        throw new Error('Invalid URL')
      }
    } catch {
      setLinkErr(
        'Enter a valid HTTPS meeting link without embedded credentials.',
      )
      return
    }
  }

  const expected = linkVersion ?? {
    revision: e.revision,
    updatedAt: e.updatedAt,
  }

  if (
    expected.revision !== e.revision ||
    expected.updatedAt !== e.updatedAt
  ) {
    setLinkErr(
      'The event changed while you were editing the link. Review the latest information and enter your link again.',
    )

    setLink('')
    setLinkVersion(null)

    return
  }

  if (
    normalized ===
    (e.meetingLink ?? null)
  ) {
    setEditingLink(false)

    setLink('')
    setLinkVersion(null)

    return
  }
if (
  normalized === null &&
  !(await confirmAction('Students will not see a link until you add a new one.', {
    kind: 'care',
    character: 'dust',
    title: 'Remove the meeting link?',
    cancelLabel: 'Keep link',
    confirmLabel: 'Remove link',
  }))
) {
  return
}

if (linkLock.current) return

linkLock.current = true
  setLinkBusy(true)

  try {
    const updated =
      await updateEventMeetingLink(
        accessToken,
        e.id,
        {
          expectedRevision:
            expected.revision,

          expectedUpdatedAt:
            expected.updatedAt,

          meetingLink: normalized,
        },
      )

    setEvent(updated)
    setEditingLink(false)
    setLink('')
    setLinkVersion(null)

    setLinkSuccess(
      normalized === null
        ? 'Meeting link removed.'
        : 'Meeting link saved successfully.',
    )
  } catch (cause) {
    if (
      cause instanceof EventApiError &&
      cause.status === 409
    ) {
      setLinkErr(
        'The event was updated elsewhere. Review the latest meeting link before trying again.',
      )

      setLink('')
      setLinkVersion(null)

      try {
        const latest = await getManagedEvent(
          accessToken,
          e.id,
        )

        setEvent(latest)
      } catch {
        setRetry(n => n + 1)
      }
    } else {
      setLinkErr(
        cause instanceof Error
          ? cause.message
          : 'Unable to update meeting link.',
      )
    }
  } finally {
    linkLock.current = false
    setLinkBusy(false)
  }
}

  const live = st === 'PUBLISHED' || st === 'CANCELLED'
  const organizing = e.managementRole === 'ORGANIZER'
  const accepted =
    organizing ||
    (e.managementRole === 'COLLABORATOR' && e.invitationStatus === 'ACCEPTED')
  const changeable = st === 'PUBLISHED' && !started && !e.legacyHistorical
  const finances = financialResource.data
  const taken = registrationStats?.confirmedAttendeeCount ?? null
  const place = e.location || (e.deliveryMode === 'ONLINE' ? 'Online' : 'Place to be announced')
  const hasCertificates = live && e.issuesCertificate && !e.legacyHistorical && accepted
  // A tab that this event does not have falls back to the summary.
  const shown: EventTab =
    (tab === 'registrations' && !(live && e.registrationOpen)) ||
    (tab === 'attendance' && !attendanceEnabled) ||
    (tab === 'certificates' && !hasCertificates) ||
    (tab === 'money' && !financialAccess)
      ? 'summary'
      : tab

  const coHosts = organizing
    ? e.collaborators.filter(item => item.status === 'ACCEPTED').map(item => item.club.name)
    : [e.club.name]

  const came = marks?.summary
  const attendanceDone = Boolean(marks?.attendanceFinalizedAt)
  const expenseWindow = finances?.expenseWindow
  const students = (count: number) => `${count} ${count === 1 ? 'student' : 'students'}`

  const todo = [
    refunds.pendingCount > 0 && {
      title: 'Refund requests',
      note: `${students(refunds.pendingCount)} waiting`,
      button: 'Review',
      go: () => setTab('money'),
    },
    cash.count > 0 && {
      title: 'Cash to collect',
      note: `${students(cash.count)}, ${amountText(cash.amount)} ILS`,
      button: 'Collect',
      go: () => setTab('registrations'),
    },
    changeable && e.deliveryMode === 'ONLINE' && !currentLink &&
      e.permissions.canUpdateMeetingLink && {
      title: 'Add the meeting link',
      note: 'Students need it to join',
      button: 'Add',
      go: startLink,
    },
    attendanceEnabled && marks && !attendanceDone && marks.recordingOpen && {
      title: marks.canFinalize ? 'Finish attendance' : 'Check people in',
      note: `${marks.summary.notRecordedCount} not checked in yet`,
      button: 'Open',
      go: () => setTab('attendance'),
    },
    organizing && hasCertificates && attendanceDone && !marks?.certificatesIssuedAt && {
      title: 'Send the certificates',
      note: `${came?.presentCount ?? 0} people came`,
      button: 'Open',
      go: () => setTab('certificates'),
    },
    organizing && expenseWindow?.state === 'OPEN' && {
      title: 'Add what the club spent',
      note: expenseWindow.closesAt
        ? `The list closes on ${formatAdminDate(expenseWindow.closesAt)}`
        : 'The list is open',
      button: 'Add',
      go: () => setTab('money'),
    },
    organizing && hasCertificates && changeable && {
      title: 'Check the certificate design',
      note: 'Before the event starts',
      button: 'Open',
      go: () => setTab('certificates'),
    },
  ].filter(item => item !== false && item !== null)

  function startLink() {
    setTab('summary')
    setLink(currentLink)
    setLinkVersion({ revision: e.revision, updatedAt: e.updatedAt })
    setLinkErr(null)
    setLinkSuccess('')
    setEditingLink(true)
    window.requestAnimationFrame(() => {
      const box = document.getElementById('event-meeting-link')
      box?.scrollIntoView({ behavior: 'smooth', block: 'center' })
      box?.querySelector('input')?.focus({ preventScroll: true })
    })
  }

  const facts: [string, ReactNode][] = [
    ['Price', e.isFree
      ? 'Free'
      : e.eligibility === 'CLUB_MEMBERS'
        ? `Members ${amountText(e.memberFee)} ILS`
        : `Members ${amountText(e.memberFee)} ILS, others ${amountText(e.nonMemberFee)} ILS`],
    ['Who can join', rules.length > 0 ? rules.join(', ') : 'Any student'],
    ...(e.registrationOpen
      ? [
          ['Registration closes', formatEventDeadline(e.registrationDeadlineAt)],
          ...(live ? [] : [['Seats', unlimited ? 'No limit' : e.capacity]]),
        ] as [string, ReactNode][]
      : [['Registration', 'Not needed']] as [string, ReactNode][]),
    ['Certificates', e.issuesCertificate ? 'Yes' : 'No'],
  ]

  return (
    <>
      {back}
      <div className="flex flex-wrap items-center gap-5">
        <DateTile eventId={e.id} date={e.startsAt ?? e.startDate} size={92} />
        <div className="min-w-0 flex-[1_1_300px]">
          <span className="flex flex-wrap items-center gap-1.5">
            <StatusChip status={st} />
            {coHosts.length > 0 && (
              <Chip className="bg-lilac text-plum">With {coHosts.join(', ')}</Chip>
            )}
          </span>
          <h1 className="mt-2 break-words font-display text-5xl leading-none sm:text-[52px]">{e.title}</h1>
          <p className="mt-2 text-base text-ink-2">
            {formatEventDate(e)}, {formatEventTime(e)} · {place}
          </p>
        </div>
        <div className="flex flex-wrap gap-2.5">
          {changeable && organizing && (
            <Pill tone="ghost" onClick={() => setWindow('edit')}>
              <Pencil size={15} aria-hidden="true" /> Edit event
            </Pill>
          )}
          {e.permissions.canEdit && (
            <Pill tone="ghost" disabled={!onEdit} onClick={() => onEdit?.(e)}>
              <Pencil size={15} aria-hidden="true" /> Edit event
            </Pill>
          )}
          {organizing && e.permissions.canEdit && (
            <Pill tone="ghost" onClick={() => setInviting(true)}>Invite club</Pill>
          )}
          {changeable && accepted && (
            <Pill tone="ghost" onClick={() => setWindow('cancel')}>
              {organizing ? 'Request cancellation' : 'Recommend cancellation'}
            </Pill>
          )}
        </div>
      </div>

      {live && (
        <div role="group" aria-label="Event sections" className="mt-6 flex flex-wrap gap-2.5">
          <Choice active={shown === 'summary'} onClick={() => setTab('summary')}>Summary</Choice>
          {e.registrationOpen && (
            <Choice active={shown === 'registrations'} onClick={() => setTab('registrations')}>
              Registrations{taken !== null && ` · ${taken}`}
            </Choice>
          )}
          {attendanceEnabled && (
            <Choice active={shown === 'attendance'} onClick={() => setTab('attendance')}>Attendance</Choice>
          )}
          {hasCertificates && (
            <Choice active={shown === 'certificates'} onClick={() => setTab('certificates')}>Certificates</Choice>
          )}
          {financialAccess && (
            <Choice
              active={shown === 'money'}
              count={refunds.pendingCount}
              countLabel="refunds to settle"
              onClick={() => setTab('money')}
            >
              Money
            </Choice>
          )}
        </div>
      )}

      {/* What is waiting stays in sight on every tab, one slim line each. */}
      {st === 'CANCELLED' && (
        <section className="mt-4 rounded-[22px] bg-rose-soft px-6 py-4">
          <p className="text-lg font-bold">This event was cancelled</p>
          {e.cancellationReason && (
            <p className="mt-1 whitespace-pre-wrap break-words">{e.cancellationReason}</p>
          )}
          {organizing && refunds.pendingCount > 0 && (
            <p className="mt-1 text-sm">Settle the refunds in the Money tab.</p>
          )}
        </section>
      )}
      {live && accepted && (
        <>
          <EventPlanChange
            key={`plan:${e.id}`}
            accessToken={accessToken}
            event={e}
            open={openWindow === 'plan'}
            onOpen={() => setWindow('plan')}
            onClose={closeWindow}
            onChanged={refreshPublishedEvent}
          />
          <EventCancelRequest
            key={`cancel:${e.id}`}
            accessToken={accessToken}
            event={e}
            open={openWindow === 'cancel'}
            onClose={closeWindow}
            onChanged={refreshPublishedEvent}
          />
        </>
      )}
      {live && organizing && (
        <EventMinorEditPanel
          key={`minor:${e.id}`}
          accessToken={accessToken}
          event={e}
          open={openWindow === 'details'}
          onClose={closeWindow}
          onChanged={updated => setEvent(updated)}
        />
      )}
      <EventHistory
        key={`history:${e.id}`}
        accessToken={accessToken}
        event={e}
        open={openWindow === 'history'}
        onClose={closeWindow}
      />
      <AdminDialog
        open={openWindow === 'edit'}
        title="What do you want to change?"
        onClose={closeWindow}
      >
        <div className="flex flex-col gap-3">
          {([
            ['details', 'Name, description or photo', 'Saves right away', Pencil, 'bg-mint'],
            ['plan', 'Date, place, seats or co-hosts', 'Needs approval first', CheckCheck, 'bg-butter'],
          ] as const).map(([target, label, note, Icon, tone]) => (
            <button
              key={target}
              type="button"
              disabled={target === 'details' && Boolean(e.registrationFrozenAt)}
              onClick={() => setWindow(target)}
              className="admin-lift flex items-center gap-4 rounded-[20px] border border-ink/20 px-5 py-4 text-left disabled:cursor-not-allowed disabled:opacity-50"
            >
              <span className={cx('grid size-11 shrink-0 place-items-center rounded-full', tone)}>
                <Icon size={19} aria-hidden="true" />
              </span>
              <span className="min-w-0 flex-1">
                <strong className="block text-lg leading-snug">{label}</strong>
                <span className="mt-0.5 block text-ink-2">
                  {target === 'details' && e.registrationFrozenAt
                    ? 'Not while a change is waiting for approval'
                    : note}
                </span>
              </span>
              <ChevronRight size={18} className="shrink-0" aria-hidden="true" />
            </button>
          ))}
        </div>
      </AdminDialog>

      {/* Every section stays mounted, so moving between tabs keeps unsaved text. */}
      <div hidden={shown !== 'summary'} className="mt-5">
        {st === 'REJECTED' && (
          <section className="mb-4 flex flex-wrap items-center gap-4 rounded-[26px] bg-butter px-7 py-6">
            <p className="min-w-0 flex-[1_1_300px] break-words text-lg">
              {e.currentApprovals
                .filter(approval => approval.status === 'REJECTED' && approval.note)
                .map(approval => approval.note)
                .join(' · ') || 'Changes are needed before you can send this event again.'}
            </p>
            {e.permissions.canEdit && (
              <Pill disabled={!onEdit} onClick={() => onEdit?.(e)}>Edit event</Pill>
            )}
          </section>
        )}
        {st === 'AWAITING_COLLABORATORS' && (
          <section className="mb-4 rounded-[26px] bg-butter px-7 py-6 text-lg">
            Waiting for the invited clubs to answer, or for the points below to be completed.
          </section>
        )}
        <EventApprovalTracking key={e.id} accessToken={accessToken} event={e} hideHistory />
        <EventSubmissionBlockers
          key={`blockers:${e.id}`}
          accessToken={accessToken}
          event={e}
          onChanged={updated => setEvent(updated)}
          onRefresh={() => setRetry(n => n + 1)}
        />

        {registrationStatsError && (
          <div role="alert" className="mb-4 rounded-3xl bg-rose-soft p-5">
            <p className="text-sm">{registrationStatsError}</p>
            <Pill tone="ghost" className="mt-2" onClick={refreshRegistrationStats}>Try again</Pill>
          </div>
        )}
        {live && registrationStatsLoading && !registrationStats && (
          <p role="status" className="mb-3 text-sm text-ink-2">Loading registrations…</p>
        )}
        {live && (
          <div className="mb-4 flex flex-wrap gap-3.5 max-sm:grid max-sm:grid-cols-2 max-sm:gap-2.5">
            {e.registrationOpen && (
              <Figure label="Registered" value={taken ?? '—'} tone="bg-lilac text-plum"
                note={unlimited ? 'no seat limit' : `of ${e.capacity} seats`}
                onClick={() => setTab('registrations')} />
            )}
            {attendanceEnabled && started && (
              <Figure label="Came" value={came?.presentCount ?? '—'} tone="border border-ink/10 bg-card"
                note={attendance.error
                  ? 'Unable to load'
                  : came ? `of ${came.totalConfirmed} registered` : 'Loading…'}
                onClick={() => setTab('attendance')} />
            )}
            {financialAccess && (
              <>
                <Figure label="Money in" value={finances ? amountText(finances.netRevenue) : '—'}
                  tone="bg-mint text-[#16342a]"
                  note={financialResource.error ? 'Unable to load' : e.isFree ? 'free event' : 'ILS after refunds'}
                  onClick={() => setTab('money')} />
                <Figure label="Money spent" value={finances ? amountText(finances.expenses) : '—'}
                  tone="bg-rose-soft text-[#5e1228]"
                  note={financialResource.error ? 'Unable to load' : 'ILS'}
                  onClick={() => setTab('money')} />
              </>
            )}
          </div>
        )}

        <div className="flex flex-wrap items-stretch gap-4">
          {live && accepted && (
            <section className="min-w-0 flex-[1.15_1_min(400px,100%)] rounded-[26px] border border-ink/10 bg-card px-6 pb-3 pt-6 sm:px-7">
              <h2 className="mb-3 font-display text-3xl leading-none">To do</h2>
              {todo.length === 0 && (
                <p className="border-t border-ink/10 py-4 text-ink-2">Nothing needs you right now.</p>
              )}
              <ul>
                {todo.map(item => (
                  <li key={item.title} className="flex items-center gap-3.5 border-t border-ink/10 py-3">
                    <div className="min-w-0 flex-1">
                      <p className="font-bold">{item.title}</p>
                      <p className="text-sm text-ink-2">{item.note}</p>
                    </div>
                    <Pill tone="butter" className="min-w-[92px]"
                      aria-label={`${item.button}: ${item.title}`} onClick={item.go}>
                      {item.button}
                    </Pill>
                  </li>
                ))}
              </ul>
            </section>
          )}
          <section className="min-w-0 flex-[1_1_min(380px,100%)] rounded-[26px] border border-ink/10 bg-card px-6 pb-6 pt-4 sm:px-7">
            <div className="flex items-center justify-between gap-3">
              <h2 className="font-display text-3xl leading-none">About this event</h2>
              <button
                type="button"
                className="min-h-11 text-sm font-semibold underline underline-offset-4 focus-visible:outline-3 focus-visible:outline-rose"
                onClick={() => setWindow('history')}
              >
                History
              </button>
            </div>
            <h3 className="mt-2 text-[13px] text-ink-2">Description</h3>
            <p className="mt-1 whitespace-pre-wrap break-words leading-relaxed">
              {e.description || 'No description yet.'}
            </p>
            <dl className="mt-4 grid grid-cols-[repeat(auto-fit,minmax(150px,1fr))] gap-4 border-t border-ink/10 pt-4">
              {facts.map(([label, value]) => (
                <div key={label} className="min-w-0">
                  <dt className="text-[13px] text-ink-2">{label}</dt>
                  <dd className="mt-0.5 break-words font-semibold">{value}</dd>
                </div>
              ))}
            </dl>
          </section>
        </div>

        {e.deliveryMode === 'ONLINE' && (
          <section
            id="event-meeting-link"
            className="mt-4 flex flex-wrap items-center gap-x-6 gap-y-3.5 rounded-[26px] bg-plum px-6 py-5 text-paper sm:px-7"
          >
            <div className="min-w-0 flex-[1_1_340px]">
              <h2 className="font-display text-[28px] leading-none">Meeting link</h2>
              {editingLink && e.permissions.canUpdateMeetingLink ? (
                <form
                  className="mt-3 flex flex-wrap gap-2.5"
                  onSubmit={ev => {
                    ev.preventDefault()
                    void saveLink(link.trim())
                  }}
                >
                  <input
                    className={cx(adminInput, 'min-w-0 flex-[1_1_240px] text-ink')}
                    placeholder="https://"
                    aria-label="Meeting link"
                    value={link}
                    disabled={linkBusy}
                    onChange={ev => {
                      setLink(ev.target.value)
                      setLinkErr(null)
                    }}
                  />
                  <Pill tone="butter" type="submit" disabled={linkBusy || !link.trim()}>
                    {linkBusy ? 'Saving…' : 'Save'}
                  </Pill>
                  <Pill className={onNavy} disabled={linkBusy} onClick={() => {
                    setEditingLink(false)
                    setLinkErr(null)
                  }}>
                    Back
                  </Pill>
                </form>
              ) : currentLink ? (
                <a href={currentLink} target="_blank" rel="noreferrer"
                  className="mt-2 inline-block break-all font-semibold text-butter underline underline-offset-4">
                  {currentLink}
                </a>
              ) : (
                <p className="mt-2">No link yet.</p>
              )}
              {linkSuccess && <p role="status" className="mt-2 font-semibold text-mint">{linkSuccess}</p>}
              {linkErr && (
                <p role="alert" className="mt-2.5 rounded-xl bg-rose-soft px-4 py-2.5 font-semibold text-[#6e1630]">{linkErr}</p>
              )}
            </div>
            {!editingLink && (
              <div className="flex flex-wrap gap-2.5">
                {e.permissions.canUpdateMeetingLink && (
                  <Pill className={onNavy} disabled={linkBusy} onClick={startLink}>
                    {currentLink ? 'Change' : 'Add link'}
                  </Pill>
                )}
                {e.permissions.canUpdateMeetingLink && currentLink && (
                  <Pill className={onNavy} disabled={linkBusy} onClick={() => void saveLink(null)}>Remove</Pill>
                )}
                {/* TODO(Sprint 11): Send reminder. */}
                <Pill tone="butter" disabled>
                  <Bell size={15} aria-hidden="true" /> Send reminder with link
                </Pill>
              </div>
            )}
          </section>
        )}

        {!live && (e.collaborators.length > 0 || inviting) && (
          <EventCollaborations
            key={e.id}
            accessToken={accessToken}
            event={e}
            inviting={inviting}
            onClose={() => setInviting(false)}
            onChanged={updated => setEvent(updated)}
            onRefresh={() => setRetry(n => n + 1)}
          />
        )}
        {/* A draft already carries its certificate design. */}
        {!live && e.issuesCertificate && !e.legacyHistorical && accepted && (
          <ClubEventCertificates
            key={`certificates:${e.id}`}
            accessToken={accessToken}
            event={e}
            photoOf={photoOf}
            attendance={null}
            onGoToAttendance={() => setTab('attendance')}
          />
        )}
      </div>

      {live && e.registrationOpen && (
        <div hidden={shown !== 'registrations'}>
          <ClubEventRegistrations
            key={`roster:${e.id}`}
            accessToken={accessToken}
            eventId={e.id}
            refreshVersion={registrationRefresh}
            photoOf={photoOf}
            capacity={e.capacity}
          >
            {organizing && (
              <EventCashPaymentsPanel
                key={`cash:${e.id}`}
                accessToken={accessToken}
                eventId={e.id}
                photoOf={photoOf}
                onChanged={refreshRegistrations}
                onPending={updateCash}
              />
            )}
          </ClubEventRegistrations>
        </div>
      )}

      {attendanceEnabled && (
        <div hidden={shown !== 'attendance'}>
          <ClubEventAttendance
            key={`attendance:${e.id}`}
            accessToken={accessToken}
            event={e}
            resource={attendance}
            photoOf={photoOf}
            onGoToCertificates={() => setTab('certificates')}
          />
        </div>
      )}

      {hasCertificates && (
        <div hidden={shown !== 'certificates'}>
          <ClubEventCertificates
            key={`certificates:${e.id}`}
            accessToken={accessToken}
            event={e}
            photoOf={photoOf}
            attendance={marks}
            onGoToAttendance={() => setTab('attendance')}
          />
        </div>
      )}

      {financialAccess && (
        <div hidden={shown !== 'money'}>
          {financialResource.error && (
            <div role="alert" className="mt-6 rounded-3xl border border-rose/30 bg-card p-5">
              <p className="text-sm text-[#6e1630]">{financialResource.error}</p>
              <Pill tone="ghost" className="mt-3" onClick={financialResource.refresh}>Try again</Pill>
            </div>
          )}
          {!organizing && (
            <p className="mt-6 text-ink-2">
              This money belongs to {e.club.name}, the organizing club.
            </p>
          )}
          <MoneyEquation
            ready={Boolean(finances)}
            moneyIn={toAmount(finances?.netRevenue)}
            spent={toAmount(finances?.expenses)}
            left={toAmount(finances?.netContribution)}
            inNote={taken === null ? 'ILS after refunds' : `ILS from ${taken} registered, after refunds`}
            spentNote="ILS on this event"
            leftLabel={toAmount(finances?.netContribution) < 0 ? 'Paid from the club' : 'Kept for the club'}
            leftNote="ILS"
          />
          {finances && <MoneyBreakdown title="In detail" totals={finances} />}
          {organizing && (
            <EventRefundRequests
              accessToken={accessToken}
              eventId={e.id}
              resource={refunds}
              photoOf={photoOf}
              onChanged={refreshRegistrations}
            />
          )}
          <ExpensesPanel
            key={`${accessToken}:${e.id}`}
            accessToken={accessToken}
            event={e}
            simple
            onChanged={refreshPublishedEvent}
          />
        </div>
      )}
    </>
  )
}

/** One figure on the summary that opens the tab behind it. */
function Figure({ label, value, note, tone, onClick }: {
  label: string
  value: ReactNode
  note: string
  tone: string
  onClick: () => void
}) {
  return (
    <button type="button" onClick={onClick} className={cx('admin-lift', figure, tone)}>
      <span className="block text-[15px] font-bold">{label}</span>
      <span className="mt-3 block break-words font-display text-[44px] leading-none">{value}</span>
      <span className="mt-1.5 block text-sm">{note}</span>
    </button>
  )
}
