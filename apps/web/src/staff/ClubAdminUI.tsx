import {
  useEffect,
  useId,
  useLayoutEffect,
  useRef,
  useState,
  type ReactNode,
} from 'react'
import { ChevronLeft, ChevronRight } from 'lucide-react'
import type { MiniName } from '../components/Mini'
import { WindowBody, WindowClose, WindowHead, type WindowKind } from '../components/WindowParts'
import { amountText } from '../utils/clubAdminFormat'
import { clubTone } from '../utils/clubPresentation'
import { EVENT_TIME_ZONE } from '../utils/eventDates'
import { cx } from '../utils/uiStyles'

export function AdminHead({ eyebrow, title, em, action }: {
  eyebrow: string
  title: string
  em: string
  action?: ReactNode
}) {
  return (
    <div className="flex flex-wrap items-end justify-between gap-5">
      <div className="min-w-0">
        <p className="font-mono text-[11px] uppercase tracking-[0.12em] text-rose">{eyebrow}</p>
        <h1 className="mt-2.5 break-words font-display text-5xl leading-none sm:text-6xl">
          {title} <em className="text-rose">{em}</em>
        </h1>
      </div>
      {action}
    </div>
  )
}

/** Full-height pill button used across the admin pages. */
export function Pill({ tone = 'navy', className, type = 'button', ...props }:
  React.ButtonHTMLAttributes<HTMLButtonElement> & {
    tone?: 'navy' | 'butter' | 'ghost'
  }) {
  return (
    <button
      type={type}
      {...props}
      className={cx(
        'inline-flex min-h-11 shrink-0 items-center justify-center gap-2 rounded-full px-5 text-sm font-semibold transition',
        'enabled:hover:-translate-y-0.5 disabled:cursor-not-allowed disabled:opacity-40 motion-reduce:transition-none',
        'focus-visible:outline-3 focus-visible:outline-offset-2 focus-visible:outline-rose',
        tone === 'navy' && 'bg-plum text-paper',
        tone === 'butter' && 'bg-butter text-ink',
        tone === 'ghost' && 'border border-ink/25 text-ink',
        className,
      )}
    />
  )
}

/** One choice in a row of tabs or filters. */
export function Choice({ active, count, children, onClick, countLabel }: {
  active: boolean
  children: ReactNode
  onClick: () => void
  count?: number | null
  countLabel?: string
}) {
  return (
    <Pill tone={active ? 'navy' : 'ghost'} aria-pressed={active} onClick={onClick}>
      {children}
      {Boolean(count) && (
        <span
          aria-label={countLabel ? `${count} ${countLabel}` : undefined}
          className="min-w-[22px] rounded-full bg-rose px-1.5 py-px text-center text-xs font-bold text-paper ring-[1.5px] ring-paper"
        >
          {(count ?? 0) > 99 ? '99+' : count}
        </span>
      )}
    </Pill>
  )
}

function initialsOf(name: string) {
  const words = name.trim().split(/\s+/).filter(Boolean)
  const letters = words.length > 1
    ? [words[0], words[words.length - 1]]
    : words
  return letters.map(word => Array.from(word)[0]).join('').toUpperCase() || '?'
}

/** A person's profile photo, or their initials when there is no photo. */
export function PersonPhoto({ name, photoUrl, seed, size = 44 }: {
  name: string
  photoUrl?: string | null
  seed?: string
  size?: number
}) {
  const [failedUrl, setFailedUrl] = useState<string | null>(null)
  const shape = { width: size, height: size, borderRadius: Math.round(size * 0.32) }
  if (photoUrl && photoUrl !== failedUrl) {
    return (
      <img
        src={photoUrl}
        alt=""
        style={shape}
        className="shrink-0 object-cover"
        onError={() => setFailedUrl(photoUrl)}
      />
    )
  }
  const [background, color] = clubTone(seed || name)
  return (
    <span
      aria-hidden="true"
      style={{ ...shape, background, color, fontSize: Math.round(size * 0.42) }}
      className="grid shrink-0 select-none place-items-center font-display italic leading-none"
    >
      {initialsOf(name)}
    </span>
  )
}

