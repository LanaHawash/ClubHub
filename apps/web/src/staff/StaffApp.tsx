import { PhoneMenu, PhoneTop } from './PhoneShell'
import { useLayoutEffect, useState } from 'react'
import {
  ArrowLeft,
  Bell,
  Mail,
  CheckCheck,
  LayoutDashboard,
  LogOut,
  School,
  UserCog,
  Users,
  Megaphone,
} from 'lucide-react'
import ClubsManagementPage from './ClubsManagementPage'
import ClubManagementDetailPage from './ClubManagementDetailPage'
import SupervisorsPage from './SupervisorsPage'
import AnnouncementsManagementPage from './AnnouncementsManagementPage'
import SupervisorClubsPage from './SupervisorClubsPage'
import StaffApprovals from './StaffApprovals'
import DeanshipOverview from './DeanshipOverview'
import SupervisorOverview from './SupervisorOverview'
import StaffNotifications from './StaffNotifications'
import ExpandedMessagingInbox from '../components/ExpandedMessagingInbox'

import {
  useStaffUnreadCount,
} from '../hooks/useExpandedMessagingResources'

import {
  clearExpandedMessagingScope,
} from '../api/messagingPending'

import { EventApiError } from '../api/events'
import {
  useEventNotifications,
} from '../hooks/useEventNotifications'


import {
  useStaffEventApprovals,
} from '../hooks/useStaffEventApprovals'

import { useStaffRequests } from '../hooks/useStaffRequests'
import { staffName } from '../utils/staffRequests'

type StaffRole = 'DEANSHIP' | 'SUPERVISOR'

type Section =
  | 'overview'
  | 'notifications'
  | 'messages'
  | 'approvals'
  | 'clubs'
  | 'supervisors'
  | 'announcements'

type Props = {
  role: StaffRole
  name?: string
  accountId: string
  accessToken: string
  initialSection?: Section
  onStudentSite: () => void
  onSignOut: () => void
}

