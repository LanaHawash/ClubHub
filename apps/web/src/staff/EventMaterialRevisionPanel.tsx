import {
  useCallback,
  useRef,
  useState,
  useEffect,
} from 'react'

import {
  getActiveEventRevision,
  getEventRevision,
  getEventRevisions,
  submitEventRevision,
  withdrawEventRevision,
} from '../api/events'

import type {
  ManagementEvent,
} from '../api/events.types'

import type {
  EventRevisionRecord,
  EventRevisionState,
} from '../api/eventRevisions.types'

import {
  useEventAdminResource,
} from '../hooks/useEventAdminResource'

import EventRevisionDecisionPanel from './EventRevisionDecisionPanel'
import EventMaterialRevisionEditor from './EventMaterialRevisionEditor'

import {
  Btn,
  Chip,
  Panel,
} from './EventAdminUI'

import { useEventClubDirectory } from '../hooks/useEventClubDirectory'

type Props = {
  accessToken: string
  event: ManagementEvent
  onChanged: () => void
}

const labels: Record<EventRevisionState, string> = {
  DRAFT: 'Draft',
  AWAITING_COLLABORATORS:
    'Awaiting collaborating clubs',
  PENDING_APPROVAL:
    'Awaiting approval',
  APPLIED:
    'Approved and applied',
  REJECTED:
    'Rejected',
  SUPERSEDED:
    'Superseded',
}

function stateTone(state: EventRevisionState) {
  if (state === 'APPLIED') {
    return 'bg-mint text-ink'
  }

  if (state === 'REJECTED') {
    return 'bg-rose-soft text-ink'
  }

  if (
    state === 'AWAITING_COLLABORATORS' ||
    state === 'PENDING_APPROVAL'
  ) {
    return 'bg-butter text-ink'
  }

  return 'bg-paper-2 text-ink-2'
}

function formatDate(value: string | null) {
  if (!value) return 'Not specified'

  return new Intl.DateTimeFormat(
    'en-GB',
    {
      dateStyle: 'medium',
      timeStyle: 'short',
      timeZone: 'Asia/Hebron',
    },
  ).format(new Date(value))
}

