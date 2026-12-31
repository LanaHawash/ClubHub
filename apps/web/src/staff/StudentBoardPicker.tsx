import { useEffect, useState } from 'react'
import { adminInput } from '../utils/clubAdminFormat'
import { AdminField } from './ClubAdminUI'

type Student = { studentId: string; name: string; universityId: string }
type RawCandidate = { id?: string; studentId?: string; fullName?: string; universityId?: string; student?: { id?: string; fullName?: string; universityId?: string } }
type Props = { accessToken: string; selected: Student | null; onSelect: (student: Student | null) => void }
export default function StudentBoardPicker(props: Props) {
  return (
    <StudentBoardPickerContent
      key={props.accessToken}
      {...props}
    />
  )
}

function StudentBoardPickerContent({
  accessToken,
  selected,
  onSelect,
}: Props) {
  const [query, setQuery] = useState('')
const [searchResult, setSearchResult] =
  useState<{
    query: string
    items: RawCandidate[]
  } | null>(null)

const results =
  !selected &&
  query.trim().length >= 2 &&
  searchResult?.query === query.trim()
    ? searchResult.items
    : []
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState('')
 useEffect(() => {
  if (
    selected ||
    query.trim().length < 2
  ) {
    return
  }

  const searchQuery = query.trim()
  const controller = new AbortController()

  const timer = window.setTimeout(async () => {
    setLoading(true)
    setError('')

    try {
      const response = await fetch(
        `/api/students/board-candidates?search=${encodeURIComponent(searchQuery)}`,
        {
          signal: controller.signal,
          headers: {
            Authorization: `Bearer ${accessToken}`,
          },
        },
      )

      if (!response.ok) {
        throw new Error('Unable to search students.')
      }

      const data:
        | RawCandidate[]
        | { data: RawCandidate[] } =
          await response.json()

      if (!controller.signal.aborted) {
        setSearchResult({
          query: searchQuery,
          items: Array.isArray(data)
            ? data
            : data.data ?? [],
        })
      }
    } catch (cause) {
      if (!controller.signal.aborted) {
        setSearchResult(null)

        setError(
          cause instanceof Error
            ? cause.message
            : 'Unable to search students.',
        )
      }
    } finally {
      if (!controller.signal.aborted) {
        setLoading(false)
      }
    }
  }, 300)

  return () => {
    controller.abort()
    window.clearTimeout(timer)
  }
}, [
  selected,
  query,
  accessToken,
])

  return (
    <div className="relative min-w-0">
      {selected && (
        <button
          type="button"
          aria-label={`Clear ${selected.name}`}
          onClick={() => { onSelect(null); setQuery('') }}
          className="absolute right-0 top-0 z-10 px-1 text-sm font-semibold underline underline-offset-2"
        >
          Clear
        </button>
      )}
      <AdminField label="Student">
        <input
          aria-label="Search board member by name or university ID"
          autoComplete="off"
          placeholder="Name or university ID"
          value={selected ? `${selected.name} · ${selected.universityId}` : query}
          onChange={(e) => { if (selected) onSelect(null); setQuery(e.target.value) }}
          onKeyDown={(e) => { if (e.key === 'Enter') e.preventDefault() }}
          className={`${adminInput} block w-full min-w-0`}
        />
      </AdminField>
      {loading && <p role="status" className="mt-1 text-sm text-ink-2">Searching…</p>}
      {error && <p role="alert" className="mt-1 text-sm font-semibold text-[#6e1630]">{error}</p>}
      {!selected && results.length > 0 && (
        <ul className="absolute inset-x-0 z-30 mt-1.5 max-h-56 overflow-y-auto rounded-2xl border border-ink/15 bg-white p-1.5 shadow-xl">
          {results.map((record) => {
            const person = record.student ?? record
            const studentId = record.studentId ?? person.id ?? record.id ?? ''
            const name = person.fullName ?? record.fullName ?? ''
            const universityId = person.universityId ?? record.universityId ?? ''
            return (
              <li key={studentId}>
                <button
                  type="button"
                  className="w-full rounded-xl px-3 py-2.5 text-left text-[15px] hover:bg-paper focus-visible:bg-paper"
                  onClick={() => { onSelect({ studentId, name, universityId }); setQuery(''); setSearchResult(null) }}
                >
                  <strong className="block">{name}</strong>
                  <span className="text-ink-2">{universityId}</span>
                </button>
              </li>
            )
          })}
        </ul>
      )}
    </div>
  )
}
