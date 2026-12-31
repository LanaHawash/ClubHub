import { stackLabels } from '../utils/stackLabels'
import { useId, type ReactNode } from 'react'

import type { ManagementEvent } from '../api/events.types'
import { hasEventEnded } from '../utils/eventDates'
import { cx } from '../utils/uiStyles'
import { PersonPhoto, Pill } from './ClubAdminUI'
import { Chip } from './EventAdminUI'

/** Published until it ends, then finished. */
export function StaffEventChip({ event }: { event: ManagementEvent }) {
  if (event.status === 'CANCELLED') return <Chip className="bg-rose-soft text-[#6e1630]">Cancelled</Chip>
  return hasEventEnded(event)
    ? <Chip className="bg-lilac text-plum">Finished</Chip>
    : <Chip className="bg-mint text-[#16342a]">Published</Chip>
}

export function RoleChip({ organizer }: { organizer: boolean }) {
  return (
    <Chip className={organizer ? 'bg-lilac text-plum' : 'bg-paper-2 text-ink-2'}>
      {organizer ? 'Organizer' : 'Attendee'}
    </Chip>
  )
}

export function PersonCell({ name, universityId, photoUrl }: {
  name: string
  universityId?: string | null
  photoUrl: string | null
}) {
  return (
    <span className="flex items-center gap-3">
      <PersonPhoto name={name} photoUrl={photoUrl} seed={universityId ?? name} />
      <span className="min-w-0">
        <strong className="block break-words"><bdi>{name}</bdi></strong>
        {universityId && <span className="block text-[13px] text-ink-2">{universityId}</span>}
      </span>
    </span>
  )
}

export function LoadFailed({ message, onRetry }: { message: string; onRetry: () => void }) {
  return (
    <div role="alert" className="mt-4 flex flex-wrap items-center gap-3 rounded-[22px] bg-rose-soft px-5 py-3 text-[#6e1630]">
      <p className="min-w-0 flex-1">{message}</p>
      <Pill tone="ghost" onClick={onRetry}>Try again</Pill>
    </div>
  )
}

export function SectionCard({ id, title, action, children }: {
  id?: string
  title: string
  action?: ReactNode
  children: ReactNode
}) {
  const titleId = useId()
  return (
    <section
      id={id}
      tabIndex={-1}
      aria-labelledby={titleId}
      className="mt-4 scroll-mt-5 rounded-[26px] border border-ink/10 bg-card px-5 py-6 outline-none sm:px-7"
    >
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h2 id={titleId} className="font-display text-[34px] leading-none">{title}</h2>
        {action}
      </div>
      {children}
    </section>
  )
}

type Column = { label: string; width: string; right?: boolean }

/** A table that scrolls inside its own gold bar instead of using pages. */
export function ScrollTable({ label, columns, minWidth, empty, className, children }: {
  label: string
  columns: Column[]
  minWidth: number
  /** Shown when there are no rows. */
  empty?: string | false
  className?: string
  children: ReactNode
}) {
  return (
    <>
      <div
        role="region"
        aria-label={label}
        tabIndex={0}
        className={cx('gold-scroll mt-3.5 max-h-[455px] overflow-auto pr-2 max-sm:max-h-[560px]', className)}
      >
        <table
          className="stack-rows w-full text-left text-[15px]"
          style={{ minWidth, ...stackLabels(columns.map(column => column.label)) }}
        >
          <thead className="text-[13px] text-ink-2">
            <tr>
              {columns.map(column => (
                <th
                  key={column.label}
                  scope="col"
                  style={{ width: column.width }}
                  className={cx(
                    'sticky top-0 z-[1] border-b border-ink/15 bg-card px-2.5 py-3 font-semibold',
                    column.right && 'text-right',
                  )}
                >
                  {column.label}
                </th>
              ))}
            </tr>
          </thead>
          <tbody className="[&_td]:border-b [&_td]:border-ink/10 [&_td]:px-2.5 [&_td]:py-2">{children}</tbody>
        </table>
      </div>
      {empty && <p className="px-2.5 py-6 text-center text-ink-2">{empty}</p>}
    </>
  )
}
