import { useEffect, useLayoutEffect, useState } from 'react'
import {
  ArrowLeft,
  Bell,
  Building2,
  CalendarDays,
  CreditCard,
  LayoutDashboard,
  LogOut,
  Mail,
  Users,
} from 'lucide-react'
import ClubAdminMoney from './ClubAdminMoney'
import ClubAdminMembers from './ClubAdminMembers'
import ClubAdminOverview from './ClubAdminOverview'
import { clubTone, getClubInitials } from '../utils/clubPresentation'

import ClubAdminEvents from './ClubAdminEvents'
import ClubAdminEventDetail from './ClubAdminEventDetail'
import ClubAdminEventEditor from './ClubAdminEventEditor'
import ClubAdminInbox from './ClubAdminInbox'
import type { ManagementEvent } from '../api/events.types'
import type { EventNotification } from '../api/eventParticipation.types'
import type { ClubConversation } from '../api/messages.types'
import type { EventTab, InboxTab } from '../utils/clubAdminNavigation'

import { useRequestState } from '../hooks/useRequestState'
import { EventApiError, markEventNotificationRead } from '../api/events'
import {
  clearMessagingScope,
  clearExpandedMessagingScope,
} from '../api/messagingPending'

import {
  useStaffUnreadCount,
  useClubGroupUnreadCount,
} from '../hooks/useExpandedMessagingResources'

import {
  combineMessagingUnreadCounts,
} from '../api/expanded-messaging-history'
import { useMessagingUnreadCount } from '../hooks/useMessagingResources'
import {
  isNotificationUuid,
  parseEventNotificationTarget,
} from '../utils/eventNotificationTarget'
import { useEventNotifications } from '../hooks/useEventNotifications'
type Club = {
  id: string
  name: string
  description?: string | null
  contactEmail?: string | null
  classification?: string
  status?: string
  foundedYear?: number | null
  meetingInfo?: string | null
}
type Overview = {
  club: Club
  administrator: { assignmentId: string; position: 'PRESIDENT' | 'SECOND_ADMIN' }
}
type Section = '' | 'events' | 'messages' | 'members' | 'payments' | 'club'
type Props = {
  accessToken: string
  accountId: string
  clubId: string
  onBack: () => void
  onSignOut: () => void
}

const NAV = [
  ['', 'Overview', LayoutDashboard],
  ['events', 'Events', CalendarDays],
  ['messages', 'Messages', Mail],
  ['members', 'Members', Users],
  ['payments', 'Money', CreditCard],
  ['club', 'Club profile', Building2],
] as const

// Visual shell is ported from Figma Make src/admin/AdminApp.tsx.
// No Figma demo store, fabricated statistics, or hardcoded club records.
export default function ClubAdminDashboard(props: Props) {
  return (
    <ClubAdminDashboardContent
      // Not keyed by the access token: it renews every few minutes, and the open page must stay open.
      key={props.clubId}
      {...props}
    />
  )
}

