import EmptyScene from './EmptyScene'
import {
  useRef,
  useState,
} from 'react'

import {
  CalendarCheck,
  ChevronLeft,
  ChevronRight,
  RotateCw,
  Trash2,
  Wallet,
} from 'lucide-react'

import { cx } from '../utils/uiStyles'
import { Choice, Pill } from '../staff/ClubAdminUI'
import Mini from './Mini'
import EventNotificationDestination
  from './EventNotificationDestination'

import type {
  NotificationContext,
} from './EventNotificationDestination'

import type {
  EventNotification,
} from '../api/eventParticipation.types'

import {
  parseEventNotificationTarget,
  isNotificationUuid,
} from '../utils/eventNotificationTarget'

import {
  markEventNotificationRead,
  markPersonalNotificationRead,
  deleteEventNotification,
} from '../api/events'

import {
  useEventNotifications,
} from '../hooks/useEventNotifications'

import type {
  NotificationFilter,
} from '../hooks/useEventNotifications'

import { useFoldingItems } from '../hooks/useFoldingItems'

import {
  EVENT_TIME_ZONE,
  formatEventDeadline,
} from '../utils/eventDates'
import {
  resolvePersonalNotificationTarget,
} from '../utils/personalNotificationTarget'
type NotificationResource =
  ReturnType<typeof useEventNotifications>

type Props = {
  accessToken: string
  notifications: NotificationResource
  context: NotificationContext
  onTargetChanged?: () => void
  onOpenDetails?: (notification: EventNotification) => void
  initialNotification?: EventNotification | null
}

const filters: {
  value: NotificationFilter
  label: string
}[] = [
  { value: 'ALL', label: 'All' },
  { value: 'UNREAD', label: 'Unread' },
  { value: 'READ', label: 'Read' },
]

const shortDate = new Intl.DateTimeFormat('en-GB', {
  timeZone: EVENT_TIME_ZONE, day: 'numeric', month: 'short',
})

function howLongAgo(value: string) {
  const minutes = Math.floor((Date.now() - Date.parse(value)) / 60_000)
  if (minutes < 1) return 'Now'
  if (minutes < 60) return `${minutes} min`
  if (minutes < 24 * 60) return `${Math.floor(minutes / 60)} h`
  return shortDate.format(new Date(value))
}

function newestFirst(a: EventNotification, b: EventNotification) {
  return Date.parse(b.createdAt) - Date.parse(a.createdAt)
}

function NoticeRow({
  notice,
  leaving,
  busy,
  updating,
  onRead,
  onOpen,
  onDelete,
}: {
  notice: EventNotification
  leaving: boolean
  busy: boolean
  updating: boolean
  onRead: () => void
  onOpen?: () => void
  onDelete: () => void
}) {
  const Icon = /PAYMENT|REFUND/.test(notice.kind) ? Wallet : CalendarCheck
  return (
    <li className="fold-row" data-leaving={leaving || undefined} inert={leaving}>
      <div>
        <div className="flex items-start gap-3 border-b border-ink/10 py-[11px]">
          <button
            type="button"
            onClick={onRead}
            disabled={busy || notice.isRead}
            aria-label={notice.isRead ? 'Read' : `Mark "${notice.title}" as read`}
            title={notice.isRead ? 'Read' : updating ? 'Updating…' : 'Mark as read'}
            className={cx(
              'grid size-10 shrink-0 place-items-center rounded-full transition-colors duration-300',
              notice.isRead ? 'bg-paper-2 text-ink-2' : 'bg-lilac text-plum',
            )}
          >
            <Icon size={17} aria-hidden="true" />
          </button>
          <div className="min-w-0 flex-1 break-words leading-snug">
            <button
              type="button"
              disabled={!onOpen || busy}
              onClick={onOpen}
              title={onOpen ? 'Open details' : undefined}
              className={cx(
                'block w-full break-words text-left text-[15px]',
                onOpen && !busy && 'cursor-pointer hover:underline',
                notice.isRead ? 'font-medium' : 'font-bold',
              )}
            >
              {notice.title}
            </button>
            <p className="text-sm text-ink-2">{notice.body}</p>
          </div>
          <time
            dateTime={notice.createdAt}
            title={formatEventDeadline(notice.createdAt)}
            className="whitespace-nowrap text-[13px] leading-[22px] text-ink-2"
          >
            {howLongAgo(notice.createdAt)}
          </time>
          <button
            type="button"
            disabled={busy}
            onClick={onDelete}
            aria-label={`Delete notification: ${notice.title}`}
            title="Delete notification"
            className="grid h-10 w-8 shrink-0 place-items-center rounded-full text-ink-2 transition hover:bg-rose-soft hover:text-rose disabled:cursor-not-allowed disabled:opacity-60"
          >
            <Trash2 size={16} aria-hidden="true" />
          </button>
        </div>
      </div>
    </li>
  )
}


