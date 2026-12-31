import { useEffect, useState } from 'react'
import { Award, ChevronDown, ChevronLeft, ChevronRight } from 'lucide-react'

import type { StudentEventActivityItem, StudentEventActivityQuery } from '../api/studentEventActivity.types.ts'
import { useStudentCalendarActivity } from '../hooks/useStudentCalendarActivity.ts'
import { eventLocalDate } from '../utils/eventDates'
import { eventCategoryLabel } from '../utils/eventPresentation'
import {
  groupActivityEvents,
  isActiveActivity,
  type ActivityCalendarEntry,
} from '../utils/studentActivityCalendar.ts'
import { cx } from '../utils/uiStyles'
import CertificateStamp from './calendar/CertificateStamp'
import { categoryDots, dayKindOrder, dayKinds } from './calendar/dayKinds'
import EventPopup from './calendar/EventPopup'
import MonthHeader from './calendar/MonthHeader'
import { monthThemes } from './calendar/monthThemes'
import { Btn } from './FigmaUI'

type CalendarCategory = NonNullable<StudentEventActivityQuery['category']>

const CATEGORIES: CalendarCategory[] = [
  'WORKSHOP',
  'SEMINAR',
  'CAMPAIGN',
  'CONFERENCE',
  'SOCIAL',
  'VOLUNTEERING',
  'COMPETITION',
  'TALK',
  'PERFORMANCE',
  'OTHER',
]

const WEEK = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun']

const dayTitle = (key: string) =>
  new Date(`${key}T00:00:00Z`).toLocaleDateString('en-GB', { day: 'numeric', month: 'long', timeZone: 'UTC' })

const topKind = (list: ActivityCalendarEntry[]) =>
  dayKindOrder.find(kind => list.some(entry => entry.kind === kind))

function CategoryFilter({ value, onChange }: {
  value: CalendarCategory | ''
  onChange: (value: CalendarCategory | '') => void
}) {
  return (
    <div
      role="group"
      aria-label="Show one kind of event"
      className="no-scrollbar mb-[18px] flex flex-wrap gap-1.5 max-md:-mx-5 max-md:mb-3.5 max-md:flex-nowrap max-md:overflow-x-auto max-md:px-5 max-md:pb-1.5 max-md:pt-0.5"
    >
      {(['', ...CATEGORIES] as const).map(category => {
        const selected = value === category
        return (
          <button
            key={category}
            type="button"
            aria-pressed={selected}
            onClick={() => onChange(category)}
            className={cx(
              'inline-flex min-h-11 shrink-0 items-center gap-[7px] rounded-full px-[11.5px] text-sm font-semibold transition focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-plum',
              selected ? 'bg-plum text-paper' : 'bg-card text-ink ring-1 ring-inset ring-ink/20 hover:bg-paper-2',
            )}
          >
            <span
              aria-hidden="true"
              className={cx('size-3 shrink-0 rounded', !category && 'bg-card ring-2 ring-inset ring-ink')}
              style={category ? { background: categoryDots[category] } : undefined}
            />
            {category ? eventCategoryLabel(category) : 'All events'}
          </button>
        )
      })}
    </div>
  )
}

function ColourGuide() {
  const [open, setOpen] = useState(false)
  return (
    <div className="border-t border-ink/10">
      <button
        type="button"
        aria-expanded={open}
        onClick={() => setOpen(current => !current)}
        className="flex min-h-[52px] w-full items-center gap-2.5 px-[22px] text-left text-[14.5px] font-semibold focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-plum"
      >
        <span aria-hidden="true" className="flex">
          {['bg-rose', 'bg-butter -ml-1.5', 'bg-mint -ml-1.5'].map(tone => (
            <span key={tone} className={cx('size-[18px] rounded-full border-2 border-card', tone)} />
          ))}
        </span>
        What the colours mean
        <ChevronDown size={17} aria-hidden="true" className={cx('transition-transform', open && 'rotate-180')} />
      </button>
      {open && (
        <ul aria-label="What the marks mean" className="anim-rise flex flex-wrap gap-x-[22px] gap-y-2.5 px-[22px] pb-5 pt-1 text-[13.5px]">
          {dayKindOrder.map(kind => {
            const { Icon, event, label } = dayKinds[kind]
            return (
              <li key={kind} className="flex items-center gap-2">
                <span className={cx('grid h-6 w-7 place-items-center rounded-[9px]', event)}><Icon size={14} aria-hidden="true" /></span>
                {label}
              </li>
            )
          })}
          <li className="flex items-center gap-2">
            <span aria-hidden="true" className="grid size-6 place-items-center rounded-full bg-ink text-xs font-bold text-white">
              {Number(eventLocalDate().slice(8))}
            </span>
            Today
          </li>
        </ul>
      )}
    </div>
  )
}