export function CountChip({ children }: { children: ReactNode }) {
  return (
    <span className="ml-2 inline-block rounded-full bg-plum px-3 py-1 align-middle font-sans text-[13px] font-semibold leading-snug text-paper">
      {children}
    </span>
  )
}

/**
 * Gold-outlined block for people waiting on the club. It shows three rows at
 * most; the rest scroll inside, so the block never pushes the page down.
 */
export function SoftBlock({ title, count, intro, rows, children, footer, className }: {
  title: string
  count: number
  intro?: ReactNode
  rows: number
  children: ReactNode
  footer?: ReactNode
  className?: string
}) {
  const titleId = useId()
  const list = useRef<HTMLUListElement>(null)
  const [maxHeight, setMaxHeight] = useState<number>()
  const scrolls = rows > 3

  useLayoutEffect(() => {
    const element = list.current
    if (!element || !scrolls) return
    // Rows can wrap on small screens, so measure the first three.
    const measure = () => {
      const height = Array.from(element.children)
        .slice(0, 3)
        .reduce((sum, row) => sum + (row as HTMLElement).offsetHeight, 0)
      if (height > 0) setMaxHeight(height)
    }
    measure()
    const observer = new ResizeObserver(measure)
    Array.from(element.children).slice(0, 3).forEach(row => observer.observe(row))
    return () => observer.disconnect()
  }, [scrolls, children])

  return (
    <section
      aria-labelledby={titleId}
      className={cx('rounded-[26px] border-2 border-[#e3b42f] bg-[#e6ecf8] px-5 pb-3 pt-6 sm:px-7', className)}
    >
      <h2 id={titleId} className="font-display text-[32px] leading-none">
        {title}
        {count > 0 && <CountChip>{count}</CountChip>}
      </h2>
      {intro && <div className="mt-2 text-[15px]">{intro}</div>}
      {rows > 0 && (
        <div
          role={scrolls ? 'group' : undefined}
          aria-labelledby={scrolls ? titleId : undefined}
          tabIndex={scrolls ? 0 : undefined}
          className={cx('mt-3.5', scrolls && 'gold-scroll overflow-y-auto overscroll-contain pr-[18px]')}
          style={scrolls ? { maxHeight } : undefined}
        >
          <ul ref={list}>{children}</ul>
        </div>
      )}
      {footer}
    </section>
  )
}

export function SoftRow({ children }: { children: ReactNode }) {
  return <li className="border-t border-[#e3b42f] py-3">{children}</li>
}

/** The question shown under a row before anything is saved. */
export function ConfirmRow({ question, okLabel, busy, onOk, onBack, children }: {
  question: string
  okLabel: string
  busy: boolean
  onOk: () => void
  onBack: () => void
  children?: ReactNode
}) {
  return (
    <div className="mt-3.5 flex flex-wrap items-center gap-3 rounded-[18px] bg-card px-4 py-3.5">
      <p className="flex-[1_1_260px] text-base font-semibold">{question}</p>
      {children}
      <Pill tone="ghost" disabled={busy} onClick={onBack}>Back</Pill>
      <Pill disabled={busy} onClick={onOk}>{busy ? 'Saving…' : okLabel}</Pill>
    </div>
  )
}

const JAR = 'M22 26h56c10 6 14 14 14 26v46c0 10-6 16-16 16H24c-10 0-16-6-16-16V52c0-12 4-20 14-26z'

