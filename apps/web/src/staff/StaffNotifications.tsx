import EmptyScene from '../components/EmptyScene'
import { useRef, useState } from 'react'
import { Trash2 } from 'lucide-react'

import {
  markEventNotificationRead,
  deleteEventNotification,
} from '../api/events'
import type { EventNotification } from '../api/eventParticipation.types'
import EventNotificationDestination from '../components/EventNotificationDestination'
import type { useEventNotifications } from '../hooks/useEventNotifications'
import { useStaffNotificationEvents } from '../hooks/useStaffNotificationEvents'
import type { StaffRequestsData } from '../hooks/useStaffRequests'
import { formatAdminDate } from '../utils/clubAdminFormat'
import { isNotificationUuid, parseEventNotificationTarget } from '../utils/eventNotificationTarget'
import { cx } from '../utils/uiStyles'
import { AdminHead, AdminMessage, Choice, Pager, Pill } from './ClubAdminUI'

type Props = {
  accessToken: string
  accountId: string
  notifications: ReturnType<typeof useEventNotifications>
  requests: StaffRequestsData
  onReview: (requestKey: string) => void
}

const SENTENCES: Record<string, string> = {
  MATERIAL_REVISION_APPROVAL_REQUESTED: 'The club wants to change this event.',
  MATERIAL_REVISION_SUBMITTED: 'The club wants to change this event.',
  MATERIAL_REVISION_APPLIED: 'The approved change is now live.',
  MATERIAL_REVISION_REJECTED: 'The change was turned down. The event stays as it was.',
  MATERIAL_REVISION_WITHDRAWN: 'The club took its change back. The event stays as it was.',
  CANCELLATION_REQUESTED: 'The club asks to cancel this event.',
  CANCELLATION_RECOMMENDED: 'Cancelling this event was recommended.',
  CANCELLATION_RECOMMENDATION_FORWARDED: 'The club passed on a recommendation to cancel this event.',
  CANCELLATION_RECOMMENDATION_DECLINED: 'The club said no to a recommendation to cancel this event.',
  CANCELLATION_REQUEST_APPROVED: 'The request to cancel this event was approved.',
  CANCELLATION_REQUEST_DECLINED: 'The request to cancel was declined. The event goes ahead.',
  EVENT_CANCELLED: 'This event was cancelled.',
}

const ASKING = new Set([
  'MATERIAL_REVISION_APPROVAL_REQUESTED',
  'CANCELLATION_REQUESTED',
  'CANCELLATION_RECOMMENDED',
  'CANCELLATION_RECOMMENDATION_FORWARDED',
])

/** The key of the request a notification is about, as used on the approvals page. */
function requestKey(notice: EventNotification) {
  const target = parseEventNotificationTarget(notice.targetReference)
  if (target?.kind === 'event-revision') return `change:${target.id}`
  if (target?.kind === 'event-cancellation') return `cancellation:${target.id}`
  return null
}

