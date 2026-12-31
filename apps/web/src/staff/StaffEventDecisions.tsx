import { useCallback, useState } from 'react'
import { ChevronRight } from 'lucide-react'

import { getActiveEventRevision, getEventApprovalHistory } from '../api/events'
import type { EventCancellationRequest } from '../api/eventCancellation.types'
import type { EventApproval, ManagementEvent } from '../api/events.types'
import Asleep from '../components/regulars/Asleep'
import { WindowButton, WindowChoices, WindowFoot, WindowPoints } from '../components/WindowParts'
import { useEventAdminResource } from '../hooks/useEventAdminResource'
import { isAwaitingDeanshipDecision, useEventCancellation } from '../hooks/useEventCancellation'
import { useEventRevisionDecision } from '../hooks/useEventRevisionDecision'
import { useKept } from '../hooks/useKept'
import { adminInput, formatAdminDate } from '../utils/clubAdminFormat'
import { changeAnswers, listText, momentText, planRows, reviewerName } from '../utils/staffRequests'
import { cx } from '../utils/uiStyles'
import { AdminDialog, AdminField, AdminMessage, Pill } from './ClubAdminUI'
import { Chip } from './EventAdminUI'
import { LoadFailed } from './StaffEventUI'

const noteBox = `${adminInput} w-full resize-y py-3`
const strip = 'mt-4 rounded-[26px] border-2 border-[#e3b42f] bg-[#e6ecf8] px-5 py-6 sm:px-7'
export const roseOutline = 'border border-rose !text-rose'

type Cancellation = ReturnType<typeof useEventCancellation>

/** Deanship cancels the event itself; a supervisor sends a recommendation. */
export function CancelDialog({ open, cancellation, registered, onClose }: {
  open: boolean
  cancellation: Cancellation
  registered: number | null
  onClose: () => void
}) {
  const [missing, setMissing] = useState(false)
  const {
    deanship, busy, actionError, reason, setReason, directReason, setDirectReason,
    submitRequest, submitDirectCancellation,
  } = cancellation
  const text = deanship ? directReason : reason
  const students = registered === null
    ? 'Registered students lose their place and are told.'
    : registered === 0
      ? 'No students are registered yet.'
      : registered === 1
        ? '1 student loses their place and is told.'
        : `${registered} students lose their place and are told.`

  return (
    <AdminDialog
      open={open}
      title={deanship ? 'Cancel this event?' : 'Recommend cancelling?'}
      kind={deanship ? 'care' : 'ask'}
      character={deanship ? 'bell' : 'post'}
      sub={deanship ? 'This cannot be undone.' : 'The Deanship reads your reason and makes the final decision.'}
      onClose={() => { if (!busy) onClose() }}
    >
      <form
        noValidate
        onSubmit={async event => {
          event.preventDefault()
          if (!text.trim()) {
            setMissing(true)
            return
          }
          if (await (deanship ? submitDirectCancellation(true) : submitRequest(true))) onClose()
        }}
      >
        {deanship && (
          <WindowPoints points={[['users', students], ['cash', 'Everyone who paid gets their money back.']]} />
        )}
        <div className="mt-4">
          <AdminField label="Reason" error={missing && !text.trim() ? 'Write the reason first.' : undefined}>
            <textarea
              rows={4}
              required
              maxLength={1000}
              disabled={busy}
              className={noteBox}
              value={text}
              onChange={event => (deanship ? setDirectReason : setReason)(event.target.value)}
            />
          </AdminField>
        </div>
        {actionError && <AdminMessage failed className="mt-3">{actionError}</AdminMessage>}
        <WindowChoices>
          <WindowButton tone="ghost" disabled={busy} onClick={onClose}>Go back</WindowButton>
          <WindowButton type="submit" tone={deanship ? 'rose' : 'navy'} disabled={busy}>
            {busy ? 'Saving…' : deanship ? 'Cancel the event' : 'Send to the Deanship'}
          </WindowButton>
        </WindowChoices>
      </form>
    </AdminDialog>
  )
}

