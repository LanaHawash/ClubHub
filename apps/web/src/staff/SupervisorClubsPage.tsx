import { WaitingClubs } from '../components/PageLoading'
import EmptyScene from '../components/EmptyScene'
import {
  useEffect,
  useState,
} from 'react'

import {
  ArrowLeft,
  Users,
} from 'lucide-react'

import StaffClubEvents from './StaffClubEvents'
import StaffClubFinance from './StaffClubFinance'
import StaffEventDetail from './StaffEventDetail'
import { useOpenEvent } from '../hooks/useOpenEvent'

import {
  Btn,
  Eyebrow,
} from '../components/PaymentUI'

import ClubFolders from '../components/ClubFolders'
import {
  ARCHIVED_FOLDER_ID,
  buildFolders,
  folderIdsForClub,
} from '../utils/clubFolders'
import type { ClubFolderTile } from '../utils/clubFolders'

import { clubTone, getClubInitials } from '../utils/clubPresentation'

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

type Faculty = { id: string; name: string }
type Major = { id: string; name: string; facultyId: string }

// Faculty and eligible majors of a club, read from the existing public
// GET /api/clubs/:id endpoint (it serves active clubs only).
type ClubPlacement = {
  classification: string
  faculty: { id: string; name: string } | null
  eligibleMajors: { major: { id: string; name: string } }[]
}

