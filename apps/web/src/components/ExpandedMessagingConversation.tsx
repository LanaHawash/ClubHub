import {
  useCallback,
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
} from 'react'

import { RotateCw, SendHorizontal } from 'lucide-react'

import { cx } from '../utils/uiStyles'
import { messageDay, messageTime } from '../utils/messageDates'
import EmptyScene from './EmptyScene'

import { EventApiError } from '../api/events'

import {
  getStaffConversationMessages,
} from '../api/staff-messaging'

import {
  getClubGroupMessages,
} from '../api/club-group-messaging'

import {
  expandedConversationKey,
  sendExpandedMessage,
  getExpandedPendingMessage,
  discardExpandedPendingMessage,
  markExpandedConversationRead,
  changeExpandedGroupMode,
  type ExpandedConversationTarget,
} from '../api/expanded-messaging-actions'

import {
  mergeExpandedMessages,
  shouldAdvanceReadSequence,
  hasExpandedHistoryOverlap,
} from '../api/expanded-messaging-history'

import {
  useEventAdminResource,
} from '../hooks/useEventAdminResource'

import type {
  ClubGroupMode,
} from '../api/expanded-messaging.types'

type Props = {
  /** Fills the student's side panel, with the writing box held at the bottom. */
  panel?: boolean
  accessToken: string
  accountId: string
  target: ExpandedConversationTarget
  title: string
  onChanged?: () => void
}

type DisplayMessage = {
  id: string
  sequence: string
  body: string
  createdAt: string
  own: boolean
  senderName: string
}

type DisplayHistory = {
  items: DisplayMessage[]
  nextBeforeSequence: string | null
  lastReadSequence: string
  canSend: boolean
  mode?: ClubGroupMode
  historyScopeKey?: string
}

function isAccessDenied(cause: unknown) {
  return cause instanceof EventApiError &&
    [401, 403, 404].includes(cause.status)
}

function errorMessage(cause: unknown) {
  return cause instanceof Error
    ? cause.message
    : 'Unable to complete the messaging request.'
}

export default function ExpandedMessagingConversation(
  props: Props,
) {
  return (
    <ConversationContent
      key={JSON.stringify([
        props.accessToken,
        props.accountId,
        expandedConversationKey(props.target),
      ])}
      {...props}
    />
  )
}