function CancelRequest({ request, cancellation, registered }: {
  request: EventCancellationRequest
  cancellation: Cancellation
  registered: number | null
}) {
  const { data, loading, error, deanship, busy, decisionNotes, setDecisionNotes, decideAsDeanship } = cancellation
  const canDecide = deanship && data?.permissions.canDecideCancellation === true && !error
  return (
    <section aria-label="Request to cancel" className={strip}>
      <h2 className="font-display text-[32px] leading-none">
        {request.kind === 'FORMAL' ? 'The club asks to cancel this event' : 'A supervisor recommends cancelling this event'}
      </h2>
      <p className="mt-2 text-sm text-ink-2">
        Sent on {formatAdminDate(request.createdAt)}.
        {registered !== null && ` ${registered} ${registered === 1 ? 'student is' : 'students are'} registered.`}
      </p>
      <p className="mt-3.5 max-w-[720px] whitespace-pre-wrap break-words text-[17px]">{request.reason}</p>
      {request.organizerDecisionAt && (
        <p className="mt-3 max-w-[720px] whitespace-pre-wrap break-words rounded-2xl bg-card px-4 py-3">
          <strong>
            {request.status === 'DECLINED'
              ? 'The organizing club does not want to cancel.'
              : 'The organizing club agrees.'}
          </strong>
          {request.organizerDecisionNote && ` ${request.organizerDecisionNote}`}
        </p>
      )}
      {canDecide ? (
        <>
          <label className="mt-4 block">
            <span className="mb-1.5 block font-semibold">Note to the club <span className="font-normal">optional</span></span>
            <textarea
              rows={2}
              maxLength={1000}
              disabled={busy}
              className={noteBox}
              value={decisionNotes[request.id] ?? ''}
              onChange={event => {
                const value = event.target.value
                setDecisionNotes(notes => ({ ...notes, [request.id]: value }))
              }}
            />
          </label>
          <div className="mt-4 flex flex-wrap gap-2.5">
            <Pill className="!bg-rose" disabled={busy || loading} onClick={() => void decideAsDeanship(request, 'APPROVE')}>
              {busy ? 'Saving…' : 'Cancel the event'}
            </Pill>
            <Pill tone="ghost" disabled={busy || loading} onClick={() => void decideAsDeanship(request, 'DECLINE')}>
              Keep the event
            </Pill>
          </div>
        </>
      ) : !deanship && <p className="mt-3.5 font-semibold">The Deanship makes this decision.</p>}
    </section>
  )
}

/** Shown only when someone asked to cancel, or when the event was cancelled. */
export function CancellationNews({ event, cancellation, registered, asking }: {
  event: ManagementEvent
  cancellation: Cancellation
  registered: number | null
  /** The cancel window is open and shows its own messages. */
  asking: boolean
}) {
  const { error, actionError, success, refresh } = cancellation
  const data = useKept(cancellation.data)

  if (event.status === 'CANCELLED') {
    return (
      <section aria-label="Cancellation" className="mt-4 flex flex-wrap items-center justify-between gap-5 rounded-[26px] bg-rose-soft px-5 py-6 text-[#5e1228] sm:px-7">
        <div className="min-w-0 flex-[1_1_320px]">
          <h2 className="font-display text-[32px] leading-none">This event was cancelled</h2>
          <p className="mt-3 max-w-[720px] whitespace-pre-wrap break-words text-[17px]">
            {event.cancellationReason || 'No reason was written.'}
          </p>
          <p className="mt-2.5 text-sm">
            {event.cancelledAt && `Cancelled on ${formatAdminDate(event.cancelledAt)}. `}
            The registered students were told.
          </p>
        </div>
        <div className="w-[220px] max-w-full shrink-0"><Asleep /></div>
      </section>
    )
  }
  return (
    <>
      {success && <AdminMessage className="mt-4">{success}</AdminMessage>}
      {actionError && !asking && <AdminMessage failed className="mt-4">{actionError}</AdminMessage>}
      {error && <LoadFailed message={error} onRetry={refresh} />}
      {data?.items.filter(isAwaitingDeanshipDecision).map(request => (
        <CancelRequest key={request.id} request={request} cancellation={cancellation} registered={registered} />
      ))}
    </>
  )
}

