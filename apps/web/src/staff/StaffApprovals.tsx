import {
  useEffect,
  useRef,
  useState,
} from 'react'

import {
  Check,
  X,
  CalendarDays,
} from 'lucide-react'

import {
  approveEvent,
  rejectEvent,
  getManagedEvent,
  EventApiError,
} from '../api/events'

import type {
  PendingEventApproval,
} from '../api/eventApprovals.types'

import type {
  ManagementEvent,
} from '../api/events.types'

import type {
  StaffEventApprovalsData,
} from '../hooks/useStaffEventApprovals'

import {
  formatEventDate,
  formatEventTime,
} from '../utils/eventDates'

import { Btn, Chip, Empty, PageHead, Panel } from './EventAdminUI'
import { inputCls, cx } from '../utils/uiStyles'

type Props = {
  accessToken: string
  approvals: StaffEventApprovalsData
  selectedApprovalId?: string | null
}

function formatDateTime(
  value: string | null,
) {
  if (!value) return 'Not specified'

  return new Intl.DateTimeFormat('en-GB', {
    timeZone: 'Asia/Hebron',
    dateStyle: 'medium',
    timeStyle: 'short',
  }).format(new Date(value))
}

function categoryLabel(category: string) {
  return category
    .toLowerCase()
    .replaceAll('_', ' ')
    .replace(/^\w/, c => c.toUpperCase())
}

function blockerMessage(
  blocker: string,
  item: PendingEventApproval,
) {
  const [code, clubId] = blocker.split(':')

  const clubName =
    item.event.club.id === clubId
      ? item.event.club.name
      : item.event.collaborators.find(
          c => c.club.id === clubId,
        )?.club.name ?? 'A participating club'

  switch (code) {
    case 'REVIEWER_ASSIGNMENTS_CHANGED':
      return 'Reviewer assignments have changed. The organizer must refresh the approval round.'

    case 'SUPERVISOR_REQUIRED':
      return `${clubName} requires an active supervisor.`

    case 'CLUB_ARCHIVED':
      return `${clubName} is no longer active.`

    case 'COLLABORATION_CONSENT_INCOMPLETE':
      return 'Collaboration consent is incomplete.'

    case 'EVENT_START_PASSED_OR_MISSING':
      return 'The proposed starting date is no longer valid.'

    case 'REGISTRATION_DEADLINE_PASSED_OR_MISSING':
      return 'The registration deadline must be corrected.'

    case 'PARTICIPATING_CLUB_NOT_FOUND':
      return 'A participating club is no longer available.'

    default:
      return 'A submission requirement must be resolved.'
  }
}

function ReviewerIndicators({
  accessToken,
  item,
}: {
  accessToken: string
  item: PendingEventApproval
}) {
  const [event, setEvent] =
    useState<ManagementEvent | null>(null)

  const [loading, setLoading] =
    useState(true)

  const [error, setError] =
    useState('')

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
        const result = await getManagedEvent(
          accessToken,
          item.event.id,
          controller.signal,
        )

        if (!controller.signal.aborted) {
          setEvent(result)
          setError('')
        }
      } catch {
        if (!controller.signal.aborted) {
          setError(
            'Reviewer information unavailable.',
          )
        }
      } finally {
        inProgress = false

        if (!controller.signal.aborted) {
          setLoading(false)
        }
      }
    }

    void load()

    const interval = window.setInterval(() => {
      if (
        document.visibilityState === 'visible'
      ) {
        void load()
      }
    }, 15000)

    return () => {
      controller.abort()
      window.clearInterval(interval)
    }
  }, [
    accessToken,
    item.event.id,
    item.expectedRevision,
    item.expectedRound,
  ])

  if (loading) {
    return (
      <p className="mt-3 text-xs text-ink-2">
        Loading reviewer decisions…
      </p>
    )
  }

  if (
    error ||
    !event ||
    event.revision !== item.expectedRevision ||
    event.approvalRound !== item.expectedRound
  ) {
    return (
      <p className="mt-3 text-xs text-ink-2">
        {error || 'Approval information has changed.'}
      </p>
    )
  }

  const others = event.currentApprovals.filter(
    approval =>
      approval.id !== item.approvalId,
  )

  return (
    <div className="mt-3 flex flex-wrap gap-2">
      {others.map(approval => {
        const approved =
          approval.status === 'APPROVED'

        const rejected =
          approval.status === 'REJECTED'

        const name =
          approval.reviewerDisplayName ||
          approval.supervisor?.fullName ||
          (
            approval.reviewerType === 'DEANSHIP'
              ? 'Deanship'
              : 'Supervisor'
          )

        return (
          <Chip
            key={approval.id}
            className={
              approved
                ? 'bg-mint text-[#16342a]'
                : rejected
                  ? 'bg-rose-soft text-[#8a1f47]'
                  : 'bg-ink/10 text-ink-2'
            }
          >
            {approved && <Check size={12} />}

            {name}{' '}

            {approved
              ? 'approved'
              : rejected
                ? 'rejected'
                : approval.status === 'SUPERSEDED'
                  ? 'superseded'
                  : 'not yet'}
          </Chip>
        )
      })}
    </div>
  )
}

