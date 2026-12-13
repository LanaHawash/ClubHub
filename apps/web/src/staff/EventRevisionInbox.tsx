import {
  useCallback,
  useState,
} from 'react'

import {
  getPendingEventRevisionDecisions,
} from '../api/events'

import type {
  PendingEventRevisionDecision,
} from '../api/eventRevisions.types'

import {
  useEventAdminResource,
} from '../hooks/useEventAdminResource'

import EventRevisionDecisionPanel from './EventRevisionDecisionPanel'

import {
  Btn,
  Chip,
  Panel,
} from './EventAdminUI'

type Props = {
  accessToken: string
  accountId?: string
  clubId?: string
}

const PAGE_SIZE = 20

function decisionKey(item: PendingEventRevisionDecision) {
  return JSON.stringify([item.kind, item.revisionId, item.clubId])
}

async function loadClubDecisions(accessToken: string, clubId: string, signal: AbortSignal) {
  const read = (page: number) =>
    getPendingEventRevisionDecisions(accessToken, { page, limit: 100 }, signal)

  // Offset pages have no snapshot token. Check the account-wide collection
  // before filtering and allow one restart if decisions moved between pages.
  for (let attempt = 0; attempt < 2; attempt++) {
    signal.throwIfAborted()
    const first = await read(1)
    const pages = Math.max(1, Math.ceil(first.total / first.limit))
    if (!Number.isSafeInteger(pages)) throw new Error('Invalid decision count.')

    const decisions = new Map<string, PendingEventRevisionDecision>()
    for (let index = 1; index <= pages; index++) {
      signal.throwIfAborted()
      const batch = index === 1 ? first : await read(index)
      if (batch.total !== first.total || batch.limit !== first.limit || batch.page !== index) break
      for (const item of batch.items) decisions.set(decisionKey(item), item)
    }
    if (decisions.size !== first.total) continue

    if (pages > 1) {
      signal.throwIfAborted()
      const check = await read(1)
      if (check.total !== first.total || check.items.length !== first.items.length ||
        check.items.some((item, i) => item.round !== first.items[i].round ||
          decisionKey(item) !== decisionKey(first.items[i]))) {
        continue
      }
    }

    const items = [...decisions.values()].filter(
      item => item.kind === 'COLLABORATION' && item.clubId === clubId,
    )
    return { ...first, items, total: items.length }
  }
  throw new Error('Pending decisions changed while loading. Refresh to try again.')
}

function formatDate(value: string | null) {
  if (!value) return '—'

  const date = new Date(value)

  if (Number.isNaN(date.getTime())) {
    return '—'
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

export default function EventRevisionInbox(props: Props) {
  return <DecisionInbox
    key={JSON.stringify([props.accessToken, props.accountId, props.clubId])}
    {...props}
  />
}

function DecisionInbox({
  accessToken,
  accountId,
  clubId,
}: Props) {
  const [page, setPage] = useState(1)

  const [selected, setSelected] =
    useState<PendingEventRevisionDecision | null>(null)

  // Local page changes reuse the full club collection.
  const serverPage = clubId ? 1 : page
  const load = useCallback(
    (signal: AbortSignal) => clubId
      ? loadClubDecisions(accessToken, clubId, signal)
      : getPendingEventRevisionDecisions(
          accessToken, { page: serverPage, limit: PAGE_SIZE }, signal,
        ),
    [accessToken, clubId, serverPage],
  )

  const {
    data,
    loading,
    error,
    refresh,
  } = useEventAdminResource(
    JSON.stringify([
      accessToken,
      accountId,
      clubId,
      serverPage,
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

  const visiblePage = clubId && data ? Math.min(page, maxPage) : page
  if (visiblePage !== page) setPage(visiblePage)
  const items = clubId
    ? collection.slice((visiblePage - 1) * PAGE_SIZE, visiblePage * PAGE_SIZE)
    : collection.filter(item => item.kind === 'APPROVAL')

  function onDecisionChanged() {
    setPage(1)
    refresh()
  }

  return (
    <div className="space-y-5">
      <Panel
        title="Material revision requests"
        action={
          <Btn
            v="ghost"
            size="sm"
            disabled={loading}
            onClick={refresh}
          >
            Refresh
          </Btn>
        }
      >
        <div className="flex flex-wrap items-center gap-2">
          <Chip className="bg-butter">
            {loading || error
              ? '—'
              : data?.total ?? 0}
            {' pending'}
          </Chip>
        </div>

        <p className="mt-3 text-sm text-ink-2">
          Outstanding material revision decisions
          assigned to your current administrative
          or staff role.
        </p>

        {loading && (
          <p role="status" className="mt-4 text-sm">
            Loading pending decisions…
          </p>
        )}

        {error && (
          <p
            role="alert"
            className="mt-4 rounded-xl bg-rose-soft p-3 text-sm"
          >
            {error}
          </p>
        )}

        {!loading &&
          !error &&
          items.length === 0 && (
            <p className="mt-4 text-sm text-ink-2">
              No pending material revision decisions.
            </p>
          )}

        {!error && (
          <div className="mt-4 space-y-3">
            {items.map(item => (
              <article
                key={JSON.stringify([
                  item.revisionId,
                  item.clubId,
                ])}
                className="rounded-2xl border border-ink/10 p-4"
              >
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <h3 className="font-semibold">
                    {item.eventTitle}
                  </h3>

                  <Chip className="bg-lilac/40">
                    {item.kind === 'COLLABORATION'
                      ? 'Collaboration'
                      : 'Staff approval'}
                  </Chip>
                </div>

                <p className="mt-3 text-sm">
                  Proposed revision{' '}
                  {item.proposedRevision}
                </p>

                <p className="mt-1 text-xs text-ink-2">
                  Based on published revision{' '}
                  {item.baseRevision}
                </p>

                <p className="mt-2 text-xs text-ink-2">
                  Submitted{' '}
                  {formatDate(item.submittedAt)}
                </p>

                <Btn
                  className="mt-3"
                  size="sm"
                  v="ghost"
                  onClick={() =>
                    setSelected(item)
                  }
                >
                  Review proposal
                </Btn>
              </article>
            ))}
          </div>
        )}

        <div className="mt-5 flex flex-wrap items-center justify-between gap-3">
          <p className="text-sm text-ink-2">
            Page {page} of {maxPage}
          </p>

          <div className="flex gap-2">
            <Btn
              size="sm"
              v="ghost"
              disabled={
                loading || page <= 1
              }
              onClick={() =>
                setPage(n =>
                  Math.max(1, n - 1),
                )
              }
            >
              Previous
            </Btn>

            <Btn
              size="sm"
              v="ghost"
              disabled={
                loading ||
                error !== null && Boolean(error) ||
                page >= maxPage
              }
              onClick={() =>
                setPage(n => n + 1)
              }
            >
              Next
            </Btn>
          </div>
        </div>
      </Panel>

      {selected && (
        <EventRevisionDecisionPanel
          key={JSON.stringify([
            accessToken,
            selected.eventId,
            selected.revisionId,
            selected.clubId,
          ])}
          accessToken={accessToken}
          accountId={accountId}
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
