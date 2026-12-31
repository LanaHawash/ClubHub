import { WaitingClubs } from '../components/PageLoading'
import { useCallback, useEffect, useState } from 'react'
import { Plus, Search, UserRound } from 'lucide-react'
import AddClubWindow from './AddClubWindow'
import ClubFolders from '../components/ClubFolders'
import { buildFolders, folderIdsForClub } from '../utils/clubFolders'
import type { ClubFolderTile } from '../utils/clubFolders'
type ClubClassification = 'GENERAL' | 'FACULTY_BASED' | 'MAJOR_BASED'
type Club = {
  id: string
  name: string
  classification: ClubClassification
  status: 'ACTIVE' | 'ARCHIVED'
  contactEmail: string
  description: string
  logoUrl: string | null
  foundedYear: number | null
  faculty: { id: string; name: string } | null
  eligibleMajors: { major: { id: string; name: string } }[]
  supervisorId: string | null
  supervisor: {
    id: string
    fullName: string
  } | null
}
type Faculty = { id: string; name: string }
type Major = { id: string; name: string; facultyId: string }
type Supervisor = {
  id: string
  fullName: string
  account?: {
    status: string
    role: string
  }
}

function eligibilityLabel(club: Club): string{
  if (club.classification === 'GENERAL') return 'All students'
  if (club.classification === 'FACULTY_BASED') {
    return club.faculty?.name ?? 'Faculty notspecified'
  }
  const majors = club.eligibleMajors.map((item) => item.major.name)
  return majors.length ? majors.join(', ') : 'No eligible majors specified'
}

type ClubsManagementPageProps = {
  accessToken: string
  onClubSelect: (clubId: string) => void
}
type PaginatedClubsResponse = {
  data: Club[]
  meta: {
    page: number
    limit: number
    total: number
    totalPages: number
  }
}

async function fetchAllClubs(
  accessToken: string,
  signal?: AbortSignal,
): Promise<Club[]> {
  const allClubs: Club[] = []

  let page = 1
  let totalPages: number

  do {
    const response = await fetch(
      `/api/clubs/admin/all?page=${page}&limit=100`,
      {
        signal,
        headers: {
          Authorization: `Bearer ${accessToken}`,
        },
      },
    )

    if (!response.ok) {
      throw new Error(
        `Unable to load clubs (${response.status}).`,
      )
    }

    const result: PaginatedClubsResponse =
      await response.json()

    allClubs.push(...result.data)

    totalPages = result.meta.totalPages
    page++
  } while (page <= totalPages)

  return allClubs
}

