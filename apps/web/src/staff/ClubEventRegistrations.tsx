import { stackLabels } from '../utils/stackLabels'
import type { ReactNode } from 'react'
import { Download } from 'lucide-react'
import type {
  EventParticipationType,
  EventRegistrationStatus,
} from '../api/eventRegistrations.types.ts'
import { useEventRoster } from '../hooks/useEventRoster'
import { useKept } from '../hooks/useKept'
import type { PhotoLookup } from '../hooks/useMemberPhotos'
import { adminInput, amountText, formatAdminDate } from '../utils/clubAdminFormat'
import { cx } from '../utils/uiStyles'
import { AdminMessage, Choice, Pager, PersonPhoto, Pill } from './ClubAdminUI'
import { Chip } from './EventAdminUI'

type Props = {
  accessToken: string
  eventId: string
  refreshVersion: number
  photoOf: PhotoLookup
  capacity: number | null
  /** Shown between the numbers and the list. */
  children?: ReactNode
}

const CHIPS: Record<EventRegistrationStatus, [string, string]> = {
  CONFIRMED: ['Coming', 'bg-mint text-[#16342a]'],
  PENDING_PAYMENT: ['Still to pay', 'bg-butter text-ink'],
  CANCELLED: ['Cancelled', 'bg-paper-2 text-ink-2'],
  EXPIRED: ['Expired', 'bg-paper-2 text-ink-2'],
}

const FILTERS: {
  label: string
  status: EventRegistrationStatus | ''
  type: EventParticipationType | ''
}[] = [
  { label: 'Everyone', status: '', type: '' },
  { label: 'Coming', status: 'CONFIRMED', type: 'ATTENDEE' },
  { label: 'Still to pay', status: 'PENDING_PAYMENT', type: '' },
  { label: 'Cancelled', status: 'CANCELLED', type: '' },
  { label: 'Expired', status: 'EXPIRED', type: '' },
  { label: 'Organizers', status: '', type: 'ORGANIZER' },
]

