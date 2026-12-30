import EmptyScene from '../components/EmptyScene'
import {
  useEffect,
  useMemo,
  useState,
} from 'react'

import { Plus, Trash2 } from 'lucide-react'
import { useConfirmation } from '../components/ConfirmationProvider'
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
  hasEventEnded,
  isPastEvent,
} from '../utils/eventDates'

import { cx } from '../utils/uiStyles'
import { AdminHead, Choice, DateTile, Pill, SeatBar } from './ClubAdminUI'
import { Btn, Chip, StatusChip } from './EventAdminUI'

import { useRequestState } from '../hooks/useRequestState'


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
  review: 'In review',
  past: 'Past',
} as const

const emptyLists = {
  upcoming: {
    scene: 'easel',
    title: 'A blank canvas',
    text: 'Your next event starts here. What will it be?',
  },
  review: {
    scene: 'tea',
    title: 'All caught up',
    text: 'No event is being written or waiting for approval.',
  },
  past: {
    scene: 'album',
    title: 'The album is still empty',
    text: 'Once your events have happened, you can look back at them here.',
  },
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

const confirmAction = useConfirmation()
  const [tab, setTab] =
    useState<Tab>('upcoming')

  const [refreshing, setRefreshing] =
    useState(false)

  const [actionError, setActionError] =
    useState('')

  const [retry, setRetry] =
    useState(0)

  const [deletingId, setDeletingId] =
    useState<string | null>(null)

  const [now, setNow] =
    useState(() => new Date())

    const {
  data,
  loading,
  error,
  succeed: setEvents,
  fail: setEventsFailure,
} = useRequestState<ManagementEvent[]>(
  JSON.stringify([
    accessToken,
    clubId,
    retry,
  ]),
)

const events = useMemo(
  () => data ?? [],
  [data],
)

 useEffect(() => {
  const controller = new AbortController()

  let requestInProgress = false
  let initial = true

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
      const result = await loadAllEvents(
        accessToken,
        clubId,
        controller.signal,
      )

      if (!controller.signal.aborted) {
        setEvents(result)
        setNow(new Date())
      }
    } catch (cause) {
      if (!controller.signal.aborted) {
        setEventsFailure(
          cause instanceof Error
            ? cause.message
            : 'Unable to load events.',
        )
      }
    } finally {
      requestInProgress = false

      if (!controller.signal.aborted) {
        initial = false
        setRefreshing(false)
      }
    }
  }

  void load()

  const interval = window.setInterval(() => {
    if (document.visibilityState === 'visible') {
      void load()
    }
  }, 15000)

  function onFocus() {
    void load()
  }

  window.addEventListener('focus', onFocus)

  return () => {
    controller.abort()
    window.clearInterval(interval)
    window.removeEventListener('focus', onFocus)
  }
}, [
  accessToken,
  clubId,
  retry,
  setEvents,
  setEventsFailure,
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
            !hasEventEnded(event, now)
          ),
      ),

     past: events.filter(
  event =>
    (
      event.status === 'PUBLISHED' &&
      isPastEvent(event, now)
    ) ||
    (
      event.status === 'CANCELLED' &&
      hasEventEnded(event, now)
    ),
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

    const confirmed = await confirmAction(
  `Delete "${event.title}"? This draft cannot be recovered.`,
  {
    title: 'Delete event draft?',
    confirmLabel: 'Delete',
    destructive: true,
  },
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
      return 'Waiting for the invited clubs, or for missing details.'
    }

    if (
      event.status === 'PENDING_APPROVAL'
    ) {
      return 'Waiting for the supervisor and the Deanship.'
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
      <AdminHead
        eyebrow="Events"
        title="Everything your club"
        em="hosts"
        action={
          <Pill className="min-h-[50px] px-6 text-base" onClick={onCreate} disabled={!onCreate}>
            <Plus size={17} aria-hidden="true" /> New event
          </Pill>
        }
      />

      <div role="group" aria-label="Which events" className="mb-5 mt-6 flex flex-wrap gap-2.5">
        {(Object.keys(labels) as Tab[]).map(key => (
          <Choice key={key} active={tab === key} onClick={() => setTab(key)}>
            {labels[key]} · {loading ? '—' : tabs[key].length}
          </Choice>
        ))}
      </div>

      {actionError && (
        <p
          role="alert"
          className="mb-4 rounded-2xl bg-rose-soft p-4 text-sm text-[#6e1630]"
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
        <EmptyScene
          {...emptyLists[tab]}
          size="lg"
        >
          {tab === 'upcoming' && (
            <Btn onClick={onCreate} disabled={!onCreate}>
              Create event
            </Btn>
          )}
        </EmptyScene>
      ) : (
        <ul className="space-y-3.5" aria-busy={refreshing}>
          {list.map(event => {
            const live = event.status === 'PUBLISHED' || event.status === 'CANCELLED'
            const taken = event.confirmedAttendeeCount ?? null
            const editable = event.permissions.canEdit
            const action = editable ? 'Edit' : tab === 'past' ? 'Open' : 'Manage'
            return (
              <li
                key={event.id}
                className="grid grid-cols-[84px_minmax(0,1fr)] items-center gap-x-6 gap-y-3.5 rounded-[26px] border border-ink/10 bg-card py-[18px] pl-[18px] pr-6 lg:min-h-[122px] lg:grid-cols-[84px_minmax(0,1fr)_210px_104px]"
              >
                <DateTile eventId={event.id} date={event.startsAt ?? event.startDate} size={84} />
                <button
                  type="button"
                  disabled={!onOpen}
                  onClick={() => openEvent(event)}
                  className="min-w-0 rounded-lg text-left focus-visible:outline-3 focus-visible:outline-offset-4 focus-visible:outline-rose"
                >
                  <span className="flex flex-wrap items-center gap-1.5">
                    <StatusChip status={event.status} />
                    {event.managementRole === 'COLLABORATOR' && (
                      <Chip className="bg-lilac text-plum">Co-hosted</Chip>
                    )}
                  </span>
                  <span className="mt-2 block break-words font-display text-3xl leading-none">{event.title}</span>
                  <span className="mt-1.5 block text-sm text-ink-2">
                    {formatEventDate(event)}, {formatEventTime(event)} ·{' '}
                    {event.location || (event.deliveryMode === 'ONLINE' ? 'Online' : 'Place to be announced')}
                  </span>
                </button>
                <div className="col-span-2 min-w-0 text-sm lg:col-span-1">
                  {!live ? (
                    <p className="break-words">{reviewDescription(event)}</p>
                  ) : event.registrationOpen ? (
                    <>
                      {event.capacity !== null && (
                        <SeatBar taken={taken} capacity={event.capacity} />
                      )}
                      <p className={cx(event.capacity !== null && 'mt-2')}>
                        <strong>{taken ?? '—'}</strong>
                        {event.capacity !== null && ` of ${event.capacity}`} registered
                      </p>
                    </>
                  ) : (
                    <>
                      <strong>Open to everyone</strong>
                      <p className="mt-0.5 text-ink-2">No registration</p>
                    </>
                  )}
                </div>
                <div className="col-span-2 flex gap-2 lg:col-span-1 lg:flex-col">
                  <Pill
                    className="flex-1"
                    disabled={editable ? !onEdit && !onOpen : !onOpen}
                    aria-label={`${action} ${event.title}`}
                    onClick={() => editOrManage(event)}
                  >
                    {action}
                  </Pill>
                  {event.permissions.canDelete && (
                    <Pill
                      tone="ghost"
                      className="flex-1"
                      disabled={deletingId !== null}
                      aria-label={`Delete draft ${event.title}`}
                      onClick={() => void handleDelete(event)}
                    >
                      <Trash2 size={15} aria-hidden="true" /> Delete
                    </Pill>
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