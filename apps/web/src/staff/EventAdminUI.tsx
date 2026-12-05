import type {
  ButtonHTMLAttributes,
  ReactNode,
} from 'react'

import type {
  EventStatus,
} from '../api/events.types'

export const cx = (
  ...a: (string | false | undefined | null)[]
) => a.filter(Boolean).join(' ')

export const inputCls =
  'w-full rounded-xl border border-ink/20 bg-white px-4 py-3 text-[15px] outline-none transition placeholder:text-ink/40 focus:border-ink focus:ring-4 focus:ring-rose/25'

type BtnProps =
  ButtonHTMLAttributes<HTMLButtonElement> & {
    v?: 'ink' | 'primary' | 'rose' | 'ghost' | 'light' | 'butter'
    size?: 'sm' | 'md' | 'lg'
  }

export function Btn({
  v = 'ink',
  size = 'md',
  className,
  type = 'button',
  ...p
}: BtnProps) {
  const vs = {
    ink: 'bg-ink text-paper hover:bg-plum-2',
    primary: 'bg-ink text-paper hover:bg-plum-2',
    rose: 'bg-rose text-ink hover:bg-[#f482ad]',
    butter: 'bg-butter text-ink hover:bg-[#f8e283]',
    ghost: 'border border-ink/25 text-ink hover:bg-ink hover:text-paper',
    light: 'border border-white/30 text-white hover:bg-white hover:text-ink',
  }[v]

  const ss = {
    sm: 'px-3.5 py-1.5 text-sm',
    md: 'px-5 py-2.5 text-sm',
    lg: 'px-7 py-3.5 text-base',
  }[size]

  return (
    <button
      type={type}
      {...p}
      className={cx(
        'inline-flex items-center justify-center gap-2 rounded-full font-semibold transition-colors duration-200 disabled:cursor-not-allowed disabled:opacity-40 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-rose',
        vs,
        ss,
        className,
      )}
    />
  )
}

export function Chip({
  children,
  className,
}: {
  children: ReactNode
  className?: string
}) {
  return (
    <span
      className={cx(
        'inline-flex items-center gap-1 rounded-full px-2.5 py-1 text-xs font-semibold',
        className,
      )}
    >
      {children}
    </span>
  )
}

export function Eyebrow({
  children,
  className,
}: {
  children: ReactNode
  className?: string
}) {
  return (
    <p
      className={cx(
        'font-mono text-[11px] uppercase tracking-[0.18em] opacity-70',
        className,
      )}
    >
      {children}
    </p>
  )
}

export const EVENT_STATUS: Record<
  EventStatus,
  {
    label: string
    cls: string
  }
> = {
  DRAFT: {
    label: 'Draft',
    cls: 'bg-ink/10 text-ink-2',
  },

  AWAITING_COLLABORATORS: {
    label: 'Awaiting collaborators',
    cls: 'bg-butter text-ink',
  },

  PENDING_APPROVAL: {
    label: 'Awaiting approval',
    cls: 'bg-butter text-ink',
  },

  REJECTED: {
    label: 'Needs changes',
    cls: 'bg-rose-soft text-[#8a1f47]',
  },

  PUBLISHED: {
    label: 'Published',
    cls: 'bg-mint text-[#16342a]',
  },

  CANCELLED: {
    label: 'Cancelled',
    cls: 'bg-ink/10 text-ink-2',
  },
}

export function StatusChip({
  status,
}: {
  status: EventStatus
}) {
  const s = EVENT_STATUS[status]

  return (
    <Chip className={s.cls}>
      {s.label}
    </Chip>
  )
}

