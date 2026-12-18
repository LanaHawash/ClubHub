import {
  useEffect,
  useRef,
  useState,
} from 'react'

import {
  Bell,
  Link2,
  Pencil,
  XCircle,
} from 'lucide-react'

import EventFinancialSummaryPanel from './EventFinancialSummaryPanel'
import {
  useEventRegistrationStats,
} from '../hooks/useEventRegistrationStats'

import {
  useEventFinancialSummary,
} from '../hooks/useEventFinancialSummary'

import {
  formatFinanceAmount,
} from '../utils/financeFormatting'

import {
  getManagedEvent,
  updateEventMeetingLink,
  EventApiError,
} from '../api/events'



import type {
  ManagementEvent,
} from '../api/events.types'

import EventRosterPanel from './EventRosterPanel'
import EventAttendancePanel from './EventAttendancePanel'
import EventCertificateConfigurationPanel, { type CertificateEditorState } from './EventCertificateConfigurationPanel'
import EventCertificatesPanel from './EventCertificatesPanel'
import EventCashPaymentsPanel from './EventCashPaymentsPanel'
import EventWithdrawalsPanel from './EventWithdrawalsPanel'
import EventRefundsPanel from './EventRefundsPanel'
import EventCancellationPanel from './EventCancellationPanel'

import { useRequestState } from '../hooks/useRequestState'
import EventMinorEditPanel from './EventMinorEditPanel'
import {
  formatEventDate,
  formatEventTime,
  formatEventDeadline,
  formatShortEventDeadline,
  isPastEvent,
} from '../utils/eventDates'

import { Bar, Btn, Empty, PageHead, Panel, Stat, StatusChip } from './EventAdminUI'
import { inputCls } from '../utils/uiStyles'
import ExpensesPanel from './EventExpensesPanel'
import EventCollaborations from './EventCollaborations'
import EventApprovalTracking from './EventApprovalTracking'
import EventSubmissionBlockers from './EventSubmissionBlockers'
import EventMaterialRevisionPanel from './EventMaterialRevisionPanel'


type Props = {
  accessToken: string
  eventId: string
  onBack: () => void
  onEdit?: (event: ManagementEvent) => void
}

// TODO(Sprint 9): Replace unavailable statistics
// with actual registration and payment API values.
// TODO(Sprint 10): Connect actual attendance.

type EventStats = {
  taken: number | null
  revenue: string | null
  pendingCount: number | null
  pendingAmount: string | null
  shownConfirmed: number | null
  marked: number | null
}

const unavailableStats: EventStats = {
  taken: null,
  revenue: null,
  pendingCount: null,
  pendingAmount: null,
  shownConfirmed: null,
  marked: null,
}

function CertificateSection({ accessToken, eventId, showOverview, showEditor }: {
  accessToken: string
  eventId: string
  showOverview: boolean
  showEditor: boolean
}) {
  const [editor, setEditor] = useState<CertificateEditorState | null>(null)
  const [issuing, setIssuing] = useState(false)
  const [issued, setIssued] = useState(false)
  const blockedReason = issued || editor?.locked
    ? 'The certificate design is locked.'
    : editor?.saving
      ? 'Wait for the certificate design to finish saving.'
      : editor?.dirty
        ? 'Save or discard your certificate design changes before issuing certificates.'
        : !showEditor || !editor?.loaded
          ? 'Load the saved certificate design before issuing certificates.'
          : undefined

  return (
    <>
      {showOverview && (
        <EventCertificatesPanel
          accessToken={accessToken}
          eventId={eventId}
          blockedReason={blockedReason}
          onIssuing={setIssuing}
          onIssued={() => setIssued(true)}
        />
      )}
      {showEditor && (
        <EventCertificateConfigurationPanel
          accessToken={accessToken}
          eventId={eventId}
          onStateChange={setEditor}
          issuing={issuing}
          batchIssued={issued}
        />
      )}
    </>
  )
}

