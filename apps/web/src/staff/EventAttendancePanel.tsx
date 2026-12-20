import {
  useRef,
  useState,
} from 'react'

import {
  CheckCircle2,
  RefreshCw,
  Search,
  Lock,
  Users,
} from 'lucide-react'

import {
  recordManualAttendance,
  finalizeEventAttendance,
} from '../api/eventAttendance'

import type {
  EventAttendanceParticipant,
  EventAttendanceStatus,
} from '../api/eventAttendance.types'

import {
  useEventAttendance,
} from '../hooks/useEventAttendance'

import {
  formatStudentEventDate,
} from '../utils/studentEventPresentation'

import {
  Btn,
  Panel,
} from './EventAdminUI'

import {
  inputCls,
} from '../utils/uiStyles'
import EventCheckInPanel from './EventCheckInPanel'
type Props = {
  accessToken: string
  eventId: string
}

type AttendanceFilter =
  | 'ALL'
  | EventAttendanceStatus

type ParticipationFilter =
  | 'ALL'
  | 'ATTENDEE'
  | 'ORGANIZER'

const ATTENDANCE_LABELS:
  Record<EventAttendanceStatus, string> = {
    PRESENT: 'Present',
    NOT_RECORDED: 'Not recorded',
    ABSENT: 'Absent',
  }

const ATTENDANCE_STYLES:
  Record<EventAttendanceStatus, string> = {
    PRESENT:
      'bg-mint/60 text-[#16342a]',

    NOT_RECORDED:
      'bg-ink/5 text-ink-2',

    ABSENT:
      'bg-rose-soft text-[#8a1f47]',
  }

function FilterPills<T extends string>({ label, options, value, onChange }: {
  label: string
  options: readonly (readonly [T, string])[]
  value: T
  onChange: (value: T) => void
}) {
  return (
    <div role="group" aria-label={label} className="flex flex-wrap gap-2">
      {options.map(([key, text]) => (
        <button key={key} type="button" aria-pressed={value === key} onClick={() => onChange(key)}
          className={'rounded-full px-3.5 py-2 text-sm font-semibold transition focus-visible:outline-rose ' +
            (value === key ? 'bg-ink text-paper' : 'border border-ink/20 hover:bg-ink/10')}>
          {text}
        </button>
      ))}
    </div>
  )
}

function AttendanceBadge({
  status,
}: {
  status: EventAttendanceStatus
}) {
  return (
    <span
      className={
        'inline-flex rounded-full px-3 py-1 ' +
        'text-xs font-semibold ' +
        ATTENDANCE_STYLES[status]
      }
    >
      {ATTENDANCE_LABELS[status]}
    </span>
  )
}

export default function EventAttendancePanel(props: Props) {
  const resource = useEventAttendance(props.accessToken, props.eventId)
  return <AttendancePanelView {...props} resource={resource} />
}

