import EmptyScene from '../components/EmptyScene'
import { useState, type ReactNode } from 'react'
import { Plus } from 'lucide-react'
import type { EventNotification } from '../api/eventParticipation.types'
import type { ManagementEvent } from '../api/events.types'
import type { ClubConversation } from '../api/messages.types'
import { useClubAttention } from '../hooks/useClubAttention'
import { useClubFinances } from '../hooks/useClubFinances'
import { useClubOverviewEvents } from '../hooks/useClubOverviewEvents'
import type { useEventNotifications } from '../hooks/useEventNotifications'
import { useMessagingConversations } from '../hooks/useMessagingResources'
import { amountText, formatAdminDate, roundAmount, toAmount } from '../utils/clubAdminFormat'
import type { InboxTab, OpenEvent } from '../utils/clubAdminNavigation'
import { EVENT_TIME_ZONE, formatEventDate, formatEventTime } from '../utils/eventDates'
import { cx } from '../utils/uiStyles'
import {
  AdminHead, BalanceJar, DateTile, PersonPhoto, Pill, SeatBar,
} from './ClubAdminUI'

type Props = {
  accessToken: string
  clubId: string
  clubName: string
  notifications: ReturnType<typeof useEventNotifications>
  messagingAccessDenied: boolean
  onMembers: () => void
  onEvents: () => void
  onMoney: () => void
  onCreateEvent: () => void
  onEditEvent: (event: ManagementEvent) => void
  onOpenEvent: OpenEvent
  onInbox: (tab?: InboxTab) => void
  onConversation: (conversation: ClubConversation) => void
  onNotification: (notification: EventNotification) => void
}

type Task = {
  key: string
  title: string
  detail: string
  action: string
  open: () => void
}

const EXPENSE_DAYS = 7 * 24 * 60 * 60 * 1000
const NO_FINANCES: never[] = []

const count = (value: number, one: string, many = `${one}s`) =>
  `${value} ${value === 1 ? one : many}`

function Tile({ label, value, note, tone, onClick }: {
  label: string
  value: ReactNode
  note: string
  tone: string
  onClick: () => void
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      className={cx('admin-lift min-w-0 flex-[1_1_200px] rounded-3xl px-4 py-4 text-left sm:px-[22px] sm:py-5', tone)}
    >
      <span className="block text-[15px] font-bold">{label}</span>
      <span className="mt-3.5 block break-words font-display text-5xl leading-none">{value}</span>
      <span className="mt-1.5 block text-sm">{note}</span>
    </button>
  )
}

function Problem({ text, onRetry }: { text: string; onRetry: () => void }) {
  return (
    <div role="alert" className="mt-6 flex flex-wrap items-center justify-between gap-3 rounded-3xl border border-rose/30 bg-card p-5">
      <p className="text-sm text-[#6e1630]">{text}</p>
      <Pill tone="ghost" onClick={onRetry}>Try again</Pill>
    </div>
  )
}

const line = 'border-t border-ink/10'
const rowButton = 'w-full text-left focus-visible:outline-2 focus-visible:outline-rose'

