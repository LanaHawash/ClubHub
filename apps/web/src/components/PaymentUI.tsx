import {
  
  type ButtonHTMLAttributes,
  type ReactNode,
} from 'react'

import { X } from 'lucide-react'
import { createPortal } from 'react-dom'
export const cx = (
  ...a: (string | false | undefined | null)[]
) => a.filter(Boolean).join(' ')

type BtnProps = ButtonHTMLAttributes<HTMLButtonElement> & {
  v?: 'ink' | 'rose' | 'ghost' | 'light' | 'butter'
  size?: 'sm' | 'md' | 'lg'
}

export function Btn({
  v = 'ink',
  size = 'md',
  className,
  ...p
}: BtnProps) {
  const vs = {
    ink: 'bg-ink text-paper hover:bg-plum-2',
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

export function Modal({
  open,
  onClose,
  children,
  wide = false,
}: {
  open: boolean
  onClose: () => void
  children: React.ReactNode
  wide?: boolean
}) {
  if (!open) return null

  return createPortal(
    <div
      className="fixed inset-0 z-[100] flex items-center justify-center overflow-y-auto bg-ink/60 p-4 backdrop-blur-sm sm:p-6"
      onClick={onClose}
    >
      <div
        role="dialog"
        aria-modal="true"
        className={`anim-pop relative max-h-[calc(100dvh-2rem)] w-full overflow-y-auto overscroll-contain rounded-3xl bg-card p-6 text-ink shadow-2xl sm:max-h-[calc(100dvh-3rem)] sm:p-8 ${
          wide ? 'max-w-2xl' : 'max-w-md'
        }`}
        onClick={event => event.stopPropagation()}
      >
        <button
          type="button"
          onClick={onClose}
          aria-label="Close dialog"
          className="absolute right-4 top-4 grid size-8 place-items-center rounded-full bg-paper-2 transition hover:bg-ink/10"
        >
          <X size={18} />
        </button>

        {children}
      </div>
    </div>,
    document.body,
  )
}

export const inputCls =
  'w-full rounded-xl border border-ink/20 bg-white px-4 py-3 text-[15px] outline-none transition placeholder:text-ink/40 focus:border-ink focus:ring-4 focus:ring-rose/25'