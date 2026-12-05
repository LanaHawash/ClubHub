import {
  useEffect,
  useMemo,
  useState,
} from 'react'

import {
  CalendarDays,
  CalendarPlus,
  Trash2,
  Video,
} from 'lucide-react'

import {
  deleteEvent,
  getManagedEvents,
} from '../api/events'

import type {
  ManagementEvent,
} from '../api/events.types'

import {
  eventSortTime,
  formatEventDate,
  formatEventTime,
  isPastEvent,
} from '../utils/eventDates'

import {
  Btn,
  Chip,
  Empty,
  PageHead,
  StatusChip,
  cx,
} from './EventAdminUI'

import EventRegistrationProgress from './EventRegistrationProgress'

type Props = {
  accessToken: string
  clubId: string
  onCreate?: () => void
  onOpen?: (event: ManagementEvent) => void
  onEdit?: (event: ManagementEvent) => void
}

type Tab =
  | 'upcoming'
  | 'review'
  | 'past'

const labels = {
  upcoming: 'Upcoming',
  review: 'Drafts & review',
  past: 'Past',
} as const

async function loadAllEvents(
  accessToken: string,
  clubId: string,
  signal: AbortSignal,
): Promise<ManagementEvent[]> {
  const limit = 100

  const first = await getManagedEvents(
    accessToken,
    clubId,
    {
      page: 1,
      limit,
    },
    signal,
  )

  const items = [...first.items]

  const pages = Math.ceil(
    first.total / limit,
  )

  for (
    let page = 2;
    page <= pages;
    page++
  ) {
    const next = await getManagedEvents(
      accessToken,
      clubId,
      {
        page,
        limit,
      },
      signal,
    )

    items.push(...next.items)
  }

  return Array.from(
    new Map(
      items.map(event => [
        event.id,
        event,
      ]),
    ).values(),
  )
}