export default function ClubAdminOverview({
  accessToken, clubId, clubName, notifications, messagingAccessDenied,
  onMembers, onEvents, onMoney, onCreateEvent, onEditEvent, onOpenEvent,
  onInbox, onConversation, onNotification,
}: Props) {
  const [now] = useState(Date.now)
  const finances = useClubFinances(accessToken, clubId)
  const events = useClubOverviewEvents(accessToken, clubId)
  const messages = useMessagingConversations(
    accessToken, { side: 'CLUB', clubId }, 1, !messagingAccessDenied,
  )
  const attention = useClubAttention(
    accessToken,
    clubId,
    events.events,
    finances.data?.events.items ?? NO_FINANCES,
    !events.loading && !events.error && !finances.loading,
  )

  const eventsReady = !events.loading && !events.error
  const { data } = finances
  const byId = new Map(events.events.map(event => [event.id, event]))
  const fees = data?.current.pendingCash.ordinary
  const eventWork = attention.data?.events ?? []
  const eventCash = eventWork.reduce((sum, item) => sum + item.cashAmount, 0)
  const cashPeople = (fees?.count ?? 0) +
    eventWork.reduce((sum, item) => sum + item.cashCount, 0)
  const cashReady = Boolean(fees && attention.data)
  const firstCashEvent = eventWork.find(item => item.cashCount > 0)

  const moneyIn = roundAmount(
    toAmount(data?.income.membership) + toAmount(data?.events.netRevenue),
  )
  const treasury = toAmount(data?.treasury.amount)
  const registrations = events.upcoming.reduce(
    (sum, event) => sum + (event.confirmedAttendeeCount ?? 0), 0,
  )

  const tasks: Task[] = []
  for (const item of eventWork) {
    const title = byId.get(item.eventId)?.title ?? 'an event'
    if (item.refunds > 0) {
      tasks.push({
        key: `refund:${item.eventId}`,
        title: `Refunds for ${title}`,
        detail: `${count(item.refunds, 'student')} waiting`,
        action: 'Review',
        open: () => onOpenEvent(item.eventId, 'money'),
      })
    }
    if (item.cashCount > 0) {
      tasks.push({
        key: `cash:${item.eventId}`,
        title: `Cash for ${title}`,
        detail: `${count(item.cashCount, 'student')} paying in cash, ${amountText(roundAmount(item.cashAmount))} ILS`,
        action: 'Collect',
        open: () => onOpenEvent(item.eventId, 'registrations'),
      })
    }
  }
  if (fees && fees.count > 0) {
    tasks.push({
      key: 'fees',
      title: 'Membership fees to collect',
      detail: `${count(fees.count, 'student')}, ${amountText(fees.amount)} ILS`,
      action: 'Collect',
      open: onMembers,
    })
  }
  for (const event of events.needsChanges) {
    tasks.push({
      key: `changes:${event.id}`,
      title: `${event.title} needs changes`,
      detail: event.currentApprovals.find(item => item.status === 'REJECTED' && item.note)?.note ??
        'Update it and send it again.',
      action: 'Edit',
      open: () => event.permissions.canEdit ? onEditEvent(event) : onOpenEvent(event.id),
    })
  }
  if (events.pendingInvitations.length > 0) {
    const [first] = events.pendingInvitations
    tasks.push({
      key: 'invitations',
      title: events.pendingInvitations.length === 1
        ? `${first.event.club.name} invited you to co-host`
        : `${events.pendingInvitations.length} invitations to co-host`,
      detail: events.pendingInvitations.map(item => item.event.title).join(', '),
      action: 'Answer',
      open: () => onInbox('invitations'),
    })
  }
  const changes = attention.data?.changes ?? 0
  if (changes > 0) {
    tasks.push({
      key: 'event-changes',
      title: `${count(changes, 'event change')} to answer`,
      detail: 'An event you co-host may change.',
      action: 'Answer',
      open: () => onInbox('changes'),
    })
  }
  for (const event of events.events) {
    const ended = Date.parse(event.endsAt ?? '')
    if (
      event.managementRole === 'ORGANIZER' &&
      event.status === 'PUBLISHED' &&
      !event.legacyHistorical &&
      !event.expensesFiledAt &&
      ended <= now &&
      ended + EXPENSE_DAYS > now
    ) {
      tasks.push({
        key: `spending:${event.id}`,
        title: `What did ${event.title} cost?`,
        detail: `Add what the club spent by ${formatAdminDate(new Date(ended + EXPENSE_DAYS).toISOString())}`,
        action: 'Add',
        open: () => onOpenEvent(event.id, 'money'),
      })
    }
  }

  const waiting = [
    ...events.awaitingApproval.map(event => ({
      event, note: 'Waiting for the supervisor and the Deanship.',
    })),
    ...events.awaitingCollaborators.map(event => ({
      event, note: 'Waiting for the invited clubs, or for missing details.',
    })),
  ]
  const checking = events.loading || finances.loading || attention.loading
  const conversations = messages.data?.items.slice(0, 3) ?? []
  const notices = notifications.data?.items.slice(0, 3) ?? []

  return (
    <>
      <AdminHead
        eyebrow={new Intl.DateTimeFormat('en-GB', {
          timeZone: EVENT_TIME_ZONE, weekday: 'long', day: 'numeric', month: 'long',
        }).format(new Date())}
        title="Welcome back,"
        em={clubName}
        action={
          <Pill className="min-h-[50px] px-6 text-base" onClick={onCreateEvent}>
            <Plus size={17} aria-hidden="true" /> New event
          </Pill>
        }
      />

      {finances.error && <Problem text={finances.error} onRetry={finances.refresh} />}
      {events.error && <Problem text={events.error} onRetry={events.refresh} />}

      <div className="mt-6 flex flex-wrap gap-3.5 max-sm:grid max-sm:grid-cols-2 max-sm:gap-2.5">
        <Tile
          label="Upcoming events"
          value={eventsReady ? events.upcoming.length : '—'}
          note={events.awaitingApproval.length > 0
            ? `${events.awaitingApproval.length} more awaiting approval`
            : 'approved and scheduled'}
          tone="border border-ink/10 bg-card"
          onClick={onEvents}
        />
        <Tile
          label="Registrations"
          value={eventsReady ? registrations : '—'}
          note="for your upcoming events"
          tone="bg-lilac text-plum"
          onClick={onEvents}
        />
        <Tile
          label="Active members"
          value={data?.current.activeMembers ?? '—'}
          note="this membership period"
          tone="bg-mint text-[#16342a]"
          onClick={onMembers}
        />
        <Tile
          label="Still to collect"
          value={cashReady ? `${amountText(roundAmount(toAmount(fees?.amount) + eventCash))} ILS` : '—'}
          note={cashReady ? `${cashPeople} paying in cash` : 'cash payments'}
          tone="bg-rose-soft text-[#5e1228]"
          onClick={() => firstCashEvent && !fees?.count
            ? onOpenEvent(firstCashEvent.eventId, 'registrations')
            : onMembers()}
        />
      </div>

      <div className="mt-4 flex flex-wrap items-start gap-4">
        <section className="min-w-0 flex-[1.45_1_440px] rounded-[26px] border border-ink/10 bg-card px-6 pb-3.5 pt-6 sm:px-7 max-sm:flex-[1_1_100%]">
          <div className="flex items-center justify-between gap-3">
            <h2 className="font-display text-[34px] leading-none">Needs your attention</h2>
            {tasks.length > 0 && (
              <span className="rounded-full bg-rose px-3 py-1 text-[13px] font-semibold text-paper">{tasks.length}</span>
            )}
          </div>
          <ul className="mt-3.5">
            {tasks.map(task => (
              <li key={task.key} className={cx('flex items-center gap-4 py-3', line)}>
                <div className="min-w-0 flex-1 break-words">
                  <p className="text-base font-bold">{task.title}</p>
                  <p className="line-clamp-2 text-sm text-ink-2">{task.detail}</p>
                </div>
                <Pill tone="butter" className="min-w-[98px]" aria-label={`${task.action}: ${task.title}`} onClick={task.open}>
                  {task.action}
                </Pill>
              </li>
            ))}
          </ul>
          {checking && tasks.length === 0 && (
            <p role="status" className={cx('py-4 text-ink-2', line)}>Checking what needs you…</p>
          )}
          {!checking && tasks.length === 0 && !attention.error && eventsReady && !finances.error && (
            <p className={cx('py-4 text-ink-2', line)}>You are all caught up.</p>
          )}
          {attention.error && (
            <p role="alert" className={cx('py-4 text-sm text-[#6e1630]', line)}>
              Refunds and event cash could not be checked.{' '}
              <button type="button" className="font-semibold underline" onClick={attention.refresh}>Try again</button>
            </p>
          )}
        </section>

        <div className="flex min-w-0 flex-[1_1_320px] flex-col gap-4 max-sm:flex-[1_1_100%]">
          <button
            type="button"
            onClick={onMoney}
            className="admin-lift rounded-[26px] bg-plum px-7 py-6 text-left text-paper"
          >
            <span className="flex items-center justify-between gap-4">
              <span className="min-w-0">
                <span className="block text-[17px] font-bold">In the treasury</span>
                <span className="mt-3.5 block break-words font-display text-[clamp(3rem,6vw,4.5rem)] leading-none text-butter">
                  {data ? amountText(treasury) : '—'}
                </span>
                <span className="mt-2 block text-sm">
                  ILS, all years together
                </span>
              </span>
              <BalanceJar
                left={treasury}
                moneyIn={Math.max(treasury, toAmount(data?.treasury.earlierYears))}
                size={94}
              />
            </span>
            <span className="mt-5 flex flex-wrap gap-x-5 gap-y-1.5 border-t border-paper/20 pt-4 text-[15px]">
              <span>{data ? `In ${data.reportingPeriod.year}: ` : ''}<strong>{data ? amountText(moneyIn) : '—'}</strong> in</span>
              <span><strong>{data ? amountText(toAmount(data.events.expenses)) : '—'}</strong> spent</span>
              <span className="ml-auto font-semibold underline underline-offset-4">Open money</span>
            </span>
          </button>

          {waiting.length > 0 && (
            <section className="rounded-[26px] border border-ink/10 bg-card px-6 pb-3 pt-6">
              <h2 className="font-display text-[28px] leading-none">Waiting on others</h2>
              <p className="mt-1.5 text-sm text-ink-2">Nothing for you to do here.</p>
              <ul className="mt-3">
                {waiting.map(({ event, note }) => (
                  <li key={event.id} className={line}>
                    <button type="button" className={cx(rowButton, 'py-3')} onClick={() => onOpenEvent(event.id)}>
                      <strong className="break-words">{event.title}</strong>
                      <span className="block text-sm text-ink-2">{note}</span>
                    </button>
                  </li>
                ))}
              </ul>
            </section>
          )}
        </div>
      </div>

      <div className="mt-9 flex items-center justify-between gap-3">
        <h2 className="font-display text-[34px] leading-none">Coming up</h2>
        <Pill tone="ghost" onClick={onEvents}>All events</Pill>
      </div>
      {events.loading && <p role="status" className="mt-3.5 text-ink-2">Loading events…</p>}
      {eventsReady && events.upcoming.length === 0 && (
        <EmptyScene
          className="mt-3.5"
          scene="easel"
          size="sm"
          beside
          title="A blank canvas"
          text="Nothing is scheduled yet. Events appear here once they are approved."
        />
      )}
      <ul className="mt-3.5 flex flex-wrap gap-4">
        {events.upcoming.slice(0, 3).map(event => (
          <li key={event.id} className="min-w-0 flex-[1_1_280px]">
            <button
              type="button"
              onClick={() => onOpenEvent(event.id)}
              className="admin-lift h-full w-full rounded-[26px] border border-ink/10 bg-card p-5 text-left"
            >
              <span className="flex items-center gap-4">
                <DateTile eventId={event.id} date={event.startsAt ?? event.startDate} />
                <span className="min-w-0">
                  <span className="block break-words text-lg font-bold">{event.title}</span>
                  <span className="block text-sm text-ink-2">{formatEventDate(event)}, {formatEventTime(event)}</span>
                  <span className="block truncate text-sm text-ink-2">
                    {event.location || (event.deliveryMode === 'ONLINE' ? 'Online' : 'Place to be announced')}
                  </span>
                </span>
              </span>
              {event.registrationOpen && event.capacity !== null && (
                <span className="mt-4 block">
                  <SeatBar taken={event.confirmedAttendeeCount ?? null} capacity={event.capacity} tone="bg-rose" />
                </span>
              )}
              <span className="mt-2 block text-sm">
                {!event.registrationOpen
                  ? 'No registration required'
                  : (
                      <>
                        <strong>{event.confirmedAttendeeCount ?? '—'}</strong>
                        {event.capacity === null ? ' registered' : ` of ${event.capacity} seats taken`}
                      </>
                    )}
              </span>
            </button>
          </li>
        ))}
      </ul>

      <div className="mt-9 flex flex-wrap items-start gap-4">
        <section className="min-w-0 flex-[1_1_380px] rounded-[26px] border border-ink/10 bg-card px-6 pb-3 pt-6 max-sm:flex-[1_1_100%]">
          <div className="flex items-center justify-between gap-3">
            <h2 className="font-display text-3xl leading-none">Student messages</h2>
            <Pill tone="ghost" onClick={() => onInbox('messages')}>Open inbox</Pill>
          </div>
          <ul className="mt-3.5">
            {!messagingAccessDenied && conversations.map(conversation => {
              const name = conversation.studentDisplayName || 'Student'
              return (
                <li key={conversation.id} className={line}>
                  <button type="button" className={cx(rowButton, 'flex items-center gap-3.5 py-3')}
                    onClick={() => onConversation(conversation)}>
                    <PersonPhoto name={name} seed={conversation.studentAccountId ?? conversation.id} size={46} />
                    <span className="min-w-0 flex-1">
                      <strong className="block truncate">{name}</strong>
                      <span dir="auto" className="block truncate text-sm text-ink-2">
                        {conversation.lastMessage?.side === 'CLUB' && 'Club: '}
                        {conversation.lastMessage?.body}
                      </span>
                    </span>
                    {conversation.unreadCount > 0 && (
                      <span
                        aria-label={`${conversation.unreadCount} unread messages`}
                        className="shrink-0 rounded-full bg-rose px-2.5 py-0.5 text-[13px] font-semibold text-paper"
                      >
                        {conversation.unreadCount > 99 ? '99+' : conversation.unreadCount}
                      </span>
                    )}
                  </button>
                </li>
              )
            })}
          </ul>
          {(messagingAccessDenied || messages.error || conversations.length === 0) && (
            <p className={cx('py-4 text-ink-2', line)}>
              {messagingAccessDenied || messages.error
                ? 'Messages are unavailable right now.'
                : messages.loading ? 'Loading messages…' : 'No student messages yet.'}
            </p>
          )}
        </section>

        <section className="min-w-0 flex-[1_1_380px] rounded-[26px] border border-ink/10 bg-card px-6 pb-3 pt-6 max-sm:flex-[1_1_100%]">
          <div className="flex items-center justify-between gap-3">
            <h2 className="font-display text-3xl leading-none">Notifications</h2>
            <Pill tone="ghost" onClick={() => onInbox('notifications')}>See all</Pill>
          </div>
          <ul className="mt-3.5">
            {notices.map(notice => (
              <li key={notice.id} className={line}>
                <button type="button" className={cx(rowButton, 'flex gap-3.5 py-3')} onClick={() => onNotification(notice)}>
                  <span
                    aria-hidden="true"
                    className={cx('mt-[7px] size-2.5 shrink-0 rounded-full', notice.isRead ? 'bg-ink/15' : 'bg-rose')}
                  />
                  <span className="min-w-0 flex-1 break-words">
                    <strong className="block">{notice.title}</strong>
                    <span className="line-clamp-2 text-sm text-ink-2">{notice.body}</span>
                  </span>
                </button>
              </li>
            ))}
          </ul>
          {notices.length === 0 && (
            <p className={cx('py-4 text-ink-2', line)}>
              {notifications.error
                ? 'Notifications are unavailable right now.'
                : notifications.loading ? 'Loading notifications…' : 'No notifications yet.'}
            </p>
          )}
        </section>
      </div>
    </>
  )
}
