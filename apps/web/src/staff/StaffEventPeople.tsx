import { useCallback, useRef, useState, type ReactNode } from 'react'
import { Download, Lock } from 'lucide-react'

import { getEventCertificates } from '../api/eventCertificates'
import type { EventCertificateItem, EventCertificateOverview } from '../api/eventCertificates.types'
import type { EventAttendanceRoster, EventAttendanceStatus } from '../api/eventAttendance.types'
import type { EventRegistrationStatus } from '../api/eventRegistrations.types.ts'
import type { EventRosterItem } from '../api/eventRoster.types.ts'
import { useEventAdminResource } from '../hooks/useEventAdminResource'
import type { useEventAttendance } from '../hooks/useEventAttendance'
import { saveRosterCsv } from '../hooks/useEventRoster'
import { useKept } from '../hooks/useKept'
import type { PhotoLookup } from '../hooks/useMemberPhotos'
import { loadAllPages } from '../hooks/useStaffEventApprovals'
import type { WholeRoster } from '../hooks/useWholeRoster'
import { adminInput, amountText, formatAdminDate } from '../utils/clubAdminFormat'
import { EVENT_TIME_ZONE } from '../utils/eventDates'
import { cx } from '../utils/uiStyles'
import { AdminMessage, Choice, Pill } from './ClubAdminUI'
import { Chip } from './EventAdminUI'
import { LoadFailed, PersonCell, RoleChip, ScrollTable, SectionCard } from './StaffEventUI'

type Role = '' | 'ATTENDEE' | 'ORGANIZER'
type Person = { fullName: string; universityId: string } | null

const matches = (person: Person, query: string) =>
  !query || `${person?.fullName ?? ''} ${person?.universityId ?? ''}`.toLowerCase().includes(query)

function SearchBox({ label, value, onChange }: {
  label: string
  value: string
  onChange: (value: string) => void
}) {
  return (
    <input
      type="search"
      className={cx(adminInput, 'min-w-0 flex-[1_1_180px]')}
      aria-label={label}
      placeholder="Search name or ID"
      maxLength={100}
      value={value}
      onChange={event => onChange(event.target.value)}
    />
  )
}

function Filters({ children, role, onRole, search, onSearch, label }: {
  children: ReactNode
  role: Role
  onRole: (role: Role) => void
  search: string
  onSearch: (search: string) => void
  label: string
}) {
  return (
    <div className="mt-5 flex flex-wrap items-center gap-3">
      <div role="group" aria-label="Show" className="flex flex-[1_1_420px] flex-wrap gap-2 max-sm:basis-full">{children}</div>
      <div className="flex min-w-0 flex-[0_1_340px] flex-wrap gap-2.5 max-sm:basis-full">
        <select
          aria-label={`${label}: attendees or organizers`}
          className={cx(adminInput, 'font-semibold')}
          value={role}
          onChange={event => onRole(event.target.value as Role)}
        >
          <option value="">Everyone</option>
          <option value="ATTENDEE">Attendees</option>
          <option value="ORGANIZER">Organizers</option>
        </select>
        <SearchBox label={`Search ${label.toLowerCase()}`} value={search} onChange={onSearch} />
      </div>
    </div>
  )
}

const REGISTRATION: Record<EventRegistrationStatus, [string, string]> = {
  CONFIRMED: ['Confirmed', 'bg-mint text-[#16342a]'],
  PENDING_PAYMENT: ['Still to pay', 'bg-butter text-ink'],
  CANCELLED: ['Cancelled', 'bg-paper-2 text-ink-2'],
  EXPIRED: ['Expired', 'bg-paper-2 text-ink-2'],
}
const TIERS = { MEMBER: 'Member', NON_MEMBER: 'Non-member', ORGANIZER: '' }

function paymentText(item: EventRosterItem) {
  const amount = Number(item.amountDue ?? 0)
  if (item.paymentStatus === 'NOT_REQUIRED') return 'Free'
  const sum = amount > 0 ? ` ${amountText(amount)} ILS` : ''
  switch (item.paymentStatus) {
    case 'PAID': return `Paid${sum}`
    case 'REFUNDED': return `Refunded${sum}`
    case 'FAILED': return 'Payment failed'
    default: return item.status === 'PENDING_PAYMENT' ? `Owes${sum || ' payment'}` : 'Not paid'
  }
}

