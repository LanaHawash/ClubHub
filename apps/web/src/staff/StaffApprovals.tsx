import { WaitingRows } from '../components/PageLoading'
import EmptyScene from '../components/EmptyScene'
import { useRef, useState } from 'react'

import { approveEvent, EventApiError, rejectEvent } from '../api/events'
import type { StaffApprovalDecision } from '../api/eventApprovals.types'
import { useEventClubDirectory } from '../hooks/useEventClubDirectory'
import { useKept } from '../hooks/useKept'
import type { StaffEventApprovalsData } from '../hooks/useStaffEventApprovals'
import type { StaffRequestsData } from '../hooks/useStaffRequests'
import { formatAdminDate } from '../utils/clubAdminFormat'
import {
  otherAnswers,
  requestKinds,
  requestLine,
  withCoHosts,
  type EventRequest,
  type StaffRequest,
  type StaffRequestKind,
} from '../utils/staffRequests'
import { AdminHead, AdminMessage, Choice, DateTile, Pager, Pill } from './ClubAdminUI'
import { Chip } from './EventAdminUI'
import StaffReview from './StaffReview'

type Props = {
  accessToken: string
  accountId: string
  isDeanship: boolean
  approvals: StaffEventApprovalsData
  requests: StaffRequestsData
  /** The request being reviewed, if any. */
  selected: string | null
  onSelect: (key: string | null) => void
}

const DECISIONS_PER_PAGE = 10

function RequestCard({ request, accountId, isDeanship, clubName, onReview }: {
  request: StaffRequest
  accountId: string
  isDeanship: boolean
  clubName: (id: string) => string
  onReview: () => void
}) {
  const kind = requestKinds[request.kind]
  const answers = otherAnswers(request, accountId, isDeanship, clubName)
  return (
    <li className="grid grid-cols-[66px_minmax(0,1fr)] items-center gap-x-4 gap-y-3.5 rounded-[26px] border border-ink/10 bg-card p-[18px] sm:grid-cols-[84px_minmax(0,1fr)_auto] sm:gap-x-6 sm:pr-6">
      <span className="self-start sm:hidden"><DateTile eventId={request.eventId} date={request.date} /></span>
      <span className="hidden sm:block"><DateTile eventId={request.eventId} date={request.date} size={84} /></span>
      <div className="min-w-0">
        <Chip className={kind.tone}>{kind.label}</Chip>
        <h2 className="mt-1.5 break-words font-display text-[32px] leading-none">{request.title}</h2>
        <p className="mt-1.5 text-ink-2">{withCoHosts(request)}</p>
        <p className="mt-0.5 break-words">{requestLine(request)}</p>
        {answers.length > 0 && (
          <ul className="mt-2 flex flex-wrap gap-2">
            {answers.map(item => <li key={item.id}><Chip className={item.tone}>{item.text}</Chip></li>)}
          </ul>
        )}
      </div>
      <Pill className="max-sm:col-span-2" aria-label={`Review: ${request.title}`} onClick={onReview}>Review</Pill>
    </li>
  )
}

function DecisionRow({ decision, clubName }: {
  decision: StaffApprovalDecision
  clubName: (id: string) => string | undefined
}) {
  const approved = decision.status === 'APPROVED'
  const { title, organizerClubId } = decision.proposalSnapshot ?? {}
  const club = typeof organizerClubId === 'string' ? clubName(organizerClubId) : undefined
  const published = approved && decision.isCurrent && decision.event.status === 'PUBLISHED'
  const earlier = Boolean(decision.supersededAt) || !decision.isCurrent
  return (
    <li className="flex flex-wrap items-center gap-x-4 gap-y-2 border-b border-ink/10 py-4">
      <div className="min-w-0 flex-[1_1_320px] max-sm:basis-full">
        <p className="break-words text-[17px] font-bold">{typeof title === 'string' ? title : 'Event'}</p>
        {club && <p className="text-sm text-ink-2">{club}</p>}
        {earlier && <p className="text-sm text-ink-2">For an earlier version of the event</p>}
        {decision.note && (
          <p className="mt-1 whitespace-pre-wrap break-words">Your note: {decision.note}</p>
        )}
      </div>
      <Chip className={approved ? 'bg-mint text-[#16342a]' : 'bg-rose-soft text-[#6e1630]'}>
        {published ? 'Published' : approved ? 'Approved' : 'Sent back'}
      </Chip>
      <span className="text-sm text-ink-2 sm:w-32 sm:text-right">{formatAdminDate(decision.decidedAt)}</span>
    </li>
  )
}

