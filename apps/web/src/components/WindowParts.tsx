import type { ButtonHTMLAttributes, ReactNode, Ref } from 'react'
import { Banknote, CheckCheck, Lock, UserCheck, Users, X } from 'lucide-react'
import { cx } from '../utils/uiStyles'
import Mini, { type MiniName } from './Mini'

/** ask: a decision, care: something ends, good: something nice happens. */
export type WindowKind = 'ask' | 'care' | 'good'

const BANDS: Record<WindowKind, string> = {
  ask: 'bg-lilac',
  care: 'bg-rose-soft',
  good: 'bg-mint',
}

const POINT_ICONS = {
  cash: Banknote,
  lock: Lock,
  users: Users,
  approval: CheckCheck,
  admin: UserCheck,
}

export type WindowPoint = [icon: keyof typeof POINT_ICONS, text: string]

/** Stays in reach while a long window scrolls. */
export function WindowClose({ onClose, className }: { onClose: () => void; className?: string }) {
  return (
    <div className={cx('sticky top-4 z-20 flex h-0 justify-end', className)}>
      <button
        type="button"
        onClick={onClose}
        aria-label="Close"
        className="grid size-11 shrink-0 place-items-center rounded-full border border-ink/15 bg-card text-ink transition hover:bg-ink hover:text-paper focus-visible:outline-3 focus-visible:outline-offset-2 focus-visible:outline-rose disabled:opacity-40"
      >
        <X size={17} aria-hidden="true" />
      </button>
    </div>
  )
}

export function WindowHead({ id, title, sub, kind, character, band }: {
  id?: string
  title: ReactNode
  sub?: ReactNode
  kind?: WindowKind
  character?: MiniName
  /** A background class for a coloured heading without a character. */
  band?: string
}) {
  const heading = (
    <h2 id={id} className="break-words font-display text-[32px] leading-[1.04] sm:text-4xl">{title}</h2>
  )
  if (character) {
    return (
      <>
        <div className={cx('flex h-28 items-end px-6 sm:px-8', BANDS[kind ?? 'ask'])}>
          <Mini name={character} className="w-[122px]" />
        </div>
        <div className="px-6 pt-6 sm:px-8">
          {heading}
          {sub && <div className="mt-2.5 break-words text-base text-[#353e57]">{sub}</div>}
        </div>
      </>
    )
  }
  return (
    <div className={cx('py-6 pl-6 pr-[76px] sm:pl-8', band)}>
      {heading}
      {sub && <div className="mt-1.5 break-words text-[15px] text-[#353e57]">{sub}</div>}
    </div>
  )
}

export function WindowBody({ children, className }: { children: ReactNode; className?: string }) {
  return <div className={cx('px-6 pb-7 sm:px-8', className)}>{children}</div>
}

/** Two equal choices under a question. */
export function WindowChoices({ children }: { children: ReactNode }) {
  return <div className="mt-6 flex flex-wrap gap-2.5 *:flex-auto">{children}</div>
}

/** The buttons of a form. They stay in view while the form scrolls. */
export function WindowFoot({ children }: { children: ReactNode }) {
  return (
    <div className="sticky bottom-0 z-10 -mx-6 -mb-7 mt-6 flex flex-wrap items-center justify-end gap-2.5 border-t border-ink/10 bg-card px-6 py-4 max-sm:*:flex-auto sm:-mx-8 sm:px-8">
      {children}
    </div>
  )
}

export function WindowPoints({ points }: { points?: WindowPoint[] }) {
  if (!points?.length) return null
  return (
    <ul className="mt-3.5 grid gap-2">
      {points.map(([icon, text]) => {
        const Icon = POINT_ICONS[icon]
        return (
          <li key={text} className="flex gap-2.5 text-[15px]">
            <Icon size={16} className="mt-[3px] shrink-0 text-rose" aria-hidden="true" />
            <span className="min-w-0 break-words">{text}</span>
          </li>
        )
      })}
    </ul>
  )
}

export function WindowButton({ tone = 'navy', className, type = 'button', ref, ...props }:
  ButtonHTMLAttributes<HTMLButtonElement> & {
    tone?: 'navy' | 'rose' | 'ghost'
    ref?: Ref<HTMLButtonElement>
  }) {
  return (
    <button
      ref={ref}
      type={type}
      {...props}
      className={cx(
        'inline-flex min-h-[46px] items-center justify-center gap-2 rounded-full px-5 text-[15px] font-semibold transition',
        'enabled:hover:-translate-y-0.5 disabled:cursor-not-allowed disabled:opacity-40 motion-reduce:transition-none',
        'focus-visible:outline-3 focus-visible:outline-offset-2 focus-visible:outline-rose',
        tone === 'navy' && 'bg-plum text-paper',
        tone === 'rose' && 'bg-rose text-white',
        tone === 'ghost' && 'border border-ink/25 text-ink',
        className,
      )}
    />
  )
}

/** Text with one name in bold, so it is clear who or what this is about. */
export function Named({ text, name }: { text: string; name?: string }) {
  const at = name ? text.indexOf(name) : -1
  if (!name || at < 0) return <>{text}</>
  return (
    <>
      {text.slice(0, at)}
      <strong><bdi>{name}</bdi></strong>
      {text.slice(at + name.length)}
    </>
  )
}

/** A box the person ticks before the main button works. */
export function WindowTick({ checked, disabled, onChange, children }: {
  checked: boolean
  disabled?: boolean
  onChange: (checked: boolean) => void
  children: ReactNode
}) {
  return (
    <label className="mt-3 flex cursor-pointer items-start gap-3 rounded-2xl border border-ink/20 px-4 py-3.5 text-[15px] font-semibold">
      <input
        type="checkbox"
        checked={checked}
        disabled={disabled}
        onChange={event => onChange(event.target.checked)}
        className="mt-px size-5 shrink-0 accent-plum"
      />
      <span className="min-w-0">{children}</span>
    </label>
  )
}

export function WindowFacts({ facts }: { facts: [label: string, value: ReactNode][] }) {
  return (
    <dl className="grid gap-x-5 gap-y-3.5 sm:grid-cols-2">
      {facts.map(([label, value]) => (
        <div key={label} className="min-w-0">
          <dt className="text-[13px] text-ink-2">{label}</dt>
          <dd className="break-words text-[15px] font-semibold">{value}</dd>
        </div>
      ))}
    </dl>
  )
}

export function WindowError({ children }: { children: ReactNode }) {
  return (
    <p role="alert" className="mt-4 rounded-2xl bg-rose-soft px-4 py-3 text-[15px] font-semibold text-[#6e1630]">
      {children}
    </p>
  )
}