export function AttendancePanelView({
  accessToken,
  eventId,
  resource,
}: Props & { resource: ReturnType<typeof useEventAttendance> }) {
  const { data, loading, error, refresh } = resource

  const [search, setSearch] =
    useState('')

  const [attendanceFilter, setAttendanceFilter] =
    useState<AttendanceFilter>('ALL')

  const [participationFilter, setParticipationFilter] =
    useState<ParticipationFilter>('ALL')

  const [busy, setBusy] =
    useState<string | null>(null)

  const [actionError, setActionError] =
    useState('')

  const [success, setSuccess] =
    useState('')

  const actionLock = useRef(false)

  const [checkInBusy, setCheckInBusy] =
  useState(false)

  const finalized =
    Boolean(data?.attendanceFinalizedAt)

  const issued =
    Boolean(data?.certificatesIssuedAt)

    const canRecordAttendance =
  data?.access === 'PRIMARY_ADMIN' ||
  data?.access === 'COLLABORATOR_ADMIN'

 const recordingAllowed =
  Boolean(
    canRecordAttendance &&
    data?.recordingOpen &&
    !finalized &&
    !issued &&
    !loading &&
    !error,
  )

  const manualAllowed =
    recordingAllowed &&
    data?.deliveryMode === 'ONLINE'

 const canFinalize =
  Boolean(
    data?.canFinalize &&
    data.access === 'PRIMARY_ADMIN' &&
    !finalized &&
    !issued &&
    !loading &&
    !error &&
    !checkInBusy,
  )

  const normalizedSearch =
    search.trim().toLowerCase()

  const participants =
    (data?.items ?? []).filter(item => {
      const matchesSearch =
        !normalizedSearch ||
        item.student?.fullName
          .toLowerCase()
          .includes(normalizedSearch) ||
        item.student?.universityId
          .toLowerCase()
          .includes(normalizedSearch)

      const matchesAttendance =
        attendanceFilter === 'ALL' ||
        item.attendanceStatus === attendanceFilter

      const matchesParticipation =
        participationFilter === 'ALL' ||
        item.participationType === participationFilter

      return (
        matchesSearch &&
        matchesAttendance &&
        matchesParticipation
      )
    })

  async function updateAttendance(
    participant: EventAttendanceParticipant,
    present: boolean,
  ) {
    if (
      actionLock.current ||
      !manualAllowed
    ) {
      return
    }

    actionLock.current = true

    setBusy(participant.registrationId)
    setActionError('')
    setSuccess('')

    try {
      await recordManualAttendance(
        accessToken,
        eventId,
        {
          registrationId:
            participant.registrationId,

          present,
        },
      )

      setSuccess(
        present
          ? 'Attendance recorded successfully.'
          : 'Attendance corrected successfully.',
      )
    } catch (cause) {
      setActionError(
        cause instanceof Error
          ? cause.message
          : 'Unable to update attendance.',
      )
    } finally {
      refresh()

      actionLock.current = false
      setBusy(null)
    }
  }

  async function finalizeAttendance() {
    if (
      actionLock.current ||
      !canFinalize
    ) {
      return
    }

    const confirmed = window.confirm(
      'Finalize attendance for this event? ' +
      'Participants without recorded attendance ' +
      'will be marked absent. Attendance cannot ' +
      'be changed after finalization.',
    )

    if (!confirmed) {
      return
    }

    actionLock.current = true

    setBusy('FINALIZE')
    setActionError('')
    setSuccess('')

    try {
      const result =
        await finalizeEventAttendance(
          accessToken,
          eventId,
        )

      setSuccess(
        result.alreadyFinalized
          ? 'Attendance was already finalized.'
          : `Attendance finalized. ${result.presentCount} present, ${result.absentCount} absent.`,
      )
    } catch (cause) {
      setActionError(
        cause instanceof Error
          ? cause.message
          : 'Unable to finalize attendance.',
      )
    } finally {
      refresh()

      actionLock.current = false
      setBusy(null)
    }
  }

 return (
  <>
    <EventCheckInPanel
      key={eventId}
      accessToken={accessToken}
      eventId={eventId}
      showControls={canRecordAttendance && data?.deliveryMode === 'IN_PERSON' &&
        !finalized && !issued && !error}
      recordingOpen={recordingAllowed}
      disabled={busy !== null}
      onRecorded={refresh}
      onBusyChange={setCheckInBusy}
    />

  <Panel
    title="Attendance"
      className="mt-6"
      action={
        <Btn
          v="ghost"
          size="sm"
          disabled={loading || busy !== null}
          onClick={refresh}
        >
          <RefreshCw size={14} />
          Refresh
        </Btn>
      }
    >
      {loading && (
        <p
          role="status"
          className="text-sm text-ink-2"
        >
          Loading attendance…
        </p>
      )}

      {error && (
        <div
          role="alert"
          className="space-y-3"
        >
          <p className="text-sm text-rose">
            {error}
          </p>

          <Btn
            size="sm"
            onClick={refresh}
          >
            Try again
          </Btn>
        </div>
      )}

      {actionError && (
        <p
          role="alert"
          className="mb-4 rounded-xl bg-rose-soft p-3 text-sm text-[#8a1f47]"
        >
          {actionError}
        </p>
      )}

      {success && (
        <p
          role="status"
          className="mb-4 rounded-xl bg-mint/60 p-3 text-sm text-[#16342a]"
        >
          {success}
        </p>
      )}

      {data && !error && (
        <>
          <div className="mb-5 grid grid-cols-2 gap-3 sm:grid-cols-4">
            {[
              ['Confirmed participants', data.summary.totalConfirmed, 'bg-lilac/40'],
              ['Present', data.summary.presentCount, 'bg-mint/60'],
              ['Not recorded', data.summary.notRecordedCount, 'bg-butter/60'],
              ['Absent', data.summary.absentCount, 'bg-rose-soft/70'],
            ].map(([label, value, tone]) => (
              <div key={label} className={'rounded-2xl p-4 ' + tone}>
                <p className="text-xs text-ink-2">
                  {label}
                </p>

                <p className="mt-1 font-display text-4xl">
                  {value}
                </p>
              </div>
            ))}
          </div>

          {(finalized || issued) ? (
            <div className="mb-5 flex items-start gap-3 rounded-2xl bg-paper p-4">
              <Lock
                size={20}
                className="shrink-0"
              />

              <div>
                <p className="font-semibold">
                  Attendance locked
                </p>

                <p className="mt-1 text-sm text-ink-2">
                  {issued
                    ? 'Certificates have been issued. Attendance cannot be modified.'
                    : 'Attendance has been finalized and cannot be modified.'}
                </p>

                {data.attendanceFinalizedAt && (
                  <p className="mt-2 text-xs text-ink-2">
                    Finalized:{' '}
                    {formatStudentEventDate(
                      data.attendanceFinalizedAt,
                    )}
                  </p>
                )}
              </div>
            </div>
         ) : !canRecordAttendance ? (
  <p className="mb-5 rounded-xl bg-paper p-3 text-sm text-ink-2">
    You have read-only access to attendance information.
    Only authorized event administrators can record attendance.
  </p>
) : !data.recordingOpen ? (
            <p className="mb-5 rounded-xl bg-paper p-3 text-sm text-ink-2">
              Attendance recording is not currently available.
              It becomes available when the event starts.
            </p>
          ) : (
            <p className="mb-5 rounded-xl bg-mint/60 p-3 text-sm text-[#16342a]">
              Attendance recording is open.
              {' '}
              {data.deliveryMode === 'ONLINE'
                ? 'Record or correct participant attendance below.'
                : 'In-person attendance requires a valid QR code or invitation code.'}
            </p>
          )}

          {data.access === 'COLLABORATOR_ADMIN' && (
            <p className="mb-4 text-sm text-ink-2">
              You can collect attendance as a collaborating administrator.
              Only the primary event administrator can finalize attendance.
            </p>
          )}

          <div className="mb-4 flex flex-wrap items-center gap-3">
            <div className="relative min-w-48 flex-1">
              <Search size={16} aria-hidden="true" className="absolute left-3.5 top-1/2 -translate-y-1/2 text-ink-2" />
              <input
                className={inputCls + ' rounded-full! pl-10'}
                aria-label="Search attendance participants"
                placeholder="Name or university ID"
                maxLength={100}
                value={search}
                onChange={event => setSearch(event.target.value)}
              />
            </div>
            <FilterPills<AttendanceFilter> label="Attendance status" value={attendanceFilter}
              onChange={setAttendanceFilter}
              options={[['ALL', 'All statuses'], ['PRESENT', 'Present'], ['NOT_RECORDED', 'Not recorded'], ['ABSENT', 'Absent']]} />
            <FilterPills<ParticipationFilter> label="Participation type" value={participationFilter}
              onChange={setParticipationFilter}
              options={[['ALL', 'All participants'], ['ATTENDEE', 'Attendees'], ['ORGANIZER', 'Organizers']]} />
          </div>

          <div className="overflow-x-auto">
            <table className="w-full text-left text-sm">
              <thead className="border-b border-ink/10 text-xs uppercase tracking-wider text-ink-2">
                <tr>
                  <th className="px-2 py-2.5">
                    Student
                  </th>

                  <th className="px-2 py-2.5">
                    Participation
                  </th>

                  <th className="px-2 py-2.5">
                    Attendance
                  </th>

                  <th className="px-2 py-2.5">
                    Method
                  </th>

                  <th className="px-2 py-2.5">
                    Recorded
                  </th>

                {canRecordAttendance &&
  data.deliveryMode === 'ONLINE' && (
  <th className="px-2 py-2.5">
    Attended
  </th>
)}
                </tr>
              </thead>

              <tbody>
                {participants.map(participant => (
                  <tr
                    key={
                      `${participant.registrationId}:${participant.generation}`
                    }
                    className="border-b border-ink/10"
                  >
                    <td className="px-2 py-2.5">
                      <p className="font-semibold">
                        {participant.student?.fullName ??
                          'Unavailable'}
                      </p>

                      <p className="text-xs text-ink-2">
                        {participant.student?.universityId}
                      </p>
                    </td>

                    <td className="px-2 py-2.5">
                      {participant.participationType === 'ORGANIZER'
                        ? 'Organizer'
                        : 'Attendee'}
                    </td>

                    <td className="px-2 py-2.5">
                      <AttendanceBadge
                        status={participant.attendanceStatus}
                      />
                    </td>

                    <td className="px-2 py-2.5">
                      {participant.method
                        ?.replaceAll('_', ' ') ??
                        '—'}
                    </td>

                    <td className="whitespace-nowrap px-2 py-2.5">
                      {participant.markedAt
                        ? formatStudentEventDate(
                            participant.markedAt,
                          )
                        : '—'}
                    </td>

                  {canRecordAttendance &&
  data.deliveryMode === 'ONLINE' && (
  <td className="px-2 py-2.5">
    <input
      type="checkbox"
      className="size-5 accent-[var(--color-plum)] disabled:cursor-not-allowed disabled:opacity-60"
      checked={
        participant.attendanceStatus === 'PRESENT'
      }
      disabled={
        !manualAllowed ||
        busy !== null
      }
      onChange={event =>
        void updateAttendance(
          participant,
          event.target.checked,
        )
      }
      aria-label={`Mark ${
        participant.student?.fullName ??
        'participant'
      } attended`}
    />

    {busy === participant.registrationId && (
      <span
        role="status"
        className="ml-2 text-xs text-ink-2"
      >
        Saving…
      </span>
    )}
  </td>
)}
                  </tr>
                ))}

                {participants.length === 0 && (
                  <tr>
                    <td
                 colSpan={
                  canRecordAttendance &&
                  data.deliveryMode === 'ONLINE' ? 6 : 5
                }
                  className="rounded-2xl bg-paper p-6 text-center text-ink-2"
                    >
                      <Users
                        size={24}
                        className="mx-auto mb-2 opacity-50"
                      />

                      {data.items.length === 0
                        ? 'No confirmed participants.'
                        : 'No matching participants.'}
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>

          <div className="mt-4 text-sm text-ink-2">
            Showing {participants.length} of{' '}
            {data.items.length} participants
          </div>

          {data.access === 'PRIMARY_ADMIN' &&
            !finalized &&
            !issued && (
              <div className="mt-6 flex flex-wrap items-center justify-between gap-4 rounded-2xl bg-paper p-5">
                <div className="min-w-48 flex-1">
                  <h3 className="font-display text-2xl leading-none">
                    Finalize attendance
                  </h3>
                  <p className="mt-2 text-sm text-ink-2">
                    Finalization locks attendance and determines
                    eligibility for certificate issuance.
                    It is available after the event concludes.
                  </p>
                </div>
                <Btn
                  disabled={
                    !canFinalize ||
                    busy !== null
                  }
                  onClick={() =>
                    void finalizeAttendance()
                  }
                >
                  <CheckCircle2 size={16} />

                  {busy === 'FINALIZE'
                    ? 'Finalizing…'
                    : 'Finalize attendance'}
                </Btn>
              </div>
            )}
        </>
      )}
    </Panel>
    </>
  )
}