import { useEventRevisionDecision } from '../hooks/useEventRevisionDecision'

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
  const {
    data, revision, snapshot, loading, error, refresh,
    note, setNote, busy, actionError, success,
    canCollaborate, canReview, clubName, decide,
  } = useEventRevisionDecision({
    accessToken, eventId, revisionId, accountId, clubId, staffDetail, onChanged,
  })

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