type Props = {
  accessToken: string
  initialClubId?: string | null
  initialTab?: 'overview' | 'finance'
  /** Events the signed-in person is asked to cancel. */
  cancelAsked: string[]
  onEventChanged: () => void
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

function audienceLabel(classification: string) {
  return classification === 'GENERAL'
    ? 'General interest'
    : classification === 'MAJOR_BASED'
      ? 'By major'
      : 'By faculty'
}

function audienceHint(classification: string) {
  return classification === 'GENERAL'
    ? 'Every student can join'
    : classification === 'MAJOR_BASED'
      ? 'Only eligible majors can join'
      : 'Students of one faculty can join'
}

export default function SupervisorClubsPage({
  accessToken,
  initialClubId,
  initialTab = 'overview',
  cancelAsked,
  onEventChanged,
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
    useState<ClubTab>(initialTab)

  const openedEvent = useOpenEvent()

  // Folder data. If any of it fails to load, clubs still show, in "Not yet filed".
  const [faculties, setFaculties] =
    useState<Faculty[]>([])

  const [majors, setMajors] =
    useState<Major[]>([])

  const [placements, setPlacements] =
    useState<Record<string, ClubPlacement>>({})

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

  // Faculties and majors, used to work out which faculty folder a club belongs in.
  useEffect(() => {
    const controller =
      new AbortController()

    async function loadUniversityData() {
      try {
        const [facultiesResponse, majorsResponse] =
          await Promise.all([
            fetch('/api/university/faculties', { signal: controller.signal }),
            fetch('/api/university/majors', { signal: controller.signal }),
          ])

        if (!facultiesResponse.ok || !majorsResponse.ok) return

        const facultiesData: Faculty[] =
          await facultiesResponse.json()

        const majorsData: Major[] =
          await majorsResponse.json()

        if (!controller.signal.aborted) {
          setFaculties(facultiesData)

          setMajors(majorsData)
        }
      } catch {
        // Folders fall back to "Not yet filed" without this data.
      }
    }

    void loadUniversityData()

    return () => controller.abort()
  }, [])

  // Faculty and eligible majors of each active club, from the existing club endpoint.
  const activeIdsKey = clubs
    .filter(club => club.status === 'ACTIVE')
    .map(club => club.id)
    .join(',')

  useEffect(() => {
    if (!activeIdsKey) return

    const controller =
      new AbortController()

    async function loadPlacements() {
      const entries = await Promise.all(
        activeIdsKey.split(',').map(async id => {
          try {
            const response = await fetch(
              `/api/clubs/${id}`,
              { signal: controller.signal },
            )

            if (!response.ok) return null

            const data: ClubPlacement =
              await response.json()

            return [id, data] as const
          } catch {
            return null
          }
        }),
      )

      if (!controller.signal.aborted) {
        setPlacements(
          Object.fromEntries(
            entries.filter(
              (entry): entry is readonly [string, ClubPlacement] =>
                entry !== null,
            ),
          ),
        )
      }
    }

    void loadPlacements()

    return () => controller.abort()
  }, [activeIdsKey])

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
      <WaitingClubs count={3} />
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

    const placement =
      placements[selectedClub.id]

    const facultyNames = placement
      ? folderIdsForClub(placement, majors)
          .map(id => faculties.find(faculty => faculty.id === id)?.name)
          .filter((name): name is string => Boolean(name))
          .map(name => name.replace(/^Faculty of\s+/i, ''))
      : []

    const isActive =
      selectedClub.status === 'ACTIVE'

    return (
      <>
      {openedEvent.eventId && (
        <StaffEventDetail
          key={openedEvent.eventId}
          accessToken={accessToken}
          eventId={openedEvent.eventId}
          onChanged={onEventChanged}
          backLabel={tab === 'finance' ? 'Club finance' : 'All club events'}
          onBack={openedEvent.close}
        />
      )}
      <section hidden={openedEvent.eventId !== null}>

        <button
          type="button"

          onClick={backToClubs}

          className="mb-6 inline-flex items-center gap-2 rounded-full border border-ink/20 px-5 py-2 text-sm font-semibold transition hover:bg-ink/5"
        >
          <ArrowLeft size={16} />

          My clubs
        </button>

        <div className="flex flex-wrap items-center gap-6 rounded-[28px] border border-ink/10 bg-card p-5">

          {selectedClub.logoUrl ? (
            <img
              src={selectedClub.logoUrl}
              alt={`${selectedClub.name} cover`}
              className="size-36 shrink-0 rounded-[20px] object-cover"
            />
          ) : (
            <span
              className="grid size-36 shrink-0 place-items-center rounded-[20px] font-display text-5xl italic"

              style={{
                background: bg,

                color: fg,
              }}
            >
              {getClubInitials(
                selectedClub.name,
              )}
            </span>
          )}

          <div className="min-w-[16rem] flex-1">

            <Eyebrow className="text-rose opacity-100">
              Club management
            </Eyebrow>

            <h1 className="mt-2 font-display text-5xl leading-none">
              {selectedClub.name}
            </h1>

            <div className="mt-4 flex flex-wrap gap-2">
              <span
                className={`rounded-full px-3.5 py-1.5 text-[13px] font-semibold ${
                  isActive
                    ? 'bg-mint text-[#16342a]'
                    : 'bg-ink/10 text-ink-2'
                }`}
              >
                {isActive ? 'Active' : 'Archived'}
              </span>

              <span className="rounded-full border border-ink/20 px-3.5 py-1.5 text-[13px] font-semibold">
                {audienceLabel(selectedClub.classification)}
              </span>

              {facultyNames.length > 0 && (
                <span className="rounded-full bg-rose-soft px-3.5 py-1.5 text-[13px] font-semibold text-[#6e1630]">
                  {facultyNames.join(' · ')}
                </span>
              )}
            </div>

          </div>

        </div>

        <nav
          aria-label="Club management"

          className="mt-7 mb-6 flex flex-wrap gap-2 border-b border-ink/10 pb-3"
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

              className={`rounded-full px-5 py-2.5 text-sm font-semibold transition ${
                tab === item.id
                  ? 'bg-plum text-paper'
                  : 'text-ink-2 hover:bg-ink/5 hover:text-ink'
              }`}
            >
              {item.label}
            </button>
          ))}

        </nav>

        {tab === 'overview' && (

          <>
            <div className="grid gap-4 [grid-template-columns:repeat(auto-fit,minmax(220px,1fr))]">

              <button
                type="button"

                onClick={() => setTab('members')}

                className="flex flex-col gap-2 rounded-[22px] border border-ink/10 bg-card px-6 py-5 text-left transition hover:-translate-y-0.5 hover:border-rose/40"
              >
                <span className="font-mono text-[11px] uppercase tracking-[0.12em] text-rose">
                  Members
                </span>

                <span className="font-display text-6xl leading-none">
                  {selectedClub.memberCount}
                </span>

                <span className="text-[13px] font-semibold text-rose">
                  See the member list →
                </span>
              </button>

              <div className="flex flex-col gap-2 rounded-[22px] border border-ink/10 bg-card px-6 py-5">
                <span className="font-mono text-[11px] uppercase tracking-[0.12em] text-rose">
                  Status
                </span>

                <span className="font-display text-4xl leading-tight">
                  {isActive ? 'Active' : 'Archived'}
                </span>

                <span className="text-[13px] text-ink-2">
                  {isActive ? 'Visible to students' : 'Hidden from students'}
                </span>
              </div>

              <div className="flex flex-col gap-2 rounded-[22px] border border-ink/10 bg-card px-6 py-5">
                <span className="font-mono text-[11px] uppercase tracking-[0.12em] text-rose">
                  Audience
                </span>

                <span className="font-display text-4xl leading-tight">
                  {audienceLabel(selectedClub.classification)}
                </span>

                <span className="text-[13px] text-ink-2">
                  {audienceHint(selectedClub.classification)}
                </span>
              </div>

            </div>

            <div className="mt-4 flex flex-wrap items-center gap-4 rounded-[22px] bg-plum px-6 py-5 text-paper">
              <span className="grid size-12 shrink-0 place-items-center rounded-full bg-butter font-display text-xl italic text-ink">
                {(selectedClub.supervisor?.fullName ?? '?')
                  .replace(/^(Prof\.|Dr\.)\s+/i, '')
                  .charAt(0)
                  .toUpperCase()}
              </span>

              <div className="min-w-[12rem] flex-1">
                <p className="font-mono text-[11px] uppercase tracking-[0.12em] text-butter">
                  Supervisor
                </p>

                <p className="mt-1 text-lg font-bold">
                  {selectedClub.supervisor?.fullName ?? 'Not assigned'}
                </p>
              </div>
            </div>
          </>

        )}

        {tab === 'members' && (
          <StaffClubMembers
            key={selectedClub.id}

            clubId={selectedClub.id}

            clubName={selectedClub.name}

            accessToken={accessToken}
          />
        )}

       {tab === 'events' && (
  <StaffClubEvents
    key={JSON.stringify([
      accessToken,
      selectedClub.id,
    ])}
    accessToken={accessToken}
    clubId={selectedClub.id}
    cancelAsked={cancelAsked}
    onOpenEvent={openedEvent.open}
  />
)}

{tab === 'finance' && (
  <StaffClubFinance
    key={selectedClub.id}
    accessToken={accessToken}
    clubId={selectedClub.id}
    onOpenEvent={openedEvent.open}
  />
)}

      </section>
      </>
    )
  }

  const activeCount =
    clubs.filter(club => club.status === 'ACTIVE').length

  const archivedCount =
    clubs.length - activeCount

  const memberTotal =
    clubs.reduce((sum, club) => sum + club.memberCount, 0)

  const folders = buildFolders(faculties, [
    { id: ARCHIVED_FOLDER_ID, name: 'Archived clubs', kind: 'archived' },
  ])

  const tiles: ClubFolderTile[] = clubs.map(club => {
    const placement =
      placements[club.id]

    const folderIds =
      club.status === 'ARCHIVED'
        ? [ARCHIVED_FOLDER_ID]
        : club.classification === 'GENERAL'
          ? folderIdsForClub(club, majors)
          : placement
            ? folderIdsForClub(placement, majors)
            : folderIdsForClub({ classification: club.classification }, majors)

    const isActive =
      club.status === 'ACTIVE'

    return {
      id: club.id,

      name: club.name,

      logoUrl: club.logoUrl,

      folderIds,

      subtitle: audienceLabel(club.classification),

      footer: (
        <>
          <Users size={14} aria-hidden="true" />

          {club.memberCount} {club.memberCount === 1 ? 'member' : 'members'}

          <span
            className={`ml-auto rounded-full px-2.5 py-0.5 text-xs font-semibold ${
              isActive
                ? 'bg-mint text-[#16342a]'
                : 'bg-ink/10 text-ink-2'
            }`}
          >
            {isActive ? 'Active' : 'Archived'}
          </span>
        </>
      ),
    }
  })

  return (
    <section>

      <div className="mb-8">

        <Eyebrow className="text-rose opacity-100">
          Your clubs
        </Eyebrow>

        <h1 className="mt-2 font-display text-5xl leading-none sm:text-6xl">
          Clubs you <em className="text-rose">supervise</em>
        </h1>

        <p className="mt-3 max-w-xl text-ink-2">
          Only the clubs assigned to you appear here, filed by the faculty they serve.
        </p>

      </div>

      {clubs.length === 0 ? (

        <EmptyScene
          scene="door"
          size="lg"
          title="No clubs assigned"
          text="Your assigned clubs will appear here."
        />

      ) : (

        <>
          <div className="grid gap-3 [grid-template-columns:repeat(auto-fit,minmax(180px,1fr))]">
            {[
              ['Active clubs', activeCount],
              ['Members', memberTotal],
              ['Archived', archivedCount],
            ].map(([label, value]) => (
              <div
                key={label}
                className="rounded-[18px] border border-ink/10 bg-card px-4.5 py-4"
              >
                <p className="font-mono text-[11px] uppercase tracking-[0.12em] text-rose">
                  {label}
                </p>

                <p className="mt-1.5 font-display text-4xl leading-none">
                  {value}
                </p>
              </div>
            ))}
          </div>

          <ClubFolders
            storageKey="clubhub:supervisor-clubs-folder"

            folders={folders}

            tiles={tiles}

            onOpenClub={openClub}
          />
        </>

      )}

    </section>
  )
}