export default function StaffNotifications({
  accessToken, accountId, notifications, requests, onReview,
}: Props) {
  const [opened, setOpened] = useState<EventNotification | null>(null)
  const [busyId, setBusyId] = useState<string | null>(null)
  const [actionError, setActionError] = useState('')
const lock = useRef(false)
  const {
    data, loading, error, refresh, page, setPage, pageCount,
    state, changeFilter, unreadCount, refreshAfterAction,
  } = notifications
  const items = data?.items ?? []
  const events = useStaffNotificationEvents(accessToken, items.map(item => item.eventId))

 async function markRead(id: string) {
  if (lock.current) return

  lock.current = true
  setBusyId(id)
  setActionError('')

  try {
    await markEventNotificationRead(accessToken, id)

    if (state === 'ALL') refresh()
    else refreshAfterAction()
  } catch (cause) {
    setActionError(
      cause instanceof Error
        ? cause.message
        : 'The notification could not be updated.',
    )
  } finally {
    lock.current = false
    setBusyId(null)
  }
}

async function handleDelete(id: string) {
  if (lock.current) return

  lock.current = true
  setBusyId(id)
  setActionError('')

  try {
    await deleteEventNotification(accessToken, id)

    refreshAfterAction()
  } catch (cause) {
    setActionError(
      cause instanceof Error
        ? cause.message
        : 'The notification could not be deleted.',
    )
  } finally {
    lock.current = false
    setBusyId(null)
  }
}

  if (opened) {
    return (
      <EventNotificationDestination
        key={opened.id}
        accessToken={accessToken}
        notification={opened}
        context={{ mode: 'staff', accountId }}
        onClose={() => setOpened(null)}
        onChanged={() => {
          refresh()
          requests.refresh()
        }}
      />
    )
  }

  const waiting = new Set(requests.items.map(item => item.key))
  const groups = [
    { title: 'Needs your answer', items: [] as EventNotification[] },
    { title: 'For your information', items: [] as EventNotification[] },
  ]
  for (const item of items) {
    const key = requestKey(item)
    // Once answered, the same notification is only a record of what happened.
    const asks = ASKING.has(item.kind) || item.kind === 'CANCELLATION_RECOMMENDATION_DECLINED'
    const needsAnswer = asks && key !== null &&
      (waiting.has(key) || (Boolean(requests.error) && ASKING.has(item.kind)))
    groups[needsAnswer ? 0 : 1].items.push(item)
  }
  const ready = !loading && !requests.loading && events.ready

  return (
    <>
      <AdminHead
        eyebrow="Notifications"
        title="What is"
        em="new"
        action={
          <Pill
            tone="ghost"
            disabled={loading}
            onClick={() => {
              refresh()
              requests.refresh()
            }}
          >
            Refresh
          </Pill>
        }
      />
      <div role="group" aria-label="Which notifications" className="mt-6 flex flex-wrap gap-2.5">
        {([['ALL', 'All'],
          ['UNREAD', unreadCount === null ? 'Unread' : `Unread · ${unreadCount}`],
          ['READ', 'Read']] as const).map(([value, label]) => (
          <Choice key={value} active={state === value} onClick={() => changeFilter(value)}>{label}</Choice>
        ))}
      </div>

      {error && (
        <div role="alert" className="mt-5 rounded-[26px] border border-rose/30 bg-card p-6">
          <p className="text-[#6e1630]">{error}</p>
          <Pill tone="ghost" className="mt-3" onClick={refresh}>Try again</Pill>
        </div>
      )}
      {actionError && <AdminMessage failed className="mt-5">{actionError}</AdminMessage>}
      {!error && !ready && <p role="status" className="mt-5 text-ink-2">Loading notifications…</p>}
      {!error && ready && items.length === 0 && (
        <EmptyScene
          className="mt-5"
          scene="asleep"
          size="lg"
          title="Shh, all quiet"
          text={state === 'UNREAD'
            ? 'You have read everything.'
            : state === 'READ' ? 'You have not read any yet.' : 'We will wake you up when something happens.'}
        />
      )}

      {!error && ready && groups.map((group, index) => group.items.length > 0 && (
        <section key={group.title} aria-labelledby={`staff-notes-${index}`}>
          <h2 id={`staff-notes-${index}`} className="mt-7 font-display text-[32px] leading-none">{group.title}</h2>
          <ul className="mt-3 space-y-2.5">
            {group.items.map(notice => {
              const event = notice.eventId ? events.known[notice.eventId] : null
              const key = requestKey(notice)
              const review = index === 0 && key !== null && waiting.has(key)
              const canOpen = isNotificationUuid(notice.eventId) &&
                parseEventNotificationTarget(notice.targetReference) !== null
              const name = event?.title ?? notice.title
              return (
                <li
                  key={notice.id}
                  className={cx(
                    'flex flex-wrap items-center gap-x-4 gap-y-3 rounded-[22px] border border-ink/10 px-5 py-4',
                    notice.isRead ? 'bg-transparent' : 'bg-card',
                  )}
                >
                  <span
                    aria-hidden="true"
                    className={cx('size-3 shrink-0 rounded-full', notice.isRead ? 'bg-ink/15' : 'bg-rose')}
                  />
                  <div className="min-w-0 flex-[1_1_300px] break-words max-sm:basis-[calc(100%-2rem)]">
                    <h3 className="text-lg font-bold leading-snug">
                      {name}{!notice.isRead && <span className="sr-only"> (new)</span>}
                    </h3>
                    <p className="whitespace-pre-wrap">
                      {SENTENCES[notice.kind] ?? (event ? `${notice.title}. ${notice.body}` : notice.body)}
                    </p>
                    <p className="text-sm text-ink-2">
                      {event && `${event.club.name}, `}{formatAdminDate(notice.createdAt)}
                    </p>
                  </div>
                  {!notice.isRead && (
                    <Pill
                      tone="ghost"
                      disabled={busyId !== null}
                      aria-label={`Mark as read: ${name}`}
                      onClick={() => void markRead(notice.id)}
                    >
                      {busyId === notice.id ? 'Updating…' : 'Mark as read'}
                    </Pill>
                  )}
                  {(review || canOpen) && (
                    <Pill
                      tone={index === 0 ? 'navy' : 'ghost'}
                      disabled={busyId !== null}
                      aria-label={`${index === 0 ? 'Review' : 'Open'}: ${name}`}
                      onClick={() => (review && key ? onReview(key) : setOpened(notice))}
                    >
                      {index === 0 ? 'Review' : 'Open'}
                    </Pill>
                  )}
                  <button
  type="button"
  disabled={busyId !== null}
  onClick={() => void handleDelete(notice.id)}
  aria-label={`Delete notification: ${notice.title}`}
  title="Delete notification"
  className="rounded-full p-2 text-ink-2 transition hover:bg-rose-soft hover:text-rose disabled:cursor-not-allowed disabled:opacity-60"
>
  <Trash2 size={16} aria-hidden="true" />
</button>
                </li>
              )
            })}
          </ul>
        </section>
      ))}

      {pageCount > 1 && (
        <div className="mt-5 flex justify-end">
          <Pager page={page} pages={pageCount} onPage={next => { if (!loading) setPage(next) }} label="notifications" />
        </div>
      )}
    </>
  )
}
