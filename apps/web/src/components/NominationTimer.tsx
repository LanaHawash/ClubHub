import type { ReactNode } from 'react'

import { cx } from '../utils/uiStyles'
import Mini from './Mini'

type NominationTimerProps = {
  now: number
  nominatedAt: string
  deadlineAt: string
  /** The status chip, beside the hourglass. */
  children?: ReactNode
}

export default function NominationTimer({
  now,
  nominatedAt,
  deadlineAt,
  children,
}: NominationTimerProps) {
  const deadline = new Date(deadlineAt).getTime()
  const remaining = Math.max(0, Math.ceil((deadline - now) / 1000))
  const total = (deadline - new Date(nominatedAt).getTime()) / 1000
  const share = total > 0 ? Math.min(100, (remaining / total) * 100) : 0
  const urgent = remaining < 12 * 3600

  const units = [
    { label: 'Hours', value: Math.floor(remaining / 3600) },
    { label: 'Minutes', value: Math.floor((remaining % 3600) / 60) },
    { label: 'Seconds', value: remaining % 60 },
  ]

  return (
    <div>
      <div className="flex min-h-[116px] items-end justify-between gap-3">
        <div className="self-start">{children}</div>
        <Mini name={remaining > 0 ? 'hourglass' : 'hourglassDone'} className="w-[116px]" />
      </div>

      <div role="timer" aria-label="Time left to pay" className="flex gap-2">
        {units.map(unit => (
          <div key={unit.label} className="min-w-0 flex-1 rounded-2xl bg-paper/10 px-1 pb-2.5 pt-3 text-center">
            <p className={cx('font-display text-[58px] leading-none tabular-nums', urgent ? 'text-[#f6b9c7]' : 'text-butter')}>
              {String(unit.value).padStart(2, '0')}
            </p>
            <p className="mt-1 text-[13px]">{unit.label}</p>
          </div>
        ))}
      </div>

      <div aria-hidden="true" className="mt-3.5 h-2.5 overflow-hidden rounded-full bg-paper/15">
        <div
          className={cx('h-full rounded-full', urgent ? 'bg-[#f2a3b5]' : 'bg-butter')}
          style={{ width: `${share}%` }}
        />
      </div>
    </div>
  )
}