function ClubAdminDashboardContent({
  accessToken,
  accountId,
  clubId,
  onBack,
  onSignOut,
}: Props) {

  const [section, setSection] = useState<Section>('')
  const [selectedEventId, setSelectedEventId] =
  useState<string | null>(null)
const [eventEditor, setEventEditor] =
  useState<{
    existing?: ManagementEvent
  } | null>(null)

  function createNewEvent() {
  setSelectedEventId(null)
  setEventEditor({})

  window.scrollTo(0, 0)
}

function editExistingEvent(
  event: ManagementEvent,
) {
  setSelectedEventId(event.id)

  setEventEditor({
    existing: event,
  })

  window.scrollTo(0, 0)
}

function closeEventEditor() {
  setEventEditor(null)

  window.scrollTo(0, 0)
}

function finishEventEditor(
  event: ManagementEvent,
) {
  setEventEditor(null)
  setSelectedEventId(event.id)

  window.scrollTo(0, 0)
}
// Where an event was opened from, so Back returns there.
const [eventEntry, setEventEntry] = useState<{ from: Section; tab: EventTab }>(
  { from: 'events', tab: 'summary' },
)
const [inboxEntry, setInboxEntry] = useState<{
  tab: InboxTab
  conversation?: ClubConversation
  notification?: EventNotification
}>({ tab: 'messages' })

function openEventFrom(from: Section, eventId: string, tab: EventTab = 'summary') {
  setEventEntry({ from, tab })
  setEventEditor(null)
  setSection('events')
  openEventDetail(eventId)
}

function editEventFrom(from: Section, event: ManagementEvent) {
  setEventEntry({ from, tab: 'summary' })
  setSection('events')
  editExistingEvent(event)
}

function openInbox(entry: typeof inboxEntry) {
  setInboxEntry(entry)
  setSection('messages')
}

function openNotification(notification: EventNotification) {
  if (!notification.isRead) {
    // The message still opens if marking it as read fails.
   markEventNotificationRead(
  accessToken,
  notification.id,
  {
    context: 'CLUB_ADMIN',
    contextClubId: clubId,
  },
)
      .then(() => notifications.refresh(), () => {})
  }
  const canOpen =
    isNotificationUuid(notification.eventId) &&
    parseEventNotificationTarget(notification.targetReference) !== null
  openInbox({
    tab: 'notifications',
    notification: canOpen ? notification : undefined,
  })
}

function openEventDetail(eventId: string) {
  setSelectedEventId(eventId)

  window.scrollTo({
    top: 0,
    left: 0,
    behavior: 'instant',
  })
}

function backToEventList() {
  setSelectedEventId(null)
  setSection(eventEntry.from)

  window.scrollTo({
    top: 0,
    left: 0,
    behavior: 'instant',
  })
}
 const {
  data: overview,
  loading,
  error,
  succeed,
  fail,
} = useRequestState<Overview>(
  JSON.stringify([accessToken, clubId]),
)

useEffect(() => {
  const controller = new AbortController()

  async function load() {
    try {
      const response = await fetch(
        `/api/clubs/${clubId}/admin/overview`,
        {
          signal: controller.signal,
          cache: 'no-store',
          headers: {
            Authorization: `Bearer ${accessToken}`,
          },
        },
      )

      if (response.status === 403) {
        throw new Error(
          'Your club administrator assignment is no longer active.',
        )
      }

      if (!response.ok) {
        throw new Error(
          `Unable to load club (${response.status}).`,
        )
      }

      const data: Overview = await response.json()

      if (!controller.signal.aborted) {
        succeed(data)
      }
    } catch (cause) {
      if (!controller.signal.aborted) {
        fail(
          cause instanceof Error
            ? cause.message
            : 'Unable to load club.',
        )
      }
    }
  }

  void load()

  return () => controller.abort()
}, [
  accessToken,
  clubId,
  succeed,
  fail,
])

useEffect(() => {
  window.scrollTo({
    top: 0,
    left: 0,
    behavior: 'instant',
  })
}, [section])

const club = overview?.club

const messaging = useMessagingUnreadCount(
  accessToken,
  { side: 'CLUB', clubId },
  Boolean(club) && !error,
)
const privateMessaging = useStaffUnreadCount(
  accessToken,
  {
    context: 'CLUB_ADMIN',
    clubId,
  },
  Boolean(club) && !error,
)

const groupMessaging = useClubGroupUnreadCount(
  accessToken,
  'CLUB_ADMIN',
  clubId,
  Boolean(club) && !error,
)

const totalUnreadMessages =
  combineMessagingUnreadCounts(
    messaging.unreadCount,
    privateMessaging.unreadCount,
    groupMessaging.unreadCount,
  )

function refreshAllMessaging() {
  messaging.refresh()
  privateMessaging.refresh()
  groupMessaging.refresh()
}
const notifications = useEventNotifications(
  accessToken,
  {
    context: 'CLUB_ADMIN',
    contextClubId: clubId,
  },
)
const [messagingDenied, setMessagingDenied] =
  useState(false)

const messagingAuthorizationFailure =
  messaging.cause instanceof EventApiError &&
  (messaging.cause.status === 401 ||
    messaging.cause.status === 403)

const messagingAuthorizationConfirmed =
  !messaging.loading &&
  !messaging.error &&
  messaging.unreadCount !== null

const messagingAccessDenied =
  messagingDenied || messagingAuthorizationFailure

useLayoutEffect(() => {
  if (messagingAuthorizationFailure) {
    clearMessagingScope(accessToken, 'CLUB', clubId)
    clearExpandedMessagingScope(
  accessToken,
  'CLUB_ADMIN',
  clubId,
)
    setMessagingDenied(true)
    return
  }

  if (messagingAuthorizationConfirmed) {
    setMessagingDenied(false)
  }
}, [
  accessToken,
  clubId,
  messagingAuthorizationFailure,
  messagingAuthorizationConfirmed,
])
const expandedMessagingDenied =
  [privateMessaging.cause, groupMessaging.cause]
    .some(cause =>
      cause instanceof EventApiError &&
      (cause.status === 401 ||
        cause.status === 403),
    )

useLayoutEffect(() => {
  if (!expandedMessagingDenied) return

  clearExpandedMessagingScope(
    accessToken,
    'CLUB_ADMIN',
    clubId,
  )
}, [
  accessToken,
  clubId,
  expandedMessagingDenied,
])

  const initials = club
    ? getClubInitials(club.name).slice(0, 3)
    : 'CH'

  const [badgeBackground, badgeForeground] =
    clubTone(clubId)
  const currentLabel = NAV.find(([key]) => key === section)?.[1] ?? 'Overview'

  function sectionBody() {
  if (!club) return null
if (section === 'events') {
  if (eventEditor) {
    return (
      <ClubAdminEventEditor
        key={
          eventEditor.existing?.id ??
          `new:${clubId}`
        }

        accessToken={accessToken}

        clubId={clubId}

        clubName={club.name}

        existing={eventEditor.existing}

        onBack={closeEventEditor}

        onSaved={finishEventEditor}
      />
    )
  }

  if (selectedEventId) {
    return (
      <ClubAdminEventDetail
        key={`${clubId}:${selectedEventId}`}

        accessToken={accessToken}

        eventId={selectedEventId}
        clubId={clubId}
        initialTab={eventEntry.tab}
        backLabel={NAV.find(([key]) => key === eventEntry.from)?.[1]}

        onBack={backToEventList}

        onEdit={editExistingEvent}
      />
    )
  }

  return (
    <ClubAdminEvents
      key={`${clubId}:${accessToken}`}

      accessToken={accessToken}

      clubId={clubId}

      onCreate={() => {
        setEventEntry({ from: 'events', tab: 'summary' })
        createNewEvent()
      }}

      onOpen={event => openEventFrom('events', event.id)}

      onEdit={event => editEventFrom('events', event)}
    />
  )
}
if (section === 'messages') {
  return (
      <ClubAdminInbox
      key={`${clubId}:${accessToken}`}
      accessToken={accessToken}
      accountId={accountId}
      clubId={clubId}
      messagingAccessDenied={messagingAccessDenied}
      onMessagingChanged={refreshAllMessaging}
      notifications={notifications}
      unreadMessages={totalUnreadMessages}
      initialTab={inboxEntry.tab}
      initialConversation={inboxEntry.conversation}
      initialNotification={inboxEntry.notification}
      onEditEvent={event => editEventFrom('messages', event)}
    />
  )
}
if (section === 'members') {
  return (
    <ClubAdminMembers
      key={`${clubId}:${accessToken}`}

      accessToken={accessToken}

      clubId={clubId}

      clubName={club.name}
    />
  )
}
if (section === 'payments') {
  return (
    <ClubAdminMoney
      key={`${clubId}:${accessToken}`}
      accessToken={accessToken}
      clubId={clubId}
      clubName={club.name}
      onOpenEvent={(eventId, tab) => openEventFrom('payments', eventId, tab)}
    />
  )
}
   if (section === '') {
  return (
    <ClubAdminOverview
      key={`${clubId}:${accessToken}`}
      accessToken={accessToken}
      clubId={clubId}
      clubName={club.name}
      notifications={notifications}
      messagingAccessDenied={messagingAccessDenied}
      onMembers={() => setSection('members')}
      onEvents={() => setSection('events')}
      onMoney={() => setSection('payments')}
      onCreateEvent={() => {
        setEventEntry({ from: '', tab: 'summary' })
        createNewEvent()
        setSection('events')
      }}
      onEditEvent={event => editEventFrom('', event)}
      onOpenEvent={(eventId, tab) => openEventFrom('', eventId, tab)}
      onInbox={(tab = 'messages') => openInbox({ tab })}
      onConversation={conversation => openInbox({ tab: 'messages', conversation })}
      onNotification={openNotification}
    />
  )
}
    if (section === 'club') {
      return (
        <>
          <div className="mb-8">
            <p className="mb-2 font-mono text-xs uppercase tracking-[0.2em] text-rose">Club profile</p>
            <h1 className="font-display text-5xl leading-none sm:text-6xl">How students see you</h1>
            <p className="mt-3 max-w-xl text-ink-2">Your public club information.</p>
          </div>
          <div className="grid gap-6 lg:grid-cols-[1.4fr_1fr]">
            <section className="rounded-3xl border border-ink/10 bg-card p-5 sm:p-6">
              <h2 className="mb-4 font-display text-2xl">Public details</h2>
              <p className="whitespace-pre-wrap text-ink-2">{club.description || 'No description available.'}</p>
            </section>
            <section className="rounded-3xl border border-ink/10 bg-card p-5 sm:p-6">
              <h2 className="mb-4 font-display text-2xl">Managed by the Deanship</h2>
              <dl className="space-y-3 text-sm">
                <div className="flex justify-between gap-4"><dt className="text-ink-2">Club email</dt><dd className="text-right font-semibold">{club.contactEmail || 'Not provided'}</dd></div>
                <div className="flex justify-between gap-4"><dt className="text-ink-2">Administrator position</dt><dd className="text-right font-semibold">{overview?.administrator.position === 'PRESIDENT' ? 'President' : 'Second administrator'}</dd></div>
                <div className="flex justify-between gap-4"><dt className="text-ink-2">Status</dt><dd className="text-right font-semibold">{club.status ?? 'Not available'}</dd></div>
              </dl>
            </section>
          </div>
        </>
      )
    }
    return (
      <>
        <div className="mb-8">
          <p className="mb-2 font-mono text-xs uppercase tracking-[0.2em] text-rose">{currentLabel}</p>
          <h1 className="font-display text-5xl leading-none sm:text-6xl">{currentLabel}</h1>
        </div>
        <section className="rounded-3xl border border-ink/10 bg-card p-5 sm:p-6">
          <p className="text-sm text-ink-2">The Figma {currentLabel.toLowerCase()} screen needs its corresponding club-scoped API connection. No demonstration records are shown.</p>
        </section>
      </>
    )
  }

  return (
    <div className="min-h-screen bg-paper text-ink lg:grid lg:grid-cols-[17rem_1fr]">
      <aside className="border-b border-ink/10 bg-paper-2 lg:sticky lg:top-0 lg:h-screen lg:border-b-0 lg:border-r">
        <div className="flex h-full flex-col gap-4 p-4 lg:gap-6 lg:p-5">
          <div className="flex items-center gap-3">
            <span
              className="grid size-12 shrink-0 place-items-center rounded-2xl font-display text-xl italic"
              style={{
                background: badgeBackground,
                color: badgeForeground,
              }}
            >
              {initials}
            </span>
            <div className="min-w-0">
              <p className="truncate font-display text-2xl leading-none">{club?.name ?? 'Club administration'}</p>
              <p className="mt-1 font-mono text-[10px] uppercase tracking-widest text-ink-2">Club admin</p>
            </div>
          </div>
          <nav className="flex gap-1 overflow-x-auto lg:flex-col" aria-label="Admin">
            {NAV.map(([key, label, Icon]) => {
              const active = section === key
              return (
                <button key={key} type="button" onClick={() => {
  setEventEditor(null)
  setSelectedEventId(null)
  setInboxEntry({ tab: 'messages' })
  // The overview shows the newest notifications, not a leftover filter.
  if (key !== 'messages') {
    notifications.changeFilter('ALL')
  }
  setSection(key)
}} aria-current={active ? 'page' : undefined} className={`flex shrink-0 items-center gap-3 whitespace-nowrap rounded-full px-4 py-2.5 text-sm font-semibold transition ${active ? 'bg-ink text-paper' : 'hover:bg-ink/10'}`}>
<Icon size={17} aria-hidden="true" />
{label}

{key === 'messages' &&
  !messagingAccessDenied &&
  totalUnreadMessages !== null &&
  totalUnreadMessages > 0 && (
    <span
      aria-label={`${totalUnreadMessages} unread messages`}
      className="ml-auto rounded-full bg-rose px-2 py-0.5 text-xs font-bold text-paper"
    >
      {totalUnreadMessages > 99
        ? '99+'
        : totalUnreadMessages}
    </span>
  )}

{key === 'messages' &&
  notifications.unreadCount !== null &&
  notifications.unreadCount > 0 && (
    <span
      aria-label={`${notifications.unreadCount} unread notifications`}
      className="inline-flex items-center gap-1 rounded-full bg-mint px-2 py-0.5 text-xs font-bold text-[#16342a]"
    >
      <Bell size={12} aria-hidden="true" />

      {notifications.unreadCount > 99
        ? '99+'
        : notifications.unreadCount}
    </span>
  )}
                </button>
              )
            })}
          </nav>
          <div className="mt-auto hidden space-y-1 lg:block">

  <button
    type="button"
    onClick={onBack}
    className="flex w-full items-center gap-3 rounded-full px-4 py-2.5 text-sm font-semibold text-ink-2 hover:bg-ink/10"
  >
    <ArrowLeft size={17} />

    Student site
  </button>

  <button
    type="button"
    onClick={onSignOut}
    className="flex w-full items-center gap-3 rounded-full px-4 py-2.5 text-sm font-semibold text-ink-2 hover:bg-ink/10"
  >
    <LogOut size={17} />

    Sign out
  </button>

</div>
        </div>
      </aside>
      <main className="min-w-0 px-5 py-10 sm:px-8 lg:px-12">
        <div className="mx-auto max-w-[66rem] anim-rise">
          {loading ? <p className="text-ink-2">Loading club administration...</p> : error ? (
            <div role="alert" className="rounded-3xl border border-rose/30 bg-card p-6"><p className="text-rose">{error}</p><button type="button" onClick={onBack} className="mt-4 rounded-full border border-ink/20 px-4 py-2">Student site</button></div>
          ) : sectionBody()}
        </div>
        <div className="mx-auto mt-10 flex max-w-[66rem] gap-4 text-sm font-semibold text-ink-2 lg:hidden">

  <button
    type="button"
    onClick={onBack}
  >
    Student site
  </button>

  <button
    type="button"
    onClick={onSignOut}
  >
    Sign out
  </button>

</div>
      </main>
    </div>
  )
}