/** One event on one day. Longer events run on through the days beside it. */
function DayEvent({ entry, day, column, onOpen }: {
  entry: ActivityCalendarEntry
  day: string
  column: number
  onOpen: () => void
}) {
  const { Icon, event, label, struck } = dayKinds[entry.kind]
  const fromLeft = day > entry.start && column > 0
  const toRight = day < entry.end && column < 6
  const name = `${entry.title}, ${label}`
  return (
    <button
      type="button"
      title={name}
      aria-label={name}
      onClick={onOpen}
      className={cx(
        'flex min-h-[30px] items-center gap-1.5 px-[9px] text-left text-[12.5px] font-semibold transition-transform hover:-translate-y-0.5 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ink',
        event,
        fromLeft ? '-ml-3 rounded-l-none' : 'rounded-l-xl',
        toRight ? '-mr-3 rounded-r-none' : 'rounded-r-xl',
      )}
    >
      <Icon size={14} aria-hidden="true" className="shrink-0" />
      <span className={cx('min-w-0 truncate', struck && 'line-through')}>{entry.title}</span>
    </button>
  )
}

function CalendarDay({ day, column, list, today, open, tint, onOpen, onDay }: {
  day: string
  column: number
  list: ActivityCalendarEntry[]
  today: boolean
  open: boolean
  tint: string
  onOpen: (entry: ActivityCalendarEntry) => void
  onDay: () => void
}) {
  const kind = topKind(list)
  const marks = dayKindOrder.filter(option => list.some(entry => entry.kind === option)).slice(0, 2)
  const stamped = list.some(entry => entry.kind === 'earned' && entry.end === day)
  const awaited = !list.some(entry => entry.kind === 'earned') && list.some(entry => entry.kind === 'expected')

  return (
    <div
      className={cx(
        'relative min-h-[58px] min-w-0 rounded-[14px] p-[3px] md:min-h-[138px] md:rounded-[20px] md:p-2',
        kind && dayKinds[kind].day,
        open && 'outline-3 outline-ink',
      )}
      style={kind ? undefined : { background: tint }}
    >
      {stamped && (
        <div role="img" aria-label="Certificate earned" className="absolute -bottom-1.5 right-[5px] w-[84px] -rotate-14 opacity-90 max-md:inset-x-[3px] max-md:-bottom-[3px] max-md:mx-auto max-md:w-auto max-md:max-w-11 max-md:opacity-55">
          <CertificateStamp className="block h-auto w-full" />
        </div>
      )}
      {awaited && (
        <span aria-hidden="true" className="absolute bottom-[5px] right-2 hidden size-12 -rotate-10 place-items-center rounded-full border-3 border-dashed border-[#2f7d5b80] text-[#2f7d5b99] md:grid">
          <Award size={24} />
        </span>
      )}
      <span
        aria-current={today ? 'date' : undefined}
        className={cx(
          'relative inline-grid size-[22px] place-items-center rounded-full text-[12.5px] font-bold md:size-7 md:text-sm',
          today && 'bg-ink text-white',
        )}
      >
        {Number(day.slice(8))}
      </span>
      {list.length > 0 && (
        <>
          <div className="relative mt-[5px] hidden grid-cols-[minmax(0,1fr)] gap-1 md:grid">
            {list.slice(0, 2).map(entry => (
              <DayEvent key={entry.id} entry={entry} day={day} column={column} onOpen={() => onOpen(entry)} />
            ))}
            {list.length > 2 && (
              <button type="button" aria-expanded={open} onClick={onDay} className="justify-self-start px-1.5 py-0.5 text-[12.5px] font-bold underline">
                +{list.length - 2} more
              </button>
            )}
          </div>
          <button
            type="button"
            aria-label={`${list.length} event${list.length > 1 ? 's' : ''} on ${dayTitle(day)}`}
            onClick={() => list.length === 1 ? onOpen(list[0]) : onDay()}
            className="absolute inset-0 rounded-[14px] focus-visible:outline-2 focus-visible:outline-ink md:hidden"
          >
            <span className="absolute inset-x-0 bottom-[5px] flex justify-center gap-0.5">
              {marks.map(mark => {
                const { Icon, event } = dayKinds[mark]
                return <span key={mark} className={cx('grid size-[21px] place-items-center rounded-full', event)}><Icon size={12} aria-hidden="true" /></span>
              })}
            </span>
          </button>
        </>
      )}
    </div>
  )
}

