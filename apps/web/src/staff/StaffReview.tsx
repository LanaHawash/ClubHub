import { useCallback, useId, useRef, useState, type ReactNode } from 'react'
import { ArrowLeft } from 'lucide-react'

import { getEventFinances } from '../api/events'
import { useEventAdminResource } from '../hooks/useEventAdminResource'
import { isAwaitingDeanshipDecision, useEventCancellation } from '../hooks/useEventCancellation'
import { useEventClubDirectory } from '../hooks/useEventClubDirectory'
import { useEventRevisionDecision } from '../hooks/useEventRevisionDecision'
import { adminInput, amountText, formatAdminDate, roundAmount, toAmount } from '../utils/clubAdminFormat'
import { eventCategoryLabel } from '../utils/eventPresentation'
import {
  blockerMessage,
  momentText,
  otherAnswers,
  planRows,
  priceText,
  requestKinds,
  seatsText,
  withCoHosts,
  type Answer,
  type CancellationRequest,
  type ChangeRequest,
  type EventRequest,
  type StaffRequest,
} from '../utils/staffRequests'
import { cx } from '../utils/uiStyles'
import { WindowButton, WindowChoices } from '../components/WindowParts'
import { AdminDialog, AdminField, AdminMessage, DateTile, Pill } from './ClubAdminUI'
import { Chip } from './EventAdminUI'
import EventApprovalTracking from './EventApprovalTracking'

type Shared = {
  accessToken: string
  accountId: string
  isDeanship: boolean
  onDecided: (message: string) => void
}

const noteBox = `${adminInput} w-full resize-y py-3`
const sideNoteBox = `${noteBox} text-ink`

function Section({ title, children }: { title: string; children: ReactNode }) {
  const id = useId()
  return (
    <section aria-labelledby={id} className="rounded-[26px] border border-ink/10 bg-card px-6 py-6 sm:px-7">
      <h2 id={id} className="font-display text-3xl leading-none">{title}</h2>
      {children}
    </section>
  )
}

function Facts({ rows, className }: { rows: [string, string][]; className?: string }) {
  return (
    <dl className={cx('grid grid-cols-[repeat(auto-fit,minmax(min(200px,100%),1fr))] gap-x-6 gap-y-4 border-t border-ink/10 pt-4', className)}>
      {rows.map(([label, value]) => (
        <div key={label} className="min-w-0">
          <dt className="text-[13px] text-ink-2">{label}</dt>
          <dd className="mt-0.5 break-words font-semibold">{value}</dd>
        </div>
      ))}
    </dl>
  )
}

/** The question on the left, the answer on the right. */
function ReviewLayout({ children, question, hint, answers, decision }: {
  children: ReactNode
  question: string
  hint: string
  answers: Answer[]
  decision: ReactNode
}) {
  return (
    <div className="mt-6 flex flex-wrap items-start gap-4">
      <div className="flex min-w-0 flex-[3_1_440px] flex-col gap-4 max-sm:basis-full">{children}</div>
      <aside
        aria-label="Your decision"
        className="min-w-0 flex-[2_1_320px] rounded-[26px] bg-plum px-6 py-6 text-paper max-sm:basis-full sm:px-7"
      >
        <h2 className="font-display text-[34px] leading-none">{question}</h2>
        <p className="mt-2.5 text-base">{hint}</p>
        {decision}
        {answers.length > 0 && (
          <div className="mt-5 border-t border-paper/20 pt-3.5">
            <p className="mb-2 text-sm font-semibold">Who else decides</p>
            <ul className="flex flex-wrap gap-2">
              {answers.map(item => (
                <li key={item.id}><Chip className={item.tone}>{item.text}</Chip></li>
              ))}
            </ul>
          </div>
        )}
      </aside>
    </div>
  )
}

function Blocked({ children }: { children: ReactNode }) {
  return (
    <div className="mt-4 rounded-2xl bg-rose-soft px-4 py-3.5 text-[#6e1630]">
      <strong className="block">You cannot decide yet</strong>
      {children}
    </div>
  )
}

const mainButton = 'min-h-[52px] w-full !text-base'
const outlineButton = 'w-full border-paper/40 !text-paper focus-visible:outline-butter'

