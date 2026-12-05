import { Bar } from './EventAdminUI'

type Props = {
  capacity: number | null
  confirmedCount: number | null
  registrationOpen: boolean
  isFree: boolean
}

export default function EventRegistrationProgress({
  capacity,
  confirmedCount,
  registrationOpen,
  isFree,
}: Props) {
  return (
    <div className="mt-3 flex items-center gap-3">
      {registrationOpen && capacity !== null && (
        <div className="w-40">
          <Bar
            value={confirmedCount}
            max={capacity}
          />
        </div>
      )}

      <span className="text-sm text-ink-2">
        {!registrationOpen
          ? 'No registration required'
          : capacity === null
            ? `${confirmedCount ?? '—'} registered`
            : `${confirmedCount ?? '—'}/${capacity}`}

        {' · '}

        <strong className="text-ink">
          {isFree ? 'Free' : 'Paid event'}
        </strong>
      </span>
    </div>
  )
}