/** Who is coming to one event, on the club admin pages. */
export default function ClubEventRegistrations({
  photoOf, capacity, children, ...props
}: Props) {
  const {
    data, loading, error, retry,
    search, setSearch, status, setStatus, participation, setParticipation,
    page, setPage, totalPages,
    exporting, exportError, downloadCsv,
  } = useEventRoster(props)
  // The numbers stay in place while the list reloads for a search or a filter.
  const summary = useKept(data)?.summary
  const coming = summary?.confirmedAttendeeCount ?? null
  const counts: Record<string, number | undefined> = {
    Coming: summary?.confirmedAttendeeCount,
    'Still to pay': summary?.pendingAttendeeCount,
    Organizers: summary?.confirmedOrganizerCount,
  }
  const filled = capacity && coming !== null ? Math.min(100, (coming / capacity) * 100) : 0

  return (
    <>
      <section aria-label="Registration numbers" className="mt-5 rounded-[26px] bg-plum px-6 py-6 text-paper sm:px-7">
        <div className="flex flex-wrap gap-4">
          {([
            [coming, 'coming'],
            [summary?.pendingAttendeeCount ?? null, 'still to pay'],
            capacity === null
              ? ['∞', 'no seat limit']
              : [summary?.remainingSeats ?? null, 'seats left'],
          ] as [number | string | null, string][]).map(([value, label]) => (
            <div key={label} className="flex-[1_1_110px]">
              <p className="font-display text-[52px] leading-none">{value ?? '—'}</p>
              <p className="mt-1 text-[15px]">{label}</p>
            </div>
          ))}
        </div>
        {capacity !== null && (
          <span aria-hidden="true" className="mt-5 block h-3.5 overflow-hidden rounded-full bg-paper/20">
            <span className="block h-full rounded-full bg-butter" style={{ width: `${filled}%` }} />
          </span>
        )}
      </section>

      {children}

      <section className="mt-4 rounded-[26px] border border-ink/10 bg-card px-5 py-6 sm:px-7">
        <div className="flex flex-wrap items-center gap-2.5">
          <h2 className="mr-auto font-display text-3xl leading-none">Who registered</h2>
          <input
            type="search"
            className={cx(adminInput, 'w-full min-w-0 sm:w-[230px]')}
            aria-label="Search registrations"
            placeholder="Search name or ID"
            maxLength={100}
            value={search}
            onChange={event => {
              setSearch(event.target.value)
              setPage(1)
            }}
          />
          <Pill
            tone="ghost"
            disabled={exporting || loading || Boolean(error) || !data}
            onClick={() => void downloadCsv()}
          >
            <Download size={15} aria-hidden="true" />
            {exporting ? 'Preparing…' : 'Download'}
          </Pill>
        </div>
        <div role="group" aria-label="Show" className="mt-3.5 flex flex-wrap gap-2">
          {FILTERS.map(filter => (
            <Choice
              key={filter.label}
              active={status === filter.status && participation === filter.type}
              onClick={() => {
                setStatus(filter.status)
                setParticipation(filter.type)
                setPage(1)
              }}
            >
              {filter.label}
              {counts[filter.label] !== undefined && ` · ${counts[filter.label]}`}
            </Choice>
          ))}
        </div>
        {exportError && <AdminMessage failed className="mt-4">{exportError}</AdminMessage>}
        {error && (
          <div role="alert" className="mt-4">
            <p className="text-[#6e1630]">{error}</p>
            <Pill tone="ghost" className="mt-3" onClick={retry}>Try again</Pill>
          </div>
        )}
        {loading && !data && !error && (
          <p role="status" className="px-2.5 py-6 text-ink-2">Loading registrations…</p>
        )}
        {data && !error && (
          <>
            <div className="mt-2 overflow-x-auto">
              <table style={stackLabels(['', 'Registered', 'Price', ''])} className="stack-rows w-full min-w-[600px] text-left text-[15px]">
                <thead className="text-[13px] text-ink-2">
                  <tr className="border-b border-ink/15">
                    <th scope="col" className="w-[46%] px-2.5 py-3 font-semibold">Student</th>
                    <th scope="col" className="w-[18%] px-2.5 py-3 font-semibold">Registered</th>
                    <th scope="col" className="w-[16%] px-2.5 py-3 font-semibold">Price</th>
                    <th scope="col" className="w-[20%] px-2.5 py-3 text-right font-semibold">Status</th>
                  </tr>
                </thead>
                <tbody>
                  {data.items.map(item => {
                    const name = item.student?.fullName ?? 'Student unavailable'
                    const [label, tone] = CHIPS[item.status]
                    const amount = Number(item.amountDue)
                    return (
                      <tr key={item.id} className="border-b border-ink/10">
                        <td className="px-2.5 py-2">
                          <div className="flex items-center gap-3">
                            <PersonPhoto
                              name={name}
                              photoUrl={photoOf(item.student?.universityId)}
                              seed={item.student?.universityId}
                            />
                            <div className="min-w-0">
                              <p className="text-base font-bold">{name}</p>
                              <p className="text-[13px] text-ink-2">
                                {item.student?.universityId}
                                {item.student && `, ${item.student.major.name}`}
                              </p>
                            </div>
                          </div>
                        </td>
                        <td className="whitespace-nowrap px-2.5 py-2">{formatAdminDate(item.registeredAt)}</td>
                        <td className="whitespace-nowrap px-2.5 py-2">
                          <strong>
                            {item.amountDue === undefined
                              ? item.paymentStatus === 'NOT_REQUIRED' ? 'Free' : '—'
                              : amount > 0 ? `${amountText(item.amountDue)} ILS` : 'Free'}
                          </strong>
                          {item.paymentStatus === 'REFUNDED' && <span className="block text-[13px] text-ink-2">Refunded</span>}
                          {item.paymentStatus === 'FAILED' && <span className="block text-[13px] text-[#6e1630]">Payment failed</span>}
                          {item.paymentStatus === 'PAID' && item.status !== 'CONFIRMED' && (
                            <span className="block text-[13px] text-ink-2">Paid</span>
                          )}
                        </td>
                        <td className="px-2.5 py-2">
                          <span className="flex flex-wrap justify-end gap-1.5">
                            {item.participationType === 'ORGANIZER' && (
                              <Chip className="bg-lilac text-plum">Organizer</Chip>
                            )}
                            {!(item.participationType === 'ORGANIZER' && item.status === 'CONFIRMED') && (
                              <Chip className={tone}>{label}</Chip>
                            )}
                          </span>
                        </td>
                      </tr>
                    )
                  })}
                </tbody>
              </table>
              {data.items.length === 0 && (
                <p className="px-2.5 py-6 text-ink-2">
                  {search || status || participation ? 'Nobody here.' : 'Nobody has registered yet.'}
                </p>
              )}
            </div>
            {totalPages > 1 && (
              <div className="mt-3.5 flex justify-end">
                <Pager page={page} pages={totalPages} onPage={setPage} label="registrations" />
              </div>
            )}
          </>
        )}
      </section>
    </>
  )
}
