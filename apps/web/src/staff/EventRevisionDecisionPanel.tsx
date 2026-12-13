import {
  useCallback,
  useRef,
  useState,
} from 'react'

import {
  getEventRevision,
  getPendingEventRevisionDecisions,
  decideEventRevisionCollaboration,
  approveEventRevision,
  rejectEventRevision,
} from '../api/events'

import { useEventAdminResource } from '../hooks/useEventAdminResource'
import { useEventClubDirectory } from '../hooks/useEventClubDirectory'

import {
  Btn,
  Chip,
  Field,
  Panel,
} from './EventAdminUI'

import { inputCls } from '../utils/uiStyles'

type Props = {
  accessToken: string
  eventId: string
  revisionId: string
  accountId?: string
  clubId?: string
  staffDetail?: boolean
  onChanged: () => void
  onClose: () => void
}

type Decision =
  | 'ACCEPT'
  | 'DECLINE'
  | 'APPROVE'
  | 'REJECT'

function formatDate(value: string | null) {
  if (!value) return 'Not specified'

  const date = new Date(value)

  if (Number.isNaN(date.getTime())) {
    return 'Not specified'
  }

  return new Intl.DateTimeFormat(
    'en-GB',
    {
      dateStyle: 'medium',
      timeStyle: 'short',
      timeZone: 'Asia/Hebron',
    },
  ).format(date)
}

// Staff club details have no account ID prop. Check the server's current
// assignments instead of inferring authority from a supervisor role.
async function assignedToStaff(
  accessToken: string,
  eventId: string,
  revisionId: string,
  round: number,
  signal?: AbortSignal,
) {
  let pages = 1
  for (let page = 1; page <= pages; page++) {
    signal?.throwIfAborted()
    const batch = await getPendingEventRevisionDecisions(
      accessToken, { page, limit: 100 }, signal,
    )
    if (batch.items.some(item =>
      item.kind === 'APPROVAL' && item.eventId === eventId &&
      item.revisionId === revisionId && item.round === round
    )) return true
    if (page === 1) pages = Math.ceil(batch.total / 100)
  }
  return false
}