export default function StudentEventCalendar({ accessToken }: { accessToken: string }) {
  const [month, setMonth] = useState(() => eventLocalDate().slice(0, 7))
  const [category, setCategory] = useState<CalendarCategory | ''>('')
  const [day, setDay] = useState<string | null>(null)
  const [opened, setOpened] = useState<StudentEventActivityItem | null>(null)

  // Days turn from coming up to past while the page stays open.
  const [, setTick] = useState(0)
  useEffect(() => {
    const timer = window.setInterval(() => setTick(tick => tick + 1), 30_000)
    return () => window.clearInterval(timer)
  }, [])

  // Calendar arithmetic runs in UTC, on days already set to the event time zone.
  const first = new Date(`${month}-01T00:00:00Z`)
  const year = first.getUTCFullYear()
  const monthIndex = first.getUTCMonth()
  const offset = (first.getUTCDay() + 6) % 7
  const days = new Date(Date.UTC(year, monthIndex + 1, 0)).getUTCDate()
  const cells = Array.from({ length: Math.ceil((offset + days) / 7) * 7 }, (_, i) => {
    const n = i - offset + 1
    return n < 1 || n > days ? null : `${month}-${String(n).padStart(2, '0')}`
  })

  const { data, loading, error, refresh } = useStudentCalendarActivity(accessToken, {
    from: `${month}-01`,
    to: `${month}-${days}`,
    category: category || undefined,
  })

  const byDay = groupActivityEvents((data?.items ?? []).filter(isActiveActivity), month)
  const count = new Set([...byDay.values()].flat().map(entry => entry.id)).size
  const dayList = (day && byDay.get(day)) || []
  const today = eventLocalDate()
  // The latest version of the open event, or the one that was opened.
  const shown = opened && (data?.items.find(item => item.event.id === opened.event.id) ?? opened)

  function showMonth(value: string) {
    setMonth(value)
    setDay(null)
  }
  const move = (delta: number) =>
    showMonth(new Date(Date.UTC(year, monthIndex + delta, 1)).toISOString().slice(0, 7))
  const open = ({ id }: ActivityCalendarEntry) =>
    setOpened(data?.items.find(item => item.event.id === id) ?? null)

  const summary = !data
    ? null
    : count === 0
      ? category ? `No ${eventCategoryLabel(category).toLowerCase()} events` : 'Nothing planned'
      : `${count} event${count > 1 ? 's' : ''}`

  const arrow = 'grid size-11 shrink-0 place-items-center rounded-full bg-white/20 ring-[1.5px] ring-inset ring-current transition hover:bg-white/35 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-current'

  return (
    <div className="min-w-0">
      <CategoryFilter value={category} onChange={value => { setCategory(value); setDay(null) }} />

      <article className="overflow-hidden rounded-[32px] border border-ink/10 bg-card shadow-[0_20px_50px_-30px_rgba(18,26,46,.35)]">
        <MonthHeader key={monthIndex} month={monthIndex}>
          <div className="-mt-5 flex items-center justify-center gap-2.5 px-3 pb-[18px]">
            <button type="button" aria-label="Previous month" className={arrow} onClick={() => move(-1)}>
              <ChevronLeft size={19} aria-hidden="true" />
            </button>
            <p aria-live="polite" className="min-w-[150px] text-center font-semibold max-[400px]:min-w-[104px]">
              <span className="sr-only">{monthThemes[monthIndex].name} </span>
              <span className="font-display text-[23px] font-normal leading-none">{year}</span>
              <span className="block min-h-[21px] text-sm font-medium">{summary}</span>
            </p>
            <button type="button" aria-label="Next month" className={arrow} onClick={() => move(1)}>
              <ChevronRight size={19} aria-hidden="true" />
            </button>
            <button
              type="button"
              className="ml-1.5 min-h-11 rounded-full border border-current px-5 text-sm font-semibold transition hover:bg-white/20 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-current max-[400px]:ml-0 max-[400px]:px-3.5"
              onClick={() => showMonth(eventLocalDate().slice(0, 7))}
            >
              Today
            </button>
          </div>
        </MonthHeader>

        {error && (
          <div role="alert" className="flex flex-wrap items-center justify-between gap-2.5 bg-rose-soft px-[22px] py-3 text-[#6e1630]">
            <span>{data ? 'Your calendar did not refresh.' : 'Your calendar did not load.'} {error}</span>
            <Btn className="min-h-11 bg-plum" onClick={refresh}>Try again</Btn>
          </div>
        )}
        {loading && <p role="status" className="px-[22px] pt-3 font-semibold">Loading your events…</p>}

        <div aria-hidden="true" className="grid grid-cols-7 gap-1 px-2 pb-1.5 pt-4 md:gap-2 md:px-[clamp(8px,1.4vw,18px)]">
          {WEEK.map(name => (
            <p key={name} className="text-center font-mono text-[10.5px] uppercase tracking-[.12em] text-ink-2">{name}</p>
          ))}
        </div>
        <div className="grid grid-cols-[repeat(7,minmax(0,1fr))] gap-1 px-2 pb-[18px] md:gap-2 md:px-[clamp(8px,1.4vw,18px)]">
          {cells.map((key, i) => key ? (
            <CalendarDay
              key={key}
              day={key}
              column={i % 7}
              list={byDay.get(key) ?? []}
              today={key === today}
              open={key === day && dayList.length > 0}
              tint={monthThemes[monthIndex].day}
              onOpen={open}
              onDay={() => setDay(current => current === key ? null : key)}
            />
          ) : <div key={i} />)}
        </div>

        {day && dayList.length > 0 && (
          <div className="anim-rise mx-2 mb-[18px] rounded-3xl bg-paper p-[18px] md:mx-[clamp(8px,1.4vw,18px)]">
            <p className="font-display text-[26px] leading-none">{dayTitle(day)}</p>
            <ul className="mt-3 grid gap-2">
              {dayList.map(entry => {
                const { Icon, event, label } = dayKinds[entry.kind]
                return (
                  <li key={entry.id}>
                    <button
                      type="button"
                      onClick={() => open(entry)}
                      className={cx('flex min-h-[60px] w-full items-center gap-3.5 rounded-[20px] px-[18px] py-2 text-left transition-transform hover:-translate-y-0.5 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ink', event)}
                    >
                      <Icon size={22} aria-hidden="true" className="shrink-0" />
                      <span className="min-w-0 flex-1 font-semibold [overflow-wrap:anywhere]">
                        {entry.title}
                        <span className="block text-[13px] font-medium">{entry.club}. {label}</span>
                      </span>
                    </button>
                  </li>
                )
              })}
            </ul>
          </div>
        )}

        <ColourGuide />
      </article>

      {shown && (
        <EventPopup
          key={`${shown.event.id}:${shown.registration.generation}`}
          accessToken={accessToken}
          item={shown}
          onClose={() => setOpened(null)}
          onChanged={refresh}
        />
      )}
    </div>
  )
}