export default function StaffApp({
  role,
  accountId,
  name,
  accessToken,
  initialSection = 'overview',
  onStudentSite,
  onSignOut,
}: Props) {
  const [section, setSection] = useState<Section>(initialSection)
  const eventApprovals =
  useStaffEventApprovals(accessToken)
  const notifications =
  useEventNotifications(accessToken)
  const isDeanship = role === 'DEANSHIP'
  const messaging = useStaffUnreadCount(
  accessToken,
  { context: role },
)

const messagingAccessDenied =
  messaging.cause instanceof EventApiError &&
  (
    messaging.cause.status === 401 ||
    messaging.cause.status === 403
  )

useLayoutEffect(() => {
  if (!messagingAccessDenied) return

  clearExpandedMessagingScope(
    accessToken,
    role,
  )
}, [
  accessToken,
  role,
  messagingAccessDenied,
])
  const requests =
  useStaffRequests(accessToken, isDeanship, eventApprovals)
  const [selectedRequest, setSelectedRequest] =
  useState<string | null>(null)


  // Sprint 3: Track the selected club in Deanship management.
  const [selectedClubId, setSelectedClubId] =
  useState<string | null>(null) 

  // The money list on the overview opens a club straight on its finances.
  const [clubTab, setClubTab] =
    useState<'overview' | 'finance'>('overview')

  function openClubMoney(clubId: string) {
    openSection('clubs')
    setSelectedClubId(clubId)
    setClubTab('finance')
  }

  const cancelAsked = requests.items
    .filter(item => item.kind === 'cancellation')
    .map(item => item.eventId)

    function openClubManagement(clubId: string) {
      setSelectedClubId(clubId)
      window.scrollTo(0, 0)
    }

    function backToClubs() {
      setClubTab('overview')
      setSelectedClubId(null)
      window.scrollTo(0, 0)
    }

  function openSection(next: Section) {
    setSection(next)
    setSelectedRequest(null)
    setSelectedClubId(null)
    setClubTab('overview')
    window.scrollTo(0, 0)
  }

  function openRequest(key: string | null) {
    setSection('approvals')
    setSelectedRequest(key)
    window.scrollTo(0, 0)
  }

  const person = staffName(name)
  const displayName = isDeanship ? 'Deanship' : person.full

  const navigation: {
  key: Section
  label: string
  Icon: typeof LayoutDashboard
}[] = [
  {
    key: 'overview',
    label: 'Overview',
    Icon: LayoutDashboard,
  },
  {
  key: 'notifications',
  label: 'Notifications',
  Icon: Bell,
},
 {
  key: 'messages',
  label: 'Messages',
  Icon: Mail,
},
  {
    key: 'approvals',
    label: 'Approvals',
    Icon: CheckCheck,
  },
  {
    key: 'clubs',
    label: isDeanship ? 'Clubs' : 'My clubs',
    Icon: School,
  },
 ...(isDeanship
    ? [
        {
          key: 'supervisors' as const,
          label: 'Supervisors',
          Icon: UserCog,
        },
        {
          key: 'announcements' as const,
          label: 'Announcements',
          Icon: Megaphone,
        },
      ]
    : []),
]as const

  return (
    <div className="min-h-screen bg-paper text-ink lg:grid lg:grid-cols-[17rem_1fr]">
      {/* STAFF SIDEBAR */}
      <aside className="hidden bg-ink text-paper lg:sticky lg:top-0 lg:block lg:h-screen">
        <div className="flex h-full flex-col gap-4 p-4 lg:gap-6 lg:p-5">

          {/* STAFF IDENTITY */}
          <div className="flex items-center gap-3">
            <span className="grid size-12 shrink-0 place-items-center rounded-2xl bg-butter font-display text-xl italic text-ink">
              {isDeanship ? (
                <Users size={22} aria-hidden="true" />
              ) : (
                person.initials
              )}
            </span>

            <div className="min-w-0">
              <p className="break-words font-display text-2xl leading-none">
                {displayName}
              </p>

              <p className="mt-1 font-mono text-[10px] uppercase tracking-widest text-paper/60">
                {isDeanship ? 'Student Affairs' : 'Supervisor'}
              </p>
            </div>
          </div>

          {/* NAVIGATION */}
          <nav
            className="grid grid-cols-[repeat(auto-fit,minmax(92px,1fr))] gap-1.5 lg:flex lg:flex-col lg:gap-1"
            aria-label="Staff administration"
          >
            {navigation.map(({ key, label, Icon }) => {
              const active = section === key

              return (
                <button
                  key={key}
                  type="button"
                  onClick={() => openSection(key)}
                  aria-current={active ? 'page' : undefined}
                  className={`relative flex min-h-16 flex-col items-center justify-center gap-1.5 rounded-[18px] px-1 text-center text-[13px] font-semibold leading-tight transition lg:min-h-0 lg:shrink-0 lg:flex-row lg:justify-start lg:gap-3 lg:whitespace-nowrap lg:rounded-full lg:px-4 lg:py-2.5 lg:text-left lg:text-sm lg:leading-normal ${
                    active
                      ? 'bg-paper text-ink'
                      : 'hover:bg-paper/10'
                  }`}
                >
<Icon size={17} aria-hidden="true" />

<span>{label}</span>

{key === 'notifications' &&
  notifications.unreadCount !== null &&
  notifications.unreadCount > 0 && (
    <span
      aria-label={`${notifications.unreadCount} unread event notifications`}
      className="absolute left-[calc(50%+13px)] top-1.5 grid min-w-6 place-items-center rounded-full bg-rose px-1.5 py-0.5 text-xs font-bold text-white ring-[1.5px] ring-paper lg:static lg:ml-auto"
    >
      {notifications.unreadCount}
    </span>
  )}
{key === 'messages' &&
  !messagingAccessDenied &&
  messaging.unreadCount !== null &&
  messaging.unreadCount > 0 && (
    <span
      aria-label={`${messaging.unreadCount} unread messages`}
      className="absolute left-[calc(50%+13px)] top-1.5 grid min-w-6 place-items-center rounded-full bg-rose px-1.5 py-0.5 text-xs font-bold text-white ring-[1.5px] ring-paper lg:static lg:ml-auto"
    >
      {messaging.unreadCount > 99
        ? '99+'
        : messaging.unreadCount}
    </span>
  )}
{key === 'approvals' &&
  !requests.loading &&
  !requests.error &&
  requests.count > 0 && (
    <span
      aria-label={`${requests.count} pending approvals`}
      className="absolute left-[calc(50%+13px)] top-1.5 grid min-w-6 place-items-center rounded-full bg-rose px-1.5 py-0.5 text-xs font-bold text-white ring-[1.5px] ring-paper lg:static lg:ml-auto"
    >
      {requests.count}
    </span>
  )}
                </button>
              )
            })}
          </nav>

          {/* BOTTOM ACTIONS */}
          <div className="mt-auto hidden space-y-1 lg:block">
            <button
              type="button"
              onClick={onStudentSite}
              className="flex w-full items-center gap-3 rounded-full px-4 py-2.5 text-sm font-semibold text-paper/70 hover:bg-paper/10"
            >
              <ArrowLeft size={17} aria-hidden="true" />
              Student site
            </button>

            <button
              type="button"
              onClick={onSignOut}
              className="flex w-full items-center gap-3 rounded-full px-4 py-2.5 text-sm font-semibold text-paper/70 hover:bg-paper/10"
            >
              <LogOut size={17} aria-hidden="true" />
              Sign out
            </button>
          </div>
        </div>
      </aside>

      <PhoneTop
        dark
        name={displayName}
        badge={
          <span className="grid size-11 shrink-0 place-items-center rounded-[14px] bg-butter font-display text-lg italic text-ink">
            {isDeanship ? <Users size={20} aria-hidden="true" /> : person.initials}
          </span>
        }
        current={section === 'notifications' || section === 'messages' ? section : undefined}
        unreadNotifications={notifications.unreadCount}
        unreadMessages={messagingAccessDenied ? null : messaging.unreadCount}
        onNotifications={() => openSection('notifications')}
        onMessages={() => openSection('messages')}
      />

      {/* MAIN CONTENT */}
<main className="min-w-0 px-4 pb-32 pt-7 sm:px-8 lg:px-12 lg:py-10">
        {section === 'overview' ? (
          <div className="mx-auto max-w-[66rem] anim-rise">
            {isDeanship ? (
              <DeanshipOverview
                accessToken={accessToken}
                requests={requests}
                onOpenApprovals={() => openRequest(null)}
                onReview={openRequest}
                onOpenSupervisors={() => openSection('supervisors')}
                onOpenClubs={() => openSection('clubs')}
                onOpenClubMoney={openClubMoney}
              />
            ) : (
              <SupervisorOverview
                accessToken={accessToken}
                name={name}
                requests={requests}
                onOpenApprovals={() => openRequest(null)}
                onReview={openRequest}
                onOpenClub={clubId => {
                  openSection('clubs')
                  setSelectedClubId(clubId)
                }}
                onOpenClubMoney={openClubMoney}
              />
            )}
          </div>
        ) : section === 'notifications' ? (
          <div className="mx-auto max-w-[66rem] anim-rise">
            <StaffNotifications
              key={accountId}
              accessToken={accessToken}
              accountId={accountId}
              notifications={notifications}
              requests={requests}
              onReview={openRequest}
            />
          </div>
       ) : section === 'messages' ? (
  <div className="mx-auto max-w-[66rem] anim-rise">
    {messagingAccessDenied ? (
      <div
        role="alert"
        className="rounded-2xl border border-rose/20 bg-paper p-5 text-sm text-[#6e1630]"
      >
        <p>
          You no longer have access to messages.
        </p>
      </div>
    ) : (
      <ExpandedMessagingInbox
        accessToken={accessToken}
        accountId={accountId}
        scope={{ context: role }}
        onChanged={messaging.refresh}
      />
    )}
  </div>
) : section === 'approvals' ? (
  <div className="mx-auto max-w-[66rem] anim-rise">
    <StaffApprovals
              key={accountId}
              accessToken={accessToken}
              accountId={accountId}
              isDeanship={isDeanship}
              approvals={eventApprovals}
              requests={requests}
              selected={selectedRequest}
              onSelect={openRequest}
            />
          </div>
        ) : section === 'announcements' ? (
          <AnnouncementsManagementPage
            key={JSON.stringify([accountId, accessToken])}
            accessToken={accessToken}
          />
        ) : section === 'supervisors' ? (
          <SupervisorsPage accessToken={accessToken} />
        ) : !isDeanship ? (
          <SupervisorClubsPage
            key={`${accessToken}:${selectedClubId ?? 'all'}`}
            accessToken={accessToken}
            initialClubId={selectedClubId}
            initialTab={clubTab}
            cancelAsked={cancelAsked}
            onEventChanged={requests.refresh}
          />
        ) : selectedClubId ? (
          <ClubManagementDetailPage
            clubId={selectedClubId}
            accessToken={accessToken}
            initialTab={clubTab}
            cancelAsked={cancelAsked}
            onEventChanged={requests.refresh}
            onBack={backToClubs}
          />
        ) : (
          <ClubsManagementPage
            accessToken={accessToken}
            onClubSelect={openClubManagement}
          />
        )}

      </main>

      <PhoneMenu
        label="Staff administration"
        items={navigation
          .filter(({ key }) => ['overview', 'approvals', 'clubs', 'supervisors'].includes(key))
          .map(({ key, label, Icon }) => ({
            key,
            label,
            Icon,
            active: section === key,
            count: key === 'approvals' && !requests.loading && !requests.error ? requests.count : null,
            countLabel: 'pending approvals',
            onClick: () => openSection(key),
          }))}
        more={[
          ...(isDeanship ? [{
            key: 'announcements',
            label: 'Announcements',
            Icon: Megaphone,
            active: section === 'announcements',
            onClick: () => openSection('announcements'),
          }] : []),
          { key: 'site', label: 'Student site', Icon: ArrowLeft, onClick: onStudentSite },
          { key: 'out', label: 'Sign out', Icon: LogOut, onClick: onSignOut },
        ]}
      />
    </div>
  )
}
