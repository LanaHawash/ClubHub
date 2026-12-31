import { messageDay, messageTime } from '../utils/messageDates'
import { RotateCw, SendHorizontal } from 'lucide-react'

import { cx } from '../utils/uiStyles'
import EmptyScene from './EmptyScene'
import {
  useCallback,
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
} from 'react'

import {
  markConversationRead,
  sendConversationMessage,
  getConversationMessages,
} from '../api/messages'

import { EventApiError } from '../api/events'
import {
  getPendingMessage,
  retainPendingMessage,
  clearPendingMessage,
  type PendingMessage,
} from '../api/messagingPending'

import type {
  ClubMessage,
  MessagingContext,
} from '../api/messages.types'

import {
  useMessagingHistory,
} from '../hooks/useMessagingResources'

type Props = {
  /** Fills the student's side panel, with the writing box held at the bottom. */
  panel?: boolean
  accessToken: string
  context: MessagingContext
  conversationId: string
  onChanged?: () => void
}

type HistoryScrollSnapshot = {
  container: HTMLDivElement
  scrollHeight: number
  clientHeight: number
  scrollTop: number
  followBottom: boolean
}

const HISTORY_BOTTOM_THRESHOLD = 24

function mergeMessages(
  ...groups: ClubMessage[][]
): ClubMessage[] {
  const messages = new Map<string, ClubMessage>()

  for (const group of groups) {
    for (const message of group) {
      messages.set(message.id, message)
    }
  }

  return [...messages.values()].sort((a, b) => {
    const left = BigInt(a.sequence)
    const right = BigInt(b.sequence)

    return left < right ? -1 : left > right ? 1 : 0
  })
}

function errorMessage(cause: unknown): string {
  return cause instanceof Error
    ? cause.message
    : 'Unable to complete the messaging request.'
}

export default function MessagingConversation(props: Props) {
  return (
    <ConversationContent
      key={JSON.stringify([
        props.accessToken,
        props.context.side,
        props.context.clubId,
        props.conversationId,
      ])}
      {...props}
    />
  )
}

