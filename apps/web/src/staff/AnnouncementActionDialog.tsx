import {
  useEffect,
  useId,
  useRef,
} from 'react'

import type { MiniName } from '../components/Mini'
import { Modal } from '../components/PaymentUI'
import {
  WindowBody,
  WindowButton,
  WindowChoices,
  WindowError,
  WindowHead,
  WindowPoints,
  type WindowKind,
  type WindowPoint,
} from '../components/WindowParts'

import type {
  ManagedAnnouncement,
} from '../api/announcements.types'

export type AnnouncementAction =
  | 'publish'
  | 'withdraw'
  | 'delete'
  | 'republication'

const ACTIONS: Record<AnnouncementAction, {
  title: string
  description: string
  confirm: string
  cancel: string
  pending: string
  kind: WindowKind
  character: MiniName
  points: WindowPoint[]
}> = {
  publish: {
    title: 'Publish this announcement?',
    description: 'Everyone sees it on the homepage.',
    confirm: 'Publish',
    cancel: 'Not yet',
    pending: 'Publishing…',
    kind: 'good',
    character: 'post',
    points: [['lock', 'You cannot edit it after this.']],
  },
  withdraw: {
    title: 'Take this announcement down?',
    description: 'It leaves the homepage. You keep a copy here.',
    confirm: 'Take it down',
    cancel: 'Leave it up',
    pending: 'Taking it down…',
    kind: 'care',
    character: 'post',
    points: [],
  },
  delete: {
    title: 'Delete this draft?',
    description: 'It was never published, so nobody has seen it.',
    confirm: 'Delete draft',
    cancel: 'Keep draft',
    pending: 'Deleting…',
    kind: 'care',
    character: 'dust',
    points: [],
  },
  republication: {
    title: 'Write a new version?',
    description: 'You get a copy to edit. Nothing is published until you say so.',
    confirm: 'Make a copy',
    cancel: 'Not now',
    pending: 'Making a copy…',
    kind: 'ask',
    character: 'writer',
    points: [],
  },
}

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
      flush
      onClose={close}
    >
      <div
        ref={contentRef}
        aria-busy={busy}
      >
        <WindowHead
          id={headingId}
          kind={config.kind}
          character={config.character}
          title={config.title}
          sub={<p id={descriptionId}>{config.description}</p>}
        />

        <WindowBody>
          <p className="mt-4 break-words rounded-2xl bg-paper px-4 py-3 font-semibold">
            {announcement.title}
          </p>

          <WindowPoints points={config.points} />

          {error && <WindowError>{error}</WindowError>}

          <WindowChoices>
            <WindowButton ref={cancelRef} tone="ghost" disabled={busy} onClick={close}>
              {config.cancel}
            </WindowButton>

            <WindowButton
              tone={config.kind === 'care' ? 'rose' : 'navy'}
              disabled={busy}
              onClick={onConfirm}
            >
              {busy
                ? config.pending
                : config.confirm}
            </WindowButton>
          </WindowChoices>
        </WindowBody>
      </div>
    </Modal>
  )
}