function SendBackDialog({ open, title, explanation, note, maxLength, busy, error, onNote, onSend, onClose }: {
  open: boolean
  title: string
  explanation: string
  note: string
  maxLength: number
  busy: boolean
  error: string
  onNote: (note: string) => void
  onSend: () => void
  onClose: () => void
}) {
  const [missing, setMissing] = useState(false)
  return (
    <AdminDialog
      open={open}
      title="Send back to the club"
      sub={<>{explanation} <strong className="block break-words">{title}</strong></>}
      kind="ask"
      character="post"
      onClose={() => { if (!busy) onClose() }}
    >
      <form
        noValidate
        onSubmit={event => {
          event.preventDefault()
          if (note.trim()) onSend()
          else setMissing(true)
        }}
      >
        <div className="mt-4">
          <AdminField
            label="What should the club change?"
            error={missing && !note.trim() ? 'Write what the club should change.' : undefined}
          >
            <textarea
              rows={4}
              required
              autoFocus
              maxLength={maxLength}
              disabled={busy}
              className={noteBox}
              value={note}
              onChange={event => onNote(event.target.value)}
            />
          </AdminField>
        </div>
        {error && <AdminMessage failed className="mt-3">{error}</AdminMessage>}
        <WindowChoices>
          <WindowButton tone="ghost" disabled={busy} onClick={onClose}>Go back</WindowButton>
          <WindowButton type="submit" disabled={busy}>{busy ? 'Sending…' : 'Send back'}</WindowButton>
        </WindowChoices>
      </form>
    </AdminDialog>
  )
}

function EventReview({ request, answers, busy, error, onApprove, onSendBack }: {
  request: EventRequest
  answers: Answer[]
  busy: boolean
  error: string
  onApprove: () => void
  onSendBack: (note: string) => void
}) {
  const [note, setNote] = useState('')
  const [asking, setAsking] = useState(false)
  const { approval } = request
  const event = approval.event
  const online = event.deliveryMode === 'ONLINE'
  const who = [
    ...(event.eligibility === 'CLUB_MEMBERS' ? ['Members of the participating clubs'] : []),
    ...event.eligibleFaculties.map(item => item.name),
    ...event.eligibleMajors.map(item => item.name),
  ]
  const blocked = approval.blockers.length > 0 || (!approval.canApprove && !approval.canReject)

  return (
    <>
      <ReviewLayout
        question="Approve this event?"
        hint="It is published once everyone who decides has approved."
        answers={answers}
        decision={
          <>
            {blocked && (
              <Blocked>
                {approval.blockers.length > 0
                  ? approval.blockers.map(item => <p key={item}>{blockerMessage(item, approval)}</p>)
                  : 'This event is not ready for your answer.'}
              </Blocked>
            )}
            {error && !asking && <AdminMessage failed className="mt-4">{error}</AdminMessage>}
            {(approval.canApprove || approval.canReject) && (
              <div className="mt-5 flex flex-col gap-2.5">
                {approval.canApprove && (
                  <Pill tone="butter" className={mainButton} disabled={busy} onClick={onApprove}>
                    {busy && !asking ? 'Saving…' : 'Approve'}
                  </Pill>
                )}
                {approval.canReject && (
                  <Pill tone="ghost" className={outlineButton} disabled={busy} onClick={() => setAsking(true)}>
                    Send back with a note
                  </Pill>
                )}
              </div>
            )}
          </>
        }
      >
        <Section title="About this event">
          {event.imageUrl && (
            <img
              src={event.imageUrl}
              alt=""
              className="mt-4 h-44 w-full rounded-[18px] object-cover sm:h-56"
            />
          )}
          {event.description.trim() && (
            <p className="mt-3 whitespace-pre-wrap break-words">{event.description}</p>
          )}
          <Facts
            className="mt-5"
            rows={[
              ['Starts', momentText(event.startsAt, formatAdminDate(event.startDate))],
              ['Ends', momentText(event.endsAt, event.endDate ? formatAdminDate(event.endDate) : 'Not set')],
              ['How it happens', online ? 'Online' : 'In person'],
              [online ? 'Platform' : 'Place', event.location || 'Not set'],
              ['Seats', seatsText(event)],
              ['Price', priceText(event)],
              ['Who can join', who.length ? who.join(', ') : 'Every student'],
              ['Registration closes', event.registrationOpen
                ? momentText(event.registrationDeadlineAt)
                : 'No registration'],
              ['Certificates', event.issuesCertificate ? 'Yes' : 'No'],
              ['Kind of event', eventCategoryLabel(event.category)],
              ['Co-hosting clubs', request.coHosts.join(', ') || 'None'],
            ]}
          />
        </Section>
      </ReviewLayout>
      <SendBackDialog
        open={asking}
        title={request.title}
        explanation="The club reads your note, fixes the event and sends it again."
        note={note}
        maxLength={2000}
        busy={busy}
        error={error}
        onNote={setNote}
        onSend={() => onSendBack(note.trim())}
        onClose={() => setAsking(false)}
      />
    </>
  )
}

