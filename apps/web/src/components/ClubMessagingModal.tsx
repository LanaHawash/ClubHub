import {
  useEffect,
  useId,
  useLayoutEffect,
  useRef,
  useState,
} from 'react'

import { createPortal } from 'react-dom'
import { X } from 'lucide-react'

import {
  createConversation,
} from '../api/messages'

import MessagingConversation from './MessagingConversation'

type Props = {
  accessToken: string
  clubId: string
  clubName: string
  onClose: () => void
  onChanged?: () => void
}

export default function ClubMessagingModal(props: Props) {
  return (
    <MessagingDialog
      key={JSON.stringify([
        props.accessToken,
        props.clubId,
      ])}
      {...props}
    />
  )
}

function MessagingDialog({
  accessToken,
  clubId,
  clubName,
  onClose,
  onChanged,
}: Props) {
  const dialog = useRef<HTMLDialogElement>(null)

  const closeButton =
    useRef<HTMLButtonElement>(null)

  const title = useId()

  const [conversationId, setConversationId] =
    useState<string | null>(null)

  const [error, setError] =
    useState<string | null>(null)

  const [attempt, setAttempt] = useState(0)

  useLayoutEffect(() => {
    const element = dialog.current!

    const previous = document.activeElement

    const overflow = document.body.style.overflow

    element.showModal()

    closeButton.current?.focus({
      preventScroll: true,
    })

    document.body.style.overflow = 'hidden'

    return () => {
      element.close()

      document.body.style.overflow = overflow

      if (
        previous instanceof HTMLElement &&
        previous.isConnected
      ) {
        previous.focus({
          preventScroll: true,
        })
      }
    }
  }, [])

  useEffect(() => {
    const controller = new AbortController()

    createConversation(
      accessToken,
      clubId,
      controller.signal,
    )
      .then(result => {
        if (!controller.signal.aborted) {
          setConversationId(result.id)
        }
      })
      .catch(cause => {
        if (!controller.signal.aborted) {
          setError(
            cause instanceof Error
              ? cause.message
              : 'Unable to open conversation.',
          )
        }
      })

    return () => controller.abort()
  }, [
    accessToken,
    clubId,
    attempt,
  ])

  return createPortal(
    <dialog
      ref={dialog}
      aria-labelledby={title}
      onCancel={event => {
        event.preventDefault()
        onClose()
      }}
      onClick={event => {
        if (event.target === event.currentTarget) {
          onClose()
        }
      }}
      className="fixed inset-0 m-0 h-dvh max-h-none w-full max-w-none items-end justify-items-center overflow-hidden bg-transparent text-ink open:grid sm:items-center sm:p-6 backdrop:bg-[#26231f]/45 backdrop:backdrop-blur-sm"
    >
      <div className="window-in max-h-[92dvh] w-full max-w-2xl overflow-y-auto rounded-t-[28px] sm:rounded-[28px] bg-card shadow-2xl">
        <header className="relative bg-lilac py-6 pl-6 pr-[76px] sm:pl-8">
          <h2
            id={title}
            dir="auto"
            className="font-display text-[32px] leading-[1.04] [overflow-wrap:anywhere] sm:text-4xl"
          >
            {clubName}
          </h2>
          <p className="mt-1.5 text-[15px] text-[#353e57]">Messages</p>

          <button
            ref={closeButton}
            type="button"
            aria-label="Close conversation"
            onClick={onClose}
            className="absolute right-4 top-4 grid size-11 place-items-center rounded-full border border-ink/15 bg-card transition hover:bg-ink hover:text-paper focus-visible:outline-3 focus-visible:outline-offset-2 focus-visible:outline-rose"
          >
            <X size={17} aria-hidden="true" />
          </button>
        </header>

        {error ? (
          <div className="space-y-3 p-5">
            <p role="alert" className="text-sm text-[#6e1630]">
              {error}
            </p>

            <button
              type="button"
              onClick={() => {
                setError(null)
                setAttempt(current => current + 1)
              }}
              className="rounded-full border border-ink/20 px-4 py-2 text-sm font-semibold"
            >
              Retry
            </button>
          </div>
        ) : conversationId ? (
          <MessagingConversation
            accessToken={accessToken}
            context={{ side: 'STUDENT' }}
            conversationId={conversationId}
            onChanged={onChanged}
          />
        ) : (
          <p role="status" className="p-5 text-sm text-ink-2">
            Opening conversation…
          </p>
        )}
      </div>
    </dialog>,
    document.body,
  )
}