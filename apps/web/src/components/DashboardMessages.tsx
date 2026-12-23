import {
  useEffect,
  useState,
} from 'react'

import {
  ArrowLeft,
  Mail,
} from 'lucide-react'

import {
  useMessagingConversations,
} from '../hooks/useMessagingResources'

import MessagingConversation from './MessagingConversation'

import type {
  ClubConversation,
} from '../api/messages.types'

type Props = {
  accessToken: string
  onChanged: () => void
}

export default function DashboardMessages(props: Props) {
  return (
    <MessagesContent
      key={props.accessToken}
      {...props}
    />
  )
}

function MessagesContent({
  accessToken,
  onChanged,
}: Props) {
  const [page, setPage] = useState(1)

  const [selected, setSelected] =
    useState<ClubConversation | null>(null)

  const conversations = useMessagingConversations(
    accessToken,
    { side: 'STUDENT' },
    page,
    selected === null,
  )

  const pageCount = Math.max(
    1,
    Math.ceil(
      (conversations.data?.total ?? 0) / 20,
    ),
  )

  useEffect(() => {
    if (
      conversations.data &&
      page > pageCount
    ) {
      setPage(pageCount)
    }
  }, [
    conversations.data,
    page,
    pageCount,
  ])

  if (selected) {
    return (
      <section className="rounded-3xl border border-ink/10 bg-card">
        <header className="border-b border-ink/10 p-5">
          <button
            type="button"
            onClick={() => {
              setSelected(null)
              conversations.refresh()
              onChanged()
            }}
            className="mb-3 inline-flex items-center gap-2 text-sm font-semibold hover:underline"
          >
            <ArrowLeft size={16} aria-hidden="true" />
            Back to messages
          </button>

          <h2
            dir="auto"
            className="font-display text-2xl [overflow-wrap:anywhere]"
          >
            {selected.club.name}
          </h2>
        </header>

        <MessagingConversation
          accessToken={accessToken}
          context={{ side: 'STUDENT' }}
          conversationId={selected.id}
          onChanged={onChanged}
        />
      </section>
    )
  }

  return (
    <section className="rounded-3xl border border-ink/10 bg-card p-5">
      <header className="mb-5 flex items-center gap-3">
        <span className="grid size-10 shrink-0 place-items-center rounded-full bg-mint">
          <Mail size={19} aria-hidden="true" />
        </span>

        <div>
          <h2 className="font-display text-2xl">
            Messages
          </h2>

          <p className="text-xs text-ink-2">
            Your club conversations
          </p>
        </div>
      </header>

      {conversations.loading && (
        <p role="status" className="py-6 text-sm text-ink-2">
          Loading conversations…
        </p>
      )}

      {conversations.error && (
        <div className="space-y-3">
          <p
            role="alert"
            className="text-sm text-[#8a1f47]"
          >
            {conversations.error}
          </p>

          <button
            type="button"
            onClick={conversations.refresh}
            className="rounded-full border border-ink/20 px-4 py-2 text-sm font-semibold"
          >
            Retry
          </button>
        </div>
      )}

      {!conversations.error &&
        conversations.data?.items.length === 0 && (
          <div className="rounded-2xl bg-paper p-6 text-center">
            <Mail
              size={26}
              className="mx-auto mb-3 text-ink-2"
              aria-hidden="true"
            />

            <p className="font-semibold">
              No conversations yet
            </p>

            <p className="mt-2 text-sm text-ink-2">
              Contact a club from its club page
              to start a conversation.
            </p>
          </div>
        )}

      {!conversations.error &&
        conversations.data &&
        conversations.data.items.length > 0 && (
          <ul className="max-h-[min(45dvh,24rem)] space-y-2 overflow-y-auto overscroll-contain p-0.5">
            {conversations.data.items.map(conversation => (
              <li key={conversation.id}>
                <button
                  type="button"
                  onClick={() => setSelected(conversation)}
                  className={`block w-full rounded-2xl p-4 text-left transition hover:bg-paper-2 ${
                    conversation.unreadCount > 0
                      ? 'bg-paper ring-1 ring-rose/40'
                      : 'bg-paper/60'
                  }`}
                >
                  <div className="flex items-start justify-between gap-2">
                    <p
                      dir="auto"
                      className="min-w-0 font-semibold [overflow-wrap:anywhere]"
                    >
                      {conversation.club.name}
                    </p>

                    {conversation.unreadCount > 0 && (
                      <span
                        aria-label={`${conversation.unreadCount} unread messages`}
                        className="shrink-0 rounded-full bg-rose px-2 py-1 text-xs font-bold text-ink"
                      >
                        {conversation.unreadCount > 99
                          ? '99+'
                          : conversation.unreadCount}
                      </span>
                    )}
                  </div>

                  <p
                    dir="auto"
                    className="mt-1 line-clamp-2 text-sm text-ink-2 [overflow-wrap:anywhere]"
                  >
                    {conversation.lastMessage
                      ? `${
                          conversation.lastMessage.side === 'STUDENT'
                            ? 'You: '
                            : ''
                        }${conversation.lastMessage.body}`
                      : 'No messages yet'}
                  </p>

                  {conversation.lastMessage && (
                    <time
                      dateTime={
                        conversation.lastMessage.createdAt
                      }
                      className="mt-2 block text-xs text-ink-2"
                    >
                      {new Date(
                        conversation.lastMessage.createdAt,
                      ).toLocaleString()}
                    </time>
                  )}

                  {conversation.readOnly && (
                    <span className="mt-2 inline-block rounded-full bg-ink/10 px-2 py-1 text-xs font-semibold">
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
          <div className="mt-5 flex items-center justify-between gap-2">
            <button
              type="button"
              disabled={
                conversations.loading ||
                page <= 1
              }
              onClick={() => setPage(current => current - 1)}
              className="rounded-full border border-ink/20 px-3 py-2 text-xs font-semibold disabled:opacity-30"
            >
              Previous
            </button>

            <span className="text-xs text-ink-2">
              Page {page} of {pageCount}
            </span>

            <button
              type="button"
              disabled={
                conversations.loading ||
                page >= pageCount
              }
              onClick={() => setPage(current => current + 1)}
              className="rounded-full border border-ink/20 px-3 py-2 text-xs font-semibold disabled:opacity-30"
            >
              Next
            </button>
          </div>
        )}
    </section>
  )
}