export function Registrations({ accessToken, eventId, roster, photoOf }: {
  accessToken: string
  eventId: string
  roster: WholeRoster
  photoOf: PhotoLookup
}) {
  const [status, setStatus] = useState<EventRegistrationStatus | ''>('')
  const [role, setRole] = useState<Role>('')
  const [search, setSearch] = useState('')
  const [exporting, setExporting] = useState(false)
  const [exportError, setExportError] = useState('')
  const lock = useRef(false)
  const { data, loading, error, refresh } = roster

  const people = data?.items ?? []
  const summary = data?.summary
  const query = search.trim().toLowerCase()
  const listed = people.filter(item =>
    (!status || item.status === status) &&
    (!role || item.participationType === role) &&
    matches(item.student, query))
  const unlimited = summary?.capacity === null

  async function download() {
    if (lock.current) return
    lock.current = true
    setExporting(true)
    setExportError('')
    try {
      await saveRosterCsv(accessToken, eventId, {
        search: search.trim() || undefined,
        status: status || undefined,
        participationType: role || undefined,
      })
    } catch (cause) {
      setExportError(cause instanceof Error ? cause.message : 'The file could not be prepared.')
    } finally {
      lock.current = false
      setExporting(false)
    }
  }

  return (
    <SectionCard
      id="event-registrations"
      title="Registrations"
      action={
        <Pill tone="ghost" disabled={exporting || !data || Boolean(error)} onClick={() => void download()}>
          <Download size={15} aria-hidden="true" /> {exporting ? 'Preparing…' : 'Export CSV'}
        </Pill>
      }
    >
      <dl className="mt-5 grid grid-cols-[repeat(auto-fit,minmax(130px,1fr))] gap-3">
        {([
          ['Attendees', summary?.confirmedAttendeeCount, 'bg-plum text-paper'],
          ['Organizers', summary?.confirmedOrganizerCount, 'bg-lilac text-plum'],
          ['Pending', summary?.pendingAttendeeCount, 'bg-butter text-ink'],
          [unlimited ? 'No seat limit' : 'Seats left', unlimited ? '∞' : summary?.remainingSeats, 'bg-mint text-[#16342a]'],
        ] as [string, number | string | null | undefined, string][]).map(([label, value, tone]) => (
          <div key={label} className={cx('flex flex-col-reverse justify-end rounded-[20px] px-5 py-4', tone)}>
            <dt className="mt-1.5 text-sm">{label}</dt>
            <dd className="font-display text-[44px] leading-none">{value ?? '—'}</dd>
          </div>
        ))}
      </dl>
      {exportError && <AdminMessage failed className="mt-4">{exportError}</AdminMessage>}
      {error && <LoadFailed message={error} onRetry={refresh} />}
      {loading && !data && <p role="status" className="py-6 text-ink-2">Loading registrations…</p>}
      {data && (
        <>
          <Filters label="Registrations" role={role} onRole={setRole} search={search} onSearch={setSearch}>
            <Choice active={!status} onClick={() => setStatus('')}>All · {people.length}</Choice>
            {(Object.keys(REGISTRATION) as EventRegistrationStatus[]).map(key => (
              <Choice key={key} active={status === key} onClick={() => setStatus(key)}>
                {REGISTRATION[key][0]} · {people.filter(item => item.status === key).length}
              </Choice>
            ))}
          </Filters>
          <ScrollTable
            label="Registrations list"
            minWidth={860}
            empty={listed.length === 0 && (people.length ? 'Nobody here.' : 'Nobody has registered yet.')}
            columns={[
              { label: 'Student', width: '28%' },
              { label: 'Major', width: '22%' },
              { label: 'Joined as', width: '13%' },
              { label: 'Status', width: '13%' },
              { label: 'Payment', width: '13%' },
              { label: 'Registered', width: '11%' },
            ]}
          >
            {listed.map(item => (
              <tr key={item.id}>
                <td>
                  <PersonCell
                    name={item.student?.fullName ?? 'Student unavailable'}
                    universityId={item.student?.universityId}
                    photoUrl={photoOf(item.student?.universityId)}
                  />
                </td>
                <td className="text-ink-2">{item.student?.major.name ?? '—'}</td>
                <td><RoleChip organizer={item.participationType === 'ORGANIZER'} /></td>
                <td><Chip className={cx('whitespace-nowrap', REGISTRATION[item.status][1])}>{REGISTRATION[item.status][0]}</Chip></td>
                <td>
                  <strong className="block whitespace-nowrap">{paymentText(item)}</strong>
                  {item.tier && Number(item.amountDue ?? 0) > 0 && (
                    <span className="text-[13px] text-ink-2">{TIERS[item.tier]}</span>
                  )}
                </td>
                <td className="whitespace-nowrap text-ink-2">{formatAdminDate(item.registeredAt)}</td>
              </tr>
            ))}
          </ScrollTable>
          <p role="status" className="mt-3 text-sm text-ink-2">
            {listed.length} {listed.length === 1 ? 'person' : 'people'}
          </p>
        </>
      )}
    </SectionCard>
  )
}