export default function StaffApprovals({
  accessToken, accountId, isDeanship, approvals, requests, selected, onSelect,
}: Props) {
  const [tab, setTab] = useState<'waiting' | 'decided'>('waiting')
  const [kind, setKind] = useState<StaffRequestKind | 'all'>('all')
  const [page, setPage] = useState(1)
  const [busy, setBusy] = useState(false)
  const [message, setMessage] = useState<{ text: string; failed?: boolean } | null>(null)
  const [sendError, setSendError] = useState('')
  const lock = useRef(false)

  const { clubs } = useEventClubDirectory()
  const knownClub = (id: string) => clubs.find(club => club.id === id)?.name
  const clubName = (id: string) => knownClub(id) ?? 'Another club'

  const { items, loading, error, refresh } = requests
  const { decisions } = approvals

  // Reloading must not close the review page, or a note being written is lost.
  const found = items.find(item => item.key === selected)
  const kept = useKept(found)
  const reviewing = found ?? (loading && kept?.key === selected ? kept : null)

  function finish(text: string) {
    setMessage({ text })
    setSendError('')
    setTab('waiting')
    onSelect(null)
    refresh()
  }

  function open(key: string) {
    setMessage(null)
    setSendError('')
    onSelect(key)
  }

  async function decide(request: EventRequest, decision: 'approve' | 'reject', note = '') {
    if (lock.current || approvals.loading) return
    setMessage(null)
    setSendError('')

    const { approval } = request
    const latest = approvals.pending.find(item =>
      item.approvalId === approval.approvalId &&
      item.expectedRevision === approval.expectedRevision &&
      item.expectedRound === approval.expectedRound)
    if (!latest || !(decision === 'approve' ? latest.canApprove : latest.canReject)) {
      setMessage({ text: 'This event changed. Look at the latest version before you decide.', failed: true })
      onSelect(null)
      refresh()
      return
    }
    if (decision === 'reject' && (!note || note.length > 2000)) return

    lock.current = true
    setBusy(true)
    const version = {
      expectedRevision: approval.expectedRevision,
      expectedRound: approval.expectedRound,
    }
    try {
      if (decision === 'approve') {
        await approveEvent(accessToken, request.eventId, version)
        finish(`Approved: ${request.title}.`)
      } else {
        await rejectEvent(accessToken, request.eventId, { ...version, note })
        finish(`Sent back: ${request.title}.`)
      }
    } catch (cause) {
      if (cause instanceof EventApiError && cause.status === 409) {
        setMessage({ text: 'This event changed. Look at the latest version before you decide.', failed: true })
        onSelect(null)
        refresh()
      } else {
        // Shown beside the buttons, so what was written stays in place.
        setSendError(cause instanceof Error ? cause.message : 'Your answer could not be saved.')
      }
    } finally {
      lock.current = false
      setBusy(false)
    }
  }

  const notice = message && (
    <AdminMessage failed={message.failed} className="mt-5">{message.text}</AdminMessage>
  )

  if (selected && reviewing) {
    return (
      <StaffReview
        key={reviewing.key}
        accessToken={accessToken}
        accountId={accountId}
        isDeanship={isDeanship}
        request={reviewing}
        busy={busy || approvals.loading}
        error={sendError}
        onApprove={request => void decide(request, 'approve')}
        onSendBack={(request, note) => void decide(request, 'reject', note)}
        onDecided={finish}
        onBack={() => onSelect(null)}
      />
    )
  }

  const kinds: StaffRequestKind[] = isDeanship ? ['event', 'change', 'cancellation'] : ['event', 'change']
  const shown = kind === 'all' ? items : items.filter(item => item.kind === kind)
  const pages = Math.max(1, Math.ceil(decisions.length / DECISIONS_PER_PAGE))
  const visiblePage = Math.min(page, pages)
  const known = (count: number, failed: string) => (loading || failed ? '—' : count)

  return (
    <>
      <AdminHead
        eyebrow="Approvals"
        title={tab === 'waiting' ? 'Waiting for' : 'What you'}
        em={tab === 'waiting' ? 'your answer' : 'decided'}
        action={<Pill tone="ghost" disabled={loading} onClick={refresh}>Refresh</Pill>}
      />
      {notice}
      {selected && !loading && !error && !message && (
        <AdminMessage className="mt-5">That request is not waiting for you any more.</AdminMessage>
      )}

      <div role="group" aria-label="Approvals" className="mt-6 flex flex-wrap gap-2.5">
        {([['waiting', `Waiting · ${known(items.length, error)}`],
          ['decided', `My decisions · ${known(decisions.length, approvals.error)}`]] as const).map(([value, label]) => (
          <Choice
            key={value}
            active={tab === value}
            onClick={() => {
              setTab(value)
              setMessage(null)
            }}
          >
            {label}
          </Choice>
        ))}
      </div>

      {loading && <WaitingRows className="mt-5" label="Loading approvals" />}

      {!loading && error && (tab === 'waiting' || approvals.error) && (
        <div role="alert" className="mt-5 rounded-[26px] border border-rose/30 bg-card p-6">
          <p className="font-semibold">Some requests could not be loaded.</p>
          <p className="text-[#6e1630]">{error}</p>
          <Pill tone="ghost" className="mt-3" onClick={refresh}>Try again</Pill>
        </div>
      )}

      {!loading && tab === 'waiting' && (
        <>
          <div role="group" aria-label="Kind of request" className="mt-5 flex flex-wrap gap-2">
            {(['all', ...kinds] as const).map(value => (
              <Choice key={value} active={kind === value} onClick={() => setKind(value)}>
                {value === 'all' ? 'Everything' : requestKinds[value].plural}
                {' · '}
                {value === 'all' ? items.length : items.filter(item => item.kind === value).length}
              </Choice>
            ))}
          </div>
          {shown.length > 0 ? (
            <ul className="mt-4 space-y-3">
              {shown.map(request => (
                <RequestCard
                  key={request.key}
                  request={request}
                  accountId={accountId}
                  isDeanship={isDeanship}
                  clubName={clubName}
                  onReview={() => open(request.key)}
                />
              ))}
            </ul>
          ) : !error && (
            <EmptyScene
              className="mt-4"
              scene="tea"
              size="lg"
              title="All caught up"
              text="Nothing is waiting for you here. Enjoy your tea."
            />
          )}
        </>
      )}

      {!loading && tab === 'decided' && !approvals.error && (
        <div className="mt-5 rounded-[26px] border border-ink/10 bg-card px-5 py-2 sm:px-6">
          {decisions.length === 0 ? (
            <EmptyScene
              bare
              className="pb-8 pt-4"
              scene="album"
              title="The album is still empty"
              text="You have not decided anything yet."
            />
          ) : (
            <>
              <ul>
                {decisions
                  .slice((visiblePage - 1) * DECISIONS_PER_PAGE, visiblePage * DECISIONS_PER_PAGE)
                  .map(decision => <DecisionRow key={decision.id} decision={decision} clubName={knownClub} />)}
              </ul>
              {pages > 1 && (
                <div className="flex justify-end py-3.5">
                  <Pager page={visiblePage} pages={pages} onPage={setPage} label="decisions" />
                </div>
              )}
            </>
          )}
        </div>
      )}
    </>
  )
}
