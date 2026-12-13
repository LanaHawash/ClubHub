import {
  useRef,
  useState,
} from 'react'

import {
  Bell,
  CheckCheck,
} from 'lucide-react'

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

type NotificationResource =
  ReturnType<typeof useEventNotifications>

type Props = {
  accessToken: string
  notifications: NotificationResource
  context: NotificationContext
  onTargetChanged?: () => void
  onOpenDetails?: (notification: EventNotification) => void
}

const filters: {
  value: NotificationFilter
  label: string
}[] = [
  { value: 'ALL', label: 'All' },
  { value: 'UNREAD', label: 'Unread' },
  { value: 'READ', label: 'Read' },
]

export default function DashboardNotifications({
  accessToken,
  notifications,
  context,
  onTargetChanged,
  onOpenDetails,
}: Props) {
  const [selectedNotification, setSelectedNotification] =
  useState<EventNotification | null>(null)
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
      await markEventNotificationRead(
        accessToken,
        notificationId,
      )

      refreshAfterAction()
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

  return (
    <section className="min-w-0 rounded-3xl border border-ink/10 bg-card p-5">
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
          <div className="rounded-2xl bg-paper p-6 text-center text-sm text-ink-2">
            <Bell
              size={24}
              className="mx-auto mb-3 opacity-40"
            />

            {state === 'UNREAD'
              ? 'No unread event notifications.'
              : state === 'READ'
                ? 'No read event notifications.'
                : 'No event notifications yet.'}
          </div>
        )}

      {!error && data && (
        <ul className="space-y-3">
          {data.items.map(notification => (
            <li
              key={notification.id}
              className={`rounded-2xl border p-4 ${
                notification.isRead
                  ? 'border-ink/10 bg-paper'
                  : 'border-rose/40 bg-card'
              }`}
            >
              <div className="flex items-start gap-2">
                {!notification.isRead && (
                  <span className="mt-2 size-2 shrink-0 rounded-full bg-rose" />
                )}

                <h3 className="min-w-0 break-words text-sm font-semibold">
                  {notification.title}
                </h3>
              </div>

              <p className="mt-2 whitespace-pre-wrap break-words text-sm leading-relaxed text-ink-2">
                {notification.body}
              </p>

              <p className="mt-3 text-xs text-ink-2">
                {formatEventDeadline(
                  notification.createdAt,
                )}
              </p>

              {isNotificationUuid(notification.eventId) &&
  parseEventNotificationTarget(
    notification.targetReference,
  ) && (
    <button
      type="button"
      disabled={busyId !== null}
      className="mr-4 mt-3 rounded-full bg-ink px-4 py-2 text-xs font-semibold text-paper disabled:opacity-40"
     onClick={() => {
  if (onOpenDetails) {
    onOpenDetails(notification)
  } else {
    setSelectedNotification(notification)
  }
}}
    >
      Open details
    </button>
  )}

              {!notification.isRead && (
                <button
                  type="button"
                  disabled={busyId !== null}
                  onClick={() =>
                    void markRead(notification.id)
                  }
                  className="mt-3 inline-flex items-center gap-2 text-xs font-semibold underline disabled:opacity-40"
                >
                  <CheckCheck size={15} />

                  {busyId === notification.id
                    ? 'Updating...'
                    : 'Mark as read'}
                </button>
              )}
            </li>
          ))}
        </ul>
      )}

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
    </section>
  )
}