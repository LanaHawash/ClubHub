import {
  useEffect,
  useId,
  useRef,
} from 'react'

import { Modal } from '../components/PaymentUI'

import type {
  ManagedAnnouncement,
} from '../api/announcements.types'

export type AnnouncementAction =
  | 'publish'
  | 'withdraw'
  | 'delete'
  | 'republication'

const ACTIONS = {
  publish: {
    title: 'Publish announcement?',
    description:
      'This announcement will become publicly visible. Published announcements cannot be edited.',
    confirm: 'Publish',
    pending: 'Publishing…',
    destructive: false,
  },

  withdraw: {
    title: 'Withdraw announcement?',
    description:
      'The announcement will be removed from the homepage. Its content and publication history will be retained.',
    confirm: 'Withdraw',
    pending: 'Withdrawing…',
    destructive: true,
  },

  delete: {
    title: 'Delete announcement draft?',
    description:
      'This unpublished draft will be permanently deleted.',
    confirm: 'Delete draft',
    pending: 'Deleting…',
    destructive: true,
  },

  republication: {
    title: 'Create replacement draft?',
    description:
      'A new editable draft will be created from this withdrawn announcement. The original history will remain unchanged. The replacement will not be published automatically.',
    confirm: 'Create replacement',
    pending: 'Creating…',
    destructive: false,
  },
} as const

type Props = {
  action: AnnouncementAction
  announcement: ManagedAnnouncement
  busy: boolean
  error: string | null
  fallbackFocus?: () => HTMLElement | null
  onClose: () => void
  onConfirm: () => void
}

export default function AnnouncementActionDialog({
  action,
  announcement,
  busy,
  error,
  fallbackFocus,
  onClose,
  onConfirm,
}: Props) {
  const headingId = useId()
  const descriptionId = useId()

  const contentRef = useRef<HTMLDivElement>(null)
  const cancelRef = useRef<HTMLButtonElement>(null)

  const fallbackRef = useRef(fallbackFocus)
  fallbackRef.current = fallbackFocus

  const config = ACTIONS[action]

  useEffect(() => {
    const previousFocus =
      document.activeElement instanceof HTMLElement
        ? document.activeElement
        : null

    const dialog =
      contentRef.current?.closest<HTMLElement>(
        '[role="dialog"]',
      )

    if (!dialog) return

    dialog.setAttribute(
      'aria-labelledby',
      headingId,
    )

    dialog.setAttribute(
      'aria-describedby',
      descriptionId,
    )

    dialog.tabIndex = -1

    cancelRef.current?.focus()

    function trapFocus(event: KeyboardEvent) {
      if (event.key !== 'Tab' || !dialog) return

      const elements = Array.from(
        dialog.querySelectorAll<HTMLElement>(
          'button:not([disabled]), a[href], input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex="0"]',
        ),
      ).filter(element =>
        element.getClientRects().length > 0,
      )

      if (elements.length === 0) {
        event.preventDefault()
        dialog.focus()
        return
      }

      const first = elements[0]
      const last = elements[elements.length - 1]

      if (
        !dialog.contains(document.activeElement) ||
        document.activeElement === dialog
      ) {
        event.preventDefault()

        if (event.shiftKey) {
          last.focus()
        } else {
          first.focus()
        }

        return
      }

      if (
        event.shiftKey &&
        document.activeElement === first
      ) {
        event.preventDefault()
        last.focus()
      } else if (
        !event.shiftKey &&
        document.activeElement === last
      ) {
        event.preventDefault()
        first.focus()
      }
    }

    function containFocus(event: FocusEvent) {
      if (event.target instanceof Node && !dialog!.contains(event.target)) {
        const cancel = cancelRef.current
        if (cancel && !cancel.disabled) cancel.focus()
        else dialog!.focus()
      }
    }

    document.addEventListener('focusin', containFocus)
    dialog.addEventListener(
      'keydown',
      trapFocus,
    )

    return () => {
      dialog.removeEventListener(
        'keydown',
        trapFocus,
      )

      document.removeEventListener('focusin', containFocus)
      if (previousFocus?.isConnected && !previousFocus.matches(':disabled')) {
        previousFocus.focus()
      }
      if (document.activeElement !== previousFocus || !previousFocus?.isConnected) {
        fallbackRef.current?.()?.focus()
      }
    }
  }, [headingId, descriptionId])

  useEffect(() => {
    const dialog =
      contentRef.current?.closest<HTMLElement>(
        '[role="dialog"]',
      )

    const closeButton =
      dialog?.querySelector<HTMLButtonElement>(
        'button[aria-label="Close"]',
      )

    if (closeButton) {
      closeButton.disabled = busy
    }

    if (busy) {
      dialog?.focus()
    }
  }, [busy])

  function close() {
    if (!busy) onClose()
  }

  return (
    <Modal
      open
      onClose={close}
    >
      <div
        ref={contentRef}
        aria-busy={busy}
        className="space-y-4"
      >
        <h2
          id={headingId}
          className="pr-10 font-display text-3xl leading-tight"
        >
          {config.title}
        </h2>

        <p
          id={descriptionId}
          className="text-sm leading-relaxed text-ink-2"
        >
          {config.description}
        </p>

        <div className="rounded-2xl bg-paper-2 p-4">
          <p className="break-words font-semibold">
            {announcement.title}
          </p>
        </div>

        {error && (
          <p
            role="alert"
            className="break-words rounded-xl bg-rose/10 p-3 text-sm"
          >
            {error}
          </p>
        )}

        <div className="flex flex-wrap justify-end gap-3">
          <button
            ref={cancelRef}
            type="button"
            disabled={busy}
            onClick={close}
            className="rounded-full border border-ink/15 px-4 py-2.5 text-sm font-semibold disabled:opacity-50"
          >
            Cancel
          </button>

          <button
            type="button"
            disabled={busy}
            onClick={onConfirm}
            className={`rounded-full px-5 py-2.5 text-sm font-semibold text-white disabled:opacity-50 ${
              config.destructive
                ? 'bg-rose'
                : 'bg-ink hover:bg-plum'
            }`}
          >
            {busy
              ? config.pending
              : config.confirm}
          </button>
        </div>
      </div>
    </Modal>
  )
}