export function PageHead({
  eyebrow,
  title,
  sub,
  action,
}: {
  eyebrow: string
  title: ReactNode
  sub?: string
  action?: ReactNode
}) {
  return (
    <div className="mb-8 flex items-end justify-between gap-4">
  <div className="min-w-0 flex-1">
        <Eyebrow className="mb-2 text-rose opacity-100">
          {eyebrow}
        </Eyebrow>

        <h1 className="font-display text-5xl leading-none sm:text-6xl">
          {title}
        </h1>

        {sub && (
          <p className="mt-3 max-w-xl text-ink-2">
            {sub}
          </p>
        )}
      </div>

      {action && (
  <div className="shrink-0">
    {action}
  </div>
)}
    </div>
  )
}

export function Panel({
  title,
  action,
  children,
  className,
}: {
  title?: string
  action?: ReactNode
  children: ReactNode
  className?: string
}) {
  return (
    <section
      className={cx(
        'rounded-3xl border border-ink/10 bg-card p-5 sm:p-6',
        className,
      )}
    >
      {(title || action) && (
        <div className="mb-4 flex items-center justify-between gap-3">
          <h2 className="font-display text-2xl leading-none">
            {title}
          </h2>

          {action}
        </div>
      )}

      {children}
    </section>
  )
}

export function Stat({
  label,
  value,
  hint,
  tone = 'bg-card',
}: {
  label: string
  value: ReactNode
  hint?: string
  tone?: string
}) {
  return (
    <div
      className={cx(
        'rounded-3xl border border-ink/10 p-5',
        tone,
      )}
    >
      <p className="text-xs font-semibold uppercase tracking-wider text-ink-2">
        {label}
      </p>

      <p className="mt-2 font-display text-5xl leading-none">
        {value}
      </p>

      {hint && (
        <p className="mt-2 text-sm text-ink-2">
          {hint}
        </p>
      )}
    </div>
  )
}

export function Bar({
  value,
  max,
  className,
}: {
  value: number | null
  max: number | null
  className?: string
}) {
  const pct =
    value !== null &&
    max !== null &&
    max > 0
      ? Math.min(
          100,
          Math.max(
            0,
            Math.round((value / max) * 100),
          ),
        )
      : 0

  return (
    <div
      className="h-2.5 overflow-hidden rounded-full bg-ink/10"
      role={max !== null && max > 0 ? 'progressbar' : undefined}
      aria-label="Registration capacity"
      aria-valuemin={max !== null && max > 0 ? 0 : undefined}
      aria-valuemax={max ?? undefined}
      aria-valuenow={
        value !== null && max !== null
          ? Math.max(0, Math.min(value, max))
          : undefined
      }
      aria-valuetext={
        value === null
          ? 'Registration statistics unavailable'
          : max === null
            ? `${value} registered`
            : `${value} of ${max} seats filled`
      }
    >
      <div
        className={cx(
          'h-full rounded-full transition-all duration-500',
          pct >= 100 ? 'bg-rose' : 'bg-plum',
          className,
        )}
        style={{ width: pct + '%' }}
      />
    </div>
  )
}

export function Field({
  label,
  hint,
  err,
  children,
}: {
  label: string
  hint?: string
  err?: string
  children: ReactNode
}) {
  return (
    <label className="block">
      <span className="mb-1.5 block text-sm font-semibold">
        {label}
      </span>

      {children}

      {hint && !err && (
        <span className="mt-1.5 block text-xs text-ink-2">
          {hint}
        </span>
      )}

      {err && (
        <span
          role="alert"
          className="mt-1.5 block text-sm font-medium text-[#8a1f47]"
        >
          {err}
        </span>
      )}
    </label>
  )
}

export function Empty({
  title,
  body,
  action,
}: {
  title: string
  body: string
  action?: ReactNode
}) {
  return (
    <div className="rounded-3xl border-2 border-dashed border-ink/20 p-10 text-center">
      <p className="font-display text-3xl">
        {title}
      </p>

      <p className="mx-auto mt-2 max-w-sm text-ink-2">
        {body}
      </p>

      {action && (
        <div className="mt-5">
          {action}
        </div>
      )}
    </div>
  )
}