export default function ClubAdminEventDetail({
  accessToken,
  eventId,
  onBack,
  onEdit,
}: Props) {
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
    <button
      type="button"
      onClick={onBack}
      className="mb-5 text-sm font-semibold text-ink-2 hover:text-ink"
    >
      ← All events
    </button>
  )

  if (loading) {
    return (
      <>
        {back}

        <p role="status" className="text-ink-2">
          Loading event…
        </p>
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
const s: EventStats = {
  ...unavailableStats,

  taken:
    registrationStats?.confirmedAttendeeCount ??
    null,

  pendingCount:
    registrationStats?.pendingAttendeeCount ??
    null,

  shownConfirmed:
    registrationStats?.totalConfirmedParticipants ??
    null,
}

  const started = isPastEvent(e)
  const live = st === 'PUBLISHED'

  const unlimited =
    e.registrationOpen && e.capacity === null

 const left =
  registrationStats?.remainingSeats ?? null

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
    setLinkSuccess(
      'The meeting link is already up to date.',
    )

    setLink('')
    setLinkVersion(null)

    return
  }

  if (
    normalized === null &&
    !window.confirm(
      'Remove the meeting link from this event?',
    )
  ) {
    return
  }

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

  return (
    <>
      {back}

      <PageHead
        eyebrow={
          formatEventDate(e) +
          ' · ' +
          formatEventTime(e)
        }
        title={e.title}
        sub={e.description || undefined}
        action={
          <div className="flex flex-wrap items-center gap-2">
            <StatusChip status={st} />

            {live &&
  !started &&
  !e.legacyHistorical &&
  e.managementRole === 'ORGANIZER' && (
    <Btn
      size="sm"
      v="ghost"
      onClick={() => {
        document
          .getElementById('event-material-revisions')
          ?.scrollIntoView({
            behavior: 'smooth',
            block: 'start',
          })
      }}
    >
      <Pencil size={14} />

      Material revisions
    </Btn>
  )}

            {live &&
  !started &&
  !e.legacyHistorical &&
  !e.registrationFrozenAt &&
  e.managementRole === 'ORGANIZER' && (
    <Btn
      size="sm"
      v="ghost"
      onClick={() => {
        document
          .getElementById('event-minor-edit')
          ?.scrollIntoView({
            behavior: 'smooth',
            block: 'start',
          })
      }}
    >
      <Pencil size={14} />

      Edit details
    </Btn>
  )}
            {e.managementRole === 'ORGANIZER' &&
  e.permissions.canEdit && (
    <Btn
      size="sm"
      v="ghost"
      onClick={() => {
        setInviting(true)

        window.requestAnimationFrame(() => {
          document
            .getElementById('event-collaborations')
            ?.scrollIntoView({
              behavior: 'smooth',
              block: 'center',
            })
        })
      }}
    >
      Invite club
    </Btn>
  )}

            {e.permissions.canEdit && (
              <Btn
                size="sm"
                v="ghost"
                disabled={!onEdit}
                onClick={() => onEdit?.(e)}
              >
                <Pencil size={14} />

                Edit
              </Btn>
            )}

           {live &&
  !started &&
  !e.legacyHistorical &&
  (
    e.managementRole === 'ORGANIZER' ||
    (
      e.managementRole === 'COLLABORATOR' &&
      e.invitationStatus === 'ACCEPTED'
    )
  ) && (
    <Btn
      size="sm"
      v="ghost"
      onClick={() => {
        document
          .getElementById('event-cancellation')
          ?.scrollIntoView({
            behavior: 'smooth',
            block: 'start',
          })
      }}
    >
      <XCircle size={14} />

      {e.managementRole === 'ORGANIZER'
        ? 'Request cancellation'
        : 'Recommend cancellation'}
    </Btn>
  )}
          </div>
        }
      />

<EventApprovalTracking
  key={e.id}
  accessToken={accessToken}
  event={e}
/>

<EventSubmissionBlockers
  key={`blockers:${e.id}`}
  accessToken={accessToken}
  event={e}
  onChanged={updated => setEvent(updated)}
  onRefresh={() => setRetry(n => n + 1)}
/>
      {st === 'AWAITING_COLLABORATORS' && (
        <Panel className="mb-6 border-dashed bg-butter/30">
          <p className="font-semibold">
            Waiting for submission requirements
          </p>

          <p className="mt-1 text-sm text-ink-2">
            Collaboration consent or other submission
            requirements must be resolved before review.
          </p>
        </Panel>
      )}

      {st === 'REJECTED' && (
        <Panel className="mb-6 bg-rose-soft/50">
          <p className="font-semibold">
            This event needs changes
          </p>

          <p className="mt-1 text-sm">
            {e.currentApprovals
              .filter(
                approval =>
                  approval.status === 'REJECTED' &&
                  approval.note,
              )
              .map(approval => approval.note)
              .join(' · ') ||
              'Changes are required before resubmission.'}
          </p>

          {e.permissions.canEdit && (
            <Btn
              className="mt-4"
              size="sm"
              disabled={!onEdit}
              onClick={() => onEdit?.(e)}
            >
              Edit and resubmit
            </Btn>
          )}
        </Panel>
      )}

     {st === 'CANCELLED' && (
  <Panel className="mb-6 bg-rose-soft/50">
    <p className="font-semibold">
      This event has been cancelled
    </p>

    {e.cancellationReason && (
      <p className="mt-2 whitespace-pre-wrap break-words text-sm">
        {e.cancellationReason}
      </p>
    )}

    <p className="mt-2 text-sm text-ink-2">
      Registration is closed. Applicable
      refunds must be processed through
      the event refunds section.
    </p>
  </Panel>
)}

{st === 'PUBLISHED' &&
  e.managementRole === 'ORGANIZER' &&
  !e.legacyHistorical &&
  !started && (
    <div
      id="event-minor-edit"
      className="mb-6 scroll-mt-6"
    >
      <EventMinorEditPanel
        key={`minor:${e.id}`}
        accessToken={accessToken}
        event={e}
        onChanged={updated => setEvent(updated)}
      />
    </div>
  )}

  {st === 'PUBLISHED' &&
  e.registrationFrozenAt && (
    <Panel className="mb-6 bg-butter/40">
      <p className="font-semibold">
        Registration temporarily frozen
      </p>

      <p className="mt-2 text-sm">
        Proposed material changes are being
        reviewed. The approved event details
        remain in effect until the revision
        is resolved.
      </p>
    </Panel>
  )}

{(st === 'PUBLISHED' || st === 'CANCELLED') &&
  (
    e.managementRole === 'ORGANIZER' ||
    (
      e.managementRole === 'COLLABORATOR' &&
      e.invitationStatus === 'ACCEPTED'
    )
  ) && (
    <div
      id="event-material-revisions"
      className="mb-6 scroll-mt-6"
    >
     <EventMaterialRevisionPanel
  key={`material-revision:${e.id}`}
        accessToken={accessToken}
        event={e}
        onChanged={refreshPublishedEvent}
      />
    </div>
  )}

      {/* Original Figma statistics layout. */}


      {(st === 'PUBLISHED' || st === 'CANCELLED') && (
  <>
    {registrationStatsLoading && (
      <p
        role="status"
        className="mb-3 text-sm text-ink-2"
      >
        Loading registration statistics…
      </p>
    )}

    {registrationStatsError && (
      <div
        role="alert"
        className="mb-3 rounded-xl bg-rose-soft p-3"
      >
        <p className="text-sm">
          {registrationStatsError}
        </p>

        <Btn
          size="sm"
          v="ghost"
          className="mt-2"
          onClick={refreshRegistrationStats}
        >
          Retry statistics
        </Btn>
      </div>
    )}
  </>
)}

      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <Stat
         label="Registered attendees"
          value={
            <>
              {s.taken ?? '—'}

              {e.registrationOpen &&
                !unlimited && (
                  <span className="text-2xl text-ink-2">
                    {' / '}
                    {e.capacity}
                  </span>
                )}
            </>
          }
         hint={
  st === 'CANCELLED'
    ? 'Registration closed — event cancelled'
    : !e.registrationOpen
      ? 'No registration required'
      : unlimited
        ? 'Unlimited seats'
        : left === null
          ? 'Registration count unavailable'
          : left <= 0
            ? 'Sold out'
            : `${left} seats left`
}
          tone="bg-lilac/40"
        />

        <Stat
          label="Money collected"
          value={
            financialResource.data
              ? formatFinanceAmount(
                  financialResource.data.grossRevenue,
                  financialResource.data.currency,
                )
              : '—'
          }
          hint={
            financialResource.error
              ? 'Unable to load financial statistics'
              : financialResource.loading
                ? 'Checking confirmed payments'
                : financialResource.data
                  ? 'Gross revenue before refunds'
                  : 'Financial statistics unavailable'
          }
          tone="bg-mint/60"
        />

        <Stat
          label="Awaiting payment"
          value={
            e.isFree
              ? 0
              : s.pendingCount ?? '—'
          }
       hint={
  st === 'CANCELLED'
    ? 'Payment collection closed'
    : e.isFree
      ? 'Nothing to collect'
      : s.pendingCount === null
        ? 'Registration statistics unavailable'
        : s.pendingCount === 0
          ? 'No pending registrations'
          : 'Attendees awaiting payment'
}
          tone="bg-butter/60"
        />

       <Stat
  label={
    st === 'CANCELLED'
      ? 'Registration'
      : started
        ? 'Attended'
        : 'Deadline'
  }
  value={
    st === 'CANCELLED'
      ? 'Closed'
      : started
        ? s.marked ?? '—'
        : formatShortEventDeadline(
            e.registrationDeadlineAt,
          )
  }
  hint={
    st === 'CANCELLED'
      ? 'Event cancelled'
      : started
        ? `of ${s.shownConfirmed ?? '—'} listed`
        : 'Registration closes'
  }
/>
      </div>

     {st !== 'CANCELLED' && e.registrationOpen && (
  <div className="mt-4">
    <Bar
      value={s.taken}
      max={e.capacity}
    />
  </div>
)}

      {/* Original Figma Constraints and Location. */}

      <div className="mt-6 grid gap-6 lg:grid-cols-2">
        <Panel
          title="Constraints"
          action={
            e.permissions.canEdit && (
              <Btn
                size="sm"
                v="ghost"
                disabled={!onEdit}
                onClick={() => onEdit?.(e)}
              >
                Change
              </Btn>
            )
          }
        >
          <dl className="space-y-3 text-sm">
            <div className="flex justify-between">
              <dt className="text-ink-2">
                Seats
              </dt>

              <dd className="font-semibold">
                {!e.registrationOpen
                  ? 'Not applicable'
                  : unlimited
                    ? 'Unlimited'
                    : e.capacity}
              </dd>
            </div>

            <div className="flex justify-between">
              <dt className="text-ink-2">
                Fee
              </dt>

              <dd className="text-right font-semibold">
                {e.isFree ? (
                  'Free'
                ) : (
                  <>
                    <span className="block">
                      Members: {e.memberFee} ILS
                    </span>

                    {e.eligibility !== 'CLUB_MEMBERS' && (
                      <span className="block">
                        Nonmembers: {e.nonMemberFee} ILS
                      </span>
                    )}
                  </>
                )}
              </dd>
            </div>

            <div className="flex justify-between">
              <dt className="text-ink-2">
                Registration closes
              </dt>

              <dd className="font-semibold">
                {!e.registrationOpen
                  ? 'Not applicable'
                  : formatEventDeadline(
                      e.registrationDeadlineAt,
                    )}
              </dd>
            </div>

            <div className="flex justify-between gap-6">
              <dt className="text-ink-2">
                Who can join
              </dt>

              <dd className="text-right font-semibold">
                {rules.length > 0
                  ? rules.map((rule, index) => (
                      <span
                        key={`${index}:${rule}`}
                        className="block"
                      >
                        {rule}
                      </span>
                    ))
                  : 'Any student'}
              </dd>
            </div>
          </dl>
        </Panel>

        {e.deliveryMode === 'ONLINE' ? (
          <Panel title="Online meeting">
            <p className="font-semibold">
              {e.location || 'Online'}
            </p>

            <p className="mt-2 flex items-start gap-2 text-sm">
              <Link2
                size={16}
                className="mt-0.5 shrink-0 text-rose"
              />

              <span className="break-all">
                {currentLink ? (
                  <a
                    href={currentLink}
                    target="_blank"
                    rel="noreferrer"
                    className="font-semibold underline"
                  >
                    {currentLink}
                  </a>
                ) : (
                  'No link yet.'
                )}
              </span>
            </p>

            {e.permissions.canUpdateMeetingLink && (
              <>
                <div className="mt-4 flex gap-2">
                  <input
                    className={inputCls}
                    placeholder="https://zoom.us/j/…"
                    aria-label="Meeting link"
                    value={link}
                    disabled={linkBusy}
onChange={ev => {
  if (!linkVersion) {
    setLinkVersion({
      revision: e.revision,
      updatedAt: e.updatedAt,
    })
  }

  setLink(ev.target.value)
  setLinkErr(null)
  setLinkSuccess('')
}}
                  />

                  <Btn
                    disabled={
                      linkBusy || !link.trim()
                    }
                    onClick={() =>
                      void saveLink(link.trim())
                    }
                  >
                    Save
                  </Btn>
                </div>

                {currentLink && (
                  <Btn
                    v="ghost"
                    size="sm"
                    className="mt-3"
                    disabled={linkBusy}
                    onClick={() =>
                      void saveLink(null)
                    }
                  >
                    Remove link
                  </Btn>
                )}
{linkSuccess && (
  <p
    role="status"
    className="mt-2 text-sm font-medium text-[#16342a]"
  >
    {linkSuccess}
  </p>
)}
                {linkErr && (
                  <p
                    role="alert"
                    className="mt-2 text-sm font-medium text-[#6e1630]"
                  >
                    {linkErr}
                  </p>
                )}
              </>
            )}

            {/* TODO(Sprint 11): Send reminder. */}

            <Btn
              v="ghost"
              size="sm"
              className="mt-3"
              disabled
            >
              <Bell size={14} />

              Send reminder with link
            </Btn>
          </Panel>
        ) : (
          <Panel title="Location">
            <p className="font-semibold">
              {e.location || 'Location TBA'}
            </p>

            <p className="mt-1 text-sm text-ink-2">
              {e.deliveryMode === 'IN_PERSON'
                ? 'In-person event. Check people in on the day from the list below.'
                : 'Delivery mode not recorded.'}
            </p>
          </Panel>
        )}
      </div>

    {e.status === 'PUBLISHED' &&
  !e.cancelledAt &&
  !e.legacyHistorical &&
  e.registrationOpen &&
  e.issuesCertificate &&
  (
    e.deliveryMode === 'IN_PERSON' ||
    e.deliveryMode === 'ONLINE'
  ) &&
  (
    e.managementRole === 'ORGANIZER' ||
    (
      e.managementRole === 'COLLABORATOR' &&
      e.invitationStatus === 'ACCEPTED'
    )
  ) && (
  <EventAttendancePanel
  key={`attendance:${e.id}`}
  accessToken={accessToken}
  eventId={e.id}
/>
  )}

{(e.collaborators.length > 0 || inviting) && (
  <div id="event-collaborations">
    <EventCollaborations
      key={e.id}
      accessToken={accessToken}
      event={e}
      inviting={inviting}
      onClose={() => setInviting(false)}
      onChanged={updated => setEvent(updated)}
      onRefresh={() => setRetry(n => n + 1)}
    />
  </div>
)}
{(e.status === 'PUBLISHED' ||
  e.status === 'CANCELLED') && (
    <>
      {(e.managementRole === 'ORGANIZER' ||
        (
          e.managementRole === 'COLLABORATOR' &&
          e.invitationStatus === 'ACCEPTED'
        )
      ) && (
        <div
          id="event-cancellation"
          className="scroll-mt-6"
        >
       <EventCancellationPanel
  key={`cancellation:${e.id}`}
  accessToken={accessToken}
  eventId={e.id}
  onChanged={refreshPublishedEvent}
/>
        </div>
      )}

      <EventRosterPanel
        key={`roster:${e.id}`}
        accessToken={accessToken}
        eventId={e.id}
        refreshVersion={registrationRefresh}
      />

      {e.managementRole === 'ORGANIZER' && (
        <>
          <EventCashPaymentsPanel
            key={`cash:${e.id}`}
            accessToken={accessToken}
            eventId={e.id}
            onChanged={refreshRegistrations}
          />

          <EventWithdrawalsPanel
            key={`withdrawals:${e.id}`}
            accessToken={accessToken}
            eventId={e.id}
            onChanged={refreshRegistrations}
          />

          <EventRefundsPanel
            key={`refunds:${e.id}`}
            accessToken={accessToken}
            eventId={e.id}
            refreshVersion={registrationRefresh}
            onChanged={refreshRegistrations}
          />
        </>
      )}

    </>
  )}

      {e.issuesCertificate && !e.legacyHistorical &&
        (e.managementRole === 'ORGANIZER' ||
          (e.managementRole === 'COLLABORATOR' && e.invitationStatus === 'ACCEPTED')) && (
         <CertificateSection
  key={`certificates:${e.id}`}
            accessToken={accessToken}
            eventId={e.id}
            showOverview={e.status === 'PUBLISHED' || e.status === 'CANCELLED'}
            showEditor={!e.cancelledAt && e.status !== 'CANCELLED'}
          />
        )}

     {(st === 'PUBLISHED' || st === 'CANCELLED') &&
  (
    e.managementRole === 'ORGANIZER' ||
    (
      e.managementRole === 'COLLABORATOR' &&
      e.invitationStatus === 'ACCEPTED'
    )
  ) && (
    <>
      <EventFinancialSummaryPanel
        key={`finances:${e.id}`}
        accessToken={accessToken}
        eventId={e.id}
        refreshVersion={registrationRefresh}
        resource={financialResource}
      />

      <ExpensesPanel
        key={`${accessToken}:${e.id}`}
        accessToken={accessToken}
        event={e}
        onChanged={refreshPublishedEvent}
      />
    </>
  )}
    </>
  )
}