import { useEffect, useState } from 'react'

import {
  Check,
  Clock,
  History,
  XCircle,
} from 'lucide-react'

import {
  getEventApprovalHistory,
} from '../api/events'

import type {
  EventApproval,
  EventApprovalHistory,
  ManagementEvent,
} from '../api/events.types'

import {
  Btn,
  Chip,
  Panel,
} from './EventAdminUI'

import { useRequestState } from '../hooks/useRequestState'

type Props = {
  accessToken: string
  event: ManagementEvent
  historyOnly?: boolean
  /** The page shows the history somewhere else. */
  hideHistory?: boolean
}

const approvalStyles = {
  PENDING: 'bg-butter text-ink',
  APPROVED: 'bg-mint text-[#16342a]',
  REJECTED: 'bg-rose-soft text-[#6e1630]',
  SUPERSEDED: 'bg-ink/10 text-ink-2',
}

const approvalLabels = {
  PENDING: 'Pending',
  APPROVED: 'Approved',
  REJECTED: 'Rejected',
  SUPERSEDED: 'Superseded',
}

function reviewerName(approval: EventApproval) {
  return (
    approval.reviewerDisplayName ||
    approval.supervisor?.fullName ||
    (
      approval.reviewerType === 'DEANSHIP'
        ? 'Deanship of Student Affairs'
        : 'Supervisor'
    )
  )
}

function formatDecisionDate(value: string) {
  return new Intl.DateTimeFormat('en-GB', {
    timeZone: 'Asia/Hebron',
    dateStyle: 'medium',
    timeStyle: 'short',
  }).format(new Date(value))
}

function ApprovalChip({
  approval,
}: {
  approval: EventApproval
}) {
  return (
    <Chip className={approvalStyles[approval.status]}>
      {approval.status === 'APPROVED' && (
        <Check size={12} />
      )}

      {approval.status === 'PENDING' && (
        <Clock size={12} />
      )}

      {approval.status === 'REJECTED' && (
        <XCircle size={12} />
      )}

      {approvalLabels[approval.status]}
    </Chip>
  )
}

