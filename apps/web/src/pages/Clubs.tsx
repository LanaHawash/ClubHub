import { LoadProblem, WaitingClubs } from '../components/PageLoading'
import EmptyScene from '../components/EmptyScene'
import { useState } from 'react'
import { Search } from 'lucide-react'
import ClubCard from '../components/ClubCard'
import { type ClubScope } from '../api/clubs.types'
import { scopeLabel } from '../utils/clubPresentation'
import { useClubEligibility } from '../hooks/useClubEligibility'
import { useClubs } from '../hooks/usePublicClubs'

const CLUBS_PER_PAGE = 6
const categories = [
  { id: 'all', label: 'All clubs' },
  { id: 'major', label: 'By major' },
  { id: 'faculty', label: 'By faculty' },
  { id: 'general', label: 'General interest' },
] as const

type ClubsProps = { onClubClick: (clubId: string) => void; accessToken?: string | null }
export default function Clubs({ onClubClick, accessToken = null }: ClubsProps) {
  const [search, setSearch] = useState('')
  const [category, setCategory] = useState<'all' | ClubScope>('all')
  const [page, setPage] = useState(1)
  const { clubs, loading, error, retry } = useClubs()
  const badges = useClubEligibility(clubs, accessToken)
  const query = search.trim().toLowerCase()
  const filteredClubs = clubs.filter(club => {
    if (category !== 'all' && club.scope !== category) return false
    if (!query) return true
    return club.name.toLowerCase().includes(query)
      || club.labels.some(label => label.trim().toLowerCase() === query)
      || club.eligibleMajors.some(major => major.toLowerCase().includes(query))
      || (club.facultyName?.toLowerCase().includes(query) ?? false)
  })
  const totalPages = Math.ceil(filteredClubs.length / CLUBS_PER_PAGE)
  const currentPage = Math.min(page, Math.max(1, totalPages))
  const visibleClubs = filteredClubs.slice((currentPage - 1) * CLUBS_PER_PAGE, currentPage * CLUBS_PER_PAGE)
  return <div className="mx-auto max-w-7xl px-5 pb-24 pt-14 sm:px-8">
    <p className="mb-3 font-mono text-xs uppercase tracking-[0.2em] text-rose">Directory</p>
    <h1 className="max-w-3xl font-display text-6xl leading-[0.95] sm:text-8xl">
      {loading ? 'Clubs.' : `${clubs.length} clubs.`} <em className="text-rose">One</em> is yours.
    </h1>
    <div className="mt-10 flex flex-col gap-4">
      <div className="relative max-w-xl">
        <Search size={18} className="absolute left-4 top-1/2 -translate-y-1/2 text-ink-2" />
        <input type="search" aria-label="Search clubs" placeholder="Search clubs, majors, interests"
          value={search} onChange={e => { setSearch(e.target.value); setPage(1) }}
          className="w-full rounded-2xl border border-ink/15 bg-card py-3 pl-11 pr-4 text-ink outline-none focus:border-ink" />
      </div>
      <div className="no-scrollbar flex gap-2 overflow-x-auto">
        {categories.map(item => <button key={item.id} type="button" onClick={() => { setCategory(item.id); setPage(1) }}
          aria-pressed={category === item.id}
          className={`shrink-0 rounded-full border px-4 py-2 text-sm font-semibold capitalize transition ${category === item.id ? 'border-ink bg-ink text-paper' : 'border-ink/20 hover:border-ink'}`}>{item.label}</button>)}
      </div>
    </div>
    {loading && <WaitingClubs className="mt-10" />}
    {!loading && error && <LoadProblem what="the clubs" onRetry={retry} className="mt-10" />}
    {!loading && !error && (filteredClubs.length ? <div className="mt-10 grid gap-5 sm:grid-cols-2 lg:grid-cols-3">
      {visibleClubs.map((club, i) => <ClubCard key={club.id} i={i} club={{ ...club, scope: scopeLabel(club.scope) }}
        badgeStatus={accessToken ? badges[club.id] : null} onClick={() => onClubClick(club.id)} />)}
    </div> : clubs.length === 0
      ? <EmptyScene className="mt-10" scene="ladder" size="lg" title="Getting things ready" text="No clubs available yet." />
      : <EmptyScene className="mt-10" scene="search" size="lg" title="Looked everywhere, found nothing"
          text="No clubs match your search or filters." />)}
    {!loading && !error && totalPages > 1 && <nav aria-label="Club pagination" className="mt-12 flex flex-wrap items-center justify-center gap-3">
      <button type="button" disabled={currentPage === 1} onClick={() => setPage(currentPage - 1)} className="rounded-full border border-ink/20 px-5 py-2 text-sm font-semibold transition hover:border-ink disabled:cursor-not-allowed disabled:opacity-40">Previous</button>
      {Array.from({ length: totalPages }, (_, index) => index + 1).map(pageNumber => <button key={pageNumber} type="button"
        onClick={() => setPage(pageNumber)} aria-label={`Go to page ${pageNumber}`} aria-current={currentPage === pageNumber ? 'page' : undefined}
        className={`grid size-10 place-items-center rounded-full text-sm font-semibold transition ${currentPage === pageNumber ? 'bg-ink text-paper' : 'border border-ink/20 hover:border-ink'}`}>{pageNumber}</button>)}
      <button type="button" disabled={currentPage === totalPages} onClick={() => setPage(currentPage + 1)} className="rounded-full border border-ink/20 px-5 py-2 text-sm font-semibold transition hover:border-ink disabled:cursor-not-allowed disabled:opacity-40">Next</button>
    </nav>}
  </div>
}
