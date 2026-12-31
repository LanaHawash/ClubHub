import Mini from '../components/Mini'
import {
  useCallback,
  useEffect,
  useState,
} from 'react'

import type {
  PendingEventRevisionDecision,
} from '../api/eventRevisions.types'

import {
  useEventAdminResource,
} from '../hooks/useEventAdminResource'

import { loadClubDecisions } from '../utils/clubRevisionDecisions'

import { formatAdminDate } from '../utils/clubAdminFormat'

import { Pill } from './ClubAdminUI'

import EventRevisionDecisionPanel from './EventRevisionDecisionPanel'

type Props = {
  accessToken: string
  clubId: string
  onCount?: (count: number) => void
}

const PAGE_SIZE = 20

export default function EventRevisionInbox(props: Props) {
  return <DecisionInbox
    key={JSON.stringify([props.accessToken, props.clubId])}
    {...props}
  />
}

function DecisionInbox({
  accessToken,
  clubId,
  onCount,
}: Props) {
  const [page, setPage] = useState(1)

  const [selected, setSelected] =
    useState<PendingEventRevisionDecision | null>(null)

  const load = useCallback(
    (signal: AbortSignal) => loadClubDecisions(accessToken, clubId, signal),
    [accessToken, clubId],
  )

  const {
    data,
    loading,
    error,
    refresh,
  } = useEventAdminResource(
    JSON.stringify([
      accessToken,
      clubId,
    ]),
    load,
  )

  const collection = data?.items ?? []

  const maxPage = Math.max(
    1,
    Math.ceil(
      (data?.total ?? 0) / PAGE_SIZE,
    ),
  )

  const visiblePage = data ? Math.min(page, maxPage) : page
  if (visiblePage !== page) setPage(visiblePage)
  const items = collection.slice((visiblePage - 1) * PAGE_SIZE, visiblePage * PAGE_SIZE)

  const count = error ? null : data?.total ?? null
  useEffect(() => {
    if (count !== null) onCount?.(count)
  }, [count, onCount])

  function onDecisionChanged() {
    setPage(1)
    refresh()
  }

  return (
    <div className="space-y-5">
      {loading && (
        <p role="status" className="px-1 py-4 text-ink-2">Loading event changes…</p>
      )}
      {error && (
        <div role="alert" className="rounded-[26px] border border-rose/30 bg-card p-6">
          <p className="text-[#6e1630]">{error}</p>
          <Pill tone="ghost" className="mt-3" onClick={refresh}>Try again</Pill>
        </div>
      )}
      {!loading && !error && items.length === 0 && (
        <div className="flex flex-col items-center rounded-[26px] border border-ink/10 bg-card px-6 pb-11 pt-10 text-center">
          <Mini name="calendar" className="w-[250px] max-w-full" />
          <p className="mt-[18px] font-display text-[40px] leading-none">Every event is settled</p>
          <p className="mt-2 text-ink-2">No event changes need your answer.</p>
        </div>
      )}
      {items.length > 0 && (
        <ul className="space-y-3">
          {items.map(item => (
            <li
              key={JSON.stringify([item.revisionId, item.clubId])}
              className="flex flex-wrap items-center gap-4 rounded-[26px] border border-ink/10 bg-card p-6"
            >
              <div className="min-w-0 flex-[1_1_280px]">
                <p className="text-ink-2">The organizer wants to change an event you co-host</p>
                <h2 className="mt-1.5 break-words font-display text-[32px] leading-none">{item.eventTitle}</h2>
                <p className="mt-2 text-sm text-ink-2">Sent {formatAdminDate(item.submittedAt)}</p>
              </div>
              <Pill aria-label={`Review the change to ${item.eventTitle}`} onClick={() => setSelected(item)}>
                Review change
              </Pill>
            </li>
          ))}
        </ul>
      )}
      {maxPage > 1 && (
        <div className="flex items-center gap-3">
          <Pill tone="ghost" disabled={page <= 1} onClick={() => setPage(n => n - 1)}>Previous</Pill>
          <span className="text-sm">Page {page} of {maxPage}</span>
          <Pill tone="ghost" disabled={page >= maxPage} onClick={() => setPage(n => n + 1)}>Next</Pill>
        </div>
      )}

      {selected && (
        <EventRevisionDecisionPanel
          key={JSON.stringify([
            accessToken,
            selected.eventId,
            selected.revisionId,
            selected.clubId,
          ])}
          accessToken={accessToken}
          clubId={selected.clubId ?? undefined}
          eventId={selected.eventId}
          revisionId={selected.revisionId}
          onChanged={onDecisionChanged}
          onClose={() => setSelected(null)}
        />
      )}
    </div>
  )
}