export default function ClubsManagementPage({
  accessToken,
  onClubSelect,
}: ClubsManagementPageProps) {
  const [clubs, setClubs] = useState<Club[]>([])
 
  const [statusFilter, setStatusFilter] = useState<'ACTIVE' | 'ARCHIVED'>('ACTIVE')
  const [search, setSearch] = useState('')
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  const [showAddClub, setShowAddClub] = useState(false)
  const [faculties, setFaculties] = useState<Faculty[]>([])
  const [majors, setMajors] = useState<Major[]>([])
  const [universityDataLoading, setUniversityDataLoading] = useState(true)
  const [universityDataError, setUniversityDataError] = useState('')
  const [supervisors, setSupervisors] = useState<Supervisor[]>([])
  const [supervisorsLoading, setSupervisorsLoading] = useState(true)
  const [supervisorsError, setSupervisorsError] = useState('')
  useEffect(() => {
    const controller = new AbortController()
    async function loadClubs() {
      setLoading(true)
      setError('')
      try {
      const data = await fetchAllClubs(
        accessToken,
        controller.signal,
      )
        if (!controller.signal.aborted) {
          setClubs(data)
        }
      } catch (err) {
        if (!controller.signal.aborted) {
          setError(err instanceof Error ? err.message : 'Unable to load clubs.')
        }
      } finally {
        if (!controller.signal.aborted) setLoading(false)
      }
    }
   void loadClubs()
return () => controller.abort()
}, [accessToken])
// Sprint 3.4: Load supervisors for club assignments.


  useEffect(() => {
    const controller = new AbortController()
    async function loadUniversityData() {
      setUniversityDataLoading(true)
      setUniversityDataError('')
      try {
        const [facultiesResponse, majorsResponse] = await Promise.all([
          fetch('/api/university/faculties', { signal: controller.signal }),
          fetch('/api/university/majors', { signal: controller.signal }),
        ])
        if (!facultiesResponse.ok || !majorsResponse.ok) {
          throw new Error('Unable to load university faculties and majors.')
        }
        const facultiesData: Faculty[] = await facultiesResponse.json()
        const majorsData: Major[] = await majorsResponse.json()
        if (!controller.signal.aborted) {
          setFaculties(facultiesData)
          setMajors(majorsData)
        }
      } catch (err) {
        if (!controller.signal.aborted) {
          setUniversityDataError(
            err instanceof Error ? err.message : 'Unable to load university data.',
          )
        }
      } finally {
        if (!controller.signal.aborted) setUniversityDataLoading(false)
      }
    }
    void loadUniversityData()
    return () => controller.abort()
  }, [])

  useEffect(() => {
  const controller = new AbortController()

  async function loadSupervisors() {
    setSupervisorsLoading(true)
    setSupervisorsError('')

    try {
      const response = await fetch('/api/supervisors', {
        signal: controller.signal,
        headers: {
          Authorization: `Bearer ${accessToken}`,
        },
      })

      if (!response.ok) {
        throw new Error(
          `Unable to load supervisors (${response.status}).`
        )
      }

      const data: Supervisor[] = await response.json()

      if (!controller.signal.aborted) {
        setSupervisors(
          data.filter(
            (supervisor) =>
              supervisor.account?.status === 'ACTIVE'
          )
        )
      }
    } catch (error) {
      if (!controller.signal.aborted) {
        setSupervisorsError(
          error instanceof Error
            ? error.message
            : 'Unable to load supervisors.'
        )
      }
    } finally {
      if (!controller.signal.aborted) {
        setSupervisorsLoading(false)
      }
    }
  }

  void loadSupervisors()

  return () => controller.abort()
}, [accessToken])

  const closeAddClub = useCallback(() => setShowAddClub(false), [])

  async function refreshClubs() {
    try {
      setClubs(await fetchAllClubs(accessToken))
      setError('')
    } catch {
      setError(
        'Club saved, but the club list could not be refreshed. Reload the page.',
      )
    }
  }

// Sprint 3.3: Separate active and archived clubs.
const activeClubs = clubs.filter(
  (club) => club.status === 'ACTIVE'
)

const archivedClubs = clubs.filter(
  (club) => club.status === 'ARCHIVED'
)

const visibleClubs =
  statusFilter === 'ACTIVE'
    ? activeClubs
    : archivedClubs

// Folder view: file each club under General interest or the faculties it serves,
// using the faculty and eligible majors returned by the clubs API.
const clubFolders = buildFolders(faculties)

const clubTiles: ClubFolderTile[] = visibleClubs.map((club) => ({
  id: club.id,
  name: club.name,
  logoUrl: club.logoUrl,
  folderIds: folderIdsForClub(club, majors),
  subtitle: eligibilityLabel(club),
  footer: (
    <>
      <UserRound size={14} aria-hidden="true" />
      {club.supervisor?.fullName ?? 'No supervisor assigned'}
    </>
  ),
}))

const filedFacultyIds = new Set(clubTiles.flatMap((tile) => tile.folderIds))
const hiddenFacultyCount = faculties.filter((faculty) => !filedFacultyIds.has(faculty.id)).length

// Sprint 3.3: Archive or reactivate a club.
 

// Sprint 3.4: Assign or reassign a club supervisor.
 


  return (
    <section className="mx-auto max-w-5xl anim-rise">
      <div className="mb-8 flex flex-wrap items-end justify-between gap-5">
        <div>
          <p className="mb-3 font-mono text-xs uppercase tracking-[0.2em] text-rose">Clubs</p>
          <h1 className="font-display text-5xl leading-tight sm:text-6xl">Every club, <em className="text-rose">filed by faculty</em></h1>
          <p className="mt-3 max-w-xl text-ink-2">Open a folder to see the clubs of that faculty. Clubs that serve majors from several faculties appear in each of them.</p>
        </div>
        <button type="button" onClick={() => setShowAddClub(true)} className="inline-flex items-center gap-2 rounded-full bg-plum px-6 py-3 text-sm font-semibold text-paper transition hover:bg-plum-2">
          <Plus size={17} aria-hidden="true" /> Add club
        </button>
      </div>

      {/* Sprint 3.3: Active and Archived filters */}
      <div className="flex flex-wrap items-center gap-3">
        <div className="flex gap-2">
          <button
            type="button"
            onClick={() => setStatusFilter('ACTIVE')}
            aria-pressed={statusFilter === 'ACTIVE'}
            className={`rounded-full px-4 py-2 text-sm font-semibold transition ${
              statusFilter === 'ACTIVE' ? 'bg-plum text-paper' : 'bg-ink/5 text-ink-2 hover:bg-ink/10'
            }`}
          >
            Active · {activeClubs.length}
          </button>
          <button
            type="button"
            onClick={() => setStatusFilter('ARCHIVED')}
            aria-pressed={statusFilter === 'ARCHIVED'}
            className={`rounded-full px-4 py-2 text-sm font-semibold transition ${
              statusFilter === 'ARCHIVED' ? 'bg-plum text-paper' : 'bg-ink/5 text-ink-2 hover:bg-ink/10'
            }`}
          >
            Archived · {archivedClubs.length}
          </button>
        </div>
        <label className="flex h-11 w-full max-w-xs max-sm:max-w-none sm:ml-auto items-center gap-2 rounded-full border border-ink/15 bg-card px-4 focus-within:border-plum focus-within:ring-4 focus-within:ring-rose/20">
          <Search size={16} className="shrink-0 text-ink-2" aria-hidden="true" />
          <span className="sr-only">Find a club</span>
          <input
            type="search"
            value={search}
            onChange={(event) => setSearch(event.target.value)}
            placeholder="Find a club by name"
            className="min-w-0 flex-1 bg-transparent text-[15px] outline-none"
          />
        </label>
      </div>

      {error && <p role="alert" className="mt-6 rounded-2xl border border-rose/20 bg-rose/10 p-4 text-sm text-rose">{error}</p>}

      {loading ? (
        <WaitingClubs className="mt-10" />
      ) : !error && (
        <ClubFolders
          key={statusFilter}
          storageKey={`clubhub:deanship-clubs-folder:${statusFilter}`}
          folders={clubFolders}
          tiles={clubTiles}
          query={search}
          onOpenClub={onClubSelect}
          emptyText={`No ${statusFilter.toLowerCase()} clubs found.`}
          footnote={
            hiddenFacultyCount > 0
              ? `${hiddenFacultyCount} ${hiddenFacultyCount === 1 ? 'faculty has' : 'faculties have'} no ${statusFilter.toLowerCase()} clubs, so ${hiddenFacultyCount === 1 ? 'its folder stays' : 'their folders stay'} hidden.`
              : undefined
          }
        />
      )}

      {showAddClub && (
        <AddClubWindow
          accessToken={accessToken}
          faculties={faculties}
          majors={majors}
          universityDataLoading={universityDataLoading}
          universityDataError={universityDataError}
          supervisors={supervisors}
          supervisorsLoading={supervisorsLoading}
          supervisorsError={supervisorsError}
          onClose={closeAddClub}
          onCreated={refreshClubs}
        />
      )}

    </section>
  )
}