export default function ClubAdminEvents({
  accessToken,
  clubId,
  onCreate,
  onOpen,
  onEdit,
}: Props) {
  const [events, setEvents] =
    useState<ManagementEvent[]>([])

  const [tab, setTab] =
    useState<Tab>('upcoming')

  const [loading, setLoading] =
    useState(true)

  const [refreshing, setRefreshing] =
    useState(false)

  const [error, setError] =
    useState('')

  const [actionError, setActionError] =
    useState('')

  const [retry, setRetry] =
    useState(0)

  const [deletingId, setDeletingId] =
    useState<string | null>(null)

  const [now, setNow] =
    useState(() => new Date())

  useEffect(() => {
    const controller =
      new AbortController()

    let requestInProgress = false
    let initial = true

    setLoading(true)
    setError('')
    setEvents([])

    async function load() {
      if (
        controller.signal.aborted ||
        requestInProgress
      ) {
        return
      }

      requestInProgress = true

      if (!initial) {
        setRefreshing(true)
      }

      try {
        const result =
          await loadAllEvents(
            accessToken,
            clubId,
            controller.signal,
          )

        if (!controller.signal.aborted) {
          setEvents(result)
          setError('')
          setNow(new Date())
        }
      } catch (cause) {
        if (!controller.signal.aborted) {
          setError(
            cause instanceof Error
              ? cause.message
              : 'Unable to load events.',
          )
        }
      } finally {
        requestInProgress = false

        if (!controller.signal.aborted) {
          initial = false

          setLoading(false)
          setRefreshing(false)
        }
      }
    }

    void load()

    const interval = window.setInterval(
      () => {
        if (
          document.visibilityState === 'visible'
        ) {
          void load()
        }
      },
      15000,
    )

    function onFocus() {
      void load()
    }

    window.addEventListener(
      'focus',
      onFocus,
    )

    return () => {
      controller.abort()

      window.clearInterval(interval)

      window.removeEventListener(
        'focus',
        onFocus,
      )
    }
  }, [
    accessToken,
    clubId,
    retry,
  ])

  const tabs = useMemo(() => {
    return {
      upcoming: events.filter(
        event =>
          event.status === 'PUBLISHED' &&
          !isPastEvent(event, now),
      ),

      review: events.filter(
        event =>
          [
            'DRAFT',
            'AWAITING_COLLABORATORS',
            'PENDING_APPROVAL',
            'REJECTED',
          ].includes(event.status) ||
          (
            event.status === 'CANCELLED' &&
            !isPastEvent(event, now)
          ),
      ),

      past: events.filter(
        event =>
          [
            'PUBLISHED',
            'CANCELLED',
          ].includes(event.status) &&
          isPastEvent(event, now),
      ),
    }
  }, [
    events,
    now,
  ])

  const list = useMemo(() => {
    return [...tabs[tab]].sort(
      (a, b) => {
        const aTime = eventSortTime(a)
        const bTime = eventSortTime(b)

        if (aTime === bTime) {
          return a.id.localeCompare(b.id)
        }

        return tab === 'past'
          ? bTime - aTime
          : aTime - bTime
      },
    )
  }, [
    tabs,
    tab,
  ])

  async function handleDelete(
    event: ManagementEvent,
  ) {
    if (
      !event.permissions.canDelete ||
      deletingId
    ) {
      return
    }

    const confirmed = window.confirm(
      `Delete "${event.title}"? This draft cannot be recovered.`,
    )

    if (!confirmed) {
      return
    }

    setDeletingId(event.id)
    setActionError('')

    try {
      await deleteEvent(
        accessToken,
        event.id,
        event.revision,
      )

      setEvents(current =>
        current.filter(
          item => item.id !== event.id,
        ),
      )

      setRetry(current => current + 1)
    } catch (cause) {
      setActionError(
        cause instanceof Error
          ? cause.message
          : 'Unable to delete the draft.',
      )
    } finally {
      setDeletingId(null)
    }
  }

  function openEvent(
    event: ManagementEvent,
  ) {
    onOpen?.(event)
  }

  function editOrManage(
    event: ManagementEvent,
  ) {
    if (
      event.permissions.canEdit &&
      onEdit
    ) {
      onEdit(event)

      return
    }

    onOpen?.(event)
  }

  function reviewDescription(
    event: ManagementEvent,
  ) {
    if (event.status === 'DRAFT') {
      return 'Not submitted yet.'
    }

    if (
      event.status === 'AWAITING_COLLABORATORS'
    ) {
      return 'Waiting for collaboration consent or submission requirements.'
    }

    if (
      event.status === 'PENDING_APPROVAL'
    ) {
      return 'Waiting on the required supervisors and the Deanship.'
    }

    if (event.status === 'REJECTED') {
      const rejection =
        event.currentApprovals.find(
          approval =>
            approval.status === 'REJECTED' &&
            approval.note,
        )

      return (
        rejection?.note ||
        'Changes are required before resubmission.'
      )
    }

    return 'This event has been cancelled.'
  }

  return (
    <>
      <PageHead
        eyebrow="Events"
        title="Your events"
        sub="Create, review and manage everything your club hosts."
        action={
          <Btn
            onClick={onCreate}
            disabled={!onCreate}
          >
            <CalendarPlus size={17} />

            New event
          </Btn>
        }
      />

      <div
        className="mb-6 flex flex-wrap gap-2"
        role="tablist"
        aria-label="Event status"
      >
        {(
          Object.keys(labels) as Tab[]
        ).map(k => (
          <button
            key={k}
            type="button"
            role="tab"
            aria-selected={tab === k}
            onClick={() => setTab(k)}
            className={cx(
              'rounded-full px-4 py-2 text-sm font-semibold transition',

              tab === k
                ? 'bg-ink text-paper'
                : 'border border-ink/20 hover:bg-ink/10',
            )}
          >
            {labels[k]}

            <span className="ml-1 opacity-60">
              {loading ? '—' : tabs[k].length}
            </span>
          </button>
        ))}
      </div>

      {actionError && (
        <p
          role="alert"
          className="mb-4 rounded-2xl bg-rose-soft p-4 text-sm text-[#8a1f47]"
        >
          {actionError}
        </p>
      )}

      {loading ? (
        <div
          role="status"
          className="rounded-3xl border-2 border-dashed border-ink/20 p-10 text-center text-ink-2"
        >
          Loading events…
        </div>
      ) : error ? (
        <div
          role="alert"
          className="rounded-3xl border border-rose/30 bg-card p-6"
        >
          <p className="font-semibold">
            Couldn't load events.
          </p>

          <p className="mt-2 text-sm text-ink-2">
            {error}
          </p>

          <Btn
            className="mt-4"
            size="sm"
            onClick={() =>
              setRetry(current => current + 1)
            }
          >
            Retry
          </Btn>
        </div>
      ) : list.length === 0 ? (
        <Empty
          title="Nothing here yet"
          body={
            tab === 'upcoming'
              ? 'Published events appear here once all required approvals are in.'
              : 'No events in this list.'
          }
          action={
            tab === 'upcoming' && (
              <Btn
                onClick={onCreate}
                disabled={!onCreate}
              >
                Create event
              </Btn>
            )
          }
        />
      ) : (
        <ul
          className="space-y-3"
          aria-busy={refreshing}
        >
          {list.map(e => {
            const published =
              e.status === 'PUBLISHED'

            const cancelled =
              e.status === 'CANCELLED'

            return (
              <li
                key={e.id}
                className="flex flex-col gap-4 rounded-3xl border border-ink/10 bg-card p-4 sm:flex-row sm:items-center"
              >
                {e.imageUrl ? (
                  <img
                    src={e.imageUrl}
                    alt=""
                    className="h-24 w-full rounded-2xl object-cover sm:w-36"
                  />
                ) : (
                  <div className="grid h-24 w-full shrink-0 place-items-center rounded-2xl bg-paper-2 text-ink-2 sm:w-36">
                    <CalendarDays size={28} />
                  </div>
                )}

                <button
                  type="button"
                  disabled={!onOpen}
                  onClick={() => openEvent(e)}
                  className="min-w-0 flex-1 text-left"
                >
                  <div className="flex flex-wrap items-center gap-2">
                    <StatusChip
                      status={e.status}
                    />

                    {e.deliveryMode === 'ONLINE' && (
                      <Chip className="bg-lilac text-plum">
                        <Video size={12} />

                        Online
                      </Chip>
                    )}

                    {e.managementRole === 'COLLABORATOR' && (
                      <Chip className="bg-paper-2 text-ink-2">
                        Collaboration
                      </Chip>
                    )}
                  </div>

                  <p className="mt-2 truncate font-display text-3xl leading-none">
                    {e.title}
                  </p>

                  <p className="mt-1 text-sm text-ink-2">
                    {formatEventDate(e)}

                    {' · '}

                    {formatEventTime(e)}

                    {' · '}

                    {e.location || 'Location TBA'}
                  </p>

                    {published || cancelled ? (
                    <EventRegistrationProgress
                        capacity={e.capacity}
                        registrationOpen={e.registrationOpen}
                        isFree={e.isFree}

                        // TODO(Sprint 9): Connect confirmed registration
                        // count from the event registration statistics API.
                        confirmedCount={null}
                    />
                    ) : (
                    <p className="mt-3 text-sm text-ink-2">
                      {reviewDescription(e)}
                    </p>
                  )}
                </button>

                <div className="flex gap-2 sm:flex-col">
                  <Btn
                    size="sm"
                    v="ghost"
                    disabled={
                      e.permissions.canEdit
                        ? !onEdit && !onOpen
                        : !onOpen
                    }
                    onClick={() =>
                      editOrManage(e)
                    }
                  >
                    {e.permissions.canEdit
                      ? 'Edit'
                      : 'Manage'}
                  </Btn>

                  {e.permissions.canDelete && (
                    <Btn
                      size="sm"
                      v="ghost"
                      disabled={
                        deletingId !== null
                      }
                      onClick={() =>
                        void handleDelete(e)
                      }
                      aria-label="Delete draft"
                    >
                      <Trash2 size={14} />
                    </Btn>
                  )}
                </div>
              </li>
            )
          })}
        </ul>
      )}
    </>
  )
}