export default function EventRevisionDecisionPanel({
  accessToken,
  eventId,
  revisionId,
  accountId,
  clubId,
  staffDetail = false,
  onChanged,
  onClose,
}: Props) {
  const [note, setNote] = useState('')
  const [busy, setBusy] = useState(false)
  const [actionError, setActionError] = useState('')
  const [success, setSuccess] = useState('')

  const lock = useRef(false)

  const { clubs } = useEventClubDirectory()

  const load = useCallback(
    async (signal: AbortSignal) => {
      const result = await getEventRevision(
        accessToken,
        eventId,
        revisionId,
        signal,
      )

      if (
        result.event.id !== eventId ||
        result.revision.id !== revisionId
      ) {
        throw new Error(
          'Revision information does not match this request.',
        )
      }

      if (staffDetail && (
        result.revision.state === 'DRAFT' ||
        (result.access !== 'SUPERVISOR' && result.access !== 'DEANSHIP')
      )) throw new Error('This revision is unavailable for staff review.')

      const assigned = staffDetail &&
        result.revision.state === 'PENDING_APPROVAL' &&
        await assignedToStaff(accessToken, eventId, revisionId, result.revision.round, signal)
      return { ...result, assigned }
    },
    [accessToken, eventId, revisionId, staffDetail],
  )

  const {
    data,
    loading,
    error,
    refresh,
  } = useEventAdminResource(
    JSON.stringify([
      accessToken,
      eventId,
      revisionId,
      staffDetail,
    ]),
    load,
  )

  const revision = data?.revision

  const snapshot = revision?.snapshot

  const current =
    !!data &&
    data.event.status === 'PUBLISHED' &&
    !!data.event.registrationFrozenAt &&
    revision?.baseRevision === data.event.revision

  const canCollaborate =
    current &&
    data?.access === 'COLLABORATOR_ADMIN' &&
    revision?.state === 'AWAITING_COLLABORATORS' &&
    !!clubId &&
    revision.collaborators.some(
      item =>
        item.clubId === clubId &&
        item.status === 'PENDING',
    )

  const canReview =
    current &&
    (!staffDetail || data?.assigned) &&
    revision?.state === 'PENDING_APPROVAL' &&
    revision.approvals.some(
      item =>
        item.status === 'PENDING' &&
        item.supersededAt === null &&
        (
          (
            data?.access === 'DEANSHIP' &&
            item.reviewerType === 'DEANSHIP'
          ) ||
          (
            data?.access === 'SUPERVISOR' &&
            item.reviewerType === 'SUPERVISOR' &&
            (staffDetail
              ? data.assigned
              : !!accountId && item.reviewerAccountId === accountId)
          )
        ),
    )

  function clubName(id: string) {
    return clubs.find(
      club => club.id === id,
    )?.name ?? `Club (${id})`
  }

  async function decide(decision: Decision) {
    const collaboration =
      decision === 'ACCEPT' ||
      decision === 'DECLINE'

    if (
      lock.current ||
      loading ||
      error ||
      !revision ||
      (
        collaboration
          ? !canCollaborate
          : !canReview
      )
    ) {
      return
    }

    const normalized = note.trim()

    if (
      normalized.length > 1000 ||
      (
        decision === 'REJECT' &&
        !normalized
      )
    ) {
      setActionError(
        decision === 'REJECT'
          ? 'A rejection reason is required.'
          : 'Notes cannot exceed 1000 characters.',
      )

      return
    }

    const confirmed = window.confirm(
      decision === 'DECLINE' ||
      decision === 'REJECT'
        ? 'Reject these proposed changes? The existing approved event will remain in effect.'
        : 'Confirm your decision on this material revision?',
    )

    if (!confirmed) return

    lock.current = true
    setBusy(true)
    setActionError('')
    setSuccess('')

    try {
      const latest = await getEventRevision(
        accessToken,
        eventId,
        revisionId,
      )

      if (
        latest.revision.id !== revisionId ||
        latest.event.id !== eventId ||
        latest.revision.state !== revision.state ||
        latest.revision.updatedAt !== revision.updatedAt ||
        latest.event.status !== 'PUBLISHED' ||
        !latest.event.registrationFrozenAt ||
        latest.event.revision !== revision.baseRevision ||
        latest.access !== data?.access
      ) {
        throw new Error(
          'This proposal has changed. Review the latest details before deciding.',
        )
      }

      if (staffDetail && !await assignedToStaff(
        accessToken, eventId, revisionId, latest.revision.round,
      )) {
        throw new Error('This decision is no longer assigned to you.')
      }

      if (collaboration && clubId) {
        if (
          !latest.revision.collaborators.some(
            item =>
              item.clubId === clubId &&
              item.status === 'PENDING',
          )
        ) {
          throw new Error(
            'This collaboration invitation has already been resolved.',
          )
        }

        await decideEventRevisionCollaboration(
          accessToken,
          eventId,
          revisionId,
          clubId,
          decision,
          normalized || undefined,
        )
      } else if (decision === 'APPROVE') {
        await approveEventRevision(
          accessToken,
          eventId,
          revisionId,
          normalized || undefined,
        )
      } else if (decision === 'REJECT') {
        await rejectEventRevision(
          accessToken,
          eventId,
          revisionId,
          normalized,
        )
      } else {
        throw new Error(
          'No authorized collaborating club selected.',
        )
      }

      setSuccess(
        'Your decision has been recorded successfully.',
      )

      setNote('')
      onChanged()
    } catch (cause) {
      setActionError(
        cause instanceof Error
          ? cause.message
          : 'Unable to record the decision.',
      )
    } finally {
      lock.current = false
      setBusy(false)
      refresh()
    }
  }

  return (
    <Panel
      title="Material revision review"
      className="mt-5"
      action={
        <Btn
          v="ghost"
          size="sm"
          disabled={busy}
          onClick={onClose}
        >
          Close
        </Btn>
      }
    >
      {loading && (
        <p role="status" className="text-sm">
          Loading revision…
        </p>
      )}

      {(error || actionError) && (
        <p
          role="alert"
          className="mb-4 rounded-xl bg-rose-soft p-3 text-sm"
        >
          {actionError || error}
        </p>
      )}

      {success && (
        <p
          role="status"
          className="mb-4 rounded-xl bg-mint/40 p-3 text-sm"
        >
          {success}
        </p>
      )}

      {data && revision && snapshot && (
        <>
          <h3 className="font-display text-3xl">
            {data.event.title}
          </h3>

          <div className="mt-3 flex flex-wrap gap-2">
            <Chip className="bg-paper-2">
              Current event revision {data.event.revision}
            </Chip>

            <Chip className="bg-butter">
              Proposed revision {revision.proposedRevision}
            </Chip>

            <Chip className="bg-lilac/40">
              {revision.state.replaceAll('_', ' ')}
            </Chip>
          </div>

          <p className="mt-4 text-sm text-ink-2">
            {revision.state === 'SUPERSEDED'
              ? 'This is a historical proposal that was superseded or withdrawn. It is displayed for reference only and cannot be approved.'
              : revision.state === 'REJECTED'
                ? 'This proposal was rejected. Its proposed changes were not applied.'
                : revision.state === 'APPLIED'
                  ? 'This revision was approved and applied. The proposal is displayed for historical reference.'
                  : canCollaborate || canReview
                    ? 'Review the proposed configuration before recording your decision. Changes become effective only after all required approvals are completed.'
                    : 'This proposal is available for review. No decision is currently available for your assignment.'}
          </p>

          <dl className="mt-4 grid gap-4 rounded-2xl bg-paper p-4 text-sm sm:grid-cols-2">
            {[
              ['Proposed start', formatDate(snapshot.startsAt)],
              ['Proposed end', formatDate(snapshot.endsAt)],
              ['Delivery mode', snapshot.deliveryMode ?? '—'],
              ['Location / platform', snapshot.location ?? '—'],
              [
                'Registration deadline',
                formatDate(snapshot.registrationDeadlineAt),
              ],
              [
                'Capacity',
                !snapshot.registrationOpen
                  ? 'Not applicable'
                  : snapshot.capacity ?? 'Unlimited',
              ],
              [
                'Certificates',
                snapshot.issuesCertificate ? 'Yes' : 'No',
              ],
              [
                'Member fee',
                `${snapshot.memberFee} ${snapshot.currency}`,
              ],
              [
                'Nonmember fee',
                `${snapshot.nonMemberFee} ${snapshot.currency}`,
              ],
            ].map(([label, value]) => (
              <div key={label}>
                <dt className="text-ink-2">
                  {label}
                </dt>

                <dd className="mt-1 font-semibold">
                  {value}
                </dd>
              </div>
            ))}
          </dl>

          <h4 className="mb-3 mt-5 font-semibold">
            Collaboration consent
          </h4>

          {revision.collaborators.length === 0 && (
            <p className="text-sm text-ink-2">
              No collaborating clubs.
            </p>
          )}

          {revision.collaborators.map(item => (
            <div
              key={item.id}
              className="mb-2 flex flex-wrap items-center justify-between gap-2 rounded-xl border border-ink/10 p-3"
            >
              <span className="text-sm font-semibold">
                {clubName(item.clubId)}
              </span>

              <Chip className="bg-paper-2">
                {item.status}
              </Chip>
            </div>
          ))}

          <h4 className="mb-3 mt-5 font-semibold">
            Required approvals
          </h4>

          {revision.approvals.length === 0 && (
            <p className="text-sm text-ink-2">
              Staff approval has not started.
            </p>
          )}

          {revision.approvals.map(item => (
            <div
              key={item.id}
              className="mb-2 rounded-xl border border-ink/10 p-3"
            >
              <div className="flex flex-wrap justify-between gap-2">
                <span className="font-semibold text-sm">
                  {item.reviewerType}
                </span>

                <Chip className="bg-paper-2">
                  {item.status}
                </Chip>
              </div>

              <p className="mt-2 text-xs text-ink-2">
                {item.coveredClubIds.map(clubName).join(' · ')}
              </p>
            </div>
          ))}

          {(canCollaborate || canReview) &&
            !loading &&
            !error && (
              <div className="mt-5 space-y-3">
                <Field
                  label="Decision note"
                  hint="Required when rejecting. Maximum 1000 characters."
                >
                  <textarea
                    className={`${inputCls} min-h-24 resize-y`}
                    maxLength={1000}
                    disabled={busy}
                    value={note}
                    onChange={ev =>
                      setNote(ev.target.value)
                    }
                  />
                </Field>

                <div className="flex flex-wrap gap-2">
                  <Btn
                    disabled={busy}
                    onClick={() =>
                      void decide(
                        canCollaborate
                          ? 'ACCEPT'
                          : 'APPROVE',
                      )
                    }
                  >
                    {canCollaborate
                      ? 'Accept collaboration'
                      : 'Approve revision'}
                  </Btn>

                  <Btn
                    v="rose"
                    disabled={
                      busy ||
                      (canReview && !note.trim())
                    }
                    onClick={() =>
                      void decide(
                        canCollaborate
                          ? 'DECLINE'
                          : 'REJECT',
                      )
                    }
                  >
                    {canCollaborate
                      ? 'Decline collaboration'
                      : 'Reject revision'}
                  </Btn>
                </div>
              </div>
            )}

          {!canCollaborate && !canReview && (
            <p className="mt-4 rounded-xl bg-paper-2 p-3 text-sm">
              No pending decision is available for
              your current assignment.
            </p>
          )}
        </>
      )}

      <Btn
        v="ghost"
        size="sm"
        className="mt-4"
        disabled={busy || loading}
        onClick={refresh}
      >
        Refresh proposal
      </Btn>
    </Panel>
  )
}
