import { cx } from '../utils/uiStyles'
import {
  useEffect,
  type ButtonHTMLAttributes,
  type ReactNode,
} from 'react'

import { X } from 'lucide-react'
import { createPortal } from 'react-dom'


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
  wide,
}: {
  open: boolean;
  onClose: () => void;
  children: ReactNode;
  wide?: boolean;
}) {
  useEffect(() => {
    if (!open) return;

    const previousOverflow = document.body.style.overflow;
    const h = (e: KeyboardEvent) =>
      e.key === "Escape" && onClose();

    window.addEventListener("keydown", h);
    document.body.style.overflow = "hidden";

    return () => {
      window.removeEventListener("keydown", h);
      document.body.style.overflow = previousOverflow;
    };
  }, [open, onClose]);

  if (!open) return null;

  return createPortal(
    <div
      className="fixed inset-0 z-50 flex items-end justify-center bg-ink/60 p-0 backdrop-blur-sm sm:items-center sm:p-6"
      onClick={onClose}
    >
      <div
        role="dialog"
        aria-modal="true"
        onClick={(e) => e.stopPropagation()}
        className={cx(
          "anim-pop relative max-h-[92vh] w-full overflow-y-auto rounded-t-3xl bg-card p-6 shadow-2xl sm:rounded-3xl sm:p-8",
          wide ? "max-w-2xl" : "max-w-md",
        )}
      >
        <button
          type="button"
          onClick={onClose}
          aria-label="Close"
          className="absolute right-4 top-4 grid size-9 place-items-center rounded-full bg-paper-2 hover:bg-ink hover:text-paper"
        >
          <X size={16} />
        </button>
        {children}
      </div>
    </div>,
    document.body,
  );
}