function RevisionDetails({
  revision,
  event,
}: {
  revision: EventRevisionRecord
  event: ManagementEvent
}) {
 const s = revision.snapshot

const {
  clubs,
  loading: clubsLoading,
} = useEventClubDirectory()

const resolved =
  revision.state === 'APPLIED' ||
  revision.state === 'REJECTED' ||
  revision.state === 'SUPERSEDED'

function name(id: string) {
  return (
    id === event.clubId
      ? event.club.name
      : event.collaborators.find(
          item => item.clubId === id,
        )?.club.name ??
        clubs.find(
          club => club.id === id,
        )?.name ??
        (
          clubsLoading
            ? 'Loading club name…'
            : `Unavailable club (${id})`
        )
  )
}

  return (
    <div className="mt-4 space-y-4">
      <dl className="grid gap-3 rounded-xl bg-paper p-4 text-sm sm:grid-cols-2">
        <div>
          <dt className="text-ink-2">Proposed start</dt>
          <dd className="font-semibold">
            {formatDate(s.startsAt)}
          </dd>
        </div>

        <div>
          <dt className="text-ink-2">Proposed end</dt>
          <dd className="font-semibold">
            {formatDate(s.endsAt)}
          </dd>
        </div>

        <div>
          <dt className="text-ink-2">Delivery</dt>
          <dd className="font-semibold">
            {s.deliveryMode === 'ONLINE'
              ? 'Online'
              : 'In person'}
          </dd>
        </div>

        <div>
          <dt className="text-ink-2">
            Location / platform
          </dt>
          <dd className="font-semibold">
            {s.location ?? 'Not specified'}
          </dd>
        </div>

        <div>
          <dt className="text-ink-2">Capacity</dt>
          <dd className="font-semibold">
            {!s.registrationOpen
              ? 'Not applicable'
              : s.capacity ?? 'Unlimited'}
          </dd>
        </div>

        <div>
          <dt className="text-ink-2">
            Registration deadline
          </dt>
          <dd className="font-semibold">
            {formatDate(s.registrationDeadlineAt)}
          </dd>
        </div>

        <div>
          <dt className="text-ink-2">Certificates</dt>
          <dd className="font-semibold">
            {s.issuesCertificate ? 'Yes' : 'No'}
          </dd>
        </div>
      </dl>

      <div>
        <h4 className="mb-2 font-semibold">
          Collaboration consent
        </h4>

        {revision.collaborators.length === 0 && (
          <p className="text-sm text-ink-2">
            No collaborating clubs required.
          </p>
        )}

        {revision.collaborators.map(item => (
          <div
            key={item.id}
            className="mb-2 rounded-xl border border-ink/10 p-3"
          >
            <div className="flex flex-wrap justify-between gap-2">
              <span className="break-all text-sm">
                {name(item.clubId)}
              </span>

            <Chip
  className={
    item.status === 'ACCEPTED'
      ? 'bg-mint'
      : item.status === 'DECLINED'
        ? 'bg-rose-soft'
        : resolved || revision.state === 'DRAFT'
          ? 'bg-paper-2'
          : 'bg-butter'
  }
>
  {item.status === 'PENDING' && resolved
    ? 'No longer required'
    : item.status === 'PENDING' &&
        revision.state === 'DRAFT'
      ? 'Not requested yet'
      : item.status}
</Chip>
            </div>

            {item.decisionNote && (
              <p className="mt-2 whitespace-pre-wrap break-words text-sm">
                {item.decisionNote}
              </p>
            )}
          </div>
        ))}
      </div>

      <div>
        <h4 className="mb-2 font-semibold">
          Revision approvals
        </h4>

        {revision.approvals.length === 0 && (
          <p className="text-sm text-ink-2">
            Approval review has not started.
          </p>
        )}

        {revision.approvals.map(item => (
          <div
            key={item.id}
            className="mb-2 rounded-xl border border-ink/10 p-3"
          >
            <div className="flex flex-wrap justify-between gap-2">
              <span className="font-semibold text-sm">
                {item.reviewerType === 'DEANSHIP'
                  ? 'Deanship'
                  : 'Supervisor'}
              </span>

              {item.reviewerType === 'SUPERVISOR' && (
  <span className="text-xs text-ink-2">
    {item.coveredClubIds.map(name).join(' · ')}
  </span>
)}

              <Chip
                className={
                  item.status === 'APPROVED'
                    ? 'bg-mint'
                    : item.status === 'REJECTED'
                      ? 'bg-rose-soft'
                      : 'bg-paper-2'
                }
              >
                {item.status}
              </Chip>
            </div>

            {item.note && (
              <p className="mt-2 whitespace-pre-wrap break-words text-sm">
                {item.note}
              </p>
            )}
          </div>
        ))}
      </div>

      {revision.note && (
        <p className="rounded-xl bg-paper-2 p-3 text-sm">
          {revision.note}
        </p>
      )}
    </div>
  )
}

