import type { FormEvent } from 'react'
import { useEffect, useState } from 'react'
import { createPortal } from 'react-dom'
import { Plus, Search, Trash2, UserRound, X } from 'lucide-react'
import ClubFolders from '../components/ClubFolders'
import { buildFolders, folderIdsForClub } from '../utils/clubFolders'
import type { ClubFolderTile } from '../utils/clubFolders'
import StudentBoardPicker from './StudentBoardPicker'
import ClubImageUpload from './ClubImageUpload'
import ClubLabelsPicker from './ClubLabelsPicker'
import type { ClubLabelsSelection } from './ClubLabelsPicker'
import {
  membershipDateToUtc,
  membershipClosingDateToUtc,
} from '../utils/membershipDates'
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
type BoardMember = { studentId: string; name: string; universityId: string; role: string; startDate: string; endDate: string }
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
  const [editingClubId, setEditingClubId] = useState<string | null>(null)
  const [classification, setClassification] =useState<ClubClassification>('GENERAL')
  const [name, setName] = useState('')
  const [description, setDescription] = useState('')
  const [contactEmail, setContactEmail] = useState('')
  const [logoUrl, setLogoUrl] = useState('')
  const [foundedYear, setFoundedYear] = useState('')
  const [formError, setFormError] = useState('')
  const [saving, setSaving] = useState(false)

 
  const [faculties, setFaculties] = useState<Faculty[]>([])
  const [majors, setMajors] = useState<Major[]>([])
  const [universityDataLoading, setUniversityDataLoading] = useState(true)
  const [universityDataError, setUniversityDataError] = useState('')
  const [facultyId, setFacultyId] = useState('')
  const [selectedMajorIds, setSelectedMajorIds] = useState<string[]>([])

  const [clubLabels, setClubLabels] = useState<ClubLabelsSelection>({
    labelIds: [],
    newLabels: [],
  })

  const [board, setBoard] = useState<BoardMember[]>([
    { studentId: '', name: '', universityId: '', role: 'President', startDate: new Date().toISOString().slice(0, 10), endDate: '' },
    { studentId: '', name: '', universityId: '', role: 'Vice President', startDate: new Date().toISOString().slice(0, 10), endDate: '' },
  ])
  
  const [firstFee, setFirstFee] = useState('')
  const [renewalFee, setRenewalFee] = useState('')
  const [windowEnabled, setWindowEnabled] = useState(false)
  const [windowStart, setWindowStart] = useState('')
  const [windowEnd, setWindowEnd] = useState('')
  const [supervisors, setSupervisors] = useState<Supervisor[]>([])
  const [supervisorId, setSupervisorId] = useState('')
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

  function openAddClub() {
    setEditingClubId(null)
    setClassification('GENERAL')
    setName('')
    setDescription('')
    setContactEmail('')
    setLogoUrl('')
    setFoundedYear('')
    setFormError('')
    setFacultyId('')
    setSelectedMajorIds([])
    setShowAddClub(true)
    setClubLabels({
      labelIds: [],
      newLabels: [],
    })
    setSupervisorId('')
    setBoard([{ studentId: '', name: '', universityId: '', role: 'President', startDate: new Date().toISOString().slice(0, 10), endDate: '' }, { studentId: '', name: '', universityId: '', role: 'Vice President', startDate: new Date().toISOString().slice(0, 10), endDate: '' }])
    
    setFirstFee('')
    setRenewalFee('')
    setWindowEnabled(false)
    setWindowStart('')
    setWindowEnd('')
  }

 
  async function saveClub(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (saving) return
    setFormError('')
    if (!name.trim() || !description.trim() || !contactEmail.trim()) {
      setFormError('Name, description and contact email are required.')
      return
    }
    if (classification === 'FACULTY_BASED' &&!facultyId) {
      setFormError('Choose a faculty for a faculty-based club.')
      return
    }
    if (classification === 'MAJOR_BASED' && !selectedMajorIds.length) {
      setFormError('Select at least one major.')
      return
    }
    if (classification !== 'GENERAL' && (universityDataLoading || universityDataError)) {
      setFormError('University data is unavailable. Try again after it loads.')
      return
    }
    const year = foundedYear.trim() ? Number(foundedYear) : undefined
    if (year !== undefined && (!Number.isInteger(year) || year < 1800 || year > 2100)) {
      setFormError('Founded year must be between 1800 and 2100.')
      return
    }
    const selectedBoard = board.filter((member) => member.studentId)
    if (!selectedBoard.length || selectedBoard.some((member) => !member.role.trim())) {
      setFormError('Select at least one registered board member and enter each position.')
      return
    }
    if (new Set(selectedBoard.map((m) => m.studentId)).size !== selectedBoard.length) {
      setFormError('The same student cannot be added twice to the board.')
      return
    }
    if (selectedBoard.some(
  (member) =>
    !member.startDate ||
    !member.endDate ||
    member.endDate < member.startDate
)) {
  setFormError(
    'Every selected board member must have a valid start and end date.'
  )
  return
}
    
    if (!editingClubId) {
  const validFee = (value: string) =>
    /^(?:0|[1-9]\d{0,7})(?:\.\d{1,2})?$/.test(value) &&
    Number(value) > 0

  if (!validFee(firstFee) || !validFee(renewalFee)) {
    setFormError(
      'First-time and renewal fees must be positive amounts with at most two decimal places.'
    )
    return
  }

  if (windowEnabled) {
    if (!windowStart || !windowEnd) {
      setFormError(
        'Choose both opening and closing dates.'
      )
      return
    }

    if (windowEnd < windowStart) {
      setFormError(
        'The closing date must not precede the opening date.'
      )
      return
    }

    let opening: Date
    let closing: Date

    try {
      opening = membershipDateToUtc(windowStart)
      closing = membershipClosingDateToUtc(windowEnd)
    } catch {
      setFormError('Choose valid registration dates.')
      return
    }

    if (opening <= new Date()) {
      setFormError(
        'The initial registration window must start in the future.'
      )
      return
    }

    if (closing <= opening) {
      setFormError(
        'The closing date must be later than the opening date.'
      )
      return
    }
  }
}
    setSaving(true)
    try {
      const response = await fetch(editingClubId ? `/api/clubs/${editingClubId}` : '/api/clubs', {
        method: editingClubId ? 'PUT' : 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${accessToken}`,
        },
        body: JSON.stringify({
          name: name.trim(),
          description: description.trim(),
          contactEmail: contactEmail.trim().toLowerCase(),
          classification,
          labelIds: clubLabels.labelIds,
          newLabels: clubLabels.newLabels,
          facultyId: classification === 'FACULTY_BASED' ? facultyId : null,
          eligibleMajorIds: classification === 'MAJOR_BASED' ? selectedMajorIds : [],
          supervisorId: supervisorId || null,
          ...(!editingClubId && {
          membership: {
            firstTimeFee: firstFee,
            renewalFee,
            currency: 'ILS',
            registrationMode: windowEnabled ? 'WINDOWED' : 'ALWAYS_OPEN',
            ...(windowEnabled && {
              opensAt: membershipDateToUtc(windowStart).toISOString(),
              closesAt: membershipClosingDateToUtc(windowEnd).toISOString(),
            }),
          },
        }),
          boardMembers: selectedBoard.map(({ studentId, role, startDate, endDate }) => ({
            studentId, position: role.trim(), startDate, ...(endDate ? { endDate } : {}),
          })),
          
          ...(editingClubId
            ? { logoUrl: logoUrl.trim() || null, foundedYear: year ?? null }
            : {
                ...(logoUrl.trim() && { logoUrl: logoUrl.trim() }),
                ...(year !== undefined && { foundedYear: year }),
              }),
        }),
      })
      if (!response.ok) {
        const body: { message?: string | string[] } = await response.json().catch(() => ({}))
        const detail = Array.isArray(body.message) ? body.message.join(' ') : body.message
        throw new Error(detail || `Unable to save club (${response.status}).`)
      }
     try {
      const list = await fetchAllClubs(accessToken)
      setClubs(list)
      setError('')
    } catch {
      setError(
        'Club saved, but the club list could not be refreshed. Reload the page.',
      )
    }
      setShowAddClub(false)
    } catch (err) {
      setFormError(err instanceof Error ? err.message : 'Unable to save club.')
    } finally {
      setSaving(false)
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
        <button type="button" onClick={openAddClub} className="inline-flex items-center gap-2 rounded-full bg-plum px-6 py-3 text-sm font-semibold text-paper transition hover:bg-plum-2">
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
        <label className="ml-auto flex h-11 w-full max-w-xs items-center gap-2 rounded-full border border-ink/15 bg-card px-4 focus-within:border-plum focus-within:ring-4 focus-within:ring-rose/20">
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
        <p role="status" className="mt-10 text-ink-2">Loading clubs...</p>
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

      {showAddClub && createPortal(
        <div className="fixed inset-0 z-50 flex items-end justify-center bg-ink/60 p-0 backdrop-blur-sm sm:items-center sm:p-6" onMouseDown={(event) => { if (event.target === event.currentTarget) setShowAddClub(false) }}>
          <div role="dialog" aria-modal="true" aria-labelledby="club-form-title" className="anim-pop relative max-h-[92vh] w-full max-w-2xl overflow-y-auto rounded-t-3xl bg-card p-6 shadow-2xl sm:rounded-3xl sm:p-8">
            <button type="button" onClick={()=> setShowAddClub(false)} aria-label="Close" className="absolute right-4 top-4 grid size-9 place-items-center rounded-full bg-paper-2 hover:bg-ink hover:text-paper"><X size={16} /></button>
            <h2 id="club-form-title" className="pr-8 font-display text-4xl leading-tight">Add a club</h2>
            <form onSubmit={saveClub}>
              <div className="mt-5 grid gap-4 sm:grid-cols-2">
                <label className="block"><span className="mb-1.5 block text-sm font-semibold">Club name</span><input required minLength={2} maxLength={150} value={name} onChange={(e) => setName(e.target.value)} className="w-full rounded-xl border border-ink/20 bg-white px-4 py-3 outline-none focus:border-ink focus:ring-4 focus:ring-rose/25" /></label>
                <label className="block"><span className="mb-1.5 block text-sm font-semibold">Supervisor</span><select value={supervisorId} onChange={(e) => setSupervisorId(e.target.value)} disabled={supervisorsLoading || saving} className="w-full rounded-xl border border-ink/20 bg-white px-4 py-3 outline-none focus:border-ink focus:ring-4 focus:ring-rose/25"><option value="">Choose…</option>{supervisors.map((item) => <option key={item.id} value={item.id}>{item.fullName}</option>)}</select>{supervisorsError && <span role="alert" className="text-xs text-rose">{supervisorsError}</span>}</label>
              </div>
              <p className="mb-2 mt-6 text-sm font-semibold">Who can join</p>
              <div className="grid gap-2 sm:grid-cols-3" role="radiogroup" aria-label="Clubcategory">
                {([
                  ['MAJOR_BASED', 'Major club', 'Only chosen majors'],
                  ['FACULTY_BASED', 'Faculty club', 'One whole faculty'],
                  ['GENERAL', 'University-wide club', 'Every student'],
                ] as const).map(([value, title, subtitle]) => (
                  <button key={value} type="button" role="radio" aria-checked={classification === value} onClick={() => setClassification(value)} className={'rounded-2xl border-2 p-3 text-left transition ' + (classification === value ? 'border-ink bg-paper' : 'border-ink/15 hover:border-ink/40')}><span className="block font-semibold">{title}</span><span className="text-xs text-ink-2">{subtitle}</span></button>
                ))}
              </div>
              {classification === 'GENERAL' && <p className="mt-3 text-sm text-ink-2">Everystudent is eligible, so there is nothing elseto choose.</p>}
              {classification !== 'GENERAL' && universityDataError && <p role="alert" className="mt-3 text-sm text-rose">{universityDataError}</p>}
              {classification !== 'GENERAL' && universityDataLoading && <p className="mt-3 text-sm text-ink-2">Loading university data…</p>}
              {classification === 'FACULTY_BASED' && <label className="mt-3 block max-w-sm"><span className="mb-1.5 block text-sm font-semibold">Which faculty is it for?</span><select value={facultyId} onChange={(e) => setFacultyId(e.target.value)} className="w-full rounded-xl border border-ink/20 bg-white px-4 py-3"><option value="">Choose a faculty…</option>{faculties.map((f) => <option value={f.id} key={f.id}>{f.name}</option>)}</select></label>}
              {classification === 'MAJOR_BASED' && (
                <div className="mt-3 rounded-2xl bg-paper p-4">
                  <p className="mb-3 text-sm font-semibold">Which majors can join?</p>
                  <div
                    role="group"
                    aria-label="Available faculties and majors"
                    tabIndex={0}
                    className="max-h-80 space-y-3 overflow-y-auto overscroll-contain pr-2"
                    style={{ scrollbarWidth: 'thin' }}
                  >
                    {faculties.map((faculty) => (
                      <div key={faculty.id}>
                        <p className="mb-1.5 text-xs font-semibold uppercase tracking-wider text-ink-2">
                          {faculty.name}
                        </p>
                        <div className="flex flex-wrap gap-2">
                          {majors.filter((major) => major.facultyId === faculty.id).map((major) => (
                            <button
                              key={major.id}
                              type="button"
                              aria-pressed={selectedMajorIds.includes(major.id)}
                              onClick={() => setSelectedMajorIds((prev) => prev.includes(major.id) ? prev.filter((id) => id !== major.id): [...prev, major.id])}
                              className={'rounded-full border px-3 py-1.5 text-sm font-semibold ' + (selectedMajorIds.includes(major.id) ? 'border-ink bg-ink text-paper' : 'border-ink/20 hover:border-ink')}
                            >
                              {major.name}
                            </button>
                          ))}
                        </div>
                      </div>
                    ))}
                  </div>
                </div>
              )}
              <p className="mb-2 mt-6 text-sm font-semibold">Board</p>
              <div className="space-y-2">
                <div className="hidden grid-cols-[1.5fr_1fr_1fr_2.5rem] gap-2 px-1 text-xs font-semibold uppercase tracking-wider text-ink-2 sm:grid"><span>Name / university ID</span><span>Role</span><span>Term</span><span /></div>
                {board.map((member, index) => (
                  <div key={index} className="grid gap-2 border-b border-ink/10 pb-4 last:border-b-0 last:pb-0 sm:grid-cols-[1.5fr_1fr_1fr_2.5rem] sm:items-stretch">
                    <StudentBoardPicker accessToken={accessToken} selected={member.studentId ? { studentId: member.studentId, name: member.name, universityId: member.universityId } : null} onSelect={(student) => {
                      setBoard((items) => items.map((item, i) => i === index ? { ...item, studentId: student?.studentId ?? '', name: student?.name ?? '', universityId: student?.universityId ?? '' } : item))
                      
                    }} />
                    <input aria-label="Board position" placeholder="Role, e.g. President" value={member.role} onChange={(event) => setBoard((items) => items.map((item, i) => i === index ? { ...item, role: event.target.value } : item))} className="w-full rounded-xl border border-ink/20 bg-white px-4 py-3" />
                    <div className="space-y-1"><input type="date" aria-label="Start date" value={member.startDate} onChange={(event) => setBoard((items) => items.map((item, i) => i === index ? { ...item, startDate: event.target.value } : item))} className="w-full rounded-xl border border-ink/20 bg-white px-2 py-2 text-sm" /><input type="date" aria-label="End date" title="Required end date" min={member.startDate} value={member.endDate} onChange={(event) => setBoard((items) => items.map((item, i) => i === index ? { ...item, endDate: event.target.value } : item))} className="w-full rounded-xl border border-ink/20 bg-white px-2 py-2 text-sm" /></div>
                    <button
  type="button"
  aria-label="Remove member"
  onClick={() => {
    setBoard((items) =>
      items.filter((_, i) => i !== index)
    )
  }}
  className="grid size-11 place-items-center rounded-full text-ink-2 hover:bg-ink/10"
>
  <Trash2 size={16} />
</button>
                  </div>
                ))}
              </div>
              <button type="button" onClick={() => setBoard((items) => [...items, { studentId: '', name: '', universityId: '', role: '', startDate: new Date().toISOString().slice(0, 10), endDate: '' }])} className="mt-3 inline-flex items-center gap-2 rounded-full border border-ink/25 px-3.5 py-1.5 text-sm font-semibold hover:bg-ink hover:text-paper"><Plus size={15} />Add board member</button>
              <div className="mt-5 border-t border-ink/10 pt-4">

  <p className="text-sm font-semibold">
    Who manages the club?
  </p>

  <p className="mt-2 text-sm text-ink-2">
    Initial board members must complete their membership
    payment within 72 hours before their appointments
    become official.
  </p>

  <p className="mt-2 text-xs text-ink-2">
    Club administrators can be assigned after qualification
    through the club management page.
  </p>

</div>
              <div className="mt-4 max-w-sm"><label className="block"><span className="mb-1.5 block text-sm font-semibold">Club contact email</span><input type="email" required value={contactEmail} onChange={(e) => setContactEmail(e.target.value)} placeholder="name@clubs.uni.edu" className="w-full rounded-xl border border-ink/20 bg-white px-4 py-3" /></label><p className="mt-1 text-xs text-ink-2">A contact address for the club; administrator access uses individual student accounts.</p></div>
              <div className="mt-6 grid gap-4 sm:grid-cols-2">{[['First-time fee (ILS)', firstFee, setFirstFee], ['Renewal fee (ILS)', renewalFee, setRenewalFee]].map(([label, val, setter]) => <label key={label as string} className="block"><span className="mb-1.5 block text-sm font-semibold">{label as string}</span><input type="number" min="0.01" step="0.01" value={val as string} onChange={(e) => (setter as (v: string) => void)(e.target.value)} className="w-full rounded-xl border border-ink/20 bg-white px-4 py-3" /></label>)}</div>
              <p className="mb-2 mt-6 text-sm font-semibold">Membership registration window<span className="font-normal text-ink-2">(optional)</span></p>
              <div className="inline-flex rounded-full border border-ink/15 p-0.5 text-sm font-semibold"><button type="button" aria-pressed={!windowEnabled} onClick={() => setWindowEnabled(false)} className={'rounded-full px-4 py-1.5 ' + (!windowEnabled ? 'bg-ink text-paper': 'text-ink-2')}>Any time</button><button type="button" aria-pressed={windowEnabled} onClick={() => setWindowEnabled(true)} className={'rounded-full px-4 py-1.5 ' + (windowEnabled ? 'bg-ink text-paper' : 'text-ink-2')}>Set a window</button></div>
              {windowEnabled && <div className="mt-3 grid max-w-md gap-4 sm:grid-cols-2"><label className="text-sm font-semibold">Opens<input type="date" value={windowStart} onChange={(e) => setWindowStart(e.target.value)} className="mt-1 w-full rounded-xl border border-ink/20 bg-white px-4 py-3" /></label><label className="text-sm font-semibold">Closes<input type="date" value={windowEnd} onChange={(e) => setWindowEnd(e.target.value)} className="mt-1 w-full rounded-xl border border-ink/20 bg-white px-4 py-3" /></label></div>}
              <details className="mt-5 rounded-xl border border-ink/10 px-4 py-3"><summary className="cursor-pointer text-sm font-semibold">Additional club information required by ClubHub</summary><label className="mt-3 block"><span className="mb-1.5 block text-sm font-semibold">Description</span><textarea required rows={3} value={description} onChange={(e) => setDescription(e.target.value)} className="w-full rounded-xl border border-ink/20 bg-white px-4 py-3" /></label><div className="mt-3 grid gap-3 sm:grid-cols-2">
                <ClubImageUpload
                  value={logoUrl}
                  onChange={setLogoUrl}
                  accessToken={accessToken}
                />
              <label className="text-sm font-semibold">Founded year<input type="number" min="1800" max="2100" value={foundedYear} onChange={(e) => setFoundedYear(e.target.value)} className="mt-1 w-full rounded-xl border border-ink/20 bg-white px-4 py-3" /></label></div></details>
              <ClubLabelsPicker value={clubLabels} onChange={setClubLabels} disabled={saving} />
              {formError && <p role="alert" className="mt-4 rounded-xl bg-rose-soft px-4 py-3 text-sm font-medium text-[#6e1630]">{formError}</p>}
              <button type="submit" disabled={saving} className="mt-6 inline-flex items-center justify-center rounded-full bg-ink px-5 py-2.5 text-sm font-semibold text-paper disabled:opacity-40">{saving ? 'Saving...' : 'Create club'}</button>
              <p className="mt-2 text-xs text-ink-2">
                Club details, provisional board nominations, membership fees,
and registration settings are saved together.
              </p>
            </form>
          </div>
        </div>, document.body
      )}

    </section>
  )
}