function ApprovalCard({
  accessToken,
  item,
  disabled,
  busy,
  onApprove,
  onReject,
}: {
  accessToken: string
  item: PendingEventApproval
  disabled: boolean
  busy: boolean
  onApprove: () => void
  onReject: () => void
}) {
  const e = item.event

  const eligibility = [
    ...(e.eligibility === 'CLUB_MEMBERS'
      ? ['Participating club members only']
      : []),

    ...e.eligibleFaculties.map(
      faculty => faculty.name,
    ),

    ...e.eligibleMajors.map(
      major => major.name,
    ),
  ]

  const participatingClubs = [
    e.club,

    ...e.collaborators
      .filter(
        c =>
          c.status === 'ACCEPTED' &&
          c.acceptedRevision === e.revision,
      )
      .map(c => c.club),
  ]

  return (
    <Panel>
      {/* Original Figma proposal layout */}

      <div className="flex flex-wrap gap-5">
        {e.imageUrl ? (
          <img
            src={e.imageUrl}
            alt=""
            className="h-32 w-full rounded-2xl object-cover sm:w-48"
          />
        ) : (
          <div className="grid h-32 w-full shrink-0 place-items-center rounded-2xl bg-paper-2 sm:w-48">
            <CalendarDays
              size={28}
              className="text-ink-2"
            />
          </div>
        )}

        <div className="min-w-0 flex-1">
          <div className="flex flex-wrap gap-2">
            <Chip className="bg-paper-2">
              {categoryLabel(e.category)}
            </Chip>

            {participatingClubs.map(club => (
              <Chip
                key={club.id}
                className="bg-lilac/50"
              >
                {club.name}
              </Chip>
            ))}
          </div>

          <h2 className="mt-2 font-display text-3xl leading-tight">
            {e.title}
          </h2>

{e.description.trim() && (
  <details className="mt-1 text-sm text-ink-2">
    <summary className="w-fit cursor-pointer font-semibold text-rose hover:underline">
      Read description
    </summary>

    <p className="mt-2 whitespace-pre-wrap break-words leading-relaxed">
      {e.description}
    </p>
  </details>
)}

          <dl className="mt-3 grid gap-x-6 gap-y-1 text-sm sm:grid-cols-2">
            <div>
              <dt className="inline text-ink-2">
                When:{' '}
              </dt>

              <dd className="inline font-semibold">
                {formatEventDate(e)}, {formatEventTime(e)}
              </dd>
            </div>

            <div>
              <dt className="inline text-ink-2">
                Where:{' '}
              </dt>

              <dd className="inline font-semibold">
                {e.deliveryMode === 'ONLINE'
                  ? `Online${e.location ? ` · ${e.location}` : ''}`
                  : e.location || 'Location TBA'}
              </dd>
            </div>

            <div>
              <dt className="inline text-ink-2">
                Seats:{' '}
              </dt>

              <dd className="inline font-semibold">
                {!e.registrationOpen
                  ? 'Not applicable'
                  : e.capacity ?? 'Unlimited'}
              </dd>
            </div>

            <div>
              <dt className="inline text-ink-2">
                Fee:{' '}
              </dt>

              <dd className="inline font-semibold">
                {e.isFree ? (
                  'Free'
                ) : (
                  <>
                    Members: ₪{e.memberFee}

                    {e.eligibility !== 'CLUB_MEMBERS' && (
                      <>
                        {' · '}
                        Nonmembers: ₪{e.nonMemberFee}
                      </>
                    )}
                  </>
                )}
              </dd>
            </div>

            <div>
              <dt className="inline text-ink-2">
                Certificate:{' '}
              </dt>

              <dd className="inline font-semibold">
                {e.issuesCertificate ? 'Yes' : 'No'}
              </dd>
            </div>

            <div>
              <dt className="inline text-ink-2">
                Open to:{' '}
              </dt>

              <dd className="inline font-semibold">
                {eligibility.length
                  ? eligibility.join('; ')
                  : 'Every student'}
              </dd>
            </div>

            <div>
              <dt className="inline text-ink-2">
                Ends:{' '}
              </dt>

              <dd className="inline font-semibold">
                {formatDateTime(e.endsAt)}
              </dd>
            </div>

            <div>
              <dt className="inline text-ink-2">
                Registration closes:{' '}
              </dt>

              <dd className="inline font-semibold">
                {e.registrationOpen
                  ? formatDateTime(
                      e.registrationDeadlineAt,
                    )
                  : 'Registration not required'}
              </dd>
            </div>
          </dl>

          {/* Extended original Figma reviewer chips */}

          <ReviewerIndicators
            accessToken={accessToken}
            item={item}
          />

<p className="mt-2 font-mono text-[10px] text-ink-2/70">
  Round {item.expectedRound}
  {' · '}
  Revision {item.expectedRevision}
</p>
        </div>
      </div>

      {item.blockers.length > 0 && (
        <div className="mt-4 rounded-xl bg-rose-soft/50 p-3 text-sm">
          <p className="font-semibold">
            Decision currently unavailable
          </p>

          <ul className="mt-2 space-y-1 text-ink-2">
            {item.blockers.map(blocker => (
              <li key={blocker}>
                {blockerMessage(blocker, item)}
              </li>
            ))}
          </ul>
        </div>
      )}

      {/* Original Figma action row */}

      <div className="mt-5 flex flex-wrap gap-2 border-t border-ink/10 pt-4">
        <Btn
          disabled={
            disabled || !item.canApprove
          }
          onClick={onApprove}
        >
          <Check size={16} />

          {busy ? 'Processing…' : 'Approve'}
        </Btn>

        <Btn
          v="ghost"
          disabled={
            disabled || !item.canReject
          }
          onClick={onReject}
        >
          <X size={16} />
          Reject with note
        </Btn>
      </div>
    </Panel>
  )
}

