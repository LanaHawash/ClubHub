import EmptyScene from './EmptyScene'
import {
  useRef,
  useState,
} from 'react'

import {
  Bell,
  CalendarCheck,
  Trash2,
  Wallet,
} from 'lucide-react'

import { cx } from '../utils/uiStyles'
import { Choice, Pill } from '../staff/ClubAdminUI'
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

import {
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

function NoticeRow({
  notice,
  busy,
  updating,
  onRead,
  onOpen,
  onDelete,
}: {
  notice: EventNotification
  busy: boolean
  updating: boolean
  onRead: () => void
  onOpen?: () => void
  onDelete: () => void
}) {
  const Icon = /PAYMENT|REFUND/.test(notice.kind) ? Wallet : CalendarCheck
  return (
    <li className={cx('group relative flex gap-3 rounded-2xl p-4 transition',
      notice.isRead ? 'bg-paper/60' : 'bg-paper ring-1 ring-rose/40')}>
      <div className="flex min-w-0 flex-1 gap-3 text-left">
        <button type="button" onClick={onRead} disabled={busy || notice.isRead}
          aria-label={notice.isRead ? 'Read' : `Mark "${notice.title}" as read`}
          title={notice.isRead ? 'Read' : updating ? 'Updating…' : 'Mark as read'}
          className={cx('mt-0.5 grid size-9 shrink-0 place-items-center rounded-full',
          notice.isRead ? 'bg-paper-2' : 'bg-rose text-white')}>
          <Icon size={16} />
        </button>
        <div className="min-w-0 flex-1 break-words text-left">
  <button
    type="button"
    disabled={!onOpen || busy}
    onClick={onOpen}
    title={onOpen ? 'Open details' : undefined}
    className={cx(
      'block break-words text-left text-sm leading-snug',
      onOpen && !busy && 'cursor-pointer hover:underline',
      notice.isRead ? 'font-medium' : 'font-bold',
    )}
  >
    {notice.title}
  </button>

  <span className="mt-0.5 block text-sm text-ink-2">
    {notice.body}
  </span>

  <time
    dateTime={notice.createdAt}
    className="mt-1 block font-mono text-[10px] uppercase tracking-wider text-ink-2/70"
  >
    {formatEventDeadline(notice.createdAt)}
  </time>
</div>
      </div>
      <button
  type="button"
  disabled={busy}
  onClick={onDelete}
  aria-label={`Delete notification: ${notice.title}`}
  title="Delete notification"
  className="h-fit rounded-full p-1.5 text-ink-2 transition hover:bg-rose-soft hover:text-rose disabled:cursor-not-allowed disabled:opacity-60"
>
  <Trash2 size={14} aria-hidden="true" />
</button>
    </li>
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
  const items = data?.items ?? []

  function renderNotice(notification: EventNotification) {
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
  busy={busy}
  updating={updating}
  onRead={read}
  onOpen={canOpen ? open : undefined}
  onDelete={() => void handleDelete(notification.id)}
/>
    )
  }

  return (
    <section className={club ? 'min-w-0' : 'min-w-0 rounded-3xl border border-ink/10 bg-card p-5'}>
      {!club && (
        <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
          <h2 className="flex items-center gap-2 font-display text-3xl">
            <Bell
              size={20}
              className="text-rose"
            />

            Notifications
          </h2>

          {unreadCount !== null && (
            <span className="rounded-full bg-rose-soft px-3 py-1 text-xs font-semibold">
              {unreadCount} unread
            </span>
          )}
        </div>
      )}

      {club ? (
        <div role="group" aria-label="Which notifications" className="mb-3.5 flex flex-wrap gap-2.5">
          {filters.map(filter => (
            <Choice key={filter.value} active={state === filter.value} onClick={() => changeFilter(filter.value)}>
              {filter.label}
            </Choice>
          ))}
        </div>
      ) : (
      <div className="mb-4 flex flex-wrap gap-2">
        {filters.map(filter => (
          <button
            key={filter.value}
            type="button"
            aria-pressed={
              state === filter.value
            }
            onClick={() =>
              changeFilter(filter.value)
            }
            className={`rounded-full px-3.5 py-1.5 text-sm font-semibold ${
              state === filter.value
                ? 'bg-ink text-paper'
                : 'bg-paper-2'
            }`}
          >
            {filter.label}
          </button>
        ))}

        <button
          type="button"
          disabled={loading}
          onClick={refresh}
          className="ml-auto text-sm font-semibold underline disabled:opacity-40"
        >
          Refresh
        </button>
      </div>
      )}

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

      {!error && data && club && (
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

      {!error && data && !club && (
        <ul className="max-h-[min(45dvh,24rem)] space-y-2 overflow-y-auto overscroll-contain p-0.5">
          {items.map(renderNotice)}
        </ul>
      )}

      {(!club || pageCount > 1) && (
      <div className="mt-5 flex flex-wrap items-center justify-between gap-2">
        <button
          type="button"
          disabled={loading || page <= 1}
          onClick={() =>
            setPage(current => current - 1)
          }
          className="rounded-full border border-ink/20 px-3 py-2 text-xs font-semibold disabled:opacity-30"
        >
          Previous
        </button>

        <span className="text-xs text-ink-2">
          Page {page} of {pageCount}
        </span>

        <button
          type="button"
          disabled={
            loading || page >= pageCount
          }
          onClick={() =>
            setPage(current => current + 1)
          }
          className="rounded-full border border-ink/20 px-3 py-2 text-xs font-semibold disabled:opacity-30"
        >
          Next
        </button>
      </div>
      )}
    </section>
  )
}
