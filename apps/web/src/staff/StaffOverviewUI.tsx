import EmptyScene from '../components/EmptyScene'
import { useId, type ReactNode } from 'react'

import type { StaffRequestsData } from '../hooks/useStaffRequests'
import { requestKinds, withCoHosts } from '../utils/staffRequests'
import { cx } from '../utils/uiStyles'
import { AdminHead, DateTile, Pill } from './ClubAdminUI'
import { Chip } from './EventAdminUI'

const SHOWN = 4

type Box = { label: string; value: ReactNode; hint: string }

export type SideRow = { id: string; name: string; note: string; onOpen: () => void }

/** The start page of the Deanship and of supervisors. */
export default function StaffOverviewUI({
  eyebrow, hello, requests, boxes, money, error, onRetry, side, onOpenApprovals, onReview,
}: {
  eyebrow: string
  hello: string
  requests: StaffRequestsData
  /** Clubs, members and upcoming events, in that order. */
  boxes: [Box, Box, Box]
  /** What the clubs hold together. */
  money: ReactNode
  error: string
  onRetry: () => void
  side: { title: string; loading: boolean; empty: string; rows: SideRow[] }
  onOpenApprovals: () => void
  onReview: (requestKey: string) => void
}) {
  const sideId = useId()
  const waitingId = useId()
  const { items, loading, error: requestsError, refresh } = requests
  const tones = ['border border-ink/10 bg-card', 'bg-lilac text-plum', 'bg-mint text-[#16342a]']
  const box = 'min-w-0 rounded-3xl px-4 py-4 sm:px-[22px] sm:py-5'
  const number = 'mt-3.5 block font-display text-5xl leading-none'

  return (
    <>
      <AdminHead eyebrow={eyebrow} title="Good to see you," em={hello} />

      <div className="mt-7 grid grid-cols-2 gap-3 sm:gap-4 xl:grid-cols-4">
        <button
          type="button"
          onClick={onOpenApprovals}
          className={cx(box, 'admin-lift bg-plum text-left text-paper')}
        >
          <span className="block font-bold">Waiting for you</span>
          <span className={cx(number, 'text-butter')}>{loading || requestsError ? '—' : items.length}</span>
          <span className="mt-1.5 block text-sm">to decide</span>
        </button>
        {boxes.map((item, index) => (
          <div key={item.label} className={cx(box, tones[index])}>
            <p className="font-bold">{item.label}</p>
            <p className={number}>{item.value}</p>
            <p className="mt-1.5 text-sm">{item.hint}</p>
          </div>
        ))}
      </div>

      {error && (
        <div role="alert" className="mt-4 flex flex-wrap items-center gap-3 rounded-[22px] bg-rose-soft px-5 py-3 text-[#6e1630]">
          <p className="min-w-0 flex-1">{error}</p>
          <Pill tone="ghost" onClick={onRetry}>Try again</Pill>
        </div>
      )}

      {money}

      <div className="mt-4 flex flex-wrap items-stretch gap-4">
        <section
          aria-labelledby={waitingId}
          className="min-w-0 flex-[3_1_440px] rounded-[26px] border-2 border-[#e3b42f] bg-[#e6ecf8] px-5 pb-3 pt-6 max-sm:basis-full sm:px-6"
        >
          <div className="flex items-center justify-between gap-3">
            <h2 id={waitingId} className="font-display text-3xl leading-none">Waiting for your decision</h2>
            <Pill tone="ghost" aria-label="See all approvals" onClick={onOpenApprovals}>See all</Pill>
          </div>
          {loading ? (
            <p role="status" className="mt-3.5 border-t border-[#e3b42f] py-4">Loading approvals…</p>
          ) : (
            <>
              {requestsError && (
                <div role="alert" className="mt-3.5 border-t border-[#e3b42f] py-4">
                  <p>Some requests could not be loaded.</p>
                  <Pill tone="ghost" className="mt-3" onClick={refresh}>Try again</Pill>
                </div>
              )}
              {!requestsError && items.length === 0 && (
                <EmptyScene
                  bare
                  beside
                  size="sm"
                  className="mt-3.5 border-t border-[#e3b42f] py-3"
                  scene="tea"
                  title="All caught up"
                  text="Nothing is waiting for you. Enjoy your tea."
                />
              )}
              <ul className="mt-3.5">
                {items.slice(0, SHOWN).map(request => (
                  <li key={request.key} className="flex flex-wrap items-center gap-x-3.5 gap-y-2.5 border-t border-[#e3b42f] py-3">
                    <DateTile eventId={request.eventId} date={request.date} size={52} />
                    <div className="min-w-0 flex-[1_1_180px]">
                      <p className="break-words text-[17px] font-bold">{request.title}</p>
                      <p className="mt-0.5 flex flex-wrap items-center gap-x-2 gap-y-1 text-sm">
                        <Chip className={requestKinds[request.kind].tone}>{requestKinds[request.kind].label}</Chip>
                        {withCoHosts(request)}
                      </p>
                    </div>
                    <Pill aria-label={`Review: ${request.title}`} onClick={() => onReview(request.key)}>Review</Pill>
                  </li>
                ))}
              </ul>
              {items.length > SHOWN && (
                <p className="border-t border-[#e3b42f] py-3 text-sm">And {items.length - SHOWN} more.</p>
              )}
            </>
          )}
        </section>

        <section
          aria-labelledby={sideId}
          className="min-w-0 flex-[2_1_300px] rounded-[26px] border border-ink/10 bg-card px-5 pb-3 pt-6 max-sm:basis-full sm:px-6"
        >
          <h2 id={sideId} className="flex min-h-11 items-center font-display text-3xl leading-none">{side.title}</h2>
          {side.rows.length === 0 ? (
            <p role={side.loading ? 'status' : undefined} className="mt-3.5 border-t border-ink/10 py-4 text-ink-2">
              {side.loading ? 'Loading…' : side.empty}
            </p>
          ) : (
            <ul className="mt-3.5">
              {side.rows.map(row => (
                <li key={row.id} className="border-t border-ink/10">
                  <button
                    type="button"
                    onClick={row.onOpen}
                    className="flex min-h-[58px] w-full items-center justify-between gap-3.5 py-2 text-left hover:underline focus-visible:outline-3 focus-visible:outline-rose"
                  >
                    <strong className="min-w-0 break-words">{row.name}</strong>
                    <span className="shrink-0 text-ink-2">{row.note}</span>
                  </button>
                </li>
              ))}
            </ul>
          )}
        </section>
      </div>
    </>
  )
}