export function BalanceJar({ left, moneyIn, size = 112, onLight = false }: {
  left: number
  moneyIn: number
  size?: number
  onLight?: boolean
}) {
  const id = useId()
  const line = onLight ? '#1b2a4a' : '#f6f1e9'
  const share = moneyIn > 0 ? Math.max(0, Math.min(1, left / moneyIn)) : 0
  return (
    <svg
      width={size}
      height={size * 1.2}
      viewBox="0 0 100 120"
      aria-hidden="true"
      className="shrink-0"
    >
      <defs><clipPath id={id}><path d={JAR} /></clipPath></defs>
      <g clipPath={`url(#${id})`}>
        <rect width="100" height="120" fill="#f6f1e91f" />
        <rect y={114 - Math.round(88 * share)} width="100" height="120" fill="#f5d968" />
        {[[30, 106], [54, 102], [76, 107]].map(([x, y]) => (
          <circle key={x} cx={x} cy={y} r="9" fill="none" stroke="#1b2a4a40" strokeWidth="2" />
        ))}
      </g>
      <path d={JAR} fill="none" stroke={line} strokeWidth="3" />
      <rect x="18" y="10" width="64" height="15" rx="5" fill="#8a1c3b" stroke={line} strokeWidth="3" />
    </svg>
  )
}

export function MoneyEquation({
  moneyIn, spent, left, inNote, spentNote, leftLabel, leftNote, ready = true,
  inLabel = 'Money in', spentLabel = 'Money spent',
}: {
  moneyIn: number
  spent: number
  left: number
  inNote: string
  spentNote: string
  leftLabel: string
  leftNote: string
  ready?: boolean
  inLabel?: string
  spentLabel?: string
}) {
  const show = (value: number) => (ready ? amountText(value) : '—')
  const box = 'flex min-w-0 flex-[1_1_200px] flex-col justify-between gap-5 rounded-[28px] p-6'
  const sign = 'hidden self-center font-display text-[52px] leading-none text-rose xl:block'
  return (
    <section aria-label="Money summary" className="mt-6 flex flex-wrap gap-3.5">
      <div className={cx(box, 'bg-mint text-[#16342a]')}>
        <p className="text-[17px] font-bold">{inLabel}</p>
        <div>
          <p className="break-words font-display text-6xl leading-none">{show(moneyIn)}</p>
          <p className="mt-2 text-sm">{inNote}</p>
        </div>
      </div>
      <span className={sign} aria-hidden="true">−</span>
      <div className={cx(box, 'bg-rose-soft text-[#5e1228]')}>
        <p className="text-[17px] font-bold">{spentLabel}</p>
        <div>
          <p className="break-words font-display text-6xl leading-none">{show(spent)}</p>
          <p className="mt-2 text-sm">{spentNote}</p>
        </div>
      </div>
      <span className={sign} aria-hidden="true">=</span>
      <div className="flex min-w-0 flex-[1.5_1_320px] items-center justify-between gap-4 rounded-[28px] bg-plum p-6 text-paper">
        <div className="flex min-w-0 flex-col justify-between gap-5 self-stretch">
          <p className="text-[17px] font-bold">{leftLabel}</p>
          <div>
            <p className="break-words font-display text-[clamp(3rem,7vw,5rem)] leading-none text-butter">{show(left)}</p>
            <p className="mt-2 text-sm">{leftNote}</p>
          </div>
        </div>
        <BalanceJar left={ready ? left : 0} moneyIn={ready ? moneyIn : 0} />
      </div>
    </section>
  )
}

const TILE_TONES = [
  ['#22335a', '#f5d968'],
  ['#8a1c3b', '#f6f1e9'],
  ['#a8e6cf', '#16342a'],
  ['#c9d4ea', '#1b2a4a'],
  ['#f5d968', '#1b2a4a'],
] as const

/** Calendar-style date square for an event. */
export function DateTile({ eventId, date, size = 66 }: {
  eventId: string
  date: string | null
  size?: number
}) {
  let hash = 0
  for (const char of eventId) hash = (Math.imul(hash, 31) + char.charCodeAt(0)) | 0
  const [background, color] = TILE_TONES[(hash >>> 0) % TILE_TONES.length]
  const value = date ? new Date(date) : null
  const part = (options: Intl.DateTimeFormatOptions) =>
    value && !Number.isNaN(value.getTime())
      ? new Intl.DateTimeFormat('en-GB', { timeZone: EVENT_TIME_ZONE, ...options }).format(value)
      : null
  const day = part({ day: 'numeric' })
  return (
    <span
      aria-hidden="true"
      style={{ width: size, height: size, background, color }}
      className="grid shrink-0 place-content-center rounded-[18px] text-center font-display leading-none"
    >
      <span style={{ fontSize: size * 0.45 }}>{day ?? '?'}</span>
      <span className="mt-0.5 italic" style={{ fontSize: size * 0.25 }}>
        {part({ month: 'short' }) ?? 'Date'}
      </span>
    </span>
  )
}

