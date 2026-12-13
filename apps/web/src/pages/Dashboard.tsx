import { useState } from 'react'

import { UserRound } from 'lucide-react'

import type { SignedInAccount } from './SignIn'

import PinnedStats from '../components/PinnedStats'

import { Btn } from '../components/PaymentUI'

import MembershipCard from './MembershipCard'

import MembershipCardModal from '../components/MembershipCardModal'

import MembershipApplications from '../components/MembershipApplications'

import StudentBoardNominations from '../components/StudentBoardNominations'

import StudentEventRegistrations from '../components/StudentEventRegistrations'

import DashboardNotifications from '../components/DashboardNotifications'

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

import type {
  StudentMembership,
  MembershipCardStatus,
} from '../api/membership.types'

type DashboardProps = {
  account: SignedInAccount
  accessToken: string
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
  useEventNotifications(accessToken)

  const eventStats =
    eventRegistrations !== null
      ? getStudentEventStats(eventRegistrations)
      : null

  const [cardId, setCardId] =
    useState<string | null>(null)

    const [selectedNotification, setSelectedNotification] =
  useState<{
    accountId: string
    notification: EventNotification
  } | null>(null)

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
    },
    {
      k: 'Upcoming events',
      v: eventStats?.upcoming ?? '—',
      bg: 'bg-butter',
    },
    {
      k: 'Payments pending',
      v:
        data && eventStats
          ? data.stats.pendingApplications +
            eventStats.pending
          : '—',
      bg: 'bg-rose-soft',
    },
    {
  k: 'Unread event alerts',
  v: notifications.unreadCount ?? '—',
  bg: 'bg-mint',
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

        <div className="min-w-0 flex-1">

          <p className="font-mono text-xs uppercase tracking-[0.2em] text-rose">
            Student dashboard
          </p>

          <h1 className="mt-2 font-display text-5xl leading-none sm:text-7xl">
            Hi, {
              (
                student?.fullName ??
                account.universityStudent?.fullName ??
                'Student'
              ).split(' ')[0]
            }.
          </h1>

        </div>

        <button
          type="button"
          onClick={onProfile}
          className="rounded-full border border-ink/20 px-5 py-2.5 text-sm font-semibold text-ink transition hover:bg-paper-2"
        >
          View profile
        </button>

      </header>

      <PinnedStats stats={stats} />

      {/* Full-width nomination section */}

      <StudentBoardNominations
        accessToken={accessToken}
        onClub={onClub}
      />

      {/* Original Figma two-column dashboard layout */}

      <div className="mt-6 grid gap-10 lg:grid-cols-[minmax(0,1fr)_minmax(0,400px)]">
        {/* Left column */}

        <div className="min-w-0 space-y-14">

          <section>

            <h2 className="mb-5 font-display text-4xl">
              My memberships
            </h2>

            {loading && (
              <p
                role="status"
                className="rounded-3xl border border-dashed border-ink/25 p-10 text-center text-ink-2"
              >
                Loading memberships...
              </p>
            )}

            {error && (
              <div className="rounded-3xl border border-ink/10 bg-card p-6">

                <p
                  role="alert"
                  className="text-sm text-ink-2"
                >
                  {error}
                </p>

                <Btn
                  className="mt-4"
                  onClick={refresh}
                >
                  Try again
                </Btn>

              </div>
            )}

            {!loading &&
              !error &&
              student &&
              (
                sorted.length === 0 ? (
                  <p className="rounded-3xl border border-dashed border-ink/25 p-10 text-center text-ink-2">
                    No memberships yet.{' '}

                    <button
                      type="button"
                      className="font-semibold underline"
                      onClick={onClubs}
                    >
                      Find a club
                    </button>
                  </p>
                ) : (
                  <div className="grid gap-5 sm:grid-cols-2">

                    {sorted.map(m => (
                      <div
                        key={m.id}
                        className="min-w-0"
                      >

                        <button
                          type="button"
                          onClick={() => openCard(m)}
                          className="block w-full text-left transition hover:-translate-y-1"
                          aria-label={`Open ${m.club.name} card`}
                        >

                          <MembershipCard
                            m={m}
                            student={student}
                          />

                        </button>

                        <div className="mt-2 flex flex-wrap items-center justify-between gap-2 px-1 text-sm">

                          <button
                            type="button"
                            onClick={() => onClub(m.clubId)}
                            className="font-semibold hover:underline"
                          >
                            {m.club.name}
                          </button>

                          {m.status === 'ACTIVE' && (
                            <span className="inline-flex items-center rounded-full bg-mint px-2.5 py-1 text-xs font-semibold text-[#16342a]">
                              Active
                            </span>
                          )}

                          {m.status === 'UPCOMING' && (
                            <span className="inline-flex items-center rounded-full bg-butter px-2.5 py-1 text-xs font-semibold">
                              Upcoming
                            </span>
                          )}

                          {m.status === 'EXPIRED' &&
                            m.club.status === 'ACTIVE' && (
                              <Btn
                                size="sm"
                                v="rose"
                                onClick={() => onClub(m.clubId)}
                              >
                                Renew
                              </Btn>
                            )}

                          {m.status === 'EXPIRED' &&
                            m.club.status === 'ARCHIVED' && (
                              <span className="inline-flex items-center rounded-full bg-ink/10 px-2.5 py-1 text-xs font-semibold">
                                Expired
                              </span>
                            )}

                        </div>

                      </div>
                    ))}

                  </div>
                )
              )}

          </section>

         <StudentEventInvitations
  key={`invitations:${account.id}`}
  accessToken={accessToken}
/>

          {/* Real monthly application and payment history */}

          {!loading && !error && data && (
            <MembershipApplications
              applications={data.applications}
              onClub={onClub}
            />
          )}

          <StudentEventRegistrations
            accessToken={accessToken}
            registrations={eventRegistrations}
            loading={eventsLoading}
            error={eventsError}
            onRefresh={refreshEvents}
            onEvents={onEvents}
            onClub={onClub}
          />

        </div>

        {/* Right column: original Notifications sidebar */}

   <aside className="min-w-0 lg:sticky lg:top-24 lg:self-start">
  <DashboardNotifications
    key={`notifications:${account.id}`}
    accessToken={accessToken}
    notifications={notifications}
    context={{ mode: 'student' }}
    onTargetChanged={refreshEvents}
    onOpenDetails={notification => {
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
