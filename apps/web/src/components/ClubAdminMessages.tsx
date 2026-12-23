import { useEffect, useLayoutEffect, useState } from 'react'
import type { ClubConversation } from '../api/messages.types'
import { useMessagingConversations } from '../hooks/useMessagingResources'
import MessagingConversation from './MessagingConversation'
import { EventApiError } from '../api/events'
import { clearMessagingScope } from '../api/messagingPending'
type Props = {
  accessToken: string
  clubId: string
  onChanged?: () => void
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
}: Props) {
  const [page, setPage] = useState(1)

  const [selected, setSelected] =
    useState<ClubConversation | null>(null)


  const conversations = useMessagingConversations(
    accessToken,
    { side: 'CLUB', clubId },
    page,
   selected === null,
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

  if (selected) {
    return (
      <section className="rounded-2xl border border-ink/10 bg-card p-5">
        <button
          type="button"
          className="mb-4 text-sm font-semibold text-plum"
          onClick={() => {
            setSelected(null)
            conversations.refresh()
            onChanged?.()
          }}
        >
          ← Back to messages
        </button>

        <MessagingConversation
          accessToken={accessToken}
          context={{ side: 'CLUB', clubId }}
          conversationId={selected.id}
          onChanged={onChanged}
        />
      </section>
    )
  }

  return (
   <section className="min-w-0 max-w-full rounded-2xl border border-ink/10 bg-card p-5">
      <h3 className="font-display text-2xl">
        Student messages
      </h3>

      <p className="mb-4 text-sm text-ink-2">
        Conversations initiated by students.
      </p>

      {conversations.loading && !conversations.data && (
        <p role="status" className="text-sm text-ink-2">
          Loading messages…
        </p>
      )}

      {conversations.error && (
        <div role="alert" className="rounded-xl bg-rose-soft p-4">
          <p className="text-sm">
            {conversations.error}
          </p>

          <button
            type="button"
            className="mt-2 text-sm font-semibold"
            onClick={conversations.refresh}
          >
            Retry
          </button>
        </div>
      )}

      {!conversations.error &&
        conversations.data?.items.length === 0 && (
          <p className="rounded-xl bg-paper p-5 text-sm text-ink-2">
            No student messages yet.
          </p>
        )}

      {!conversations.error &&
        conversations.data &&
        conversations.data.items.length > 0 && (
          <ul className="space-y-2">
            {conversations.data.items.map(conversation => (
              <li key={conversation.id}>
                <button
                  type="button"
                  className="w-full rounded-xl border border-ink/10 p-4 text-start hover:bg-paper focus-visible:outline-2 focus-visible:outline-plum"
                  onClick={() => setSelected(conversation)}
                >
                  <div className="flex items-center justify-between gap-3">
                    <span className="min-w-0 break-words font-semibold">
                      {conversation.studentDisplayName || 'Student'}
                    </span>

                    {conversation.unreadCount > 0 && (
                      <span
                        aria-label={`${conversation.unreadCount} unread messages`}
                        className="shrink-0 rounded-full bg-rose-soft px-2 py-1 text-xs font-bold"
                      >
                        {conversation.unreadCount > 99
                          ? '99+'
                          : conversation.unreadCount}
                      </span>
                    )}
                  </div>

                  {conversation.lastMessage && (
                    <>
                      <p
                        dir="auto"
                        className="mt-2 truncate text-sm text-ink-2"
                      >
                       {conversation.lastMessage.side === 'CLUB'
                        ? 'Club: '
                        : ''}
                        {conversation.lastMessage.body}
                      </p>

                      <p className="mt-1 text-xs text-ink-2">
                        {new Date(
                          conversation.lastMessage.createdAt,
                        ).toLocaleString()}
                      </p>
                    </>
                  )}

                  {conversation.readOnly && (
                    <span className="mt-2 inline-block rounded-full bg-paper-2 px-2 py-1 text-xs">
                      Read-only
                    </span>
                  )}
                </button>
              </li>
            ))}
          </ul>
        )}

      {!conversations.error &&
        conversations.data &&
        pageCount > 1 && (
          <div className="mt-4 flex items-center justify-between gap-3">
            <button
              type="button"
              disabled={page <= 1}
              className="text-sm font-semibold disabled:opacity-40"
              onClick={() => setPage(current => current - 1)}
            >
              Previous
            </button>

            <span className="text-xs text-ink-2">
              Page {page} of {pageCount}
            </span>

            <button
              type="button"
              disabled={page >= pageCount}
              className="text-sm font-semibold disabled:opacity-40"
              onClick={() => setPage(current => current + 1)}
            >
              Next
            </button>
          </div>
        )}
    </section>
  )
}