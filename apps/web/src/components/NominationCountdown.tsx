import { useEffect, useState } from 'react'

type NominationCountdownProps = {
  deadlineAt: string
}


export default function NominationCountdown({
  deadlineAt,
}: NominationCountdownProps) {
  const [now, setNow] = useState(Date.now)

  useEffect(() => {
    const interval = window.setInterval(() => {
      setNow(Date.now())
    }, 1000)

    return () => {
      window.clearInterval(interval)
    }
  }, [])

  const remaining = Math.max(
    0,
    Math.ceil(
      (new Date(deadlineAt).getTime() - now) / 1000,
    ),
  )

  const hours = Math.floor(remaining / 3600)

  const minutes = Math.floor(
    (remaining % 3600) / 60,
  )

  const seconds = remaining % 60

  const expired = remaining === 0

  const units = [
    {
      label: 'Hours',
      value: hours,
    },
    {
      label: 'Minutes',
      value: minutes,
    },
    {
      label: 'Seconds',
      value: seconds,
    },
  ]

  return (
    <div>
      <p className="mb-3 text-xs font-semibold uppercase tracking-wider opacity-70">
        Time remaining
      </p>

      <div className="grid grid-cols-3 gap-2">
        {units.map(unit => (
          <div
            key={unit.label}
            className="rounded-2xl bg-white/10 p-3 text-center"
          >
            <p className="font-display text-3xl tabular-nums">
              {String(unit.value).padStart(2, '0')}
            </p>

            <p className="mt-1 font-mono text-[10px] uppercase opacity-70">
              {unit.label}
            </p>
          </div>
        ))}
      </div>

      {expired && (
        <p className="mt-3 text-sm text-rose-soft">
          The payment deadline has passed.
          Please refresh your nomination status.
        </p>
      )}
    </div>
  )
}