import { useState } from 'react'
import { Check, QrCode } from 'lucide-react'
import type { ManagementEvent } from '../api/events.types'
import type { EventAttendanceParticipant } from '../api/eventAttendance.types'
import { useAttendanceActions } from '../hooks/useAttendanceActions'
import type { useEventAttendance } from '../hooks/useEventAttendance'
import { useEventCheckIn, type CheckInFeedback } from '../hooks/useEventCheckIn'
import { useKept } from '../hooks/useKept'
import type { PhotoLookup } from '../hooks/useMemberPhotos'
import { adminInput } from '../utils/clubAdminFormat'
import { EVENT_TIME_ZONE, formatEventDate, formatEventTime } from '../utils/eventDates'
import { cx } from '../utils/uiStyles'
import { Choice, ConfirmRow, Pager, PersonPhoto, Pill } from './ClubAdminUI'
import { Chip } from './EventAdminUI'
import EventQrScanner from './EventQrScanner'

type Props = {
  accessToken: string
  event: ManagementEvent
  resource: ReturnType<typeof useEventAttendance>
  photoOf: PhotoLookup
  onGoToCertificates: () => void
}

type Filter = 'all' | 'came' | 'not'

const PAGE_SIZE = 8
const METHODS = { QR: 'QR', SHORT_CODE: 'Code', MANUAL: 'Marked' }
const heading = 'font-display text-4xl leading-none'
const onNavy = 'border border-paper/40 !text-paper'

const markedTime = new Intl.DateTimeFormat('en-GB', {
  timeZone: EVENT_TIME_ZONE, hour: '2-digit', minute: '2-digit',
})

function howAndWhen(person: EventAttendanceParticipant) {
  return [
    person.method && METHODS[person.method],
    person.markedAt && markedTime.format(new Date(person.markedAt)),
  ].filter(Boolean).join(', ')
}

function Ring({ came, all }: { came: number; all: number }) {
  const length = 2 * Math.PI * 50
  return (
    <svg width="150" height="150" viewBox="0 0 120 120" role="img"
      aria-label={`${came} of ${all} came`} className="shrink-0">
      <circle cx="60" cy="60" r="50" fill="none" stroke="#f6f1e92e" strokeWidth="13" />
      {came > 0 && (
        <circle cx="60" cy="60" r="50" fill="none" stroke="#a8e6cf" strokeWidth="13" strokeLinecap="round"
          strokeDasharray={`${(length * came) / Math.max(1, all)} ${length}`} transform="rotate(-90 60 60)" />
      )}
      <text x="60" y="66" textAnchor="middle" fill="#f6f1e9" className="font-display" fontSize="38">{came}</text>
      <text x="60" y="83" textAnchor="middle" fill="#f6f1e9" fontSize="12">of {all}</text>
    </svg>
  )
}

function CheckIn({ accessToken, eventId, open, disabled, onFeedback, onRecorded, onBusyChange }: {
  accessToken: string
  eventId: string
  open: boolean
  disabled: boolean
  onFeedback: (feedback: CheckInFeedback | null) => void
  onRecorded: () => void
  onBusyChange: (busy: boolean) => void
}) {
  const {
    code, setCode, busy, scannerOpen, setScannerOpen, canSubmit, submitCode, submitQr,
  } = useEventCheckIn({
    accessToken, eventId, recordingOpen: open, disabled, onFeedback, onRecorded, onBusyChange,
  })
  const off = !open || disabled || busy

  return (
    <>
      <h2 className={heading}>Check people in</h2>
      {scannerOpen && !off ? (
        <div className="max-w-xl text-ink">
          <EventQrScanner
            onDetected={payload => void submitQr(payload)}
            onClose={() => setScannerOpen(false)}
          />
        </div>
      ) : (
        <form
          className="mt-4 flex flex-wrap items-center gap-3"
          onSubmit={event => {
            event.preventDefault()
            void submitCode()
          }}
        >
          <Pill tone="butter" className="min-h-[60px] px-7 text-lg" disabled={off}
            onClick={() => setScannerOpen(true)}>
            <QrCode size={22} aria-hidden="true" /> Scan QR code
          </Pill>
          <span>or type it</span>
          <input
            className={cx(adminInput, 'min-h-[52px] w-[170px] font-mono uppercase text-ink placeholder:normal-case')}
            placeholder="8-letter code"
            aria-label="Invitation code"
            autoComplete="off"
            autoCapitalize="characters"
            spellCheck={false}
            maxLength={32}
            value={code}
            disabled={off}
            onChange={event => setCode(event.target.value.toUpperCase())}
          />
          <Pill type="submit" className={cx(onNavy, 'min-h-[52px]')} disabled={!canSubmit}>
            {busy ? 'Checking in…' : 'Check in'}
          </Pill>
        </form>
      )}
    </>
  )
}

