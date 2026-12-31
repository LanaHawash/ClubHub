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

import { Modal } from './PaymentUI'

type ConfirmationOptions = {
  title?: string
  confirmLabel?: string
  destructive?: boolean
}

type ConfirmationRequest = {
  message: string
  options: ConfirmationOptions
  resolve: (confirmed: boolean) => void
}

type ConfirmAction = (
  message: string,
  options?: ConfirmationOptions,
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
    (message, options = {}) => {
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
        <Modal open onClose={cancel}>
          <div
            ref={contentRef}
            className="space-y-4"
          >
            <h2
              id={headingId}
              className="pr-10 font-display text-3xl leading-tight"
            >
              {request.options.title ??
                'Confirm action'}
            </h2>

            <p
              id={descriptionId}
              className="whitespace-pre-line break-words text-sm leading-relaxed text-ink-2"
            >
              {request.message}
            </p>

            <div className="flex flex-wrap justify-end gap-3">
              <button
                ref={cancelRef}
                type="button"
                onClick={cancel}
                className="rounded-full border border-ink/15 px-4 py-2.5 text-sm font-semibold"
              >
                Cancel
              </button>

              <button
                type="button"
                onClick={() => finish(true)}
                className={`rounded-full px-5 py-2.5 text-sm font-semibold text-white ${
                  request.options.destructive
                    ? 'bg-rose'
                    : 'bg-ink hover:bg-plum'
                }`}
              >
                {request.options.confirmLabel ??
                  'Confirm'}
              </button>
            </div>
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