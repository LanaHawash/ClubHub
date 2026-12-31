import { WaitingRows } from '../components/PageLoading'
import EmptyScene from '../components/EmptyScene'
import { holdInView } from '../utils/holdInView'
import Mini from '../components/Mini'
import { SectionHeading } from '../components/DashboardParts'
import { useEffect, useLayoutEffect, useRef, useState } from 'react'

import {
  UserRound,
  Bell,
  Mail,
} from 'lucide-react'

import type { SignedInAccount } from './SignIn'

import PinnedStats from '../components/PinnedStats'

import { Btn, Chip, Eyebrow } from '../components/FigmaUI'

import MembershipCard from './MembershipCard'

import MembershipCardModal from '../components/MembershipCardModal'

import MembershipApplications from '../components/MembershipApplications'
import StudentEventPaymentSummary from '../components/StudentEventPaymentSummary'

import StudentBoardNominations from '../components/StudentBoardNominations'

import StudentEventRegistrations from '../components/StudentEventRegistrations'

import DashboardNotifications from '../components/DashboardNotifications'

import DashboardMessages from '../components/DashboardMessages'
import { EventApiError } from '../api/events'
import { clearMessagingScope } from '../api/messagingPending'

import {
  useMessagingUnreadCount,
} from '../hooks/useMessagingResources'

import StudentEventInvitations from '../components/StudentEventInvitations'

import {
  useEventNotifications,
} from '../hooks/useEventNotifications'

import EventNotificationDestination
  from '../components/EventNotificationDestination'

import type {
  EventNotification,
} from '../api/eventParticipation.types'

import {
  useStudentMemberships,
} from '../hooks/useStudentMemberships'

import {
  useStudentEventRegistrations,
} from '../hooks/useStudentEventRegistrations'

import {
  getStudentEventStats,
} from '../utils/studentEventPresentation'
import {
  useStaffUnreadCount,
  useClubGroups,
} from '../hooks/useExpandedMessagingResources'

import {
  combineMessagingUnreadCounts,
} from '../api/expanded-messaging-history'

import {
  clearExpandedMessagingScope,
} from '../api/messagingPending'
import type {
  StudentMembership,
  MembershipCardStatus,
} from '../api/membership.types'

import {
  resolvePersonalNotificationTarget,
} from '../utils/personalNotificationTarget'

type DashboardProps = {
  account: SignedInAccount
  accessToken: string
  /** The part the nav bar asked for. */
  communicationRequest?: 'notifications' | 'messages' | null
  onCommunicationOpened?: () => void
  onUnreadChanged?: () => void
  onClubs: () => void
  onEvents: () => void
  onProfile: () => void
  onClub: (clubId: string) => void
}

const statusOrder: Record<
  MembershipCardStatus,
  number
> = {
  ACTIVE: 0,
  UPCOMING: 1,
  EXPIRED: 2,
}