function Change({ accessToken, event, revisionId, onChanged }: {
  accessToken: string
  event: ManagementEvent
  revisionId: string
  onChanged: () => void
}) {
  const [open, setOpen] = useState(false)
  const [missing, setMissing] = useState(false)
  const change = useEventRevisionDecision({ accessToken, eventId: event.id, revisionId, staffDetail: true, onChanged })
  const { loading, error, refresh, note, setNote, busy, actionError, success, canReview, clubName, decide } = change
  const revision = useKept(change.revision)

  const rows = revision ? planRows(event, revision.snapshot, clubName).filter(row => row.changed) : []
  const labels = rows.map((row, index) => (index ? row.label.toLowerCase() : row.label))
  const waiting = canReview
    ? 'Registration is paused until you answer.'
    : 'Registration is paused until everyone answers.'

  async function answer(decision: 'APPROVE' | 'REJECT') {
    if (decision === 'REJECT' && !note.trim()) {
      setMissing(true)
      return
    }
    if (await decide(decision, { note })) setOpen(false)
  }

  return (
    <>
      <section aria-label="Change request" className={cx(strip, 'flex flex-wrap items-center justify-between gap-3.5')}>
        <p className="min-w-0 flex-[1_1_320px]">
          <strong className="block text-[17px]">The club wants to change this event</strong>
          <span className="text-ink-2">
            {labels.length > 0 && `${listText(labels)} would change. `}{waiting}
          </span>
        </p>
        <Pill onClick={() => setOpen(true)}>{canReview ? 'Review the change' : 'See the change'}</Pill>
      </section>
      {success && <AdminMessage className="mt-4">Your answer was saved.</AdminMessage>}

      <AdminDialog open={open} title="The change they want" sub={event.title} onClose={() => { if (!busy) setOpen(false) }}>
        {loading && !revision && <p role="status" className="mt-4">Loading the change…</p>}
        {error && <LoadFailed message={error} onRetry={refresh} />}
        {revision && rows.length === 0 && <p className="mt-4">The plan is the same as the published event.</p>}
        <dl className="grid gap-2.5">
          {rows.map(row => (
            <div key={row.label} className="flex flex-wrap items-center gap-x-3 gap-y-1 rounded-[18px] bg-paper px-4 py-3.5">
              <dt className="w-full text-sm font-bold">{row.label}</dt>
              <dd className="min-w-0 break-words text-ink-2"><span className="sr-only">Now: </span><s>{row.now}</s></dd>
              <dd className="flex min-w-0 items-center gap-3 break-words font-semibold">
                <ChevronRight size={16} className="shrink-0" aria-hidden="true" />
                <span className="min-w-0"><span className="sr-only">New: </span>{row.next}</span>
              </dd>
            </div>
          ))}
        </dl>
        {revision?.note && (
          <p className="mt-2 whitespace-pre-wrap break-words rounded-2xl bg-paper px-4 py-3">{revision.note}</p>
        )}
        {revision && (
          <ul aria-label="Who decides" className="mt-3 flex flex-wrap gap-2">
            {changeAnswers(revision, event, clubName).map(item => (
              <li key={item.id}><Chip className={item.tone}>{item.text}</Chip></li>
            ))}
          </ul>
        )}
        {canReview && (
          <div className="mt-4">
            <AdminField
              label="Note to the club"
              hint="Needed if you decline."
              error={missing && !note.trim() ? 'Write what the club should know first.' : undefined}
            >
              <textarea
                rows={2}
                maxLength={1000}
                disabled={busy}
                className={noteBox}
                value={note}
                onChange={event => setNote(event.target.value)}
              />
            </AdminField>
          </div>
        )}
        {actionError && <AdminMessage failed className="mt-3">{actionError}</AdminMessage>}
        {canReview && (
          <WindowFoot>
            <WindowButton tone="ghost" disabled={busy} onClick={() => void answer('REJECT')}>Decline</WindowButton>
            <WindowButton disabled={busy} onClick={() => void answer('APPROVE')}>{busy ? 'Saving…' : 'Approve the change'}</WindowButton>
          </WindowFoot>
        )}
      </AdminDialog>
    </>
  )
}