export default function EventApprovalTracking({
  accessToken,
  event,
  historyOnly = false,
  hideHistory = false,
}: Props) {
  const [showHistory, setShowHistory] =
    useState(false)

  const [retry, setRetry] =
    useState(0)

  const canViewHistory = !hideHistory && (
    event.managementRole === 'ORGANIZER' ||
    event.managementRole === 'COLLABORATOR' ||
    event.managementRole === 'SUPERVISOR' ||
    event.managementRole === 'DEANSHIP'
  )

    const requestKey = JSON.stringify([
  accessToken,
  event.id,
  event.managementRole,
  event.revision,
  event.approvalRound,
  event.updatedAt,
  showHistory,
  canViewHistory,
  retry,
])

const {
  data: history,
  loading,
  error,
  succeed,
  fail,
} = useRequestState<EventApprovalHistory>(
  requestKey,
)

 useEffect(() => {
  if (!showHistory || !canViewHistory) {
    return
  }

  const controller = new AbortController()

  async function load() {
    try {
      const result = await getEventApprovalHistory(
        accessToken,
        event.id,
        controller.signal,
      )

      if (!controller.signal.aborted) {
        succeed(result)
      }
    } catch (cause) {
      if (!controller.signal.aborted) {
        fail(
          cause instanceof Error
            ? cause.message
            : 'Unable to load approval history.',
        )
      }
    }
  }

  void load()

  return () => controller.abort()
}, [
  accessToken,
  event.id,
  showHistory,
  canViewHistory,
  succeed,
  fail,
])

  const waiting =
    !historyOnly && event.status === 'PENDING_APPROVAL'

  const rejected =
    event.status === 'REJECTED'

  const awaitingCollaborators =
    event.status === 'AWAITING_COLLABORATORS'

  const approvals = event.currentApprovals

  const approved = approvals.filter(
    item => item.status === 'APPROVED',
  ).length

  const total = approvals.length

  const hasApprovalHistory =
    event.approvalRound > 0

  const clubNames = new Map([
    [event.clubId, event.club.name],

    ...event.collaborators.map(
      item => [
        item.clubId,
        item.club.name,
      ] as [string, string],
    ),
  ])

  const rounds = history
    ? Array.from(
        new Set(
          history.approvals.map(item => item.round),
        ),
      ).sort((a, b) => b - a)
    : []

  const progress =
    total > 0
      ? Math.round((approved / total) * 100)
      : 0

  if (
    !waiting &&
    !rejected &&
    !awaitingCollaborators &&
    !(canViewHistory && hasApprovalHistory)
  ) {
    return null
  }

  return (
    <>
      {waiting && (
        <Panel className="mb-6 border-dashed bg-butter/30">
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div className="min-w-0 flex-1">
              <p className="font-semibold">
                Waiting for approval
              </p>

              <p className="mt-1 text-sm text-ink-2">
                Your event goes live once all required
                supervisors and the Deanship approve it.
                Until then students cannot see it.
                You will be told here if it is sent back.
              </p>
            </div>

            {canViewHistory && hasApprovalHistory && (
              <Btn
                size="sm"
                v="ghost"
                aria-expanded={showHistory}
                onClick={() =>
                  setShowHistory(value => !value)
                }
              >
                <History size={14} />

                {showHistory
                  ? 'Hide history'
                  : 'Approval history'}
              </Btn>
            )}
          </div>

          {total > 0 && (
            <div className="mt-4">
              <div className="mb-2 flex items-center justify-between gap-3 text-sm">
                <span className="font-semibold">
                  {approved} of {total} approved
                </span>

                <span className="text-ink-2">
                  Round {event.approvalRound}
                </span>
              </div>

              <div
                role="progressbar"
                aria-label="Event approval progress"
                aria-valuemin={0}
                aria-valuemax={total}
                aria-valuenow={approved}
                className="h-2.5 overflow-hidden rounded-full bg-ink/10"
              >
                <div
                  className="h-full rounded-full bg-plum transition-all"
                  style={{ width: `${progress}%` }}
                />
              </div>
            </div>
          )}

          <div className="mt-4 flex flex-wrap gap-3">
            {approvals.map(approval => (
              <div
                key={approval.id}
                className="rounded-2xl border border-ink/10 bg-card p-3"
              >
                <div className="flex flex-wrap items-center gap-2">
                  <span className="text-sm font-semibold">
                    {event.managementRole === 'COLLABORATOR'
                      ? approval.reviewerType === 'DEANSHIP' ? 'Deanship' : 'Supervisor'
                      : reviewerName(approval)}
                  </span>

                  <ApprovalChip approval={approval} />
                </div>

                {approval.reviewerType === 'SUPERVISOR' && (
                  <p className="mt-1 text-xs text-ink-2">
                    {approval.coveredClubIds
                      .map(id => clubNames.get(id))
                      .filter(Boolean)
                      .join(' · ')}
                  </p>
                )}

                {approval.decidedAt && (
                  <p className="mt-1 text-xs text-ink-2">
                    {formatDecisionDate(
                      approval.decidedAt,
                    )}
                  </p>
                )}

                {event.managementRole !== 'COLLABORATOR' && approval.note && (
                  <p className="mt-2 text-sm">
                    {approval.note}
                  </p>
                )}
              </div>
            ))}
          </div>

          {total === 0 && (
            <p className="mt-3 text-sm text-ink-2">
              Reviewer information is unavailable.
            </p>
          )}
        </Panel>
      )}

      {!waiting &&
        canViewHistory &&
        hasApprovalHistory && (
          <div className={historyOnly ? 'flex' : 'mb-4 flex justify-end'}>
            <Btn
              size="sm"
              v="ghost"
              aria-expanded={showHistory}
              onClick={() =>
                setShowHistory(value => !value)
              }
            >
              <History size={14} />

              {showHistory
                ? 'Hide history'
                : 'Approval history'}
            </Btn>
          </div>
        )}

      {showHistory && canViewHistory && (
        <Panel
          className="mb-6"
          title="Approval history"
        >
          {loading && (
            <p role="status" className="text-sm text-ink-2">
              Loading approval history…
            </p>
          )}

          {error && (
            <>
              <p
                role="alert"
                className="text-sm text-[#6e1630]"
              >
                {error}
              </p>

              <Btn
                className="mt-3"
                size="sm"
                v="ghost"
                onClick={() => setRetry(n => n + 1)}
              >
                Retry
              </Btn>
            </>
          )}

          {!loading && !error && history && (
            <div className="space-y-4">
              {rounds.length === 0 && (
                <p className="text-sm text-ink-2">
                  No approval rounds recorded.
                </p>
              )}

              {rounds.map(round => {
                const entries = history.approvals.filter(
                  item => item.round === round,
                )

                const isCurrent = entries.some(
                  item => item.isCurrent,
                )

                return (
                  <section
                    key={round}
                    className="rounded-2xl border border-ink/10 bg-paper p-4"
                  >
                    <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
                      <p className="font-semibold">
                        Round {round}
                      </p>

                      <Chip
                        className={
                          isCurrent
                            ? 'bg-lilac text-plum'
                            : 'bg-ink/10 text-ink-2'
                        }
                      >
                        {isCurrent
                          ? 'Current round'
                          : 'Previous round'}
                      </Chip>
                    </div>

                    <div className="divide-y divide-ink/10">
                      {entries.map(approval => (
                        <div
                          key={approval.id}
                          className="py-3"
                        >
                          <div className="flex flex-wrap items-center justify-between gap-2">
                            <p className="text-sm font-semibold">
                              {reviewerName(approval)}
                            </p>

                            <ApprovalChip
                              approval={approval}
                            />
                          </div>

                          <p className="mt-1 text-xs text-ink-2">
                            Proposal revision{' '}
                            {approval.revision}
                          </p>

                          {approval.decidedAt && (
                            <p className="mt-1 text-xs text-ink-2">
                              Decision:{' '}
                              {formatDecisionDate(
                                approval.decidedAt,
                              )}
                            </p>
                          )}

                          {approval.supersededAt && (
                            <p className="mt-1 text-xs text-ink-2">
                              Superseded:{' '}
                              {formatDecisionDate(
                                approval.supersededAt,
                              )}
                            </p>
                          )}

                          {approval.note && (
                            <p className="mt-2 whitespace-pre-wrap rounded-xl bg-card p-3 text-sm">
                              {approval.note}
                            </p>
                          )}
                        </div>
                      ))}
                    </div>
                  </section>
                )
              })}
            </div>
          )}
        </Panel>
      )}
    </>
  )
}
