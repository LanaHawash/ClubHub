import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useId,
  useRef,
  useState,
  type ReactNode,
} from 'react'

import type { MiniName } from './Mini'
import { Modal } from './PaymentUI'
import {
  Named,
  WindowBody,
  WindowButton,
  WindowChoices,
  WindowHead,
  WindowPoints,
  type WindowKind,
  type WindowPoint,
} from './WindowParts'

type ConfirmationOptions = {
  title: string
  confirmLabel: string
  cancelLabel: string
  kind: WindowKind
  character: MiniName
  points?: WindowPoint[]
  /** A name inside the message or points to show in bold. */
  name?: string
}

type ConfirmationRequest = {
  message: string
  options: ConfirmationOptions
  resolve: (confirmed: boolean) => void
}

type ConfirmAction = (
  message: string,
  options: ConfirmationOptions,
) => Promise<boolean>

const ConfirmationContext =
  createContext<ConfirmAction | null>(null)

export function ConfirmationProvider({
  children,
}: {
  children: ReactNode
}) {
  const [request, setRequest] =
    useState<ConfirmationRequest | null>(null)

  const pending =
    useRef<ConfirmationRequest | null>(null)

  const previousFocus =
    useRef<HTMLElement | null>(null)

  const contentRef =
    useRef<HTMLDivElement>(null)

  const cancelRef =
    useRef<HTMLButtonElement>(null)

  const headingId = useId()
  const descriptionId = useId()

  const confirm = useCallback<ConfirmAction>(
    (message, options) => {
      if (pending.current) {
        return Promise.resolve(false)
      }

      previousFocus.current =
        document.activeElement instanceof HTMLElement
          ? document.activeElement
          : null

      return new Promise<boolean>(resolve => {
        const next = {
          message,
          options,
          resolve,
        }

        pending.current = next
        setRequest(next)
      })
    },
    [],
  )

  const finish = useCallback(
    (confirmed: boolean) => {
      const current = pending.current

      if (!current) return

      pending.current = null
      setRequest(null)

      current.resolve(confirmed)
    },
    [],
  )

  const cancel = useCallback(
    () => finish(false),
    [finish],
  )

  useEffect(() => {
    return () => {
      const current = pending.current

      pending.current = null
      current?.resolve(false)
    }
  }, [])

  useEffect(() => {
    if (!request) return

    const dialog =
      contentRef.current?.closest<HTMLElement>(
        '[role="dialog"]',
      )

    if (!dialog) return

    const focusBefore = previousFocus.current

    dialog.setAttribute(
      'aria-labelledby',
      headingId,
    )

    dialog.setAttribute(
      'aria-describedby',
      descriptionId,
    )

    cancelRef.current?.focus()

    function trapFocus(event: KeyboardEvent) {
      if (event.key !== 'Tab' || !dialog) return

      const elements = Array.from(
        dialog.querySelectorAll<HTMLElement>(
          'button:not([disabled]), [tabindex="0"]',
        ),
      ).filter(
        element =>
          element.getClientRects().length > 0,
      )

      if (!elements.length) return

      const first = elements[0]
      const last = elements[elements.length - 1]

      if (!dialog.contains(document.activeElement)) {
        event.preventDefault()
        first.focus()
      } else if (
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
      if (
        event.target instanceof Node &&
        !dialog?.contains(event.target)
      ) {
        cancelRef.current?.focus()
      }
    }

    dialog.addEventListener('keydown', trapFocus)
    document.addEventListener('focusin', containFocus)

    return () => {
      dialog.removeEventListener(
        'keydown',
        trapFocus,
      )

      document.removeEventListener(
        'focusin',
        containFocus,
      )

      if (
        focusBefore?.isConnected &&
        !focusBefore.matches(':disabled')
      ) {
        focusBefore.focus()
      }
    }
  }, [request, headingId, descriptionId])

  return (
    <ConfirmationContext.Provider value={confirm}>
      {children}

      {request && (
        <Modal open flush onClose={cancel}>
          <div ref={contentRef}>
            <WindowHead
              id={headingId}
              title={request.options.title}
              kind={request.options.kind}
              character={request.options.character}
              sub={
                <p id={descriptionId}>
                  <Named text={request.message} name={request.options.name} />
                </p>
              }
            />
            <WindowBody>
              <WindowPoints points={request.options.points} />
              <WindowChoices>
                <WindowButton ref={cancelRef} tone="ghost" onClick={cancel}>
                  {request.options.cancelLabel}
                </WindowButton>
                <WindowButton
                  tone={request.options.kind === 'care' ? 'rose' : 'navy'}
                  onClick={() => finish(true)}
                >
                  {request.options.confirmLabel}
                </WindowButton>
              </WindowChoices>
            </WindowBody>
          </div>
        </Modal>
      )}
    </ConfirmationContext.Provider>
  )
}

export function useConfirmation(): ConfirmAction {
  const confirm = useContext(ConfirmationContext)

  if (!confirm) {
    throw new Error(
      'useConfirmation requires ConfirmationProvider.',
    )
  }

  return confirm
}