export default function EventMaterialRevisionPanel({
  accessToken,
  event,
  onChanged,
}: Props) {
  const [page, setPage] = useState(1)

  const [selectedId, setSelectedId] =
    useState<string | null>(null)

  const [editor, setEditor] = useState<{
    revision?: EventRevisionRecord
  } | null>(null)

  const [busy, setBusy] =
    useState(false)

  const [success, setSuccess] =
    useState('')

  const [actionError, setActionError] =
    useState('')

  const lock = useRef(false)

  const [now, setNow] = useState(
  () => Date.now(),
)

useEffect(() => {
  const timer = window.setInterval(() => {
    setNow(Date.now())
  }, 1000)

  return () => window.clearInterval(timer)
}, [])

  const staff = event.managementRole === 'SUPERVISOR' ||
    event.managementRole === 'DEANSHIP'
  // Only Deanship receives drafts that the staff view must hide.
  const localHistory = event.managementRole === 'DEANSHIP'
  const serverPage = localHistory ? 1 : page
  // Staff review loads its own details. Selecting a row should not reload the list.
  const detailSelection = staff ? null : selectedId
  const load = useCallback(
    async (signal: AbortSignal) => {
      const active = await getActiveEventRevision(
        accessToken,
        event.id,
        signal,
      )

      let history = await getEventRevisions(
        accessToken,
        event.id,
        {
          page: serverPage,
          limit: localHistory ? 100 : 20,
        },
        signal,
      )

      if (localHistory) {
        const pages = Math.ceil(history.total / history.limit)
        if (!Number.isSafeInteger(pages)) throw new Error('Invalid revision count.')
        const revisions = new Map(history.items.map(item => [item.id, item]))
        for (let index = 2; index <= pages; index++) {
          signal.throwIfAborted()
          const batch = await getEventRevisions(
            accessToken, event.id, { page: index, limit: history.limit }, signal,
          )
          if (batch.eventId !== event.id || batch.total !== history.total || batch.page !== index) {
            throw new Error('Revision history changed. Refresh revisions to try again.')
          }
          for (const item of batch.items) revisions.set(item.id, item)
        }
        if (revisions.size !== history.total) {
          throw new Error('Revision history changed. Refresh revisions to try again.')
        }
        const items = [...revisions.values()].filter(item => item.state !== 'DRAFT')
        history = { ...history, items, total: items.length }
      } else if (staff && history.items.some(item => item.state === 'DRAFT')) {
        throw new Error('Revision history is unavailable for this role.')
      }

      const detailId =
        staff ? null : detailSelection ?? active.activeRevision?.id

      const details = detailId
        ? await getEventRevision(
            accessToken,
            event.id,
            detailId,
            signal,
          )
        : null

      if (
        active.eventId !== event.id ||
        history.eventId !== event.id ||
        (
          details &&
          details.event.id !== event.id
        )
      ) {
        throw new Error(
          'Revision information does not match this event.',
        )
      }

      return {
        active: staff && active.activeRevision?.state === 'DRAFT'
          ? { ...active, activeRevision: null }
          : active,
        history,
        details,
      }
    },
    [accessToken, event.id, serverPage, detailSelection, staff, localHistory],
  )

  const {
    data,
    loading,
    error,
    refresh,
  } = useEventAdminResource(
    JSON.stringify([
      accessToken,
      event.id,
      serverPage,
      detailSelection,
      event.managementRole,
    ]),
    load,
  )

  const active = data?.active.activeRevision
  const detail = data?.details
  const revision = detail?.revision

  const primary =
    event.managementRole === 'ORGANIZER'

  const available =
    primary &&
    event.status === 'PUBLISHED' &&
    !event.legacyHistorical

 const future =
  event.startsAt !== null &&
  new Date(event.startsAt).getTime() > now

  const canCreate =
    available &&
    future &&
    !event.registrationFrozenAt &&
    !!data &&
    data.active.currentRevision === event.revision &&
    !active &&
    !loading &&
    !error

  const canManageRevision =
    available &&
    !error &&
    !loading &&
    detail?.access === 'PRIMARY_ADMIN' &&
    !!revision &&
    revision.id === active?.id &&
    revision.baseRevision === event.revision

  const canEdit =
    canManageRevision &&
    future &&
    !event.registrationFrozenAt &&
    revision?.state === 'DRAFT'

  const canWithdraw =
    canManageRevision &&
    (
      revision?.state === 'DRAFT' ||
      revision?.state === 'AWAITING_COLLABORATORS' ||
      revision?.state === 'PENDING_APPROVAL'
    )

  async function changeRevision(
    action: 'submit' | 'withdraw',
  ) {
    if (
      lock.current ||
      !revision ||
      (
        action === 'submit'
          ? !canEdit
          : !canWithdraw
      )
    ) return

    const confirmed = window.confirm(
      action === 'submit'
        ? 'Submit this material revision? Registration will be temporarily frozen until the proposal is resolved.'
        : 'Withdraw this revision? The current published event will remain unchanged.',
    )

    if (!confirmed) return

    lock.current = true
    setBusy(true)
    setActionError('')
    setSuccess('')

    try {
      const latest = await getEventRevision(
        accessToken,
        event.id,
        revision.id,
      )

      if (
        latest.access !== 'PRIMARY_ADMIN' ||
        latest.revision.state !== revision.state ||
        latest.revision.updatedAt !== revision.updatedAt ||
        latest.event.status !== 'PUBLISHED' ||
        latest.event.revision !== revision.baseRevision
      ) {
        throw new Error(
          'The revision has changed. Review the latest information.',
        )
      }

      if (action === 'submit') {
        await submitEventRevision(
          accessToken,
          event.id,
          revision.id,
        )

        setSuccess(
          'Revision submitted. Registration is now temporarily frozen.',
        )
      } else {
        await withdrawEventRevision(
          accessToken,
          event.id,
          revision.id,
        )

        setSuccess(
          'Revision withdrawn. The existing published event remains in effect.',
        )
      }

      onChanged()
    } catch (cause) {
      setActionError(
        cause instanceof Error
          ? cause.message
          : 'Unable to update revision.',
      )
    } finally {
      lock.current = false
      setBusy(false)
      refresh()
    }
  }

  function saved(result: EventRevisionRecord) {
    setEditor(null)
    setSelectedId(result.id)
    setPage(1)

    setSuccess(
      'Revision draft saved. Published event details have not changed.',
    )

    setActionError('')
    refresh()
  }

  const maxPage = Math.max(
    1,
    Math.ceil((data?.history.total ?? 0) / 20),
  )
  if (localHistory && data && page > maxPage) setPage(maxPage)
  const historyItems = data?.history.items ?? []
  const visibleHistory = localHistory
    ? historyItems.slice((page - 1) * 20, page * 20)
    : historyItems

  return (
    <Panel
      title="Material event revisions"
      className="mt-6"
      action={
        canCreate && !editor && (
          <Btn
            size="sm"
            v="ghost"
            onClick={() => setEditor({})}
          >
            Propose changes
          </Btn>
        )
      }
    >
      <p className="text-sm text-ink-2">
        Published revision {event.revision}.
        Material changes require renewed consent
        and approval before publication.
      </p>

      {event.registrationFrozenAt && (
        <div className="mt-4 rounded-2xl bg-butter/50 p-4">
          <p className="font-semibold">
            Registration temporarily frozen
          </p>

          <p className="mt-1 text-sm">
            A material revision is under review.
            The existing approved event remains
            authoritative.
          </p>
        </div>
      )}

      {success && (
        <p
          role="status"
          className="mt-4 rounded-xl bg-mint/40 p-3 text-sm"
        >
          {success}
        </p>
      )}

      {(error || actionError) && (
        <p
          role="alert"
          className="mt-4 rounded-xl bg-rose-soft p-3 text-sm"
        >
          {actionError || error}
        </p>
      )}

      {loading && (
        <p role="status" className="mt-3 text-sm">
          Loading material revisions…
        </p>
      )}

      {staff && data && !active && (
        <p className="mt-3 text-sm text-ink-2">No active revision available.</p>
      )}

      {active && (
        <div className="mt-4 rounded-xl border border-ink/10 p-4">
          <p className="font-semibold">
            Active proposed revision {active.proposedRevision}
          </p>

          <Chip className={stateTone(active.state)}>
            {labels[active.state]}
          </Chip>

          <p className="mt-2 text-sm text-ink-2">
            Collaborators: {active.collaborationSummary.accepted}
            /{active.collaborationSummary.total} accepted
          </p>

          <p className="text-sm text-ink-2">
            Approvals: {active.approvalSummary.approved}
            /{active.approvalSummary.total} approved
          </p>

          <Btn
            className="mt-3"
            v="ghost"
            size="sm"
            disabled={busy || !!editor}
            onClick={() => setSelectedId(active.id)}
          >
            View active revision
          </Btn>
        </div>
      )}

      {staff && selectedId && (
        <EventRevisionDecisionPanel
          key={selectedId}
          accessToken={accessToken}
          eventId={event.id}
          revisionId={selectedId}
          staffDetail
          onClose={() => setSelectedId(null)}
          onChanged={() => {
            setSelectedId(null)
            onChanged()
          }}
        />
      )}

      {editor && (
        <EventMaterialRevisionEditor
          key={editor.revision?.id ?? 'new'}
          accessToken={accessToken}
          event={event}
          revision={editor.revision}
          onSaved={saved}
          onClose={() => setEditor(null)}
        />
      )}

      {revision && !editor && (
        <div className="mt-4 rounded-2xl border border-ink/10 p-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h3 className="font-display text-2xl">
              Revision {revision.proposedRevision}
            </h3>

            <Chip className={stateTone(revision.state)}>
              {labels[revision.state]}
            </Chip>
          </div>

          <p className="mt-2 text-sm text-ink-2">
            Based on revision {revision.baseRevision}
          </p>

          <RevisionDetails
            revision={revision}
            event={event}
          />

          <div className="mt-4 flex flex-wrap gap-2">
            {canEdit && (
              <>
                <Btn
                  v="ghost"
                  disabled={busy}
                  onClick={() =>
                    setEditor({ revision })
                  }
                >
                  Edit draft
                </Btn>

                <Btn
                  disabled={busy}
                  onClick={() =>
                    void changeRevision('submit')
                  }
                >
                  Submit revision
                </Btn>
              </>
            )}

            {canWithdraw && (
              <Btn
                v="rose"
                disabled={busy}
                onClick={() =>
                  void changeRevision('withdraw')
                }
              >
                Withdraw revision
              </Btn>
            )}
          </div>
        </div>
      )}

      {data && (
        <div className="mt-6">
          <h3 className="mb-3 font-semibold">
            Revision history
          </h3>

          {visibleHistory.length === 0 && (
            <p className="text-sm text-ink-2">
              No material revisions recorded.
            </p>
          )}

          <div className="space-y-2">
            {visibleHistory.map(item => (
              <div
                key={item.id}
                className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-ink/10 p-3"
              >
                <div>
                  <p className="font-semibold">
                    Revision {item.proposedRevision}
                  </p>

                  <p className="text-xs text-ink-2">
                    {formatDate(item.createdAt)}
                  </p>

                  <Chip className={stateTone(item.state)}>
                    {labels[item.state]}
                  </Chip>
                </div>

                <Btn
                  size="sm"
                  v="ghost"
                  disabled={busy || !!editor}
                  onClick={() => setSelectedId(item.id)}
                >
                  View
                </Btn>
              </div>
            ))}
          </div>

          <div className="mt-4 flex items-center justify-between gap-3">
            <span className="text-sm text-ink-2">
              Page {page} of {maxPage}
            </span>

            <div className="flex gap-2">
              <Btn
                v="ghost"
                size="sm"
                disabled={busy || !!editor || page <= 1}
                onClick={() => setPage(n => n - 1)}
              >
                Previous
              </Btn>

              <Btn
                v="ghost"
                size="sm"
                disabled={busy || !!editor || page >= maxPage}
                onClick={() => setPage(n => n + 1)}
              >
                Next
              </Btn>
            </div>
          </div>
        </div>
      )}

      <Btn
        className="mt-4"
        v="ghost"
        size="sm"
        disabled={busy || loading || !!editor}
        onClick={refresh}
      >
        Refresh revisions
      </Btn>
    </Panel>
  )
}
