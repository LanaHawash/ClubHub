import type {
  ActivityAttendanceState,
  StudentEventActivityItem,
} from '../api/studentEventActivity.types.ts'

import {
  formatActivityTimestamp,
} from '../utils/studentActivityPresentation.ts'

import { Chip, Eyebrow } from './FigmaUI'

const attendanceLabels: Record<
  ActivityAttendanceState,
  string
> = {
  NOT_APPLICABLE: 'Not applicable',
  INELIGIBLE: 'Not eligible',
  NOT_RECORDED: 'Not recorded',
  PRESENT: 'Present',
  ABSENT: 'Absent',
}

const attendanceTones: Record<
  ActivityAttendanceState,
  string
> = {
  NOT_APPLICABLE: 'bg-paper-2 text-ink-2',
  INELIGIBLE: 'bg-paper-2 text-ink-2',
  NOT_RECORDED: 'bg-butter text-ink',
  PRESENT: 'bg-mint text-ink',
  ABSENT: 'bg-rose/20 text-ink',
}

export default function StudentActivityAttendance({
  item,
}: {
  item: StudentEventActivityItem
}) {
  const { attendance } = item

  const description = (() => {
    switch (attendance.state) {
      case 'NOT_APPLICABLE':
        return 'Attendance tracking does not apply to this event.'

      case 'INELIGIBLE':
        return 'This registration is not eligible for attendance recognition.'

      case 'NOT_RECORDED':
        return 'Your attendance has not been recorded yet.'

      case 'PRESENT':
        return attendance.finalized
          ? 'Your attendance has been recorded and finalized.'
          : 'Your attendance has been recorded but is not yet finalized.'

      case 'ABSENT':
        return 'Your finalized attendance record indicates that you were absent.'
    }
  })()

  return (
    <section className="mt-4 min-w-0 rounded-3xl border border-ink/10 bg-paper p-4 [overflow-wrap:anywhere] sm:p-5">
      <Eyebrow>Attendance record</Eyebrow>

      <div className="mt-3 flex flex-wrap items-center gap-2">
        <Chip className={attendanceTones[attendance.state]}>
          {attendanceLabels[attendance.state]}
        </Chip>

        {attendance.finalized &&
          (
            attendance.state === 'PRESENT' ||
            attendance.state === 'ABSENT'
          ) && (
            <Chip className="bg-lilac text-plum">
              Finalized
            </Chip>
          )}
      </div>

      <p className="mt-3 text-sm text-ink-2">
        {description}
      </p>

      {attendance.participationType && (
        <div className="mt-4 text-sm">
          <p className="text-xs text-ink-2">
            Participation type
          </p>

          <p className="mt-1 font-medium">
            {attendance.participationType === 'ORGANIZER'
              ? 'Organizer'
              : 'Attendee'}
          </p>
        </div>
      )}

      {attendance.markedAt && (
        <div className="mt-3 text-sm">
          <p className="text-xs text-ink-2">
            Attendance recorded on
          </p>

          <p className="mt-1 font-medium">
            {formatActivityTimestamp(attendance.markedAt)}
          </p>
        </div>
      )}

      {(
        attendance.generation !== null ||
        attendance.eventRevision !== null
      ) && (
        <div className="mt-4 border-t border-ink/10 pt-3 text-xs text-ink-2">
          {attendance.generation !== null && (
            <p>
              Registration generation{' '}
              {attendance.generation}
            </p>
          )}

          {attendance.eventRevision !== null && (
            <p className="mt-1">
              Event revision{' '}
              {attendance.eventRevision}
            </p>
          )}
        </div>
      )}
    </section>
  )
}