function ConversationContent({
  accessToken,
  context,
  conversationId,
  panel = false,
  onChanged,
}: Props) {
  const side = context.side
  const clubId = context.clubId

  const pendingKey = JSON.stringify([side, clubId, conversationId])
  const [denial, setDenial] = useState<string | null>(null)
  const history = useMessagingHistory(
    accessToken,
    context,
    conversationId,
    undefined,
    denial === null,
  )

  const [olderMessages, setOlderMessages] =
    useState<ClubMessage[]>([])

    const [retainedMessages, setRetainedMessages] =
  useState<ClubMessage[]>([])

  const [sentMessages, setSentMessages] =
    useState<ClubMessage[]>([])

  const [olderCursor, setOlderCursor] =
    useState<string | null | undefined>(undefined)

  const [loadingOlder, setLoadingOlder] =
    useState(false)

  const [draft, setDraft] = useState(() =>
    getPendingMessage(accessToken, pendingKey)?.body ?? '',
  )

  const [pending, setPending] =
    useState<PendingMessage | null>(() =>
      getPendingMessage(accessToken, pendingKey),
    )

  const [sending, setSending] = useState(false)

  const [actionError, setActionError] =
    useState<string | null>(null)

  const lifetime = useRef<AbortController | null>(null)

  const invalidateAccess = useCallback((cause: unknown) => {
    if (!(cause instanceof EventApiError) ||
        (cause.status !== 401 && cause.status !== 403)) return false

    lifetime.current?.abort()
    setDenial(cause.message)
    setOlderMessages([])
    setRetainedMessages([])
    setSentMessages([])
    setDraft('')
    setPending(null)
    const attempt = getPendingMessage(accessToken, pendingKey)
    if (attempt) clearPendingMessage(accessToken, pendingKey, attempt)
    return true
  }, [accessToken, pendingKey])

  const sendingRef = useRef(false)
  const olderLoadingRef = useRef(false)

  const acknowledged = useRef(0n)
  const acknowledging = useRef(false)

  const changedRef = useRef(onChanged)

  useEffect(() => {
    changedRef.current = onChanged
  }, [onChanged])

  useEffect(() => {
    const controller = new AbortController()
    lifetime.current = controller

    return () => {
      lifetime.current?.abort()
      controller.abort()
    }
  }, [accessToken])

  useEffect(() => {
    if (denial || !history.data || history.error) return
    setRetainedMessages(current => mergeMessages(current, history.data!.items))
    setOlderCursor(current => {
      const cursor = history.data!.nextBeforeSequence
      if (current === undefined) return cursor
      // A later poll may establish the first historical prefix after an empty thread.
      if (current === null && cursor &&
          (!retainedMessages.length || BigInt(cursor) < BigInt(retainedMessages[0].sequence))) {
        return cursor
      }
      return current
    })
  }, [denial, history.data, history.error])

  // A polling denial must purge cached content and abort older operations.
  // Unlike a direct action denial, a fresh authorized poll may reopen history.
  useLayoutEffect(() => {
    const cause = history.cause
    if (!(cause instanceof EventApiError) ||
        (cause.status !== 401 && cause.status !== 403)) return
    lifetime.current?.abort()
    setOlderMessages([])
    setRetainedMessages([])
    setSentMessages([])
    setOlderCursor(undefined)
    setDraft('')
    setPending(null)
    setActionError(null)
    setLoadingOlder(false)
    setSending(false)
    setLatestObserved('0')
    acknowledged.current = 0n
    acknowledging.current = false
    olderLoadingRef.current = false
    sendingRef.current = false
   initialScrollCompleted.current = false
    followBottom.current = true
    anchor.current = null
    historyScrollSnapshot.current = null
    const attempt = getPendingMessage(accessToken, pendingKey)
    if (attempt) clearPendingMessage(accessToken, pendingKey, attempt)
  }, [history.cause, accessToken, pendingKey])

  useLayoutEffect(() => {
    if (history.data && !history.error && !denial && lifetime.current?.signal.aborted) {
      lifetime.current = new AbortController()
    }
  }, [history.data, history.error, denial])

  const messages = mergeMessages(
    olderMessages, retainedMessages, history.data?.items ?? [], sentMessages,
  )

  // Recover the newest missing range first, without losing the older-page cursor.
  let gapCursor: string | null = null
  for (let i = 1; i < messages.length; i++) {
    if (BigInt(messages[i].sequence) - BigInt(messages[i - 1].sequence) > 1n) {
      gapCursor = messages[i].sequence
    }
  }
  const historicalCursor = olderCursor === undefined
    ? history.data?.nextBeforeSequence ?? null
    : olderCursor
  const firstSequence = messages[0]?.sequence
  // An initially empty history can acquire an unloaded prefix on a later poll.
  const prefixCursor = historicalCursor === null && firstSequence &&
    history.data?.nextBeforeSequence === firstSequence
    ? firstSequence : null
  const nextCursor = gapCursor ?? historicalCursor ?? prefixCursor

 const historyContainer = useRef<HTMLDivElement>(null)
const [latestObserved, setLatestObserved] = useState('0')

const followBottom = useRef(true)
const initialScrollCompleted = useRef(false)

const anchor = useRef<{
  sequence: string
  offset: number
} | null>(null)

const historyScrollSnapshot =
  useRef<HistoryScrollSnapshot | null>(null)

const newestSequence = messages.at(-1)?.sequence

function rememberHistoryPosition(
  container: HTMLDivElement,
) {
  const atBottom =
    container.scrollHeight -
      container.clientHeight -
      container.scrollTop <
    HISTORY_BOTTOM_THRESHOLD

  followBottom.current = atBottom

  historyScrollSnapshot.current = {
    container,
    scrollHeight: container.scrollHeight,
    clientHeight: container.clientHeight,
    scrollTop: container.scrollTop,
    followBottom: atBottom,
  }
}

useLayoutEffect(() => {
  const container = historyContainer.current

  if (
    !container ||
    !history.data ||
    history.error ||
    denial
  ) {
    return
  }

  const previous = historyScrollSnapshot.current

  if (anchor.current) {
    // Preserve the existing older-message anchor.
    const saved = anchor.current

    const element = container.querySelector(
      `[data-message-sequence="${saved.sequence}"]`,
    )

    if (element) {
      container.scrollTop +=
        element.getBoundingClientRect().top -
        container.getBoundingClientRect().top -
        saved.offset
    }

    anchor.current = null
  } else if (!initialScrollCompleted.current) {
    // First opening of this conversation.
    container.scrollTop = container.scrollHeight
  } else if (previous) {
    if (previous.container === container) {
      // Compare the live scroll position against
      // the previous committed history geometry.
      //
      // The browser may have updated scrollTop
      // before delivering its scroll event.
      const previousBottom = Math.max(
        0,
        previous.scrollHeight -
          previous.clientHeight,
      )

      const wasAtBottom =
        previousBottom - container.scrollTop <
        HISTORY_BOTTOM_THRESHOLD

      if (wasAtBottom) {
        container.scrollTop = container.scrollHeight
      }

      // Otherwise leave the reader's current
      // scroll position untouched.
    } else {
      // An explicit refresh replaced the history
      // container. Restore its saved position.
      if (previous.followBottom) {
        container.scrollTop = container.scrollHeight
      } else {
        container.scrollTop = previous.scrollTop
      }
    }
  } else if (followBottom.current) {
    container.scrollTop = container.scrollHeight
  }

  initialScrollCompleted.current = true

  rememberHistoryPosition(container)
}, [
  messages.length,
  newestSequence,
  history.data,
  history.error,
  denial,
  nextCursor,
])

 useLayoutEffect(() => {
  const container = historyContainer.current

  if (
    !container ||
    !history.data ||
    history.error ||
    denial
  ) {
    return
  }

  let active = true

  // The implicit root clips against both the
  // browser viewport and scroll ancestors.
  const observer = new IntersectionObserver(
    entries => {
      if (
        !active ||
        historyContainer.current !== container ||
        lifetime.current?.signal.aborted ||
        document.visibilityState !== 'visible' ||
        !document.hasFocus()
      ) {
        return
      }

      for (const entry of entries) {
        if (
          !entry.target.isConnected ||
          !container.contains(entry.target) ||
          !entry.isIntersecting ||
          entry.intersectionRatio < 0.1
        ) {
          continue
        }

        const sequence = entry.target.getAttribute(
          'data-message-sequence',
        )

        if (sequence) {
          setLatestObserved(current =>
            BigInt(sequence) > BigInt(current)
              ? sequence
              : current,
          )
        }
      }
    },
    { threshold: 0.1 },
  )

  function observe() {
    if (!active) return

    observer.disconnect()

    container!
      .querySelectorAll('[data-message-sequence]')
      .forEach(element => observer.observe(element))
  }

  observe()

  window.addEventListener('focus', observe)

  document.addEventListener(
    'visibilitychange',
    observe,
  )

  return () => {
    active = false

    observer.disconnect()

    window.removeEventListener('focus', observe)

    document.removeEventListener(
      'visibilitychange',
      observe,
    )
  }
}, [
  messages.length,
  newestSequence,
  history.data,
  history.error,
  denial,
])

  useEffect(() => {
    if (denial || !history.data || history.error) return

    const signal = lifetime.current?.signal

    if (!signal || signal.aborted) return

    const currentContext: MessagingContext =
      side === 'CLUB'
        ? { side: 'CLUB', clubId: clubId! }
        : { side: 'STUDENT' }

    async function acknowledge() {
      if (
        !signal ||
        signal.aborted ||
        document.visibilityState !== 'visible' ||
        !document.hasFocus() ||
        acknowledging.current ||
        BigInt(latestObserved) <= acknowledged.current
      ) {
        return
      }

      acknowledging.current = true

      try {
        const result = await markConversationRead(
          accessToken,
          conversationId,
          {
            ...currentContext,
            throughSequence: latestObserved,
          },
          signal,
        )

        if (!signal.aborted) {
          acknowledged.current =
            BigInt(result.lastReadSequence)

          changedRef.current?.()
        }
      } catch (cause) {
        if (!signal.aborted) invalidateAccess(cause)
        // Keep the cursor unchanged.
        // A subsequent refresh can retry the acknowledgement.
      } finally {
        acknowledging.current = false
      }
    }

    void acknowledge()

    window.addEventListener('focus', acknowledge)

    document.addEventListener(
      'visibilitychange',
      acknowledge,
    )

    return () => {
      window.removeEventListener('focus', acknowledge)

      document.removeEventListener(
        'visibilitychange',
        acknowledge,
      )
    }
  }, [
    accessToken,
    conversationId,
    side,
    clubId,
    latestObserved,
    denial,
    invalidateAccess,
    history.data,
    history.error,
  ])

  async function loadOlder() {
    const signal = lifetime.current?.signal

    if (
      !nextCursor ||
      !signal ||
      signal.aborted ||
      olderLoadingRef.current
    ) {
      return
    }

    olderLoadingRef.current = true
    setLoadingOlder(true)
    setActionError(null)

    try {
      const result = await getConversationMessages(
        accessToken,
        conversationId,
        {
          ...context,
          beforeSequence: nextCursor,
          limit: 30,
        },
        signal,
      )

      if (signal.aborted) return

      const container = historyContainer.current
      if (container) {
        const top = container.getBoundingClientRect().top
        const visible = Array.from(container.querySelectorAll('[data-message-sequence]'))
          .find(element => element.getBoundingClientRect().bottom > top)
        if (visible) {
          anchor.current = {
            sequence: visible.getAttribute('data-message-sequence')!,
            offset: visible.getBoundingClientRect().top - top,
          }
        }
      }
      setOlderMessages(current =>
        mergeMessages(current, result.items),
      )

      if (!gapCursor) setOlderCursor(result.nextBeforeSequence)
    } catch (cause) {
      if (!signal.aborted && !invalidateAccess(cause)) {
        setActionError(errorMessage(cause))
      }
    } finally {
      olderLoadingRef.current = false

      if (!signal.aborted) {
        setLoadingOlder(false)
      }
    }
  }

  async function submitMessage() {
    const signal = lifetime.current?.signal

    if (
      !signal ||
      signal.aborted ||
      sendingRef.current ||
      !history.data ||
      history.error ||
      history.data.readOnly
    ) {
      return
    }

    const body = draft.trim()

    if (
      !body ||
      body.includes('\u0000') ||
      Array.from(body).length > 4000
    ) {
      setActionError(
        'Enter a message containing 1–4,000 characters.',
      )
      return
    }

    const attempt = getPendingMessage(accessToken, pendingKey) ?? pending ?? {
      clientMessageId: crypto.randomUUID(),
      body,
    }

    sendingRef.current = true

    retainPendingMessage(accessToken, pendingKey, attempt)
    setPending(attempt)
    setSending(true)
    setActionError(null)

    try {
      const message = await sendConversationMessage(
        accessToken,
        conversationId,
        {
          ...context,
          ...attempt,
        },
        signal,
      )

     clearPendingMessage(accessToken, pendingKey, attempt)
if (signal.aborted) return

// Capture the reader's actual position before
// the explicit refresh replaces the history pane.
const container = historyContainer.current

if (container) {
  rememberHistoryPosition(container)
}

setSentMessages(current =>
  mergeMessages(current, [message]),
)

      setDraft('')
      setPending(null)

      history.refresh()
      changedRef.current?.()
    } catch (cause) {
      if (!signal.aborted && !invalidateAccess(cause)) {
        // A validation rejection is definitive; transport failures are not.
        if (cause instanceof EventApiError && cause.status === 400) {
          clearPendingMessage(accessToken, pendingKey, attempt)
          setPending(null)
        }
        setActionError(errorMessage(cause))
      }
    } finally {
      sendingRef.current = false

      if (!signal.aborted) {
        setSending(false)
      }
    }
  }

  if (denial) {
    return (
      <p role="alert" className="p-5 text-sm text-[#6e1630]">
        {denial} Close and reopen the conversation to check access again.
      </p>
    )
  }

  if (history.error) {
    return (
      <div className="space-y-3 p-5">
        <p role="alert" className="text-sm text-[#6e1630]">
          {history.error}
        </p>

        <button
          type="button"
          onClick={history.refresh}
          className="rounded-full border border-ink/20 px-4 py-2 text-sm font-semibold"
        >
          Retry
        </button>
      </div>
    )
  }

  if (!history.data) {
    return (
      <p role="status" className="p-5 text-sm text-ink-2">
        Loading conversation…
      </p>
    )
  }

  const sendLabel = sending
    ? 'Sending…'
    : pending
      ? 'Retry message'
      : 'Send message'

   return (
  <div className={panel ? 'flex h-full min-h-0 flex-col gap-2.5' : 'space-y-4 p-4 sm:p-5'}>

    {context.side === 'CLUB' && history.data && (
      <h3 className="mb-4 min-w-0 max-w-full font-display text-2xl [overflow-wrap:anywhere]">
        {history.data.studentDisplayName || 'Student'}
      </h3>
    )}

   <div
  ref={historyContainer}
  onScroll={event => {
    rememberHistoryPosition(event.currentTarget)
  }}
  aria-label="Conversation history"
        className={panel
          ? 'gold-scroll min-h-0 flex-1 space-y-2.5 overflow-y-auto overscroll-contain rounded-[18px] bg-paper-2 p-3'
          : 'max-h-[45dvh] min-h-40 space-y-3 overflow-y-auto overscroll-contain rounded-2xl bg-paper-2 p-4'}
      >
        {nextCursor && (
          <button
            type="button"
            disabled={loadingOlder}
            onClick={() => void loadOlder()}
            className="mx-auto block text-sm font-semibold underline disabled:opacity-50"
          >
            {loadingOlder
              ? 'Loading…'
              : 'Load older messages'}
          </button>
        )}

        {messages.length === 0 && (
          <EmptyScene
            scene="cans"
            size="sm"
            bare
            className="py-3"
            title="Say hello"
            text="No messages yet. Start the conversation below."
          />
        )}

        {messages.map((message, index) => {
          const ownSide = message.side === side

          return (
            <div key={message.id} data-message-sequence={message.sequence} className="space-y-2.5">
              {(index === 0 || messageDay(messages[index - 1].createdAt) !== messageDay(message.createdAt)) && (
                <p className="py-1 text-center text-sm font-semibold text-ink-2">
                  {messageDay(message.createdAt)}
                </p>
              )}
              <div className={cx('flex', ownSide && 'justify-end')}>
                <div
                  className={cx(
                    'max-w-[85%] rounded-[18px] px-4 py-2.5',
                    ownSide
                      ? 'rounded-br-md bg-mint text-ink'
                      : 'rounded-bl-md border border-ink/10 bg-card text-ink',
                  )}
                >
                  <span className="sr-only">
                    {ownSide
                      ? side === 'STUDENT' ? 'You' : 'Club'
                      : side === 'STUDENT'
                        ? history.data?.club.name
                        : history.data?.studentDisplayName ?? 'Student'}
                    {': '}
                  </span>
                  <p dir="auto" className="whitespace-pre-wrap text-[15px] [overflow-wrap:anywhere]">
                    {message.body}
                  </p>
                  <time dateTime={message.createdAt} className="mt-0.5 block text-[13px] text-[#4f5871]">
                    {messageTime(message.createdAt)}
                  </time>
                </div>
              </div>
            </div>
          )
        })}
      </div>

      {actionError && (
        <p role="alert" className="text-sm text-[#6e1630]">
          {actionError}
        </p>
      )}

      {history.data.readOnly ? (
        <p
          role="status"
          className={panel
            ? 'rounded-[14px] bg-lilac px-3.5 py-3 text-sm font-semibold text-plum'
            : 'text-sm text-ink-2'}
        >
          This conversation is read-only.
        </p>
      ) : (
        <form
          className="flex items-end gap-2"
          onSubmit={event => {
            event.preventDefault()
            void submitMessage()
          }}
        >
          <textarea
            aria-label="Message"
            value={draft}
            disabled={sending || pending !== null}
            onChange={event => {
              setDraft(event.target.value)
              setActionError(null)
            }}
            placeholder="Write your message"
            rows={2}
            dir="auto"
            className={cx(
              'block min-w-0 flex-1 rounded-2xl border border-ink/25 bg-card px-3.5 py-2.5 text-[15px] leading-snug text-ink',
              panel ? 'resize-none' : 'resize-y',
            )}
          />

          <div className="shrink-0">
            {Array.from(draft).length > 3500 && (
              <span className="mb-1 block text-center text-xs text-ink-2">
                {Array.from(draft).length}/4000
              </span>
            )}

            <button
              type="submit"
              disabled={
                sending ||
                !draft.trim() ||
                Array.from(draft).length > 4000
              }
              aria-label={sendLabel}
              title={sendLabel}
              className="grid size-12 place-items-center rounded-full bg-plum text-paper transition hover:bg-plum-2 disabled:opacity-50"
            >
              {pending && !sending
                ? <RotateCw size={18} aria-hidden="true" />
                : <SendHorizontal size={18} aria-hidden="true" />}
            </button>
          </div>
        </form>
      )}
    </div>
  )
}