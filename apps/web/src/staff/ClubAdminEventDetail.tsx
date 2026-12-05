import {
  useEffect,
  useState,
} from 'react'

import {
  Award,
  Bell,
  Check,
  Download,
  Link2,
  Pencil,
  QrCode,
  Search,
  XCircle,
} from 'lucide-react'

import {
  getManagedEvent,
  updateEventMeetingLink,
} from '../api/events'

import type {
  ManagementEvent,
} from '../api/events.types'

import {
  formatEventDate,
  formatEventTime,
  formatEventDeadline,
  formatShortEventDeadline,
  isPastEvent,
} from '../utils/eventDates'

import {
  Bar,
  Btn,
  Chip,
  Empty,
  PageHead,
  Panel,
  Stat,
  StatusChip,
  cx,
  inputCls,
} from './EventAdminUI'

import ExpensesPanel from './EventExpensesPanel'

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

export default function ClubAdminEventDetail({
  accessToken,
  eventId,
  onBack,
  onEdit,
}: Props) {
  const [event, setEvent] =
    useState<ManagementEvent | null>(null)

  const [loading, setLoading] =
    useState(true)

  const [error, setError] =
    useState('')

  const [retry, setRetry] =
    useState(0)

  const [q, setQ] =
    useState('')

  const [filter, setFilter] =
    useState<'all' | 'confirmed' | 'pending'>('all')

  const [link, setLink] =
    useState('')

  const [linkErr, setLinkErr] =
    useState<string | null>(null)

  const [linkBusy, setLinkBusy] =
    useState(false)

  useEffect(() => {
    const controller = new AbortController()

    let inProgress = false

    setEvent(null)
    setLoading(true)
    setError('')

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
          setError('')
        }
      } catch (cause) {
        if (!controller.signal.aborted) {
          setError(
            cause instanceof Error
              ? cause.message
              : 'Unable to load event.',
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
  }, [accessToken, eventId, retry])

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
  const s = unavailableStats
  const started = isPastEvent(e)
  const live = st === 'PUBLISHED'

  const unlimited =
    e.registrationOpen && e.capacity === null

  const left =
    s.taken !== null && e.capacity !== null
      ? Math.max(0, e.capacity - s.taken)
      : null

  const currentLink = e.meetingLink ?? ''

  const rules = [
    ...(e.eligibility === 'CLUB_MEMBERS'
      ? ['Club members only']
      : []),

    ...e.eligibleFaculties.map(item => item.name),

    ...e.eligibleMajors.map(item => item.name),
  ]

  const others = e.collaborators.filter(
    item =>
      item.status === 'ACCEPTED' &&
      item.acceptedRevision === e.revision,
  )

  async function saveLink(
    meetingLink: string | null,
  ) {
    if (
      !e.permissions.canUpdateMeetingLink ||
      linkBusy
    ) {
      return
    }

    setLinkBusy(true)
    setLinkErr(null)

    try {
      const updated = await updateEventMeetingLink(
        accessToken,
        e.id,
        {
          expectedRevision: e.revision,
          expectedUpdatedAt: e.updatedAt,
          meetingLink,
        },
      )

      setEvent(updated)
      setLink('')
    } catch (cause) {
      setLinkErr(
        cause instanceof Error
          ? cause.message
          : 'Unable to update meeting link.',
      )
    } finally {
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
              e.managementRole === 'ORGANIZER' && (
                <Btn
                  size="sm"
                  v="ghost"
                  disabled
                  title="Event cancellation is planned for Sprint 9"
                >
                  <XCircle size={14} />

                  Cancel event
                </Btn>
              )}
          </div>
        }
      />

      {st === 'PENDING_APPROVAL' && (
        <Panel className="mb-6 border-dashed bg-butter/30">
          <p className="font-semibold">
            Waiting for approval
          </p>

          <p className="mt-1 text-sm text-ink-2">
            Your event goes live once all required
            supervisors and the Deanship approve it.
            Until then students cannot see it.
            You will be told here if it is sent back.
          </p>

          <div className="mt-4 flex flex-wrap gap-2">
            {e.currentApprovals.map(approval => (
              <Chip
                key={approval.id}
                className={
                  approval.status === 'APPROVED'
                    ? 'bg-mint text-[#16342a]'
                    : 'bg-card text-ink-2'
                }
              >
                {approval.status === 'APPROVED' && (
                  <Check size={12} />
                )}

                {approval.reviewerDisplayName ||
                  approval.supervisor?.fullName ||
                  approval.reviewerType}
              </Chip>
            ))}
          </div>
        </Panel>
      )}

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
        <Panel className="mb-6 bg-ink/5">
          <p className="font-semibold">
            Cancelled
          </p>
        </Panel>
      )}

      {/* Original Figma statistics layout. */}

      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <Stat
          label="Registered"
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
            !e.registrationOpen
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
            e.isFree
              ? 'Free'
              : s.revenue === null
                ? '—'
                : `${s.revenue} ILS`
          }
          hint={
            e.isFree
              ? 'No fee'
              : 'Payment statistics unavailable'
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
            e.isFree
              ? 'Nothing to collect'
              : s.pendingAmount === null
                ? 'Payment statistics unavailable'
                : `${s.pendingAmount} ILS not yet collected`
          }
          tone="bg-butter/60"
        />

        <Stat
          label={started ? 'Attended' : 'Deadline'}
          value={
            started
              ? s.marked ?? '—'
              : formatShortEventDeadline(
                  e.registrationDeadlineAt,
                )
          }
          hint={
            started
              ? `of ${s.shownConfirmed ?? '—'} listed`
              : 'Registration closes'
          }
        />
      </div>

      <div className="mt-4">
        <Bar
          value={s.taken}
          max={e.capacity}
        />
      </div>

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
                      setLink(ev.target.value)
                      setLinkErr(null)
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

                {linkErr && (
                  <p
                    role="alert"
                    className="mt-2 text-sm font-medium text-[#8a1f47]"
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

      {/* TODO(Sprint 10): Original QR check-in UI. */}

      {live &&
        e.issuesCertificate &&
        e.deliveryMode === 'IN_PERSON' && (
          <Panel
            className="mt-6"
            title="QR check-in"
          >
            <p className="text-sm text-ink-2">
              Each invite works once. Scan it with a
              handheld scanner or type the code printed
              under the student's QR.
            </p>

            <div className="mt-4 flex flex-wrap gap-2">
              <input
                className={
                  inputCls +
                  ' min-w-48 flex-1 font-mono uppercase'
                }
                placeholder="CH-XXXXXX"
                aria-label="Invite code"
                disabled
              />

              <Btn disabled>
                <QrCode size={16} />

                Check in
              </Btn>
            </div>
          </Panel>
        )}

      {/* Sprint 8 collaboration extension.
          Completely absent for single-club events. */}

      {others.length > 0 && (
        <Panel
          className="mt-6"
          title="Collaborating clubs"
        >
          <div className="flex flex-wrap gap-2">
            {others.map(item => (
              <Chip
                key={item.id}
                className="bg-lilac text-plum"
              >
                {item.club.name}
              </Chip>
            ))}
          </div>
        </Panel>
      )}

      {/* TODO(Sprint 9): Connect actual roster,
          membership pricing, payments and CSV export. */}

      <Panel
        className="mt-6"
        title="Registrations"
        action={
          <Btn
            size="sm"
            v="ghost"
            disabled
          >
            <Download size={14} />

            Export CSV
          </Btn>
        }
      >
        <div className="mb-4 flex flex-wrap items-center gap-3">
          <div className="relative min-w-48 flex-1">
            <Search
              size={16}
              className="absolute left-3.5 top-1/2 -translate-y-1/2 text-ink-2"
            />

            <input
              className={inputCls + ' pl-10'}
              placeholder="Search name, email or major"
              value={q}
              aria-label="Search registrations"
              onChange={ev =>
                setQ(ev.target.value)
              }
              disabled
            />
          </div>

          {(
            [
              'all',
              'confirmed',
              'pending',
            ] as const
          ).map(key => (
            <button
              key={key}
              type="button"
              onClick={() => setFilter(key)}
              disabled
              className={cx(
                'rounded-full px-4 py-2 text-sm font-semibold transition',

                filter === key
                  ? 'bg-ink text-paper'
                  : 'border border-ink/20 hover:bg-ink/10',
              )}
            >
              {key === 'all'
                ? 'All'
                : key === 'confirmed'
                  ? 'Confirmed'
                  : 'Pending'}
            </button>
          ))}
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-left text-sm">
            <thead className="border-b border-ink/10 text-xs uppercase tracking-wider text-ink-2">
              <tr>
                <th className="py-3 pr-4">
                  Student
                </th>

                <th className="py-3 pr-4">
                  Payment
                </th>

                <th className="py-3 pr-4">
                  Membership
                </th>

                <th className="py-3 pr-4">
                  Status
                </th>

                {e.issuesCertificate && (
                  <th className="py-3">
                    Attended
                  </th>
                )}
              </tr>
            </thead>

            <tbody>
              <tr>
                <td
                  colSpan={e.issuesCertificate ? 5 : 4}
                  className="py-8 text-center text-sm text-ink-2"
                >
                  Registration records are not connected yet.
                </td>
              </tr>
            </tbody>
          </table>
        </div>

        {/* TODO(Sprint 10): Real certificate issuance. */}

        {e.issuesCertificate && started && (
          <div className="mt-5 flex flex-wrap items-center justify-between gap-3 border-t border-ink/10 pt-4">
            <p className="text-sm text-ink-2">
              Issue certificates to confirmed attendees.
            </p>

            <Btn disabled>
              <Award size={16} />

              Issue certificates
            </Btn>
          </div>
        )}
      </Panel>

      <ExpensesPanel event={e} />
    </>
  )
}