export default function StaffApprovals({
  accessToken,
  approvals,
  selectedApprovalId,
}: Props) {
  const [tab, setTab] =
    useState<'pending' | 'decided'>('pending')

  const [rejecting, setRejecting] =
    useState<PendingEventApproval | null>(null)

  const [note, setNote] =
    useState('')

  const [busyId, setBusyId] =
    useState<string | null>(null)

  const [actionError, setActionError] =
    useState('')

  const [success, setSuccess] =
    useState('')

  const lock = useRef(false)

  const rejectionDialog =
    useRef<HTMLDialogElement>(null)

  const {
    pending,
    decisions,
    pendingCount,
    decisionCount,
    loading,
    refreshing,
    error,
    refresh,
  } = approvals

  const scrolledApproval = useRef<string | null>(null)

useEffect(() => {
  if (
    !selectedApprovalId ||
    loading ||
    error ||
    tab !== 'pending' ||
    scrolledApproval.current === selectedApprovalId
  ) {
    return
  }

  const target = document.getElementById(
    `approval-${selectedApprovalId}`,
  )

  if (target) {
    target.scrollIntoView({
      behavior: 'smooth',
      block: 'start',
    })

    scrolledApproval.current = selectedApprovalId
  }
}, [
  selectedApprovalId,
  loading,
  error,
  pending,
  tab,
])

  useEffect(() => {
    const dialog = rejectionDialog.current

    if (!dialog) return

    if (rejecting && !dialog.open) {
      dialog.showModal()
    }

    if (!rejecting && dialog.open) {
      dialog.close()
    }
  }, [rejecting])

  function closeRejection() {
    if (lock.current) return

    setRejecting(null)
    setNote('')
  }

  async function decide(
    item: PendingEventApproval,
    decision: 'approve' | 'reject',
  ) {
    if (
      lock.current ||
      loading ||
      refreshing ||
      error
    ) {
      return
    }

    const current = pending.find(
      candidate =>
        candidate.approvalId === item.approvalId &&
        candidate.expectedRevision ===
          item.expectedRevision &&
        candidate.expectedRound ===
          item.expectedRound,
    )

    if (!current) {
      setActionError(
        'The proposal has changed. Review the latest version before deciding.',
      )

      closeRejection()
      refresh()

      return
    }

    if (
      (decision === 'approve' && !current.canApprove) ||
      (decision === 'reject' && !current.canReject)
    ) {
      setActionError(
        'This decision is no longer available.',
      )

      closeRejection()
      refresh()

      return
    }

    if (
      decision === 'reject' &&
      (
        !note.trim() ||
        note.trim().length > 2000
      )
    ) {
      return
    }

    lock.current = true

    setBusyId(item.approvalId)
    setActionError('')
    setSuccess('')

    try {
      const version = {
        expectedRevision: item.expectedRevision,
        expectedRound: item.expectedRound,
      }

      if (decision === 'approve') {
        await approveEvent(
          accessToken,
          item.event.id,
          version,
        )
      } else {
        await rejectEvent(
          accessToken,
          item.event.id,
          {
            ...version,
            note: note.trim(),
          },
        )
      }

      setSuccess(
        decision === 'approve'
          ? 'Your approval has been recorded.'
          : 'The proposal was sent back to the organizing club.',
      )

      setRejecting(null)
      setNote('')
    } catch (cause) {
      setActionError(
        cause instanceof EventApiError &&
        cause.status === 409
          ? 'The proposal or approval round has changed. Review the latest version before deciding.'
          : cause instanceof Error
            ? cause.message
            : 'Unable to record your decision.',
      )

      setRejecting(null)
      setNote('')
    } finally {
      refresh()

      lock.current = false
      setBusyId(null)
    }
  }

  function tabBtn(
    key: typeof tab,
    label: string,
    count: number,
  ) {
    return (
      <button
        type="button"
        aria-pressed={tab === key}
        onClick={() => {
          setTab(key)
          setActionError('')
          setSuccess('')
        }}
        className={cx(
          'rounded-full px-4 py-2 text-sm font-semibold',

          tab === key
            ? 'bg-ink text-paper'
            : 'bg-paper-2 hover:bg-ink/10',
        )}
      >
        {label}
        {' · '}
        {loading || error ? '—' : count}
      </button>
    )
  }

  return (
    <>
      <PageHead
        eyebrow="Approvals"
        title="Events to decide"
        sub="An event is published only after all required supervisors and the Deanship approve it. Rejections need a note the club can act on."
      />

      {/* Original Figma tabs */}

      <div className="mb-6 flex gap-2">
        {tabBtn(
          'pending',
          'Waiting',
          pendingCount,
        )}

        {tabBtn(
          'decided',
          'My decisions',
          decisionCount,
        )}
      </div>

      {success && (
        <p
          role="status"
          className="mb-4 rounded-xl bg-mint/40 p-3 text-sm font-semibold text-[#16342a]"
        >
          {success}
        </p>
      )}

      {actionError && (
        <p
          role="alert"
          className="mb-4 rounded-xl bg-rose-soft/50 p-3 text-sm text-[#8a1f47]"
        >
          {actionError}
        </p>
      )}

      {loading ? (
        <p role="status" className="text-ink-2">
          Loading approvals…
        </p>
      ) : error ? (
        <Empty
          title="Unable to load approvals"
          body={error}
          action={
            <Btn
              disabled={refreshing}
              onClick={refresh}
            >
              Retry
            </Btn>
          }
        />
      ) : tab === 'pending' ? (
        pending.length === 0 ? (
          <Empty
            title="Nothing waiting"
            body="New requests requiring your decision appear here."
          />
        ) : (
          <div className="space-y-5">
{pending.map(item => (
  <div
    key={`${item.approvalId}:${item.expectedRound}:${item.expectedRevision}`}
    id={`approval-${item.approvalId}`}
    className="scroll-mt-6"
  >
    <ApprovalCard
      accessToken={accessToken}
      item={item}
      disabled={
        refreshing ||
        busyId !== null
      }
      busy={
        busyId === item.approvalId
      }
      onApprove={() => {
        void decide(item, 'approve')
      }}
      onReject={() => {
        setRejecting(item)
        setNote('')
        setActionError('')
        setSuccess('')
      }}
    />
  </div>
))}
          </div>
        )
      ) : decisions.length === 0 ? (
        <Empty
          title="No decisions yet"
          body="Your approvals and rejections are listed here."
        />
      ) : (
        /* Original Figma historical decision rows */

        <ul className="space-y-3">
          {decisions.map(decision => {
            const approved =
              decision.status === 'APPROVED'

            const snapshotTitle =
              decision.proposalSnapshot?.title

            const title =
              typeof snapshotTitle === 'string'
                ? snapshotTitle
                : 'Event proposal'

            const published =
              approved &&
              decision.isCurrent &&
              decision.event.status === 'PUBLISHED'

            return (
              <li
                key={decision.id}
                className="flex flex-wrap items-center gap-3 rounded-2xl border border-ink/10 bg-card p-4"
              >
                <Chip
                  className={
                    approved
                      ? 'bg-mint text-[#16342a]'
                      : 'bg-rose-soft text-[#8a1f47]'
                  }
                >
                  {approved
                    ? 'Approved'
                    : 'Rejected'}
                </Chip>

                <div className="min-w-0 flex-1">
                  <p className="font-semibold">
                    {title}
                  </p>

                  {decision.note && (
                    <p className="whitespace-pre-wrap text-sm text-ink-2">
                      "{decision.note}"
                    </p>
                  )}

                  <p className="mt-1 text-xs text-ink-2">
                    Round {decision.round}
                    {' · '}
                    Revision {decision.revision}

                    {decision.supersededAt &&
                      ' · Superseded'}

                    {!decision.supersededAt &&
                      !decision.isCurrent &&
                      ' · Previous round'}
                  </p>
                </div>

                <span className="text-xs text-ink-2">
                  {published
                    ? 'Now published'
                    : formatDateTime(
                        decision.decidedAt,
                      )}
                </span>
              </li>
            )
          })}
        </ul>
      )}

      {/* Original Figma rejection modal content */}

      <dialog
        ref={rejectionDialog}
        aria-labelledby="reject-event-heading"
        className="m-auto w-[calc(100%-2rem)] max-w-lg rounded-3xl border border-ink/10 bg-card p-6 text-ink shadow-xl backdrop:bg-ink/50"
        onCancel={event => {
          event.preventDefault()
          closeRejection()
        }}
      >
        <div className="relative">
          <button
            type="button"
            aria-label="Close rejection dialog"
            disabled={busyId !== null}
            onClick={closeRejection}
            className="absolute right-0 top-0 grid size-9 place-items-center rounded-full hover:bg-ink/10"
          >
            <X size={20} />
          </button>

          <h2
            id="reject-event-heading"
            className="pr-8 font-display text-4xl leading-tight"
          >
            Reject {rejecting?.event.title}
          </h2>

          <p className="mt-2 text-ink-2">
            The club sees your note and can edit and resubmit.
          </p>

          <textarea
            aria-label="Rejection reason"
            className={inputCls + ' mt-4 min-h-24'}
            placeholder="What should the club change?"
            value={note}
            maxLength={2000}
            disabled={busyId !== null}
            onChange={event =>
              setNote(event.target.value)
            }
          />

          <Btn
            className="mt-4"
            disabled={
              !rejecting ||
              !note.trim() ||
              busyId !== null ||
              refreshing ||
              !!error
            }
            onClick={() => {
              if (rejecting) {
                void decide(rejecting, 'reject')
              }
            }}
          >
            {busyId
              ? 'Sending…'
              : 'Send back to club'}
          </Btn>
        </div>
      </dialog>
    </>
  )
}