function ChangeReview({ request, answers, clubName, accessToken, onDecided }: Pick<Shared, 'accessToken' | 'onDecided'> & {
  request: ChangeRequest
  answers: Answer[]
  clubName: (id: string) => string
}) {
  const [showSame, setShowSame] = useState(false)
  const [asking, setAsking] = useState(false)
  const [reason, setReason] = useState('')
  const outcome = useRef('')

  const change = useEventRevisionDecision({
    accessToken,
    eventId: request.eventId,
    revisionId: request.decision.revisionId,
    staffDetail: true,
    onChanged: () => onDecided(outcome.current),
  })
  const { data, revision, snapshot, loading, error, busy, actionError, canReview } = change
  const rows = request.event && snapshot ? planRows(request.event, snapshot, clubName) : []
  const changed = rows.filter(row => row.changed)
  const same = rows.filter(row => !row.changed)

  function answer(decision: 'APPROVE' | 'REJECT') {
    outcome.current = `${decision === 'APPROVE' ? 'Change approved' : 'Change sent back'}: ${request.title}.`
    void change.decide(decision, { note: decision === 'APPROVE' ? change.note : reason })
  }

  return (
    <>
      <ReviewLayout
        question="Approve this change?"
        hint="Registration is paused until everyone answers."
        answers={answers}
        decision={
          <>
            {loading && <p role="status" className="mt-4">Loading the change…</p>}
            {actionError && !asking && <AdminMessage failed className="mt-4">{actionError}</AdminMessage>}
            {data && !loading && !error && !canReview && (
              <Blocked>This change is not waiting for your answer any more.</Blocked>
            )}
            {canReview && (
              <>
                <label className="mt-4 block">
                  <span className="mb-1.5 block font-semibold">
                    Note with your approval <span className="font-normal">optional</span>
                  </span>
                  <textarea
                    rows={3}
                    maxLength={1000}
                    disabled={busy}
                    className={sideNoteBox}
                    value={change.note}
                    onChange={event => change.setNote(event.target.value)}
                  />
                </label>
                <div className="mt-5 flex flex-col gap-2.5">
                  <Pill tone="butter" className={mainButton} disabled={busy} onClick={() => answer('APPROVE')}>
                    {busy && !asking ? 'Saving…' : 'Approve'}
                  </Pill>
                  <Pill
                    tone="ghost"
                    className={outlineButton}
                    disabled={busy}
                    onClick={() => {
                      change.setActionError('')
                      setAsking(true)
                    }}
                  >
                    Send back with a note
                  </Pill>
                </div>
              </>
            )}
          </>
        }
      >
        <Section title="What would change">
          {error && (
            <div role="alert" className="mt-4">
              <p className="text-[#6e1630]">{error}</p>
              <Pill tone="ghost" className="mt-3" onClick={change.refresh}>Try again</Pill>
            </div>
          )}
          {snapshot && !request.event && (
            <p role="alert" className="mt-4 text-[#6e1630]">
              The event as it is now could not be loaded, so only the new plan is shown.
            </p>
          )}
          {snapshot && !request.event && (
            <Facts
              className="mt-4"
              rows={[
                ['Starts', momentText(snapshot.startsAt)],
                ['Ends', momentText(snapshot.endsAt)],
                [snapshot.deliveryMode === 'ONLINE' ? 'Platform' : 'Place', snapshot.location || 'Not set'],
                ['Seats', seatsText(snapshot)],
                ['Registration closes', momentText(snapshot.registrationDeadlineAt)],
                ['Certificates', snapshot.issuesCertificate ? 'Yes' : 'No'],
                ['Co-hosting clubs', snapshot.collaboratingClubIds.map(clubName).join(', ') || 'None'],
                ['Price', priceText(snapshot)],
              ]}
            />
          )}
          {rows.length > 0 && changed.length === 0 && (
            <p className="mt-4">The plan is the same as the published event.</p>
          )}
          <div className="mt-4 space-y-3.5">
            {changed.map(row => (
              <div key={row.label}>
                <h3 className="mb-1.5 font-bold">{row.label}</h3>
                <div className="flex flex-wrap gap-2">
                  <p className="min-w-0 flex-[1_1_200px] break-words rounded-2xl bg-paper-2 px-4 py-3">
                    <span className="block text-[13px] text-ink-2">Now</span>{row.now}
                  </p>
                  <p className="min-w-0 flex-[1_1_200px] break-words rounded-2xl bg-mint px-4 py-3 text-[#16342a]">
                    <span className="block text-[13px]">New</span><strong>{row.next}</strong>
                  </p>
                </div>
              </div>
            ))}
          </div>
          {same.length > 0 && (
            <>
              <Pill tone="ghost" className="mt-4" aria-expanded={showSame} onClick={() => setShowSame(!showSame)}>
                {showSame ? 'Hide what stays the same' : 'Show what stays the same'}
              </Pill>
              {showSame && <Facts className="mt-4" rows={same.map(row => [row.label, row.now])} />}
            </>
          )}
          {revision?.note && (
            <p className="mt-4 whitespace-pre-wrap break-words rounded-2xl bg-paper-2 px-4 py-3">{revision.note}</p>
          )}
        </Section>
      </ReviewLayout>
      <SendBackDialog
        open={asking}
        title={request.title}
        explanation="The club reads your note. The event stays as it was."
        note={reason}
        maxLength={1000}
        busy={busy}
        error={actionError}
        onNote={setReason}
        onSend={() => answer('REJECT')}
        onClose={() => setAsking(false)}
      />
    </>
  )
}

