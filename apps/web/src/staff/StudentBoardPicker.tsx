import { useEffect, useState } from 'react'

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

  return <div className="relative min-w-0 sm:h-full">
    <input aria-label="Search board member by name or university ID" autoComplete="off" placeholder="Name or university ID" value={selected ? `${selected.name} · ${selected.universityId}` : query} onChange={(e) => { if (selected) onSelect(null); setQuery(e.target.value) }} className="w-full rounded-xl border border-ink/20 bg-white px-4 py-3 outline-none focus:border-ink focus:ring-4 focus:ring-rose/25 sm:h-full" />
    {selected && <button type="button" aria-label={`Clear ${selected.name}`} onClick={() => { onSelect(null); setQuery('') }} className="mt-1 text-xs font-semibold text-ink-2 underline sm:absolute sm:bottom-2 sm:left-4">Change student</button>}
    {loading && <p className="mt-1 text-xs text-ink-2">Searching…</p>}
    {error && <p role="alert" className="mt-1 text-xs text-rose">{error}</p>}
    {!selected && results.length > 0 && <ul className="absolute z-20 mt-1 max-h-48 w-full overflow-y-auto rounded-xl border border-ink/15 bg-white shadow-lg">{results.map((record) => {
      const person = record.student ?? record
      const studentId = record.studentId ?? person.id ?? record.id ?? ''
      const name = person.fullName ?? record.fullName ?? ''
      const universityId = person.universityId ?? record.universityId ?? ''
      return <li key={studentId}><button type="button" className="w-full px-3 py-2 text-left text-sm hover:bg-paper" onClick={() => { onSelect({ studentId, name, universityId }); setQuery(''); setSearchResult(null) }}>{name} · {universityId}</button></li>
    })}</ul>}
  </div>
}