function ConversationContent({
  accessToken,
  accountId,
  target,
  title,
  panel = false,
  onChanged,
}: Props) {
  const targetKey = expandedConversationKey(target)

  const targetRef = useRef(target)
  const changedRef = useRef(onChanged)

  useEffect(() => {
    targetRef.current = target
    changedRef.current = onChanged
  }, [target, onChanged])

  const [denial, setDenial] =
    useState<string | null>(null)

  const [actionError, setActionError] =
    useState<string | null>(null)

  const [messages, setMessages] =
    useState<DisplayMessage[]>([])

  const [cursor, setCursor] =
    useState<string | null | undefined>(undefined)

  const [draft, setDraft] = useState(() =>
    getExpandedPendingMessage(
      accessToken,
      target,
    )?.body ?? '',
  )

  const [pending, setPending] = useState(() =>
    getExpandedPendingMessage(
      accessToken,
      target,
    ),
  )

  const [sending, setSending] = useState(false)
  const [loadingOlder, setLoadingOlder] = useState(false)
  const [changingMode, setChangingMode] = useState(false)

  const lifetime = useRef<AbortController | null>(null)
  const sendingRef = useRef(false)
  const olderRef = useRef(false)
  const modeRef = useRef(false)
  const acknowledging = useRef(false)
  const acknowledged = useRef('0')
  const historyGeneration = useRef(0)
const historyScopeRef =
  useRef<string | undefined>(undefined)
  const [observed, setObserved] = useState('0')

  const historyContainer = useRef<HTMLDivElement>(null)
  const followBottom = useRef(true)

  const anchor = useRef<{
    sequence: string
    offset: number
  } | null>(null)

  useEffect(() => {
    const controller = new AbortController()

    lifetime.current = controller

    return () => controller.abort()
  }, [accessToken, targetKey])

  const invalidateAccess = useCallback(
    (cause: unknown) => {
      if (!isAccessDenied(cause)) return false

      lifetime.current?.abort()
historyGeneration.current += 1
      discardExpandedPendingMessage(
        accessToken,
        targetRef.current,
      )

      setDenial(errorMessage(cause))
      setMessages([])
      setCursor(undefined)
      setDraft('')
      setPending(null)
      setObserved('0')
      setActionError(null)

      changedRef.current?.()

      return true
    },
    [accessToken],
  )

  const loadHistory = useCallback(
    async (
      signal: AbortSignal,
      beforeSequence?: string,
    ): Promise<DisplayHistory> => {
      const selected = targetRef.current

      if (selected.kind === 'PRIVATE') {
        const result =
          await getStaffConversationMessages(
            accessToken,
            selected.conversationId,
            {
              ...selected.scope,
              beforeSequence,
              limit: 30,
            },
            signal,
          )

        return {
          items: result.items.map(message => ({
            id: message.id,
            sequence: message.sequence,
            body: message.body,
            createdAt: message.createdAt,
            own:
              message.senderParticipantId ===
              result.selfParticipantId,
            senderName:
              message.senderParticipantId ===
              result.selfParticipantId
                ? 'You'
                : title,
          })),
          nextBeforeSequence:
            result.nextBeforeSequence,
          lastReadSequence:
            result.lastReadSequence,
          canSend: true,
        }
      }

      const result = await getClubGroupMessages(
        accessToken,
        selected.clubId,
        {
          context: selected.context,
          beforeSequence,
          limit: 30,
        },
        signal,
      )

      return {
        items: result.items.map(message => ({
          id: message.id,
          sequence: message.sequence,
          body: message.body,
          createdAt: message.createdAt,
          own:
            message.senderAccountId === accountId,
          senderName:
  message.senderAccountId === accountId
    ? 'You'
    : message.senderDisplayName?.trim() ||
      'Group member',
        })),
        nextBeforeSequence:
          result.nextBeforeSequence,
        lastReadSequence:
          result.lastReadSequence,
        canSend: result.canSend,
        mode: result.mode,
        historyScopeKey: result.historyScopeKey,
      }
    },
    [accessToken, accountId, title],
  )

  const loadLatest = useCallback(
    (signal: AbortSignal) =>
      loadHistory(signal),
    [loadHistory],
  )

  const history = useEventAdminResource(
    JSON.stringify([
      'expanded-conversation',
      accessToken,
      targetKey,
    ]),
    loadLatest,
    {
      enabled: denial === null,
      pollIntervalMs: 15_000,
    },
  )

 useLayoutEffect(() => {
  if (!history.cause) return

  if (invalidateAccess(history.cause)) {
    return
  }

  if (target.kind === 'GROUP') {
  historyGeneration.current += 1
  historyScopeRef.current = undefined

  setMessages([])
  setCursor(undefined)
  setObserved('0')

    anchor.current = null
    followBottom.current = true
  }
}, [
  history.cause,
  invalidateAccess,
  target.kind,
])

  useLayoutEffect(() => {
  if (
    denial ||
    history.error ||
    !history.data
  ) return

  const data = history.data

  const scopeChanged =
    target.kind === 'GROUP' &&
    historyScopeRef.current !==
      data.historyScopeKey

  historyScopeRef.current =
    data.historyScopeKey

  if (scopeChanged) {
  historyGeneration.current += 1

  setMessages(data.items)
    setCursor(data.nextBeforeSequence)
    setObserved('0')

    acknowledged.current =
      data.lastReadSequence

    anchor.current = null
    followBottom.current = true

    return
  }

   const disconnectedHistory =
  messages.length > 0 &&
  data.items.length > 0 &&
  !hasExpandedHistoryOverlap(
    messages,
    data.items,
  )

if (disconnectedHistory) {
  historyGeneration.current += 1

  setMessages(data.items)
  setCursor(data.nextBeforeSequence)
  setObserved('0')

  anchor.current = null
  followBottom.current = true
} else {
  setMessages(current =>
    mergeExpandedMessages(
      current,
      data.items,
    ),
  )

  setCursor(current =>
    current === undefined
      ? data.nextBeforeSequence
      : current,
  )
}

    if (
      shouldAdvanceReadSequence(
        acknowledged.current,
        data.lastReadSequence,
      )
    ) {
      acknowledged.current =
        data.lastReadSequence
    }
  }, [
  history.data,
  history.error,
  denial,
  target.kind,
])

 const historyScopeMatches =
  target.kind !== 'GROUP' ||
  (
    history.data !== undefined &&
    historyScopeRef.current ===
      history.data?.historyScopeKey
  )

const visibleMessages = mergeExpandedMessages(
  historyScopeMatches ? messages : [],
  history.data?.items ?? [],
)

  useLayoutEffect(() => {
    const container = historyContainer.current

    if (
      !container ||
      !history.data ||
      history.error ||
      denial
    ) return

    if (anchor.current) {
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
    } else if (followBottom.current) {
      container.scrollTop =
        container.scrollHeight
    }
  }, [
    visibleMessages.length,
    history.data,
    history.error,
    denial,
  ])

  useEffect(() => {
    const container = historyContainer.current

    if (
      !container ||
      !history.data ||
      history.error ||
      denial
    ) return

    const observer = new IntersectionObserver(
      entries => {
       if (
  lifetime.current?.signal.aborted ||
  historyContainer.current !== container ||
  document.visibilityState !== 'visible' ||
  !document.hasFocus()
) return

        for (const entry of entries) {
          if (
            !entry.isIntersecting ||
            entry.intersectionRatio < 0.1 ||
            !entry.target.isConnected ||
            !container.contains(entry.target)
          ) continue

          const sequence =
            entry.target.getAttribute(
              'data-message-sequence',
            )

          if (sequence) {
            setObserved(current =>
              shouldAdvanceReadSequence(
                current,
                sequence,
              )
                ? sequence
                : current,
            )
          }
        }
      },
      { threshold: 0.1 },
    )

    function observe() {
      observer.disconnect()

      container!
        .querySelectorAll(
          '[data-message-sequence]',
        )
        .forEach(element =>
          observer.observe(element),
        )
    }

    observe()

    window.addEventListener('focus', observe)

    document.addEventListener(
      'visibilitychange',
      observe,
    )

    return () => {
      observer.disconnect()

      window.removeEventListener(
        'focus',
        observe,
      )

      document.removeEventListener(
        'visibilitychange',
        observe,
      )
    }
  }, [
    visibleMessages.length,
    history.data,
    history.error,
    denial,
  ])

  useEffect(() => {
    if (
      denial ||
      history.error ||
      !history.data
    ) return

    const signal = lifetime.current?.signal

    async function acknowledge() {
      if (
        !signal ||
        signal.aborted ||
        acknowledging.current ||
        document.visibilityState !== 'visible' ||
        !document.hasFocus() ||
        !shouldAdvanceReadSequence(
          acknowledged.current,
          observed,
        )
      ) return

      acknowledging.current = true

const requestedGeneration =
  historyGeneration.current

try {
        const result =
          await markExpandedConversationRead(
            accessToken,
            targetRef.current,
            observed,
            signal,
          )

        if (
  !signal.aborted &&
  requestedGeneration ===
    historyGeneration.current
) {
  if (
    shouldAdvanceReadSequence(
      acknowledged.current,
      result.lastReadSequence,
    )
  ) {
    acknowledged.current =
      result.lastReadSequence
  }

  changedRef.current?.()
}
      } catch (cause) {
  if (
    !signal.aborted &&
    requestedGeneration ===
      historyGeneration.current
  ) {
    invalidateAccess(cause)
  }
} finally {
        acknowledging.current = false
      }
    }

    void acknowledge()

    window.addEventListener(
      'focus',
      acknowledge,
    )

    document.addEventListener(
      'visibilitychange',
      acknowledge,
    )

    return () => {
      window.removeEventListener(
        'focus',
        acknowledge,
      )

      document.removeEventListener(
        'visibilitychange',
        acknowledge,
      )
    }
  }, [
    accessToken,
    observed,
    denial,
    history.data,
    history.error,
    invalidateAccess,
  ])

  async function loadOlder() {
    const signal = lifetime.current?.signal

    const nextCursor =
      cursor === undefined
        ? history.data?.nextBeforeSequence
        : cursor

    if (
      !nextCursor ||
      !signal ||
      signal.aborted ||
      olderRef.current
    ) return

    olderRef.current = true
    setLoadingOlder(true)
    setActionError(null)

    const requestedGeneration =
  historyGeneration.current

try {
  const requestedHistoryScope =
    historyScopeRef.current
  if (signal.aborted) return

const result = await loadHistory(
  signal,
  nextCursor,
)

if (
  signal.aborted ||
  requestedGeneration !==
    historyGeneration.current
) return

if (
  target.kind === 'GROUP' &&
  (
    requestedHistoryScope !==
      historyScopeRef.current ||
    result.historyScopeKey !==
      historyScopeRef.current
  )
) {
  setMessages([])
  setCursor(undefined)
  setObserved('0')
historyGeneration.current += 1
  historyScopeRef.current = undefined

  anchor.current = null
  followBottom.current = true

  history.refresh()

  return
}
      const container = historyContainer.current

      if (container) {
        const top =
          container.getBoundingClientRect().top

        const visible = Array.from(
          container.querySelectorAll(
            '[data-message-sequence]',
          ),
        ).find(element =>
          element.getBoundingClientRect().bottom > top,
        )

        if (visible) {
          anchor.current = {
            sequence:
              visible.getAttribute(
                'data-message-sequence',
              )!,
            offset:
              visible.getBoundingClientRect().top -
              top,
          }
        }
      }

      setMessages(current =>
        mergeExpandedMessages(
          current,
          result.items,
        ),
      )

      setCursor(result.nextBeforeSequence)
    } catch (cause) {
  if (
    !signal.aborted &&
    requestedGeneration ===
      historyGeneration.current &&
    !invalidateAccess(cause)
  ) {
    setActionError(errorMessage(cause))
  }
} finally {
      olderRef.current = false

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
      history.error ||
      !history.data?.canSend ||
      !draft.trim()
    ) return

    sendingRef.current = true

    setSending(true)
    setActionError(null)

    try {
      const message = await sendExpandedMessage(
        accessToken,
        target,
        draft,
        signal,
      )

      if (signal.aborted) return

      setMessages(current =>
        mergeExpandedMessages(
          current,
          [{
            id: message.id,
            sequence: message.sequence,
            body: message.body,
            createdAt: message.createdAt,
            own: true,
            senderName: 'You',
          }],
        ),
      )

      setDraft('')
      setPending(null)

      followBottom.current = true

      history.refresh()
      changedRef.current?.()
    } catch (cause) {
  if (!signal.aborted) {
    const groupPermissionFailure =
      target.kind === 'GROUP' &&
      cause instanceof EventApiError &&
      cause.status === 403

    if (groupPermissionFailure) {
      discardExpandedPendingMessage(
        accessToken,
        target,
      )

      setPending(null)
      setActionError(errorMessage(cause))

      history.refresh()
      changedRef.current?.()
    } else if (!invalidateAccess(cause)) {
     if (
  cause instanceof EventApiError &&
  cause.status === 400
) {
        discardExpandedPendingMessage(
          accessToken,
          target,
        )
      }

      setPending(
        getExpandedPendingMessage(
          accessToken,
          target,
        ),
      )

      setActionError(errorMessage(cause))
    }
  }
} finally {
      sendingRef.current = false

      if (!signal.aborted) {
        setSending(false)
      }
    }
  }

  async function changeMode(mode: ClubGroupMode) {
    const signal = lifetime.current?.signal

    if (
      target.kind !== 'GROUP' ||
      target.context !== 'CLUB_ADMIN' ||
      !signal ||
      signal.aborted ||
      modeRef.current ||
      history.error ||
      !history.data
    ) return

    modeRef.current = true
    setChangingMode(true)
    setActionError(null)

    try {
      await changeExpandedGroupMode(
        accessToken,
        target.clubId,
        mode,
        signal,
      )

      if (signal.aborted) return

      history.refresh()
      changedRef.current?.()
    } catch (cause) {
      if (
        !signal.aborted &&
        !invalidateAccess(cause)
      ) {
        setActionError(errorMessage(cause))
      }
    } finally {
      modeRef.current = false

      if (!signal.aborted) {
        setChangingMode(false)
      }
    }
  }

  if (denial) {
    return (
      <p
        role="alert"
        className="p-5 text-sm text-[#6e1630]"
      >
        {denial} Close and reopen the conversation
        to check access again.
      </p>
    )
  }

  if (history.error) {
    return (
      <div className="space-y-3 p-5">
        <p
          role="alert"
          className="text-sm text-[#6e1630]"
        >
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
      <p
        role="status"
        className="p-5 text-sm text-ink-2"
      >
        Loading conversation…
      </p>
    )
  }

  const nextCursor =
    cursor === undefined
      ? history.data.nextBeforeSequence
      : cursor

  const sendLabel = sending
    ? 'Sending…'
    : pending
      ? 'Retry message'
      : 'Send message'

  return (
    <div className={panel ? 'flex h-full min-h-0 flex-col gap-2.5' : 'space-y-4 p-4 sm:p-5'}>

      <h3 className={cx('min-w-0 [overflow-wrap:anywhere]', panel ? 'text-[17px] font-bold leading-tight' : 'font-display text-2xl')}>
        {title}
      </h3>

      {target.kind === 'GROUP' && (
        <div className={cx('flex flex-wrap items-center justify-between gap-3', panel && '-mt-2')}>
          <span className={panel ? 'text-[13px] text-ink-2' : 'text-sm text-ink-2'}>
            {history.data.mode === 'EVERYONE'
              ? 'Everyone can send messages'
              : 'Only club administrators can send messages'}
          </span>

          {target.context === 'CLUB_ADMIN' && (
            <select
              aria-label="Group messaging permissions"
              value={history.data.mode}
              disabled={changingMode}
              onChange={event =>
                void changeMode(
                  event.target.value as ClubGroupMode,
                )
              }
              className="rounded-xl border border-ink/20 bg-card px-3 py-2 text-sm"
            >
              <option value="EVERYONE">
                Everyone
              </option>

              <option value="ADMINS_ONLY">
                Admins Only
              </option>
            </select>
          )}
        </div>
      )}

      <div
        ref={historyContainer}
        aria-label="Conversation history"
        onScroll={event => {
          const element = event.currentTarget

          followBottom.current =
            element.scrollHeight -
            element.clientHeight -
            element.scrollTop < 24
        }}
        className={panel
          ? 'gold-scroll min-h-0 flex-1 space-y-2.5 overflow-y-auto overscroll-contain rounded-[18px] bg-paper-2 p-3'
          : 'max-h-[45dvh] min-h-40 space-y-2.5 overflow-y-auto overscroll-contain rounded-2xl bg-paper-2 p-4'}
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

        {visibleMessages.length === 0 && (
          <EmptyScene
            scene="cans"
            size="sm"
            bare
            className="py-3"
            title="No messages yet"
            text={
              history.data.canSend
                ? 'Start the conversation below.'
                : 'Messages will appear here.'
            }
          />
        )}

        {visibleMessages.map((message, index) => (
          <div key={message.id} data-message-sequence={message.sequence} className="space-y-2.5">
            {(index === 0 || messageDay(visibleMessages[index - 1].createdAt) !== messageDay(message.createdAt)) && (
              <p className="py-1 text-center text-sm font-semibold text-ink-2">
                {messageDay(message.createdAt)}
              </p>
            )}
            <div className={cx('flex', message.own && 'justify-end')}>
              <div
                className={cx(
                  'max-w-[85%] rounded-[18px] px-4 py-2.5',
                  message.own
                    ? 'rounded-br-md bg-mint text-ink'
                    : 'rounded-bl-md border border-ink/10 bg-card text-ink',
                )}
              >
                <p dir="auto" className="mb-0.5 text-[13px] font-semibold [overflow-wrap:anywhere]">
                  {message.senderName}
                </p>
                <p dir="auto" className="whitespace-pre-wrap text-[15px] [overflow-wrap:anywhere]">
                  {message.body}
                </p>
                <time dateTime={message.createdAt} className="mt-0.5 block text-[13px] text-[#4f5871]">
                  {messageTime(message.createdAt)}
                </time>
              </div>
            </div>
          </div>
        ))}
      </div>

      {actionError && (
        <p
          role="alert"
          className="text-sm text-[#6e1630]"
        >
          {actionError}
        </p>
      )}

      {!history.data.canSend ? (
        <p
          role="status"
          className={panel
            ? 'rounded-[14px] bg-lilac px-3.5 py-3 text-sm font-semibold text-plum'
            : 'text-sm text-ink-2'}
        >
          Only club administrators can send
          messages in this group.
        </p>
      ) : (
        <form
          className={panel ? 'flex items-end gap-2' : 'space-y-2'}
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
            placeholder={panel ? 'Write your message' : 'Write your message…'}
            rows={panel ? 2 : 3}
            maxLength={4000}
            dir="auto"
            className={panel
              ? 'block min-w-0 flex-1 resize-none rounded-2xl border border-ink/25 bg-card px-3.5 py-2.5 text-[15px] leading-snug text-ink'
              : 'w-full resize-y rounded-2xl border border-ink/20 bg-card p-3 text-sm text-ink'}
          />

          <div className={panel ? 'shrink-0' : 'flex items-center justify-between gap-3'}>
            {draft.length > 3500 && (
              <span className={cx('text-xs text-ink-2', panel && 'mb-1 block text-center')}>
                {draft.length}/4000
              </span>
            )}

            <button
              type="submit"
              disabled={
                sending ||
                !draft.trim() ||
                draft.length > 4000
              }
              aria-label={panel ? sendLabel : undefined}
              title={panel ? sendLabel : undefined}
              className={panel
                ? 'grid size-12 place-items-center rounded-full bg-plum text-paper transition hover:bg-plum-2 disabled:opacity-50'
                : 'rounded-full bg-ink px-5 py-2.5 text-sm font-semibold text-white disabled:opacity-50'}
            >
              {!panel
                ? sendLabel
                : pending && !sending
                  ? <RotateCw size={18} aria-hidden="true" />
                  : <SendHorizontal size={18} aria-hidden="true" />}
            </button>
          </div>
        </form>
      )}
    </div>
  )
}