const ATTENDANCE: Record<EventAttendanceStatus, [string, string]> = {
  PRESENT: ['Present', 'bg-mint text-[#16342a]'],
  ABSENT: ['Absent', 'bg-rose-soft text-[#6e1630]'],
  NOT_RECORDED: ['Not recorded', 'bg-paper-2 text-ink-2'],
}
const METHODS = { QR: 'QR', SHORT_CODE: 'Code', MANUAL: 'By hand' }
const clockTime = new Intl.DateTimeFormat('en-GB', {
  timeZone: EVENT_TIME_ZONE, day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit', hourCycle: 'h23',
})

export function Attendance({ resource, photoOf }: {
  resource: ReturnType<typeof useEventAttendance>
  photoOf: PhotoLookup
}) {
  const [status, setStatus] = useState<EventAttendanceStatus | ''>('')
  const [role, setRole] = useState<Role>('')
  const [search, setSearch] = useState('')
  const data = useKept(resource.data)
  const query = search.trim().toLowerCase()
  const listed = (data?.items ?? []).filter(item =>
    (!status || item.attendanceStatus === status) &&
    (!role || item.participationType === role) &&
    matches(item.student, query))
  const summary = data?.summary
  const share = summary?.totalConfirmed ? (summary.presentCount / summary.totalConfirmed) * 100 : 0
  const state = data?.certificatesIssuedAt
    ? 'Locked, certificates are issued'
    : data?.attendanceFinalizedAt ? 'Locked, the club finished it' : ''

  return (
    <SectionCard
      id="event-attendance"
      title="Attendance"
      action={state && (
        <span className="inline-flex items-center gap-2 rounded-full bg-paper-2 px-4 py-2 text-sm font-semibold">
          <Lock size={15} aria-hidden="true" /> {state}
        </span>
      )}
    >
      {resource.error && <LoadFailed message={resource.error} onRetry={resource.refresh} />}
      {!data && resource.loading && <p role="status" className="py-6 text-ink-2">Loading attendance…</p>}
      {data && summary && (
        <>
          <div className="mt-5 rounded-[22px] bg-plum px-6 py-5 text-paper">
            <div className="flex flex-wrap items-end justify-between gap-3.5">
              <p className="text-[17px]">
                <span className="font-display text-[54px] leading-none text-butter">{summary.presentCount}</span>
                {' '}of {summary.totalConfirmed} {summary.totalConfirmed === 1 ? 'person' : 'people'} came
              </p>
              <p className="text-[15px]">
                <strong>{summary.absentCount}</strong> absent, <strong>{summary.notRecordedCount}</strong> not recorded
              </p>
            </div>
            <span aria-hidden="true" className="mt-3.5 block h-3 overflow-hidden rounded-full bg-paper/20">
              <span className="block h-full rounded-full bg-butter" style={{ width: `${share}%` }} />
            </span>
          </div>
          <Filters label="Attendance" role={role} onRole={setRole} search={search} onSearch={setSearch}>
            <Choice active={!status} onClick={() => setStatus('')}>All · {data.items.length}</Choice>
            {(Object.keys(ATTENDANCE) as EventAttendanceStatus[]).map(key => (
              <Choice key={key} active={status === key} onClick={() => setStatus(key)}>
                {ATTENDANCE[key][0]} · {data.items.filter(item => item.attendanceStatus === key).length}
              </Choice>
            ))}
          </Filters>
          <ScrollTable
            label="Attendance list"
            minWidth={680}
            empty={listed.length === 0 && (data.items.length ? 'Nobody here.' : 'Nobody has registered yet.')}
            columns={[
              { label: 'Student', width: '36%' },
              { label: 'Joined as', width: '17%' },
              { label: 'Attendance', width: '16%' },
              { label: 'Checked in with', width: '16%' },
              { label: 'Time', width: '15%' },
            ]}
          >
            {listed.map(item => (
              <tr key={`${item.registrationId}:${item.generation}`}>
                <td>
                  <PersonCell
                    name={item.student?.fullName ?? 'Student unavailable'}
                    universityId={item.student?.universityId}
                    photoUrl={photoOf(item.student?.universityId)}
                  />
                </td>
                <td><RoleChip organizer={item.participationType === 'ORGANIZER'} /></td>
                <td>
                  <Chip className={cx('whitespace-nowrap', ATTENDANCE[item.attendanceStatus][1])}>
                    {ATTENDANCE[item.attendanceStatus][0]}
                  </Chip>
                </td>
                <td>{item.method ? METHODS[item.method] : '—'}</td>
                <td className="whitespace-nowrap text-ink-2">
                  {item.markedAt ? clockTime.format(new Date(item.markedAt)) : '—'}
                </td>
              </tr>
            ))}
          </ScrollTable>
        </>
      )}
    </SectionCard>
  )
}

