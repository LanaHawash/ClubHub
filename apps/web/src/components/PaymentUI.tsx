import { useEffect, type ReactNode } from 'react'
import { createPortal } from 'react-dom'
import { cx } from '../utils/uiStyles'
import { WindowClose } from './WindowParts'

export { Btn, Eyebrow } from './FigmaUI'



export function Modal({
  open,
  onClose,
  children,
  wide,
  flush,
  size,
  labelledBy,
  keepOpen,
}: {
  open: boolean;
  onClose: () => void;
  children: ReactNode;
  wide?: boolean;
  /** The content brings its own heading and spacing. */
  flush?: boolean;
  /** Room for a long form. */
  size?: "xl";
  labelledBy?: string;
  /** A click beside the window does not close it, so answers are not lost. */
  keepOpen?: boolean;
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
      onClick={keepOpen ? undefined : onClose}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby={labelledBy}
        onClick={(e) => e.stopPropagation()}
        className={cx(
          "window-in relative max-h-[92dvh] w-full overflow-y-auto rounded-t-[28px] bg-card shadow-2xl sm:rounded-[28px]",
          !flush && "p-6 sm:p-8",
          size === "xl" ? "max-w-[860px]" : wide ? "max-w-2xl" : flush ? "max-w-[480px]" : "max-w-md",
        )}
      >
        <WindowClose
          onClose={onClose}
          className={size === "xl" ? "!relative pr-4" : flush ? "pr-4" : "-mr-2 -mt-2 mb-2 sm:-mr-4 sm:-mt-4 sm:mb-4"}
        />
        {children}
      </div>
    </div>,
    document.body,
  );
}