export function SeatBar({ taken, capacity, tone = 'bg-plum' }: {
  taken: number | null
  capacity: number | null
  tone?: string
}) {
  const share = capacity && taken !== null ? Math.min(100, (taken / capacity) * 100) : 0
  return (
    <span aria-hidden="true" className="block h-2.5 overflow-hidden rounded-full bg-paper-2">
      <span className={cx('block h-full rounded-full', tone)} style={{ width: `${share}%` }} />
    </span>
  )
}

export function Pager({ page, pages, onPage, label }: {
  page: number
  pages: number
  onPage: (page: number) => void
  label: string
}) {
  const arrow = 'w-11 !px-0'
  return (
    <div className="flex items-center gap-2.5">
      <Pill tone="ghost" className={arrow} aria-label={`Previous page of ${label}`}
        disabled={page <= 1} onClick={() => onPage(page - 1)}>
        <ChevronLeft size={17} />
      </Pill>
      <span className="text-sm">{page} of {pages}</span>
      <Pill tone="ghost" className={arrow} aria-label={`Next page of ${label}`}
        disabled={page >= pages} onClick={() => onPage(page + 1)}>
        <ChevronRight size={17} />
      </Pill>
    </div>
  )
}

/**
 * A window over the page. Its contents stay mounted while it is closed, so
 * closing it by accident never loses what was typed.
 */
export function AdminDialog({ open, title, onClose, children, wide = false, sub, kind, character, band }: {
  open: boolean
  title: string
  onClose: () => void
  children: ReactNode
  wide?: boolean
  sub?: ReactNode
  kind?: WindowKind
  character?: MiniName
  band?: string
}) {
  const dialog = useRef<HTMLDialogElement>(null)
  const titleId = useId()

  useEffect(() => {
    const element = dialog.current
    if (!element || !open) return
    const overflow = document.body.style.overflow
    element.showModal()
    document.body.style.overflow = 'hidden'
    return () => {
      element.close()
      document.body.style.overflow = overflow
    }
  }, [open])

  return (
    <dialog
      ref={dialog}
      aria-labelledby={titleId}
      onCancel={event => {
        // A file picker inside the window also sends "cancel".
        if (event.target !== event.currentTarget) return
        event.preventDefault()
        onClose()
      }}
      onClick={event => {
        if (event.target === event.currentTarget) onClose()
      }}
      className="fixed inset-0 m-0 h-dvh max-h-none w-full max-w-none items-end justify-items-center overflow-hidden bg-transparent text-ink sm:items-center sm:p-4 open:grid backdrop:bg-ink/55"
    >
      <div className={cx('window-in relative max-h-[92dvh] w-full overflow-y-auto rounded-t-[28px] bg-card shadow-2xl sm:max-h-[calc(100dvh-2rem)] sm:rounded-[28px]', wide ? 'max-w-[640px]' : character ? 'max-w-[480px]' : 'max-w-[560px]')}>
        <WindowClose onClose={onClose} className="pr-4" />
        <WindowHead id={titleId} title={title} sub={sub} kind={kind} character={character} band={band} />
        <WindowBody className={band ? 'pt-5' : undefined}>{children}</WindowBody>
      </div>
    </dialog>
  )
}

/** One slim line about something that is waiting, with its buttons. */
export function AdminNotice({ title, children, actions }: {
  title: ReactNode
  children?: ReactNode
  actions?: ReactNode
}) {
  return (
    <section
      role="status"
      className="mt-4 flex flex-wrap items-center gap-x-3.5 gap-y-2.5 rounded-[22px] border-2 border-[#e3b42f] bg-[#e6ecf8] py-3 pl-5 pr-3.5"
    >
      <div className="min-w-0 flex-[1_1_320px] break-words py-1 text-base">
        <strong>{title}</strong> {children}
      </div>
      {actions}
    </section>
  )
}

