import { useState } from 'react'
import {
  ArrowLeft,
  Bell,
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
import EventRevisionInbox from './EventRevisionInbox'
import { PageHead } from './EventAdminUI'
import DashboardNotifications from '../components/DashboardNotifications'

import {
  useEventNotifications,
} from '../hooks/useEventNotifications'


import {
  useStaffEventApprovals,
} from '../hooks/useStaffEventApprovals'

type StaffRole = 'DEANSHIP' | 'SUPERVISOR'

type Section =
  | 'overview'
  | 'notifications'
  | 'approvals'
  | 'clubs'
  | 'supervisors'
  | 'announcements'

type Props = {
  role: StaffRole
  name?: string
  accountId: string
  accessToken: string
  onStudentSite: () => void
  onSignOut: () => void
}

export default function StaffApp({
  role,
  accountId,
  name,
  accessToken,
  onStudentSite,
  onSignOut,
}: Props) {
  const [section, setSection] = useState<Section>('overview')
  const eventApprovals =
  useStaffEventApprovals(accessToken)
  const notifications =
  useEventNotifications(accessToken)
  const [selectedApprovalId, setSelectedApprovalId] =
  useState<string | null>(null)


  // Sprint 3: Track the selected club in Deanship management.
  const [selectedClubId, setSelectedClubId] =
  useState<string | null>(null) 

    function openClubManagement(clubId: string) {
      setSelectedClubId(clubId)
      window.scrollTo(0, 0)
    }

    function backToClubs() {
      setSelectedClubId(null)
      window.scrollTo(0, 0)
    }

  const isDeanship = role === 'DEANSHIP'

  // Use the account email until the supervisor profile
  // is available from the API.
  const firstName = name?.trim().split(/\s+/)[0]

  const displayName = isDeanship
    ? 'Deanship'
    : firstName || 'Supervisor'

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

  const currentSection = navigation.find(
    (item) => item.key === section,
  )

  const initials = displayName
    .replace(/^(Prof\.|Dr\.)\s+/i, '')
    .charAt(0)
    .toUpperCase()

  return (
    <div className="min-h-screen bg-paper text-ink lg:grid lg:grid-cols-[17rem_1fr]">
      {/* STAFF SIDEBAR */}
      <aside className="border-b border-ink/10 bg-ink text-paper lg:sticky lg:top-0 lg:h-screen lg:border-b-0">
        <div className="flex h-full flex-col gap-4 p-4 lg:gap-6 lg:p-5">

          {/* STAFF IDENTITY */}
          <div className="flex items-center gap-3">
            <span className="grid size-12 shrink-0 place-items-center rounded-2xl bg-butter font-display text-xl italic text-ink">
              {isDeanship ? (
                <Users size={22} aria-hidden="true" />
              ) : (
                initials
              )}
            </span>

            <div className="min-w-0">
              <p className="truncate font-display text-2xl leading-none">
                {displayName}
              </p>

              <p className="mt-1 font-mono text-[10px] uppercase tracking-widest text-paper/60">
                {isDeanship ? 'Student Affairs' : 'Supervisor'}
              </p>
            </div>
          </div>

          {/* NAVIGATION */}
          <nav
            className="flex gap-1 overflow-x-auto lg:flex-col"
            aria-label="Staff administration"
          >
            {navigation.map(({ key, label, Icon }) => {
              const active = section === key

              return (
                <button
                  key={key}
                  type="button"
onClick={() => {
  setSection(key)
  setSelectedClubId(null)
  setSelectedApprovalId(null)
}}
                  aria-current={active ? 'page' : undefined}
                  className={`flex shrink-0 items-center gap-3 whitespace-nowrap rounded-full px-4 py-2.5 text-sm font-semibold transition ${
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
      className="ml-auto grid min-w-6 place-items-center rounded-full bg-rose px-1.5 py-0.5 text-xs font-bold text-white"
    >
      {notifications.unreadCount}
    </span>
  )}

{key === 'approvals' &&
  !eventApprovals.loading &&
  !eventApprovals.error &&
  eventApprovals.pendingCount > 0 && (
    <span
      aria-label={`${eventApprovals.pendingCount} pending approvals`}
      className="ml-auto grid min-w-6 place-items-center rounded-full bg-rose px-1.5 py-0.5 text-xs font-bold text-white"
    >
      {eventApprovals.pendingCount}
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

      {/* MAIN CONTENT */}
<main className="min-w-0 px-5 py-10 sm:px-8 lg:px-12">
{isDeanship && section === 'overview' ? (
  <div className="anim-rise">

    <DeanshipOverview
      key={accessToken}
      accessToken={accessToken}
      approvals={eventApprovals}
      onOpenApprovals={() => {
        setSelectedApprovalId(null)
        setSection('approvals')
        window.scrollTo(0, 0)
      }}
      onOpenSupervisors={() => {
        setSelectedClubId(null)
        setSection('supervisors')
        window.scrollTo(0, 0)
      }}
    />

    <div className="mt-10 flex gap-4 text-sm font-semibold text-ink-2 lg:hidden">
      <button
        type="button"
        onClick={onStudentSite}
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

  </div>
) : !isDeanship && section === 'overview' ? (
  <div className="anim-rise">

    <SupervisorOverview
      key={accessToken}
      accessToken={accessToken}
      name={name}
      approvals={eventApprovals}
      onOpenApprovals={() => {
        setSelectedApprovalId(null)
        setSection('approvals')
        window.scrollTo(0, 0)
      }}
      onOpenClub={clubId => {
        setSelectedClubId(clubId)
        setSection('clubs')
        window.scrollTo(0, 0)
      }}
    />

    <div className="mt-10 flex gap-4 text-sm font-semibold text-ink-2 lg:hidden">
      <button
        type="button"
        onClick={onStudentSite}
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

  </div>
) : section === 'notifications' ? (
  <div className="mx-auto max-w-5xl anim-rise">
    <PageHead eyebrow="Notification center" title="Requests for you" />
    <DashboardNotifications
      key={`staff-notifications:${accountId}`}
      accessToken={accessToken}
      notifications={notifications}
      context={{ mode: 'staff', accountId }}
    />
  </div>
) : section === 'approvals' ? (
  <div className="mx-auto max-w-5xl anim-rise">
<StaffApprovals
  key={`${role}:${accessToken}:${selectedApprovalId ?? 'all'}`}
  accessToken={accessToken}
  approvals={eventApprovals}
  selectedApprovalId={selectedApprovalId}
/>

<div className="mt-6">
  <EventRevisionInbox
    key={JSON.stringify([accountId, accessToken])}
    accessToken={accessToken}
    accountId={accountId}
  />
</div>

    <div className="mt-10 flex gap-4 text-sm font-semibold text-ink-2 lg:hidden">
      <button
        type="button"
        onClick={onStudentSite}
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
  </div>
) : isDeanship && section === 'announcements' ? (
  <AnnouncementsManagementPage
    key={JSON.stringify([accountId, accessToken])}
    accessToken={accessToken}
  />
) : isDeanship && section === 'supervisors' ? (
  <SupervisorsPage accessToken={accessToken} />
) : !isDeanship && section === 'clubs' ? (
  <SupervisorClubsPage
    key={`${accessToken}:${selectedClubId ?? 'all'}`}
    accessToken={accessToken}
    initialClubId={selectedClubId}
  />
) : isDeanship && section === 'clubs' ? (
          selectedClubId ? (
            <ClubManagementDetailPage
              clubId={selectedClubId}
              accessToken={accessToken}
              onBack={backToClubs}
            />
          ) : (
            <ClubsManagementPage
              accessToken={accessToken}
              onClubSelect={openClubManagement}
            />
          )
        ) : (
          <>
        <div className="mx-auto max-w-5xl anim-rise">

          <p className="mb-3 font-mono text-xs uppercase tracking-[0.2em] text-rose">
            {isDeanship ? 'Deanship' : 'Supervisor'}
          </p>

          <h1 className="font-display text-5xl leading-tight sm:text-6xl">
            {section === 'overview' ? (
              <>
                Good to see you,{' '}
                <em className="text-rose">
                  {isDeanship
                    ? "Dean's office"
                    : displayName}
                </em>
                .
              </>
            ) : (
              currentSection?.label
            )}
          </h1>

          <p className="mt-3 text-ink-2">
            {section === 'overview'
              ? isDeanship
                ? 'Every club, every event waiting on a decision, and who supervises what.'
                : 'Only the clubs assigned to you appear here.'
              : 'This section will be connected to its corresponding Figma screen and ClubHub API.'}
          </p>
        </div>

        {/* MOBILE ACTIONS */}
        <div className="mx-auto mt-10 flex max-w-5xl gap-4 text-sm font-semibold text-ink-2 lg:hidden">
          <button type="button" onClick={onStudentSite}>
            Student site
          </button>

          <button type="button" onClick={onSignOut}>
            Sign out
          </button>
        </div>
          </>
          )}
      </main>
    </div>
  )
}