/** Checking people in, seeing who came, and closing the list for good. */
export default function ClubEventAttendance({
  accessToken, event, resource, photoOf, onGoToCertificates,
}: Props) {
  const actions = useAttendanceActions({ accessToken, eventId: event.id, resource })
  const data = useKept(actions.data)
  const [feedback, setFeedback] = useState<CheckInFeedback | null>(null)
  const [filter, setFilter] = useState<Filter>('all')
  const [search, setSearch] = useState('')
  const [page, setPage] = useState(1)
  const [asking, setAsking] = useState(false)

  if (!data) {
    return (
      <div className="mt-5 rounded-[26px] border border-ink/10 bg-card p-7">
        {actions.error ? (
          <div role="alert">
            <p className="text-[#6e1630]">{actions.error}</p>
            <Pill tone="ghost" className="mt-3" onClick={actions.refresh}>Try again</Pill>
          </div>
        ) : <p role="status" className="text-ink-2">Loading attendance…</p>}
      </div>
    )
  }

  const { summary } = data
  const closed = Boolean(data.attendanceFinalizedAt || data.certificatesIssuedAt)
  const canRecord = data.access === 'PRIMARY_ADMIN' || data.access === 'COLLABORATOR_ADMIN'
  const owner = data.access === 'PRIMARY_ADMIN'
  const byHand = canRecord && data.deliveryMode === 'ONLINE' && data.recordingOpen && !closed
  const missing = closed ? summary.absentCount : summary.notRecordedCount

  const query = search.trim().toLowerCase()
  const people = data.items.filter(person =>
    (filter === 'all' || (filter === 'came') === (person.attendanceStatus === 'PRESENT')) &&
    (!query ||
      person.student?.fullName.toLowerCase().includes(query) ||
      person.student?.universityId.toLowerCase().includes(query)))
  const pages = Math.max(1, Math.ceil(people.length / PAGE_SIZE))
  const current = Math.min(page, pages)
  const visible = people.slice((current - 1) * PAGE_SIZE, current * PAGE_SIZE)
  const message = feedback ??
    (actions.actionError ? { kind: 'error' as const, message: actions.actionError } : null)

  return (
    <>
      <section
        aria-label="Check-in"
        className="mt-5 flex flex-wrap items-center gap-x-6 gap-y-5 rounded-[26px] bg-plum px-6 py-6 text-paper sm:px-7"
      >
        <div className="min-w-0 flex-[1_1_360px]">
          {closed ? (
            <>
              <h2 className={heading}>Attendance is finished</h2>
              <p className="mt-2 text-[17px]">{summary.presentCount} came, {summary.absentCount} absent.</p>
              <Pill tone="butter" className="mt-4" onClick={onGoToCertificates}>Go to certificates</Pill>
            </>
          ) : !data.recordingOpen ? (
            <>
              <h2 className={heading}>Check-in opens when the event starts</h2>
              <p className="mt-2 text-[17px]">{formatEventDate(event)}, {formatEventTime(event)}</p>
            </>
          ) : byHand ? (
            <>
              <h2 className={heading}>Who came?</h2>
              <p className="mt-2 text-[17px]">Online event, so mark people in the list below.</p>
            </>
          ) : canRecord ? (
            <CheckIn
              accessToken={accessToken}
              eventId={event.id}
              open={actions.recordingAllowed}
              disabled={actions.busy !== null}
              onFeedback={setFeedback}
              onRecorded={actions.refresh}
              onBusyChange={actions.setCheckInBusy}
            />
          ) : (
            <h2 className={heading}>Check-in is open</h2>
          )}
          {message && (
            <p
              role={message.kind === 'error' ? 'alert' : 'status'}
              className={cx(
                'mt-4 inline-flex items-center gap-2 rounded-[14px] px-4 py-2.5 font-semibold',
                message.kind === 'error' ? 'bg-rose-soft text-[#6e1630]' : 'bg-mint text-[#16342a]',
              )}
            >
              {message.kind === 'success' && <Check size={17} aria-hidden="true" />}
              {message.message}
            </p>
          )}
        </div>
        <Ring came={summary.presentCount} all={summary.totalConfirmed} />
      </section>

      {actions.error && (
        <div role="alert" className="mt-4 flex flex-wrap items-center gap-3 rounded-[22px] bg-rose-soft px-5 py-3">
          <p className="min-w-0 flex-1 text-[#6e1630]">{actions.error}</p>
          <Pill tone="ghost" onClick={actions.refresh}>Try again</Pill>
        </div>
      )}

      <section aria-label="Who came" className="mt-4 rounded-[26px] border border-ink/10 bg-card px-5 py-6 sm:px-7">
        <div className="mb-2.5 flex flex-wrap items-center gap-2.5">
          <div role="group" aria-label="Show" className="mr-auto flex flex-wrap gap-2">
            {([
              ['all', 'Everyone', summary.totalConfirmed],
              ['came', 'Came', summary.presentCount],
              ['not', closed ? 'Absent' : 'Not yet', missing],
            ] as [Filter, string, number][]).map(([key, label, count]) => (
              <Choice key={key} active={filter === key} onClick={() => {
                setFilter(key)
                setPage(1)
              }}>
                {label} · {count}
              </Choice>
            ))}
          </div>
          <input
            type="search"
            className={cx(adminInput, 'w-full min-w-0 sm:w-[230px]')}
            aria-label="Search attendance"
            placeholder="Search name or ID"
            maxLength={100}
            value={search}
            onChange={event => {
              setSearch(event.target.value)
              setPage(1)
            }}
          />
        </div>

        <ul>
          {visible.map(person => {
            const name = person.student?.fullName ?? 'Student unavailable'
            const here = person.attendanceStatus === 'PRESENT'
            const saving = actions.busy === person.registrationId
            return (
              <li
                key={`${person.registrationId}:${person.generation}`}
                className="flex min-h-[63px] flex-wrap items-center gap-x-4 gap-y-2 border-t border-ink/10 py-2"
              >
                <div className="flex min-w-0 flex-[1_1_200px] items-center gap-3">
                  <PersonPhoto
                    name={name}
                    photoUrl={photoOf(person.student?.universityId)}
                    seed={person.student?.universityId}
                  />
                  <div className="min-w-0">
                    <p className="break-words font-bold">{name}</p>
                    <p className="text-[13px] text-ink-2">
                      {person.student?.universityId}
                      {person.participationType === 'ORGANIZER' && ', organizer'}
                    </p>
                  </div>
                </div>
                {here && <span className="text-sm text-ink-2">{howAndWhen(person)}</span>}
                {here && (
                  <Chip className="bg-mint text-[#16342a]"><Check size={14} aria-hidden="true" /> Came</Chip>
                )}
                {closed && !here && <Chip className="bg-rose-soft text-[#6e1630]">Absent</Chip>}
                {byHand && (
                  <Pill
                    tone={here ? 'ghost' : 'navy'}
                    disabled={!actions.manualAllowed || actions.busy !== null}
                    aria-label={here ? `Undo for ${name}` : `Mark as came: ${name}`}
                    onClick={() => void actions.updateAttendance(person, !here)}
                  >
                    {saving ? 'Saving…' : here ? 'Undo' : 'Mark as came'}
                  </Pill>
                )}
              </li>
            )
          })}
        </ul>
        {visible.length === 0 && (
          <p className="border-t border-ink/10 px-1 py-6 text-ink-2">
            {data.items.length === 0 ? 'Nobody has registered yet.' : 'Nobody here.'}
          </p>
        )}

        <div className="mt-4 flex flex-wrap items-center justify-between gap-3">
          {pages > 1
            ? <Pager page={current} pages={pages} onPage={setPage} label="attendance" />
            : <span />}
          {owner && !closed && data.recordingOpen && !asking && (
            <div className="flex flex-wrap items-center gap-3">
              {!data.canFinalize && <span className="text-sm text-ink-2">You can finish after the event ends.</span>}
              <Pill disabled={!actions.canFinalize || actions.busy !== null} onClick={() => setAsking(true)}>
                Finish attendance
              </Pill>
            </div>
          )}
          {!owner && canRecord && !closed && data.recordingOpen && (
            <span className="text-sm text-ink-2">{event.club.name} finishes the attendance.</span>
          )}
        </div>
        {asking && !closed && (
          <ConfirmRow
            busy={actions.busy === 'FINALIZE'}
            question={`${missing} ${missing === 1 ? 'person' : 'people'} will be marked absent. You cannot undo this.`}
            okLabel="Yes, finish"
            onBack={() => setAsking(false)}
            onOk={() => void actions.finalizeAttendance(true).then(() => setAsking(false))}
          />
        )}
      </section>
    </>
  )
}