function CancellationReview({ request, answers, accessToken, onDecided }: Pick<Shared, 'accessToken' | 'onDecided'> & {
  request: CancellationRequest
  answers: Answer[]
}) {
  const outcome = useRef('')
  const cancellation = useEventCancellation({
    accessToken,
    eventId: request.eventId,
    onChanged: () => onDecided(outcome.current),
  })
  const { data, loading, error, busy, actionError, decisionNotes, setDecisionNotes } = cancellation

  const loadMoney = useCallback(
    (signal: AbortSignal) => getEventFinances(accessToken, request.eventId, signal),
    [accessToken, request.eventId],
  )
  const money = useEventAdminResource(
    JSON.stringify([accessToken, request.eventId, 'cancellation-money']),
    loadMoney,
    { pollIntervalMs: false },
  )
  // Money the club still holds is what students get back.
  const toReturn = money.data
    ? Math.max(0, roundAmount(
        toAmount(money.data.grossRevenue) -
        toAmount(money.data.completedRefunds) -
        toAmount(money.data.expiredRefundAmount)))
    : null

  const current = data?.items.find(item => item.id === request.request.id) ?? request.request
  const canDecide = Boolean(data?.permissions.canDecideCancellation) && isAwaitingDeanshipDecision(current)
  const recommended = current.kind === 'RECOMMENDATION'
  const count = request.registered

  function answer(decision: 'APPROVE' | 'DECLINE') {
    outcome.current = `${decision === 'APPROVE' ? 'Event cancelled' : 'Event kept'}: ${request.title}.`
    void cancellation.decideAsDeanship(current, decision)
  }

  return (
    <ReviewLayout
      question="Cancel this event?"
      hint={`${count === null
        ? 'Registered students lose their place'
        : count === 0
          ? 'No students are registered'
          : count === 1
            ? '1 student loses their place and is told'
            : `${count} students lose their place and are told`}. This cannot be undone.`}
      answers={answers}
      decision={
        <>
          {loading && <p role="status" className="mt-4">Loading the request…</p>}
          {(actionError || error) && (
            <AdminMessage failed className="mt-4">{actionError || error}</AdminMessage>
          )}
          {error && <Pill tone="ghost" className={cx('mt-3', outlineButton)} onClick={cancellation.refresh}>Try again</Pill>}
          {data && !loading && !error && !canDecide && (
            <Blocked>This request is not waiting for your answer any more.</Blocked>
          )}
          {canDecide && (
            <>
              <label className="mt-4 block">
                <span className="mb-1.5 block font-semibold">
                  Note to the club <span className="font-normal">optional</span>
                </span>
                <textarea
                  rows={3}
                  maxLength={1000}
                  disabled={busy}
                  className={sideNoteBox}
                  value={decisionNotes[current.id] ?? ''}
                  onChange={event => {
                    const value = event.target.value
                    setDecisionNotes(notes => ({ ...notes, [current.id]: value }))
                  }}
                />
              </label>
              <div className="mt-5 flex flex-col gap-2.5">
                <Pill
                  className={cx(mainButton, '!bg-rose-soft !text-[#6e1630]')}
                  disabled={busy}
                  onClick={() => answer('APPROVE')}
                >
                  {busy ? 'Saving…' : 'Cancel the event'}
                </Pill>
                <Pill tone="ghost" className={outlineButton} disabled={busy} onClick={() => answer('DECLINE')}>
                  Keep the event
                </Pill>
              </div>
            </>
          )}
        </>
      }
    >
      <Section title={recommended ? 'Why cancelling is recommended' : 'Why the club asks'}>
        <p className="mt-3 whitespace-pre-wrap break-words text-[17px]">{current.reason}</p>
        {current.organizerDecisionAt && (
          <div className="mt-4 rounded-2xl bg-paper-2 px-4 py-3">
            <p className="font-semibold">
              {current.status === 'DECLINED'
                ? 'The organizing club does not want to cancel'
                : 'The organizing club passed this on to you'}
            </p>
            <p className="text-sm text-ink-2">{formatAdminDate(current.organizerDecisionAt)}</p>
            {current.organizerDecisionNote && (
              <p className="mt-1.5 whitespace-pre-wrap break-words">{current.organizerDecisionNote}</p>
            )}
          </div>
        )}
      </Section>
      <Section title="What it affects">
        <div className="mt-4 flex flex-wrap gap-x-10 gap-y-4">
          <div>
            <p className="font-display text-[46px] leading-none">{count ?? '—'}</p>
            <p className="mt-1">{count === 1 ? 'student registered' : 'students registered'}</p>
          </div>
          <div>
            <p className="font-display text-[46px] leading-none">
              {toReturn === null ? '—' : `${amountText(toReturn)} ILS`}
            </p>
            <p className="mt-1">
              {money.error
                ? 'to give back could not be checked'
                : request.event?.isFree ? 'to give back, the event is free' : 'to give back to students'}
            </p>
            {money.error && (
              <button type="button" className="mt-1 min-h-11 font-semibold underline" onClick={money.refresh}>
                Try again
              </button>
            )}
          </div>
        </div>
      </Section>
    </ReviewLayout>
  )
}