export default function Dashboard({
  account,
  accessToken,
  communicationRequest = null,
  onCommunicationOpened,
  onUnreadChanged,
  onClubs,
  onEvents,
  onProfile,
  onClub,
}: DashboardProps) {
  const {
    data,
    error,
    loading,
    refresh,
  } = useStudentMemberships(accessToken)

  const {
    data: eventRegistrations,
    loading: eventsLoading,
    error: eventsError,
    refresh: refreshEvents,
  } = useStudentEventRegistrations(accessToken)

  const notifications =
  useEventNotifications(accessToken, {
  context: 'PERSONAL',
})

const messaging = useMessagingUnreadCount(
  accessToken,
  { side: 'STUDENT' },
)
const privateMessaging = useStaffUnreadCount(
  accessToken,
  { context: 'STUDENT' },
)

const groupMessaging = useClubGroups(
  accessToken,
  'STUDENT',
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
const messagingDenied = messaging.cause instanceof EventApiError &&
  (messaging.cause.status === 401 || messaging.cause.status === 403)

const [communicationPanel, setCommunicationPanel] =
  useState<{
    accessToken: string
    mode: 'notifications' | 'messages'
  }>({
    accessToken,
    mode: 'notifications',
  })

const panelMode =
  communicationPanel.accessToken === accessToken
    ? communicationPanel.mode
    : 'notifications'

const notificationFace = useRef<HTMLDivElement>(null)
const messageFace = useRef<HTMLDivElement>(null)
const notificationSnapshot = useRef<HTMLDivElement>(null)
const messageSnapshot = useRef<HTMLDivElement>(null)
const snapshotTimer = useRef<number | undefined>(undefined)

function clearPanelSnapshots() {
  window.clearTimeout(snapshotTimer.current)
  notificationSnapshot.current?.replaceChildren()
  messageSnapshot.current?.replaceChildren()
}

useLayoutEffect(() => {
  const notificationHost = notificationSnapshot.current
  const messageHost = messageSnapshot.current
  return () => {
    window.clearTimeout(snapshotTimer.current)
    notificationHost?.replaceChildren()
    messageHost?.replaceChildren()
  }
}, [account.id, accessToken])

useLayoutEffect(() => {
  if (!messagingDenied) return

  window.clearTimeout(snapshotTimer.current)
  messageSnapshot.current?.replaceChildren()

  clearMessagingScope(accessToken, 'STUDENT')

  clearExpandedMessagingScope(
    accessToken,
    'STUDENT',
  )
}, [messagingDenied, accessToken])

const expandedMessagingDenied =
  [privateMessaging.cause, groupMessaging.cause]
    .some(cause =>
      cause instanceof EventApiError &&
      (cause.status === 401 ||
        cause.status === 403),
    )

useLayoutEffect(() => {
  if (!expandedMessagingDenied) return

  window.clearTimeout(snapshotTimer.current)
  messageSnapshot.current?.replaceChildren()

  clearExpandedMessagingScope(
    accessToken,
    'STUDENT',
  )
}, [
  accessToken,
  expandedMessagingDenied,
])

function changeCommunicationPanel(mode: 'notifications' | 'messages') {
  if (mode === panelMode) return
  clearPanelSnapshots()
  if (!window.matchMedia('(prefers-reduced-motion: reduce)').matches) {
    const face = panelMode === 'notifications'
      ? notificationFace.current : messageFace.current
    const host = panelMode === 'notifications'
      ? notificationSnapshot.current : messageSnapshot.current
    const content = face?.firstElementChild
    if (content && host) {
      // Paint-only copy: the live component still unmounts immediately.
      const copy = content.cloneNode(true) as HTMLElement
      for (const element of [copy, ...copy.querySelectorAll('[id], [name], [autofocus]')]) {
        element.removeAttribute('id')
        element.removeAttribute('name')
        element.removeAttribute('autofocus')
      }
      for (const control of copy.querySelectorAll('textarea, input, select')) {
        const placeholder = document.createElement('div')
        placeholder.className = control.className
        placeholder.style.height = `${control.getBoundingClientRect().height}px`
        control.replaceWith(placeholder)
      }
      host.replaceChildren(copy)
      snapshotTimer.current = window.setTimeout(clearPanelSnapshots, 500)
    }
  }
  setCommunicationPanel({ accessToken, mode })
}

function switchCommunicationPanel() {
  changeCommunicationPanel(panelMode === 'notifications' ? 'messages' : 'notifications')
}

  const eventStats =
    eventRegistrations !== null
      ? getStudentEventStats(eventRegistrations)
      : null

  const [paymentSelection, setPaymentSelection] = useState<{ id: string } | null>(null)

  const [cardId, setCardId] =
    useState<string | null>(null)

    const [selectedNotification, setSelectedNotification] =
  useState<{
    accountId: string
    notification: EventNotification
  } | null>(null)

  const notificationsSectionRef = useRef<HTMLElement | null>(null)

const { changeFilter } = notifications

useEffect(() => {
  if (!communicationRequest) return

  if (selectedNotification) {
    const frame = requestAnimationFrame(() => {
      setSelectedNotification(null)
    })

    return () => cancelAnimationFrame(frame)
  }

  const section = notificationsSectionRef.current

  if (!section) return

  changeCommunicationPanel(communicationRequest)

  if (communicationRequest === 'notifications') changeFilter('ALL')

  holdInView(section)
  onCommunicationOpened?.()
}, [
  communicationRequest,
  onCommunicationOpened,
  selectedNotification,
  changeFilter,
])

// Reading something here lowers the numbers in the nav bar too.
const unreadNotifications = notifications.unreadCount
const seenUnread = useRef<string | null>(null)
useEffect(() => {
  if (unreadNotifications === null || totalUnreadMessages === null) return
  const next = `${unreadNotifications} ${totalUnreadMessages}`
  if (seenUnread.current !== null && seenUnread.current !== next) onUnreadChanged?.()
  seenUnread.current = next
}, [unreadNotifications, totalUnreadMessages, onUnreadChanged])

  const student = data?.student

  const memberships =
    data?.memberships ?? []

  const sorted = [...memberships].sort(
    (a, b) =>
      statusOrder[a.status] -
      statusOrder[b.status],
  )

  const card =
    memberships.find(
      membership => membership.id === cardId,
    ) ?? null

  const stats = [
    {
      k: 'Active memberships',
      v: data?.stats.activeMemberships ?? '—',
      bg: 'bg-lilac',
      mini: 'card' as const,
    },
    {
      k: 'Upcoming events',
      v: eventStats?.upcoming ?? '—',
      bg: 'bg-butter',
      mini: 'party' as const,
    },
    {
      k: 'Payments pending',
      v:
        data && eventStats
          ? data.stats.pendingApplications +
            eventStats.pending
          : '—',
      bg: 'bg-rose-soft',
      mini: 'money' as const,
    },
    {
  k: 'Unread notifications',
  v: notifications.unreadCount ?? '—',
  bg: 'bg-mint',
  mini: 'bell' as const,
},
  ]

  function openCard(
    membership: StudentMembership,
  ) {
    setCardId(membership.id)
  }

  if (
  selectedNotification &&
  selectedNotification.accountId === account.id
) {
  return (
    <main className="mx-auto w-full min-w-0 max-w-7xl px-4 pb-24 pt-8 sm:px-8">
      <EventNotificationDestination
        key={JSON.stringify([
          account.id,
          accessToken,
          selectedNotification.notification.id,
        ])}
        accessToken={accessToken}
        notification={selectedNotification.notification}
        context={{ mode: 'student' }}
        onClose={() =>
          setSelectedNotification(null)
        }
        onChanged={() => {
          notifications.refresh()
          refreshEvents()
        }}
      />
    </main>
  )
}

  return (
    <main className="mx-auto max-w-7xl px-5 pb-24 pt-12 sm:px-8">

      {/* Student greeting */}

    <header className="flex flex-wrap items-center gap-6">
  {student?.profilePhotoUrl ? (
    <img
      src={student.profilePhotoUrl}
      alt=""
      className="size-20 rounded-full border-4 border-card object-cover shadow-md"
    />
  ) : (
    <span className="grid size-20 place-items-center rounded-full border-4 border-card bg-lilac shadow-md">
      <UserRound size={30} />
    </span>
  )}

  <div className="flex-1">
    <Eyebrow>
      {new Date().toLocaleDateString("en-GB", {
        weekday: "long",
        day: "numeric",
        month: "long",
        timeZone: "Asia/Hebron",
      })}
    </Eyebrow>

    <h1 className="font-display text-5xl leading-none sm:text-7xl">
      Hi, {
        (
          student?.fullName ??
          account.universityStudent?.fullName ??
          "Student"
        ).split(" ")[0]
      }.
    </h1>
  </div>

  <Btn v="ghost" onClick={onProfile}>
    View profile
  </Btn>
</header>

      <PinnedStats stats={stats} />

      {/* Full-width nomination section */}

     <div id="dashboard-board-nominations">
  <StudentBoardNominations
    accessToken={accessToken}
    onClub={onClub}
  />
</div>

      {/* Original Figma two-column dashboard layout */}

<div className="mt-6 grid gap-10 lg:grid-cols-[1fr_400px]">        {/* Left column */}

        <div className="min-w-0 space-y-14">

         <section>
  <SectionHeading title="My memberships" mini="lanyard" />

  {loading && (
    <WaitingRows count={2} label="Loading memberships" />
  )}

  {error && (
    <div className="rounded-3xl border border-ink/10 bg-card p-6">
      <p role="alert" className="text-sm text-ink-2">
        {error}
      </p>
      <Btn className="mt-4" onClick={refresh}>
        Try again
      </Btn>
    </div>
  )}

  {!loading && !error && student && (
    sorted.length === 0 ? (
      <EmptyScene
        scene="door"
        title="The door is open"
        text="Your first membership card will hang here."
      >
        <Btn onClick={onClubs}>Find a club</Btn>
      </EmptyScene>
    ) : (
      <div className="grid gap-5 sm:grid-cols-2">
        {sorted.map((m) => {
          const c = m.club;

          return (
            <div key={m.id}>
              <button
                type="button"
                onClick={() => openCard(m)}
                className="block w-full text-left transition hover:-translate-y-1"
                aria-label={`Open ${c.name} card`}
              >
                <MembershipCard m={m} student={student} />
              </button>

              <div className="mt-2 flex items-center justify-between px-1 text-sm">
                <button
                  type="button"
                  onClick={() => onClub(c.id)}
                  className="font-semibold hover:underline"
                >
                  {c.name}
                </button>

                {m.status === "ACTIVE" ? (
                  <Chip className="bg-mint text-[#16342a]">
                    Active
                  </Chip>
                ) : m.status === "UPCOMING" ? (
                  <Chip className="bg-butter">
                    Upcoming
                  </Chip>
                ) : c.status === "ACTIVE" ? (
                  <Btn
                    size="sm"
                    v="rose"
                    onClick={() => onClub(c.id)}
                  >
                    Renew
                  </Btn>
                ) : (
                  <Chip className="bg-ink/10">
                    Expired
                  </Chip>
                )}
              </div>
            </div>
          );
        })}
      </div>
    )
  )}
</section>

         <StudentEventInvitations
  key={`invitations:${account.id}`}
  recipientName={account.universityStudent?.fullName ?? student?.fullName}
  accessToken={accessToken}
  registrations={eventRegistrations}
/>
{/* Unified applications and payment section */}

<div id="dashboard-applications-payments">
  {!loading && !error && data ? (
    <MembershipApplications
      key={account.id}
      applications={data.applications}
      onClub={onClub}
    >
      {(selectedMonth, onEarliestMonthChange, onOpenCountChange) =>
        eventRegistrations && (
          <StudentEventPaymentSummary
            key={account.id}
            accessToken={accessToken}
            registrations={eventRegistrations}
            selectedMonth={selectedMonth}
            onEarliestMonthChange={onEarliestMonthChange}
            onOpenCountChange={onOpenCountChange}
            onOpen={id => setPaymentSelection({ id })}
          />
        )
      }
    </MembershipApplications>
  ) : (
    eventRegistrations && (
      <section>
        <SectionHeading title="Event payments" mini="roll" walks />
        <StudentEventPaymentSummary
          key={account.id}
          accessToken={accessToken}
          registrations={eventRegistrations}
          onOpen={id => setPaymentSelection({ id })}
        />
      </section>
    )
  )}
</div>

<StudentEventRegistrations
  paymentSelection={paymentSelection}
  accessToken={accessToken}
  registrations={eventRegistrations}
  loading={eventsLoading}
  error={eventsError}
  onRefresh={refreshEvents}
  onEvents={onEvents}
  onClub={onClub}
/>

        </div>

    {/* Right column: Notifications and Messages */}

<aside
  ref={notificationsSectionRef}
  id="dashboard-notifications"
  className="min-w-0 scroll-mt-24 lg:sticky lg:top-24 lg:self-start"
>
  <div className="flex items-end justify-between px-4">
    <Mini
      key={panelMode}
      name={panelMode === 'notifications' ? 'bell' : 'post'}
      className="relative z-10 -mb-[7px] w-[100px]"
    />
    <button
      type="button"
      onClick={switchCommunicationPanel}
      aria-label={
        panelMode === 'notifications'
          ? 'Show messages'
          : 'Show notifications'
      }
      aria-controls="dashboard-communication-panel"
      className="relative mb-3 flex min-h-11 items-center gap-3 rounded-full bg-plum px-5 text-paper transition hover:bg-plum-2 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ink"
    >
      <span className="relative">
        <Bell
          size={20}
          aria-hidden="true"
          className={
            panelMode === 'notifications'
              ? 'text-paper'
              : 'text-paper/60'
          }
        />

        {notifications.unreadCount !== null &&
          notifications.unreadCount > 0 && (
            <span
              aria-label={`${notifications.unreadCount} unread notifications`}
              className="absolute -right-2.5 -top-2.5 min-w-[18px] rounded-full bg-rose px-1 text-center text-[11px] font-bold leading-[18px] text-white ring-[1.5px] ring-paper"
            >
              {notifications.unreadCount > 99
                ? '99+'
                : notifications.unreadCount}
            </span>
          )}
      </span>

      <span
        aria-hidden="true"
        className="h-5 w-px bg-paper/30"
      />

      <span className="relative">
        <Mail
          size={20}
          aria-hidden="true"
          className={
            panelMode === 'messages'
              ? 'text-paper'
              : 'text-paper/60'
          }
        />

        {totalUnreadMessages !== null &&
          totalUnreadMessages > 0 && (
            <span
              aria-label={`${totalUnreadMessages} unread messages`}
              className="absolute -right-2.5 -top-2.5 min-w-[18px] rounded-full bg-rose px-1 text-center text-[11px] font-bold leading-[18px] text-white ring-[1.5px] ring-paper"
            >
              {totalUnreadMessages > 99
                ? '99+'
                : totalUnreadMessages}
            </span>
          )}
      </span>
    </button>
  </div>

  <div
    id="dashboard-communication-panel"
    className="min-w-0 [perspective:1200px]"
  >
    <div
      className="relative grid min-w-0 transition-transform duration-500 ease-in-out motion-reduce:transition-none [transform-style:preserve-3d]"
      style={{
        transform:
          panelMode === 'messages'
            ? 'rotateY(180deg)'
            : 'rotateY(0deg)',
      }}
    >
      <div
        ref={notificationFace}
        aria-hidden={panelMode !== 'notifications'}
        inert={panelMode !== 'notifications'}
        className="col-start-1 row-start-1 min-w-0 [backface-visibility:hidden]"
      >
        {panelMode === 'notifications' && (
          <DashboardNotifications
            key={`notifications:${account.id}`}
            accessToken={accessToken}
            notifications={notifications}
            context={{ mode: 'student' }}
            onTargetChanged={refreshEvents}
           onOpenDetails={notification => {
  const destination =
    resolvePersonalNotificationTarget(notification)

  if (destination) {
    switch (destination.kind) {
      case 'nominations':
        document
          .getElementById('dashboard-board-nominations')
          ?.scrollIntoView({
            behavior: 'smooth',
            block: 'start',
          })
        return

      case 'payments':
        document
          .getElementById('dashboard-applications-payments')
          ?.scrollIntoView({
            behavior: 'smooth',
            block: 'start',
          })
        return

      case 'profile':
        onProfile()
        return

      case 'club':
        onClub(destination.clubId)
        return
    }
  }

  setSelectedNotification({
    accountId: account.id,
    notification,
  })

  window.scrollTo({
    top: 0,
    behavior: 'instant',
  })
}}
          />
        )}
        <div ref={notificationSnapshot} inert aria-hidden="true" className="empty:hidden pointer-events-none" />
      </div>

      <div
        ref={messageFace}
        aria-hidden={panelMode !== 'messages'}
        inert={panelMode !== 'messages'}
        className="col-start-1 row-start-1 min-w-0 [backface-visibility:hidden] [transform:rotateY(180deg)]"
      >
        {panelMode === 'messages' && messagingDenied && (
          <p role="alert" className="student-panel rounded-[26px] border border-ink/10 bg-card p-5 text-sm text-[#6e1630]">{messaging.error}</p>
        )}
        {panelMode === 'messages' && !messagingDenied && (
          <DashboardMessages
  key={JSON.stringify([
    account.id,
    accessToken,
  ])}
  accessToken={accessToken}
  accountId={account.id}
  onChanged={refreshAllMessaging}
/>
        )}
        <div ref={messageSnapshot} inert aria-hidden="true" className="empty:hidden pointer-events-none" />
      </div>
    </div>
  </div>
</aside>

      </div>

      {/* Existing membership card popup */}

      {card && student && (
        <MembershipCardModal
          key={card.id}
          membership={card}
          student={student}
          onClose={() => setCardId(null)}
          onRenew={clubId => {
            setCardId(null)
            onClub(clubId)
          }}
        />
      )}

    </main>
  )
}
