import { useLayoutEffect, useRef, type ReactNode } from 'react'
import { createPortal } from 'react-dom'
import { X } from 'lucide-react'

/** Native dialog stacking keeps Escape scoped to the topmost certificate or payment dialog. */
export default function ActivityDialog({ label, onClose, children }: {
  label: string
  onClose: () => void
  children: ReactNode
}) {
  const ref = useRef<HTMLDialogElement>(null)
  useLayoutEffect(() => {
    const dialog = ref.current!
    const opener = document.activeElement
    const overflow = document.body.style.overflow
    dialog.showModal()
    document.body.style.overflow = 'hidden'
    return () => {
      dialog.close()
      document.body.style.overflow = overflow
      if (opener instanceof HTMLElement && opener.isConnected) opener.focus({ preventScroll: true })
    }
  }, [])

  return createPortal(
    <dialog
      ref={ref}
      aria-label={label}
      onCancel={event => {
        // React propagates cancel events from nested portals through this tree.
        if (event.target !== event.currentTarget) return
        event.preventDefault()
        onClose()
      }}
      onClick={event => { if (event.target === event.currentTarget) onClose() }}
      className="fixed inset-0 m-0 h-dvh max-h-none w-full max-w-none items-center justify-center overflow-hidden bg-transparent px-3 py-[clamp(10px,3vh,32px)] text-ink backdrop:bg-ink/70 open:flex"
    >
      <div className="anim-pop relative flex max-h-full w-full max-w-[600px] overflow-hidden rounded-[30px] bg-card shadow-2xl">
        <button
          type="button"
          aria-label="Close event details"
          onClick={onClose}
          className="absolute right-3.5 top-3.5 z-10 grid size-11 place-items-center rounded-full bg-card shadow-lg transition-colors hover:bg-ink hover:text-paper focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-plum"
        >
          <X size={18} aria-hidden="true" />
        </button>
        <div className="payment-history-scroll min-w-0 flex-1 overflow-y-auto overscroll-contain [overflow-wrap:anywhere]">
          {children}
        </div>
      </div>
    </dialog>,
    document.body,
  )
}