/** The result of something the person just did. */
export function AdminMessage({ failed = false, children, className }: {
  failed?: boolean
  children: ReactNode
  className?: string
}) {
  return (
    <p
      role={failed ? 'alert' : 'status'}
      className={cx(
        'rounded-[18px] px-5 py-3.5 font-semibold',
        failed ? 'bg-rose-soft text-[#6e1630]' : 'bg-mint text-[#16342a]',
        className,
      )}
    >
      {children}
    </p>
  )
}

export function Switch({ checked, onChange, disabled, children }: {
  checked: boolean
  onChange: (checked: boolean) => void
  disabled?: boolean
  children: ReactNode
}) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={checked}
      disabled={disabled}
      onClick={() => onChange(!checked)}
      className="flex min-h-11 w-full items-center gap-3 rounded-xl text-left text-base font-semibold focus-visible:outline-3 focus-visible:outline-offset-2 focus-visible:outline-rose disabled:cursor-not-allowed disabled:opacity-50"
    >
      <span
        aria-hidden="true"
        className={cx('flex h-6 w-[42px] shrink-0 rounded-full p-[3px] transition-colors', checked ? 'justify-end bg-plum' : 'bg-ink/35')}
      >
        <span className="size-[18px] rounded-full bg-card" />
      </span>
      {children}
    </button>
  )
}

export function OptionalMark() {
  return <span className="font-normal text-ink-2"> optional</span>
}

/** A labelled box in the admin windows. */
export function AdminField({ label, hint, error, optional, children }: {
  label: string
  hint?: string
  error?: string
  optional?: boolean
  children: ReactNode
}) {
  return (
    <label className="block min-w-0">
      <span className="mb-1.5 block font-semibold">{label}{optional && <OptionalMark />}</span>
      {children}
      {hint && !error && <span className="mt-1 block text-[13px] text-ink-2">{hint}</span>}
      {error && <span role="alert" className="mt-1 block text-sm font-semibold text-[#6e1630]">{error}</span>}
    </label>
  )
}

type MoneyDetails = {
  cashRevenue: string
  onlineRevenue: string
  completedRefunds: string
  refundDue: string
  pendingAmount: string
  expiredRefundAmount: string
  netContributionAfterLiabilities: string
}

/** The report behind "money in": how it was paid, given back and still owed. */
export function MoneyBreakdown({ totals, title }: {
  totals: MoneyDetails
  title: string
}) {
  const figures: [string, string][] = [
    ['Paid in cash', totals.cashRevenue],
    ['Paid online', totals.onlineRevenue],
    ['Given back', totals.completedRefunds],
    ['Still to give back', totals.refundDue],
    ...(Number(totals.refundDue) > 0
      ? [['Kept after those refunds', totals.netContributionAfterLiabilities] as [string, string]]
      : []),
    ['Not paid yet', totals.pendingAmount],
    ...(Number(totals.expiredRefundAmount) > 0
      ? [['Refunds not collected in time', totals.expiredRefundAmount] as [string, string]]
      : []),
  ]
  return (
    <section aria-label={title} className="mt-4 rounded-[26px] border border-ink/10 bg-card px-6 py-5 sm:px-7">
      <h2 className="font-display text-[28px] leading-none">{title}</h2>
      <dl className="mt-4 grid grid-cols-[repeat(auto-fit,minmax(140px,1fr))] gap-x-5 gap-y-4">
        {figures.map(([label, value]) => (
          <div key={label} className="min-w-0 border-l-2 border-[#e3b42f] pl-3">
            <dt className="text-sm text-ink-2">{label}</dt>
            <dd className="mt-0.5 break-words text-lg font-bold">{amountText(value)} ILS</dd>
          </div>
        ))}
      </dl>
    </section>
  )
}
