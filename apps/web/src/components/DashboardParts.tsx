import type { ReactNode } from 'react'
import { ChevronLeft, ChevronRight } from 'lucide-react'

import { cx } from '../utils/uiStyles'
import { clubTone, getClubInitials } from '../utils/clubPresentation'
import { formatMonth } from '../utils/studentPaymentMonths'
import Mini from './Mini'
import type { MiniName } from './Mini'

/** A section title on a line, with a character standing or walking on it. */
export function SectionHeading({
  title, mini, walks = false, large = false, says, children,
}: {
  title: string
  mini: MiniName
  walks?: boolean
  large?: boolean
  says?: ReactNode
  children?: ReactNode
}) {
  return (
    <div className="mb-6 flex flex-wrap items-end gap-x-[18px] border-b-2 border-ink">
      <h2 className={cx('pb-3.5 font-display leading-none', large ? 'text-5xl' : 'text-[40px]')}>{title}</h2>
      <div aria-hidden="true" className={cx('relative h-24 min-w-[104px] flex-1 max-sm:order-last max-sm:!basis-full', says ? 'basis-[230px]' : 'basis-[110px]')}>
        <div className={cx('absolute bottom-0 left-0', walks && 'mini-walk')}>
          <Mini name={mini} className="w-[104px]" />
        </div>
        {says && (
          <p className="absolute left-[112px] top-2 whitespace-nowrap rounded-2xl rounded-bl-[3px] border-[1.5px] border-ink bg-card px-3 pb-2 pt-1.5 font-display text-lg italic leading-[1.1]">
            {says}
          </p>
        )}
      </div>
      {children && <div className="flex items-center gap-1.5 pb-3 pt-2.5 max-sm:pb-0 max-sm:pt-0">{children}</div>}
    </div>
  )
}

export function MonthPicker({
  month, first, last, label, onChange,
}: {
  month: number
  first: number
  last: number
  label: string
  onChange: (month: number) => void
}) {
  const arrow = 'grid size-11 shrink-0 place-items-center rounded-full transition hover:bg-lilac/50 disabled:cursor-not-allowed disabled:opacity-30'
  return (
    <div role="group" aria-label={label} className="flex items-center rounded-full border border-ink/15 bg-card p-[3px]">
      <button type="button" className={arrow} aria-label="Previous month" title="Previous month" disabled={month <= first} onClick={() => onChange(month - 1)}>
        <ChevronLeft size={17} aria-hidden="true" />
      </button>
      <span aria-live="polite" className="min-w-[134px] text-center font-display text-[21px] leading-none">
        {formatMonth(month)}
      </span>
      <button type="button" className={arrow} aria-label="Next month" title="Next month" disabled={month >= last} onClick={() => onChange(month + 1)}>
        <ChevronRight size={17} aria-hidden="true" />
      </button>
    </div>
  )
}

/** A character beside a few words, for a list with nothing in it. */
export function NothingHere({
  mini, title, text, small = false, children,
}: {
  mini: MiniName
  title: string
  text?: ReactNode
  small?: boolean
  children?: ReactNode
}) {
  return (
    <div className="anim-rise flex items-center gap-[18px] px-1.5 py-0.5">
      <Mini name={mini} className={small ? 'w-24' : 'w-28'} />
      <div className="min-w-0">
        <p className="font-display text-[26px] leading-none">{title}</p>
        {text && <p className="mt-1.5 text-sm text-ink-2">{text}</p>}
        {children && <div className="mt-3">{children}</div>}
      </div>
    </div>
  )
}

/** The club's initials in the club's own colours. */
export function ClubTile({ id, name, className }: { id: string; name: string; className?: string }) {
  const [background, color] = clubTone(id)
  const initials = getClubInitials(name)
  return (
    <span
      aria-hidden="true"
      style={{ background, color }}
      className={cx('grid shrink-0 place-items-center overflow-hidden font-display italic leading-none', className)}
    >
      {initials.length > 4 ? initials.slice(0, 4) : initials}
    </span>
  )
}