export default function StaffReview({
  accessToken, accountId, isDeanship, request, busy, error, onApprove, onSendBack, onDecided, onBack,
}: Shared & {
  request: StaffRequest
  busy: boolean
  error: string
  onApprove: (request: EventRequest) => void
  onSendBack: (request: EventRequest, note: string) => void
  onBack: () => void
}) {
  const { clubs } = useEventClubDirectory()
  const clubName = (id: string) =>
    (id === request.event?.clubId ? request.event.club.name : undefined) ??
    request.event?.collaborators.find(item => item.clubId === id)?.club.name ??
    clubs.find(club => club.id === id)?.name ??
    'Another club'
  const answers = otherAnswers(request, accountId, isDeanship, clubName)
  const kind = requestKinds[request.kind]

  return (
    <>
      <Pill tone="ghost" onClick={onBack}><ArrowLeft size={17} aria-hidden="true" />Approvals</Pill>
      <div className="mt-6 flex flex-wrap items-center gap-5">
        <DateTile eventId={request.eventId} date={request.date} size={92} />
        <div className="min-w-0 flex-[1_1_240px]">
          <Chip className={kind.tone}>{kind.label}</Chip>
          <h1 className="mt-2 break-words font-display text-[40px] leading-none sm:text-[52px]">{request.title}</h1>
          <p className="mt-2 text-base text-ink-2">
            {withCoHosts(request)}{request.sentAt && `, sent ${formatAdminDate(request.sentAt)}`}
          </p>
        </div>
      </div>
      {request.kind === 'event' && (
        <EventReview
          request={request}
          answers={answers}
          busy={busy}
          error={error}
          onApprove={() => onApprove(request)}
          onSendBack={note => onSendBack(request, note)}
        />
      )}
      {request.kind === 'change' && (
        <ChangeReview
          request={request}
          answers={answers}
          clubName={clubName}
          accessToken={accessToken}
          onDecided={onDecided}
        />
      )}
      {request.kind === 'cancellation' && (
        <CancellationReview
          request={request}
          answers={answers}
          accessToken={accessToken}
          onDecided={onDecided}
        />
      )}
      {request.event && (
        <div className="mt-4 space-y-4">
          <EventApprovalTracking accessToken={accessToken} event={request.event} historyOnly />
        </div>
      )}
    </>
  )
}