export function Certificates({ accessToken, eventId, attendance, photoOf }: {
  accessToken: string
  eventId: string
  attendance: EventAttendanceRoster | null
  photoOf: PhotoLookup
}) {
  const [search, setSearch] = useState('')
  const load = useCallback(
    async (signal: AbortSignal) => {
      const overviews: EventCertificateOverview[] = []
      const items = await loadAllPages<EventCertificateItem>(async (page, limit) => {
        const result = await getEventCertificates(accessToken, eventId, page, limit, signal)
        overviews.push(result)
        return { items: result.items, total: result.pagination.total }
      }, signal)
      return { overview: overviews[0], items }
    },
    [accessToken, eventId],
  )
  const { data: latest, loading, error, refresh } = useEventAdminResource(
    JSON.stringify([accessToken, eventId, 'all-certificates']),
    load,
  )
  const data = useKept(latest)
  const overview = data?.overview
  const issued = overview?.state === 'ISSUED'

  // Certificates carry a name only. The ID is added when one person has that name.
  const idsByName = new Map<string, string | null>()
  for (const { student } of attendance?.items ?? []) {
    if (student) idsByName.set(student.fullName, idsByName.has(student.fullName) ? null : student.universityId)
  }
  const query = search.trim().toLowerCase()
  const listed = (data?.items ?? []).filter(item =>
    `${item.recipientName} ${idsByName.get(item.recipientName) ?? ''} ${item.certificateNumber}`
      .toLowerCase().includes(query))
  const count = overview?.summary.issuedCount ?? 0
  const everyone = attendance !== null && count === attendance.summary.presentCount

  return (
    <SectionCard
      id="event-certificates"
      title="Certificates"
      action={issued && count > 0 && (
        <div className="flex w-full sm:w-[230px]">
          <SearchBox label="Search certificates" value={search} onChange={setSearch} />
        </div>
      )}
    >
      {error && <LoadFailed message={error} onRetry={refresh} />}
      {loading && !data && <p role="status" className="py-6 text-ink-2">Loading certificates…</p>}
      {overview && !issued && (
        <p className="mt-4 rounded-[20px] bg-paper-2 px-5 py-4">
          {overview.state === 'FINALIZED'
            ? `Attendance is finished. ${overview.summary.eligibleCount ?? 0} people get a certificate once the club sends them.`
            : overview.state === 'NOT_APPLICABLE'
              ? 'This event has no certificates.'
              : 'The club sends certificates after it finishes the attendance.'}
        </p>
      )}
      {issued && (
        <>
          <div className="mt-5 flex flex-wrap items-center gap-x-[18px] gap-y-2 rounded-[22px] bg-mint px-6 py-5 text-[#16342a]">
            <span className="font-display text-[54px] leading-none">{count}</span>
            <p>
              <strong className="block text-[17px]">{count === 1 ? 'certificate' : 'certificates'} issued</strong>
              {everyone && count > 0 && 'Everyone who came has theirs. '}
              {overview.certificatesIssuedAt && `Issued on ${formatAdminDate(overview.certificatesIssuedAt)}.`}
            </p>
          </div>
          {count > 0 && (
            <ScrollTable
              label="Certificates list"
              minWidth={800}
              empty={listed.length === 0 && 'Nobody matches that search.'}
              columns={[
                { label: 'Student', width: '32%' },
                { label: 'Certificate for', width: '16%' },
                { label: 'Certificate number', width: '38%' },
                { label: 'Issued', width: '14%' },
              ]}
            >
              {listed.map(item => {
                const universityId = idsByName.get(item.recipientName)
                return (
                  <tr key={item.id}>
                    <td>
                      <PersonCell name={item.recipientName} universityId={universityId} photoUrl={photoOf(universityId)} />
                    </td>
                    <td><RoleChip organizer={item.participationType === 'ORGANIZER'} /></td>
                    <td className="break-all font-mono text-[13px]">{item.certificateNumber}</td>
                    <td className="whitespace-nowrap text-ink-2">{formatAdminDate(item.issuedAt)}</td>
                  </tr>
                )
              })}
            </ScrollTable>
          )}
        </>
      )}
    </SectionCard>
  )
}
