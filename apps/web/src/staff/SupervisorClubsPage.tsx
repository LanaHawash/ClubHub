import {
  useEffect,
  useState,
} from 'react'

import {
  ArrowLeft,
} from 'lucide-react'

import {
  Btn,
  Eyebrow,
} from '../components/PaymentUI'

import {
  clubTone,
  getClubInitials,
} from '../components/ClubCard'

import StaffClubMembers
  from './StaffClubMembers'

type SupervisorClub = {
  id: string

  name: string

  logoUrl: string | null

  classification: string

  status: 'ACTIVE' | 'ARCHIVED'

  memberCount: number

  supervisor: {
    id: string

    fullName: string
  } | null
}

type Props = {
  accessToken: string
  initialClubId?: string | null
}

type ClubTab =
  | 'overview'
  | 'members'
  | 'events'
  | 'finance'

const tabs: {
  id: ClubTab

  label: string
}[] = [
  {
    id: 'overview',
    label: 'Overview',
  },
  {
    id: 'members',
    label: 'Members',
  },
  {
    id: 'events',
    label: 'Events',
  },
  {
    id: 'finance',
    label: 'Finance',
  },
]

export default function SupervisorClubsPage({
  accessToken,
  initialClubId,
}: Props) {
  const [clubs, setClubs] =
    useState<SupervisorClub[]>([])

  const [loading, setLoading] =
    useState(true)

  const [error, setError] =
    useState('')

  const [refreshVersion, setRefreshVersion] =
    useState(0)

const [selectedClubId, setSelectedClubId] =
  useState<string | null>(
    initialClubId ?? null,
  )
  const [tab, setTab] =
    useState<ClubTab>('overview')

  useEffect(() => {
    const controller =
      new AbortController()

    async function load() {
      try {
        const response = await fetch(
          '/api/clubs/my-supervised-clubs',
          {
            headers: {
              Authorization: `Bearer ${accessToken}`,
            },

            cache: 'no-store',

            signal: controller.signal,
          },
        )

        if (!response.ok) {
          throw new Error(
            'Unable to load your assigned clubs.',
          )
        }

        const result: SupervisorClub[] =
          await response.json()

        if (!controller.signal.aborted) {
          setClubs(result)

          setError('')

          setSelectedClubId(current =>
            current &&
            !result.some(club => club.id === current)
              ? null
              : current,
          )
        }
      } catch (reason) {
        if (!controller.signal.aborted) {
          setClubs([])

          setError(
            reason instanceof Error
              ? reason.message
              : 'Unable to load clubs.',
          )
        }
      } finally {
        if (!controller.signal.aborted) {
          setLoading(false)
        }
      }
    }

    void load()

    function refreshOnFocus() {
      void load()
    }

    window.addEventListener(
      'focus',
      refreshOnFocus,
    )

    return () => {
      controller.abort()

      window.removeEventListener(
        'focus',
        refreshOnFocus,
      )
    }
  }, [
    accessToken,

    refreshVersion,
  ])

  const selectedClub =
    clubs.find(
      club => club.id === selectedClubId,
    ) ?? null

  function openClub(clubId: string) {
    setSelectedClubId(clubId)

    setTab('overview')

    window.scrollTo(0, 0)
  }

  function backToClubs() {
    setSelectedClubId(null)

    setRefreshVersion(
      current => current + 1,
    )

    window.scrollTo(0, 0)
  }

  if (loading) {
    return (
      <p role="status" className="text-ink-2">
        Loading your clubs...
      </p>
    )
  }

  if (error) {
    return (
      <div className="rounded-3xl border border-ink/10 bg-card p-6">

        <p role="alert" className="text-rose">
          {error}
        </p>

        <Btn
          className="mt-4"
          onClick={() => {
            setLoading(true)

            setRefreshVersion(
              current => current + 1,
            )
          }}
        >
          Try again
        </Btn>

      </div>
    )
  }

  if (selectedClub) {
    const [bg, fg] =
      clubTone(selectedClub.id)

    return (
      <section>

        <button
          type="button"

          onClick={backToClubs}

          className="mb-5 inline-flex items-center gap-2 text-sm font-semibold text-ink-2 hover:text-ink"
        >
          <ArrowLeft size={16} />

          My clubs
        </button>

        <div className="mb-8 flex flex-wrap items-center gap-5">

          <span
            className="grid size-20 shrink-0 place-items-center rounded-3xl font-display text-3xl italic"

            style={{
              background: bg,

              color: fg,
            }}
          >
            {getClubInitials(
              selectedClub.name,
            )}
          </span>

          <div>

            <Eyebrow className="text-rose opacity-100">
              Club management
            </Eyebrow>

            <h1 className="mt-2 font-display text-5xl">
              {selectedClub.name}
            </h1>

          </div>

        </div>

        <nav
          aria-label="Club management"

          className="mb-8 flex flex-wrap gap-2 border-b border-ink/10 pb-4"
        >

          {tabs.map(item => (
            <button
              key={item.id}

              type="button"

              onClick={() => {
                setTab(item.id)
              }}

              aria-current={
                tab === item.id
                  ? 'page'
                  : undefined
              }

              className={`rounded-full px-5 py-2 text-sm font-semibold transition ${
                tab === item.id
                  ? 'bg-ink text-paper'
                  : 'hover:bg-ink/10'
              }`}
            >
              {item.label}
            </button>
          ))}

        </nav>

        {tab === 'overview' && (

          <div className="grid gap-5 lg:grid-cols-2">

            <section className="rounded-3xl border border-ink/10 bg-card p-6">

              <h2 className="font-display text-3xl">
                Club overview
              </h2>

              <dl className="mt-5 space-y-4 text-sm">

                <div className="flex justify-between gap-4">

                  <dt className="text-ink-2">
                    Members
                  </dt>

                  <dd className="font-semibold">
                    {selectedClub.memberCount}
                  </dd>

                </div>

                <div className="flex justify-between gap-4">

                  <dt className="text-ink-2">
                    Status
                  </dt>

                  <dd className="font-semibold">
                    {selectedClub.status === 'ACTIVE'
                      ? 'Active'
                      : 'Archived'}
                  </dd>

                </div>

                <div className="flex justify-between gap-4">

                  <dt className="text-ink-2">
                    Audience
                  </dt>

                  <dd className="font-semibold">

                    {selectedClub.classification === 'GENERAL'
                      ? 'General interest'
                      : selectedClub.classification === 'MAJOR_BASED'
                        ? 'By major'
                        : 'By faculty'}

                  </dd>

                </div>

              </dl>

            </section>

            <section className="rounded-3xl border border-ink/10 bg-card p-6">

              <h2 className="font-display text-3xl">
                Supervisor
              </h2>

              <p className="mt-5 font-semibold">
                {selectedClub.supervisor?.fullName}
              </p>

            </section>

          </div>

        )}

        {tab === 'members' && (
          <StaffClubMembers
            key={selectedClub.id}

            clubId={selectedClub.id}

            clubName={selectedClub.name}

            accessToken={accessToken}
          />
        )}

        {(tab === 'events' ||
          tab === 'finance') && (

          <div className="rounded-3xl border border-ink/10 bg-card p-8">

            <h2 className="font-display text-3xl capitalize">
              {tab}
            </h2>

            <p className="mt-4 text-ink-2">
              This section will be connected in a later sprint.
            </p>

          </div>

        )}

      </section>
    )
  }

  return (
    <section>

      <div className="mb-8">

        <Eyebrow className="text-rose opacity-100">
          Your clubs
        </Eyebrow>

        <h1 className="mt-2 font-display text-5xl leading-none sm:text-6xl">
          Clubs you supervise
        </h1>

      </div>

      {clubs.length === 0 ? (

        <div className="rounded-3xl border-2 border-dashed border-ink/20 p-10 text-center">

          <h2 className="font-display text-3xl">
            No clubs assigned
          </h2>

          <p className="mt-2 text-ink-2">
            Your assigned clubs will appear here.
          </p>

        </div>

      ) : (

        <div className="overflow-x-auto rounded-3xl border border-ink/10 bg-card">

          <table className="w-full min-w-[32rem] text-left text-sm">

            <thead className="border-b border-ink/10 text-xs uppercase tracking-wider text-ink-2">

              <tr>

                <th className="p-4 font-semibold">
                  Club
                </th>

                <th className="p-4 font-semibold">
                  Supervisor
                </th>

                <th className="p-4 font-semibold">
                  Members
                </th>

                <th className="p-4 font-semibold">
                  Status
                </th>

              </tr>

            </thead>

            <tbody className="divide-y divide-ink/10">

              {clubs.map(club => {
                const [bg, fg] =
                  clubTone(club.id)

                return (
                  <tr key={club.id}>

                    <td className="p-4">

                      <button
                        type="button"

                        onClick={() => {
                          openClub(club.id)
                        }}

                        className="flex items-center gap-3 text-left font-semibold hover:underline"
                      >

                        <span
                          className="grid size-11 shrink-0 place-items-center rounded-xl font-display text-lg italic"

                          style={{
                            background: bg,

                            color: fg,
                          }}
                        >
                          {getClubInitials(
                            club.name,
                          )}
                        </span>

                        {club.name}

                      </button>

                    </td>

                    <td className="p-4 text-ink-2">
                      {club.supervisor?.fullName}
                    </td>

                    <td className="p-4 font-mono">
                      {club.memberCount}
                    </td>

                    <td className="p-4">

                      <span
                        className={`rounded-full px-2.5 py-1 text-xs font-semibold ${
                          club.status === 'ACTIVE'
                            ? 'bg-mint text-[#16342a]'
                            : 'bg-ink/10 text-ink-2'
                        }`}
                      >
                        {club.status === 'ACTIVE'
                          ? 'Active'
                          : 'Archived'}
                      </span>

                    </td>

                  </tr>
                )
              })}

            </tbody>

          </table>

        </div>

      )}

    </section>
  )
}