function WaitingRows() {
  return (
    <div aria-hidden="true" className="mini-pulse">
      {[0, 1, 2, 3, 4].map(row => (
        <div key={row} className="flex gap-3 py-3">
          <span className="size-10 shrink-0 rounded-full bg-paper-2" />
          <span className="flex-1">
            <span className="block h-3.5 w-[70%] rounded-lg bg-paper-2" />
            <span className="mt-2 block h-3 w-[45%] rounded-lg bg-paper-2" />
          </span>
        </div>
      ))}
    </div>
  )
}

export default function DashboardNotifications({
  accessToken,
  notifications,
  context,
  onTargetChanged,
  onOpenDetails,
  initialNotification = null,
}: Props) {
  const [selectedNotification, setSelectedNotification] =
  useState<EventNotification | null>(initialNotification)
  const [busyId, setBusyId] =
    useState<string | null>(null)

  const [actionError, setActionError] =
    useState<string | null>(null)

  const lock = useRef(false)

  const {
    data,
    loading,
    error,
    refresh,
    page,
    setPage,
    pageCount,
    state,
    changeFilter,
    unreadCount,
    refreshAfterAction,
  } = notifications

  const rows = useFoldingItems(
    data?.items ?? null,
    JSON.stringify([accessToken, page]),
    newestFirst,
  )

  async function markRead(
  notificationId: string,
) {
  if (lock.current) return

  lock.current = true
  setBusyId(notificationId)
  setActionError(null)

  try {
    const markNotificationRead =
      notifications.scope.context === 'PERSONAL'
        ? markPersonalNotificationRead
        : markEventNotificationRead

    await markNotificationRead(
      accessToken,
      notificationId,
      notifications.scope,
    )

    if (context.mode === 'student' && state === 'ALL') {
      refresh()
    } else {
      refreshAfterAction()
    }
  } catch (cause) {
    setActionError(
      cause instanceof Error
        ? cause.message
        : 'Unable to update notification.',
    )
  } finally {
    lock.current = false
    setBusyId(null)
  }
}
  async function handleDelete(
  notificationId: string,
) {
  if (lock.current) return

  lock.current = true
  setBusyId(notificationId)
  setActionError(null)

  try {
    await deleteEventNotification(
  accessToken,
  notificationId,
  notifications.scope,
)

    refreshAfterAction()
  } catch (cause) {
    setActionError(
      cause instanceof Error
        ? cause.message
        : 'Unable to delete notification.',
    )
  } finally {
    lock.current = false
    setBusyId(null)
  }
}

  // Club administrators have read a notification once they open it.
  function openForClub(notification: EventNotification) {
    setSelectedNotification(notification)
    if (!notification.isRead) void markRead(notification.id)
  }

if (selectedNotification) {
  return (
    <EventNotificationDestination
      key={JSON.stringify([
        accessToken,
        selectedNotification.id,
      ])}
      accessToken={accessToken}
      notification={selectedNotification}
      context={context}
      onClose={() =>
        setSelectedNotification(null)
      }
      onChanged={() => {
        refresh()
        onTargetChanged?.()
      }}
    />
  )
}

  const club = context.mode === 'club-admin'

  function renderNotice(notification: EventNotification, leaving: boolean) {
   const target =
  parseEventNotificationTarget(notification.targetReference)

const canOpenEvent =
  isNotificationUuid(notification.eventId) &&
  target !== null

const canOpenPersonal =
  context.mode === 'student' &&
  notifications.scope.context === 'PERSONAL' &&
  Boolean(onOpenDetails) &&
  resolvePersonalNotificationTarget(notification) !== null

const canOpen = canOpenEvent || canOpenPersonal
    const open = () => {
      if (onOpenDetails) onOpenDetails(notification)
      else setSelectedNotification(notification)
    }
    const busy = busyId !== null
    const updating = busyId === notification.id
    const read = () => void markRead(notification.id)

    return (
     <NoticeRow
  key={notification.id}
  notice={notification}
  leaving={leaving}
  busy={busy}
  updating={updating}
  onRead={read}
  onOpen={canOpen ? open : undefined}
  onDelete={() => void handleDelete(notification.id)}
/>
    )
  }

  if (club) {
    return (
      <section className="min-w-0">
        <div role="group" aria-label="Which notifications" className="mb-3.5 flex flex-wrap gap-2.5">
          {filters.map(filter => (
            <Choice key={filter.value} active={state === filter.value} onClick={() => changeFilter(filter.value)}>
              {filter.label}
            </Choice>
          ))}
        </div>

      {loading && (
        <p role="status" className="py-4 text-sm text-ink-2">
          Loading notifications...
        </p>
      )}

      {error && (
        <div role="alert" className="rounded-2xl bg-rose-soft p-4 text-sm">
          <p>{error}</p>

          <button
            type="button"
            className="mt-2 font-semibold underline"
            onClick={refresh}
          >
            Retry
          </button>
        </div>
      )}

      {actionError && (
        <p role="alert" className="mb-3 text-sm text-rose">
          {actionError}
        </p>
      )}

      {!loading &&
        !error &&
        data?.items.length === 0 && (
          <EmptyScene
            scene="asleep"
            size="sm"
            bare
            className="rounded-2xl bg-paper px-5 pb-6 pt-3"
            title="Shh, all quiet"
           text={state === 'UNREAD'
  ? 'No unread notifications.'
  : state === 'READ'
    ? 'No read notifications.'
    : 'No notifications yet.'}
          />
        )}

      {!error && data && (
        <ul className="space-y-2.5">
          {data.items.map(notification => {
            const canOpen = isNotificationUuid(notification.eventId) &&
              parseEventNotificationTarget(notification.targetReference) !== null
            return (
              <li
                key={notification.id}
                className={cx(
                  'flex flex-wrap items-center gap-x-4 gap-y-3 rounded-[22px] border border-ink/10 px-5 py-4',
                  notification.isRead ? 'bg-transparent' : 'bg-card',
                )}
              >
                <span
                  aria-hidden="true"
                  className={cx('size-3 shrink-0 rounded-full', notification.isRead ? 'bg-ink/15' : 'bg-rose')}
                />
                <div className="min-w-0 flex-[1_1_300px] break-words">
                  <h3 className="text-[17px] font-bold">
                    {notification.title}
                    {!notification.isRead && <span className="sr-only"> (new)</span>}
                  </h3>
                  <p className="whitespace-pre-wrap">{notification.body}</p>
                  <p className="text-[13px] text-ink-2">{formatEventDeadline(notification.createdAt)}</p>
                </div>
                {!notification.isRead && (
                  <Pill tone="ghost" disabled={busyId !== null} onClick={() => void markRead(notification.id)}>
                    {busyId === notification.id ? 'Updating…' : 'Mark as read'}
                  </Pill>
                )}
                {canOpen && (
                  <Pill
                    disabled={busyId !== null}
                    aria-label={`Open: ${notification.title}`}
                    onClick={() => onOpenDetails ? onOpenDetails(notification) : openForClub(notification)}
                  >
                    Open
                  </Pill>
                )}
                <button
                  type="button"
                  disabled={busyId !== null}
                  onClick={() => void handleDelete(notification.id)}
                  aria-label={`Delete notification: ${notification.title}`}
                  title="Delete notification"
                  className="rounded-full p-2 text-ink-2 transition hover:bg-rose-soft hover:text-rose disabled:cursor-not-allowed disabled:opacity-60"
                >
                  <Trash2 size={16} aria-hidden="true" />
                </button>
              </li>
            )
          })}
        </ul>
      )}

      {pageCount > 1 && (
        <div className="mt-5 flex flex-wrap items-center justify-between gap-2">
          <button
            type="button"
            disabled={loading || page <= 1}
            onClick={() => setPage(current => current - 1)}
            className="rounded-full border border-ink/20 px-3 py-2 text-xs font-semibold disabled:opacity-30"
          >
            Previous
          </button>

          <span className="text-xs text-ink-2">
            Page {page} of {pageCount}
          </span>

          <button
            type="button"
            disabled={loading || page >= pageCount}
            onClick={() => setPage(current => current + 1)}
            className="rounded-full border border-ink/20 px-3 py-2 text-xs font-semibold disabled:opacity-30"
          >
            Next
          </button>
        </div>
      )}
      </section>
    )
  }

  // While a filter loads, the rows that already fit it stay where they are.
  const shown = rows.map(row => ({
    ...row,
    leaving: row.leaving || (
      loading &&
      state !== 'ALL' &&
      row.item.isRead !== (state === 'READ')
    ),
  }))
  const quiet = !loading && !error && data?.items.length === 0
  const waiting = loading && shown.every(row => row.leaving)

  return (
    <section className="student-panel flex min-w-0 flex-col overflow-hidden rounded-[26px] border border-ink/10 bg-card p-5">
      <div className="flex items-center gap-2.5">
        <h2 className="min-w-0 flex-1 font-display text-[32px] leading-none">Notifications</h2>

        {unreadCount !== null && unreadCount > 0 && (
          <span className="whitespace-nowrap rounded-full bg-mint px-3 py-1 text-[13px] font-semibold text-[#16342a]">
            {unreadCount} unread
          </span>
        )}

        <button
          type="button"
          disabled={loading}
          onClick={refresh}
          aria-label="Refresh"
          title="Refresh"
          className="grid size-10 shrink-0 place-items-center rounded-full border border-ink transition hover:bg-paper-2 disabled:opacity-40"
        >
          <RotateCw size={16} aria-hidden="true" />
        </button>
      </div>

      <div role="group" aria-label="Which notifications" className="mt-3.5 flex flex-wrap gap-1.5">
        {filters.map(filter => (
          <button
            key={filter.value}
            type="button"
            aria-pressed={state === filter.value}
            onClick={() => changeFilter(filter.value)}
            className={cx(
              'min-h-10 rounded-full px-4 text-sm font-semibold transition-colors duration-200',
              state === filter.value ? 'bg-plum text-paper' : 'border border-ink/20 bg-card hover:bg-paper-2',
            )}
          >
            {filter.label}
          </button>
        ))}
      </div>

      {actionError && (
        <p role="alert" className="mt-3 text-sm text-[#6e1630]">
          {actionError}
        </p>
      )}

      {error ? (
        <div role="alert" className="flex min-h-0 flex-1 flex-col items-center justify-center text-center">
          <Mini name="purse" className="w-36" />
          <p className="mb-3.5 mt-3.5 font-bold">{error}</p>
          <button
            type="button"
            onClick={refresh}
            className="min-h-11 rounded-full bg-plum px-5 text-sm font-semibold text-paper"
          >
            Try again
          </button>
        </div>
      ) : (
        <div
          tabIndex={0}
          role="region"
          aria-label="Your notifications"
          className="gold-scroll mt-2.5 min-h-0 flex-1 overflow-y-auto overscroll-contain pr-1.5"
        >
          {loading && <p role="status" className="sr-only">Loading notifications...</p>}
          <ul key={page}>
            {shown.map(row => renderNotice(row.item, row.leaving))}
          </ul>
          {waiting && <WaitingRows />}
          {quiet && (
            <EmptyScene
              scene="asleep"
              size="sm"
              bare
              className="anim-rise px-5 pt-8"
              title={state === 'UNREAD'
                ? 'Nothing unread'
                : state === 'READ'
                  ? 'Nothing read yet'
                  : 'All quiet here'}
            />
          )}
        </div>
      )}

      {pageCount > 1 && (
        <div className="flex items-center justify-between pt-2.5">
          <button
            type="button"
            disabled={loading || page <= 1}
            onClick={() => setPage(current => current - 1)}
            aria-label="Previous"
            title="Previous page"
            className="grid size-11 place-items-center rounded-full border border-ink transition hover:bg-paper-2 disabled:opacity-30"
          >
            <ChevronLeft size={17} aria-hidden="true" />
          </button>
          <span className="text-sm text-ink-2">Page {page} of {pageCount}</span>
          <button
            type="button"
            disabled={loading || page >= pageCount}
            onClick={() => setPage(current => current + 1)}
            aria-label="Next"
            title="Next page"
            className="grid size-11 place-items-center rounded-full border border-ink transition hover:bg-paper-2 disabled:opacity-30"
          >
            <ChevronRight size={17} aria-hidden="true" />
          </button>
        </div>
      )}
    </section>
  )
}