/** The newest change the club asks for, while it waits for an answer. */
export function ChangeNews({ accessToken, event, refreshVersion, onChanged }: {
  accessToken: string
  event: ManagementEvent
  refreshVersion: number
  onChanged: () => void
}) {
  const load = useCallback(
    (signal: AbortSignal) => getActiveEventRevision(accessToken, event.id, signal),
    [accessToken, event.id],
  )
  const { data: latest, error, refresh } = useEventAdminResource(
    JSON.stringify([accessToken, event.id, event.revision, refreshVersion, 'active-change']),
    load,
    { enabled: event.status === 'PUBLISHED' && !event.legacyHistorical },
  )
  const active = useKept(latest)?.activeRevision
  if (event.status !== 'PUBLISHED') return null
  return (
    <>
      {error && <LoadFailed message={error} onRetry={refresh} />}
      {active && active.state !== 'DRAFT' && (
        <Change
          key={active.id}
          accessToken={accessToken}
          event={event}
          revisionId={active.id}
          onChanged={onChanged}
        />
      )}
    </>
  )
}

const APPROVALS: Record<EventApproval['status'], [string, string]> = {
  APPROVED: ['Approved', 'bg-mint text-[#16342a]'],
  REJECTED: ['Sent back', 'bg-rose-soft text-[#6e1630]'],
  PENDING: ['Waiting', 'bg-butter text-ink'],
  SUPERSEDED: ['No longer needed', 'bg-paper-2 text-ink-2'],
}

function HistoryList({ accessToken, eventId }: { accessToken: string; eventId: string }) {
  const load = useCallback(
    (signal: AbortSignal) => getEventApprovalHistory(accessToken, eventId, signal),
    [accessToken, eventId],
  )
  const { data, loading, error, refresh } = useEventAdminResource(
    JSON.stringify([accessToken, eventId, 'approval-history']),
    load,
    { pollIntervalMs: false },
  )
  const answers = [...data?.approvals ?? []].sort((a, b) =>
    b.round - a.round || Date.parse(b.decidedAt ?? '9999') - Date.parse(a.decidedAt ?? '9999'))

  return (
    <>
      {loading && <p role="status">Loading the history…</p>}
      {error && <LoadFailed message={error} onRetry={refresh} />}
      {data && answers.length === 0 && <p className="text-ink-2">No answers are recorded.</p>}
      <ul>
        {answers.map(item => (
          <li key={item.id} className="border-t border-ink/10 py-3.5">
            <div className="flex items-center justify-between gap-3.5">
              <p className="min-w-0">
                <strong className="block break-words">
                  {reviewerName(item)}{item.reviewerType === 'SUPERVISOR' && reviewerName(item) !== 'Supervisor' && ', supervisor'}
                </strong>
                {item.decidedAt && <span className="text-sm text-ink-2">{momentText(item.decidedAt)}</span>}
              </p>
              <Chip className={cx('shrink-0', APPROVALS[item.status][1])}>{APPROVALS[item.status][0]}</Chip>
            </div>
            {item.note && <p className="mt-2 whitespace-pre-wrap break-words rounded-2xl bg-paper-2 px-4 py-3">{item.note}</p>}
          </li>
        ))}
      </ul>
    </>
  )
}

export function ApprovalHistoryDialog({ open, onClose, accessToken, eventId }: {
  open: boolean
  onClose: () => void
  accessToken: string
  eventId: string
}) {
  return (
    <AdminDialog open={open} title="Approval history" onClose={onClose}>
      {open && <HistoryList accessToken={accessToken} eventId={eventId} />}
    </AdminDialog>
  )
}
