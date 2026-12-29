import EmptyScene from './EmptyScene'
import { useEffect, useLayoutEffect, useState } from 'react'
import type { ClubConversation } from '../api/messages.types'
import { useMessagingConversations } from '../hooks/useMessagingResources'
import MessagingConversation from './MessagingConversation'
import { EventApiError } from '../api/events'
import { clearMessagingScope } from '../api/messagingPending'
import { ArrowLeft } from 'lucide-react'
import { PersonPhoto } from '../staff/ClubAdminUI'
import { cx } from '../utils/uiStyles'
type Props = {
  accessToken: string
  clubId: string
  onChanged?: () => void

  /** Opened straight away, for links from the overview. */
  initialConversation?: ClubConversation | null
}

export default function ClubAdminMessages(props: Props) {
  return (
    <ClubAdminMessagesContent
      key={JSON.stringify([props.accessToken, props.clubId])}
      {...props}
    />
  )
}

function ClubAdminMessagesContent({
  accessToken,
  clubId,
  onChanged,
  initialConversation = null,
}: Props) {
  const [page, setPage] = useState(1)

  const [selected, setSelected] =
    useState<ClubConversation | null>(initialConversation)


  const conversations = useMessagingConversations(
    accessToken,
    { side: 'CLUB', clubId },
    page,
  )

  const listAccessDenied =
  conversations.cause instanceof EventApiError &&
  (conversations.cause.status === 401 ||
    conversations.cause.status === 403)

useLayoutEffect(() => {
  if (listAccessDenied) {
    clearMessagingScope(
      accessToken,
      'CLUB',
      clubId,
    )
  }
}, [
  accessToken,
  clubId,
  listAccessDenied,
])

  const pageCount = Math.max(
    1,
    Math.ceil((conversations.data?.total ?? 0) / 20),
  )

  useEffect(() => {
    if (conversations.data && page > pageCount) {
      setPage(pageCount)
    }
  }, [conversations.data, page, pageCount])

  function closeConversation() {
    setSelected(null)
    conversations.refresh()
    onChanged?.()
  }

  const quiet = 'rounded-full px-4 py-2 text-sm font-semibold disabled:opacity-40'

  return (
    <div className="grid min-w-0 overflow-hidden rounded-[26px] border border-ink/10 bg-card lg:grid-cols-[minmax(0,1fr)_minmax(0,1.8fr)]">
      <div className={cx('min-w-0 p-3.5 lg:border-r lg:border-ink/10', selected && 'hidden lg:block')}>
        {conversations.loading && !conversations.data && (
          <p role="status" className="p-3.5 text-sm text-ink-2">
            Loading messages…
          </p>
        )}
        {conversations.error && (
          <div role="alert" className="rounded-[18px] bg-rose-soft p-4">
            <p className="text-sm">{conversations.error}</p>
            <button type="button" className="mt-2 text-sm font-semibold underline" onClick={conversations.refresh}>
              Retry
            </button>
          </div>
        )}
        {!conversations.error && conversations.data?.items.length === 0 && (
          <EmptyScene
            scene="cans"
            size="sm"
            bare
            className="px-3 pb-4"
            title="Hello? Anyone there?"
            text="No student messages yet."
          />
        )}
        {!conversations.error && conversations.data && conversations.data.items.length > 0 && (
          <ul className="space-y-1">
            {conversations.data.items.map(conversation => {
              const name = conversation.studentDisplayName || 'Student'
              const last = conversation.lastMessage
              return (
                <li key={conversation.id}>
                  <button
                    type="button"
                    aria-current={selected?.id === conversation.id ? 'true' : undefined}
                    className={cx(
                      'flex w-full items-center gap-3.5 rounded-[18px] px-3.5 py-3 text-start hover:bg-paper focus-visible:outline-2 focus-visible:outline-rose',
                      selected?.id === conversation.id && 'bg-paper-2',
                    )}
                    onClick={() => setSelected(conversation)}
                  >
                    <PersonPhoto name={name} seed={conversation.studentAccountId ?? conversation.id} size={46} />
                    <span className="min-w-0 flex-1">
                      <span className="flex items-baseline justify-between gap-2.5">
                        <strong className="min-w-0 [overflow-wrap:anywhere]">{name}</strong>
                        {last && (
                          <time dateTime={last.createdAt} className="shrink-0 text-[13px] text-ink-2">
                            {new Date(last.createdAt).toLocaleDateString('en-GB', { day: 'numeric', month: 'short' })}
                          </time>
                        )}
                      </span>
                      {last && (
                        <span dir="auto" className="block truncate text-sm text-ink-2">
                          {last.side === 'CLUB' ? 'Club: ' : ''}
                          {last.body}
                        </span>
                      )}
                      {conversation.readOnly && (
                        <span className="mt-1 inline-block rounded-full bg-paper-2 px-2 py-0.5 text-xs">Read-only</span>
                      )}
                    </span>
                    {conversation.unreadCount > 0 && (
                      <span
                        aria-label={`${conversation.unreadCount} unread messages`}
                        className="shrink-0 rounded-full bg-rose px-2.5 py-0.5 text-[13px] font-semibold text-paper"
                      >
                        {conversation.unreadCount > 99 ? '99+' : conversation.unreadCount}
                      </span>
                    )}
                  </button>
                </li>
              )
            })}
          </ul>
        )}
        {!conversations.error && conversations.data && pageCount > 1 && (
          <div className="mt-3 flex items-center justify-between gap-3">
            <button type="button" disabled={page <= 1} className={quiet} onClick={() => setPage(current => current - 1)}>
              Previous
            </button>
            <span className="text-xs text-ink-2">Page {page} of {pageCount}</span>
            <button type="button" disabled={page >= pageCount} className={quiet} onClick={() => setPage(current => current + 1)}>
              Next
            </button>
          </div>
        )}
      </div>

      <section aria-label="Conversation" className={cx('min-w-0', !selected && 'hidden lg:block')}>
        {selected ? (
          <>
            <button
              type="button"
              aria-label="Back to messages"
              title="Back to messages"
              className="ml-4 mt-4 grid size-11 place-items-center rounded-full border border-ink/25 sm:ml-5"
              onClick={closeConversation}
            >
              <ArrowLeft size={17} />
            </button>
            <MessagingConversation
              key={selected.id}
              accessToken={accessToken}
              context={{ side: 'CLUB', clubId }}
              conversationId={selected.id}
              onChanged={onChanged}
            />
          </>
        ) : (
          <p className="grid h-full min-h-64 place-items-center p-6 text-center text-ink-2">
            Choose a conversation to read it and reply.
          </p>
        )}
      </section>
    </div>
  )
}
