import {
  useEffect,
  useRef,
  useState,
} from 'react'

import { ArrowLeft } from 'lucide-react'

import { cx } from '../utils/uiStyles'
import { ClubTile } from './DashboardParts'
import EmptyScene from './EmptyScene'
import Cans from './regulars/Cans'
import ExpandedMessagingConversation from './ExpandedMessagingConversation'

import {
  useStaffConversations,
  useStaffRecipients,
  useClubGroups,
} from '../hooks/useExpandedMessagingResources'
import {
  clearMessagingScope,
} from '../api/messagingPending'
import {
  openStaffConversation,
  expandedConversationKey,
  type ExpandedConversationTarget,
} from '../api/expanded-messaging-actions'

import type {
  StaffMessagingScope,
  StaffRecipient,
  ClubGroupContext,
} from '../api/expanded-messaging.types'
import MessagingConversation from './MessagingConversation'

import {
  useMessagingConversations,
} from '../hooks/useMessagingResources'

import type {
  ClubConversation,
  MessagingContext,
} from '../api/messages.types'
type Props = {
  accessToken: string
  accountId: string
  scope: StaffMessagingScope
  onChanged?: () => void
  initialConversation?: ClubConversation | null
  /** The student's side panel: one fixed height, contacts fold to a rail. */
  panel?: boolean
}

type ContactClubTarget = {
  kind: 'CONTACT_CLUB'
  conversationId: string
  context: MessagingContext
}

type InboxTarget =
  | ExpandedConversationTarget
  | ContactClubTarget

type InboxItem = {
  key: string
  title: string
  subtitle: string
  target: InboxTarget
  unreadCount: number
  lastMessage: string | null
  updatedAt: string | null
  readOnly?: boolean
  clubId?: string
}

type Selection = {
  target: InboxTarget
  title: string
}

function inboxTargetKey(target: InboxTarget) {
  if (target.kind === 'CONTACT_CLUB') {
    return JSON.stringify([
      target.kind,
      target.context.side,
      target.context.clubId,
      target.conversationId,
    ])
  }

  return expandedConversationKey(target)
}

function ContactTile({ item, active = false }: { item: InboxItem; active?: boolean }) {
  const person = item.target.kind === 'PRIVATE'
  return (
    <ClubTile
      id={item.target.kind === 'CONTACT_CLUB'
        ? item.clubId ?? item.key
        : item.target.kind === 'GROUP'
          ? item.target.clubId
          : item.key}
      name={item.title}
      className={cx(
        'size-11 text-[15px]',
        person ? 'rounded-full' : 'rounded-[14px]',
        active && 'shadow-[0_0_0_3px_var(--color-card),0_0_0_5px_var(--color-rose)]',
      )}
    />
  )
}

function contextLabel(
  context: StaffMessagingScope['context'],
) {
  switch (context) {
    case 'STUDENT':
      return 'Student'
    case 'CLUB_ADMIN':
      return 'Club administrator'
    case 'SUPERVISOR':
      return 'Supervisor'
    case 'DEANSHIP':
      return 'Deanship'
  }
}

export default function ExpandedMessagingInbox(
  props: Props,
) {
  return (
    <InboxContent
      key={JSON.stringify([
        props.accessToken,
        props.accountId,
        props.scope.context,
        props.scope.clubId,
      ])}
      {...props}
    />
  )
}

function InboxContent({
  accessToken,
  accountId,
  scope,
  onChanged,
  initialConversation = null,
  panel = false,
}: Props) {
  const [page, setPage] = useState(1)

 const contactContext: MessagingContext =
  scope.context === 'CLUB_ADMIN'
    ? {
        side: 'CLUB',
        clubId: scope.clubId,
      }
    : {
        side: 'STUDENT',
      }

const [contactPage, setContactPage] =
  useState(1)

const [selected, setSelected] =
  useState<Selection | null>(() => {
    if (!initialConversation) return null

    if (
      scope.context !== 'STUDENT' &&
      scope.context !== 'CLUB_ADMIN'
    ) return null

    return {
      target: {
        kind: 'CONTACT_CLUB',
        conversationId: initialConversation.id,
        context: contactContext,
      },
      title:
        scope.context === 'CLUB_ADMIN'
          ? initialConversation.studentDisplayName ||
            'Student'
          : initialConversation.club.name,
    }
  })

  const [composing, setComposing] =
    useState(false)

  const [search, setSearch] = useState('')

  const [recipientCursor, setRecipientCursor] =
    useState<string | undefined>(undefined)

  const [creating, setCreating] =
    useState(false)

  const [actionError, setActionError] =
    useState<string | null>(null)

  const creatingRef = useRef(false)

  const lifetime =
    useRef<AbortController | null>(null)

  useEffect(() => {
    const controller = new AbortController()

    lifetime.current = controller

    return () => controller.abort()
  }, [])

  const canCompose =
    scope.context !== 'STUDENT'

  const canUseGroups =
    scope.context === 'STUDENT' ||
    scope.context === 'CLUB_ADMIN'

  const groupContext: ClubGroupContext =
    scope.context === 'CLUB_ADMIN'
      ? 'CLUB_ADMIN'
      : 'STUDENT'

  const conversations =
    useStaffConversations(
      accessToken,
      scope,
      page,
    )

  const groups = useClubGroups(
    accessToken,
    groupContext,
    canUseGroups,
  )
  const contactConversations =
  useMessagingConversations(
    accessToken,
    contactContext,
    contactPage,
    canUseGroups,
  )
useEffect(() => {
  const cause = contactConversations.cause as
    | { status?: number }
    | undefined

  if (
    cause?.status !== 401 &&
    cause?.status !== 403
  ) {
    return
  }

  clearMessagingScope(
    accessToken,
    contactContext.side,
    contactContext.clubId,
  )

  setSelected(current =>
    current?.target.kind === 'CONTACT_CLUB'
      ? null
      : current,
  )
}, [
  accessToken,
  contactContext.side,
  contactContext.clubId,
  contactConversations.cause,
])
const contactPageCount = Math.max(
  1,
  Math.ceil(
    (contactConversations.data?.total ?? 0) / 20,
  ),
)

useEffect(() => {
  if (
    contactConversations.data &&
    contactPage > contactPageCount
  ) {
    setContactPage(contactPageCount)
  }
}, [
  contactConversations.data,
  contactPage,
  contactPageCount,
])

  const recipients = useStaffRecipients(
    accessToken,
    scope,
    search,
    recipientCursor,
    composing && canCompose,
  )

  const privateItems: InboxItem[] =
    (conversations.error
      ? []
      : conversations.data?.items ?? []
    ).map(conversation => {
      const target: ExpandedConversationTarget = {
        kind: 'PRIVATE',
        conversationId: conversation.id,
        scope,
      }

      return {
        key: expandedConversationKey(target),
        title: conversation.recipient.displayName,
        subtitle:
          conversation.recipient.club?.name ??
          contextLabel(
            conversation.recipient.context,
          ),
        target,
        unreadCount: conversation.unreadCount,
        lastMessage:
          conversation.lastMessage?.body ?? null,
        updatedAt: conversation.updatedAt,
      }
    })

  const groupItems: InboxItem[] =
    (groups.error
      ? []
      : groups.data?.items ?? []
    )
      .filter(group =>
        scope.context !== 'CLUB_ADMIN' ||
        group.club.id === scope.clubId,
      )
      .map(group => {
        const target: ExpandedConversationTarget = {
          kind: 'GROUP',
          clubId: group.club.id,
          context: groupContext,
        }

        return {
          key: expandedConversationKey(target),
          title: group.club.name,
          subtitle: 'Club group',
          target,
          unreadCount: group.unreadCount,
          lastMessage:
            group.lastMessage?.body ?? null,
          updatedAt:
            group.lastMessage?.createdAt ?? null,
        }
      })

 const contactItems: InboxItem[] =
  (!canUseGroups || contactConversations.error
    ? []
    : contactConversations.data?.items ?? []
  ).map(conversation => {
    const target: ContactClubTarget = {
      kind: 'CONTACT_CLUB',
      conversationId: conversation.id,
      context: contactContext,
    }

    return {
      key: inboxTargetKey(target),
      title:
        scope.context === 'CLUB_ADMIN'
          ? conversation.studentDisplayName ||
            'Student'
          : conversation.club.name,
      subtitle:
        scope.context === 'CLUB_ADMIN'
          ? 'Student inquiry'
          : 'Contact Club',
      target,
      unreadCount: conversation.unreadCount,
     lastMessage: conversation.lastMessage
  ? `${
      conversation.lastMessage.side ===
      contactContext.side
        ? contactContext.side === 'STUDENT'
          ? 'You: '
          : 'Club: '
        : ''
    }${conversation.lastMessage.body}`
  : null,
      updatedAt:
        conversation.lastMessage?.createdAt ??
        conversation.updatedAt,
      readOnly: conversation.readOnly,
      clubId: conversation.club.id,
    }
  })

const items = [
  ...contactItems,
  ...privateItems,
  ...groupItems,
].sort((a, b) => {
    const first = a.updatedAt
      ? Date.parse(a.updatedAt)
      : 0

    const second = b.updatedAt
      ? Date.parse(b.updatedAt)
      : 0

    return second - first ||
      a.title.localeCompare(b.title)
  })

  function refresh() {
  conversations.refresh()

  if (canUseGroups) {
    groups.refresh()
    contactConversations.refresh()
  }

  onChanged?.()
}

 function selectConversation(item: InboxItem) {
  if (creatingRef.current) return

  setSelected({
    target: item.target,
    title: item.title,
  })

  setComposing(false)
  setActionError(null)
}
  async function selectRecipient(
    recipient: StaffRecipient,
  ) {
    const signal = lifetime.current?.signal

    if (
      !canCompose ||
      !signal ||
      signal.aborted ||
      creatingRef.current
    ) return

    creatingRef.current = true
    setCreating(true)
    setActionError(null)

    try {
      const conversation =
        await openStaffConversation(
          accessToken,
          scope,
          recipient,
          signal,
        )

      if (signal.aborted) return

      setSelected({
        target: {
          kind: 'PRIVATE',
          conversationId: conversation.id,
          scope,
        },
        title: recipient.displayName,
      })

      setComposing(false)
      setSearch('')
      setRecipientCursor(undefined)
      setPage(1)

      refresh()
    } catch (cause) {
      if (!signal.aborted) {
        setActionError(
          cause instanceof Error
            ? cause.message
            : 'Unable to open the conversation.',
        )
      }
    } finally {
      creatingRef.current = false

      if (!signal.aborted) {
        setCreating(false)
      }
    }
  }

  const loading =
  conversations.loading ||
  (canUseGroups && groups.loading) ||
  (canUseGroups && contactConversations.loading)

const hasError =
  Boolean(conversations.error) ||
  Boolean(groups.error) ||
  Boolean(contactConversations.error)

  const listErrors = (
    <>
          {conversations.error && (
            <p role="alert" className="text-sm text-[#6e1630]">
              {conversations.error}
            </p>
          )}

          {groups.error && (
            <p role="alert" className="text-sm text-[#6e1630]">
              {groups.error}
            </p>
          )}
{contactConversations.error && (
  <p
    role="alert"
    className="text-sm text-[#6e1630]"
  >
    {contactConversations.error}
  </p>
)}
          {hasError && (
            <button
              type="button"
              onClick={refresh}
              className="text-sm font-semibold underline"
            >
              Retry
            </button>
          )}

    </>
  )

  const listPagers = (
    <>
{canUseGroups &&
  !contactConversations.error &&
  contactConversations.data &&
  contactPageCount > 1 && (
    <div className="space-y-2 border-t border-ink/10 pt-3">
      <p className="text-xs font-semibold text-ink-2">
        Contact Club conversations
      </p>

      <div className="flex items-center justify-between gap-2">
        <button
          type="button"
          disabled={
            contactPage <= 1 ||
            contactConversations.loading
          }
          onClick={() =>
            setContactPage(current =>
              Math.max(1, current - 1),
            )
          }
          className="text-sm font-semibold disabled:opacity-40"
        >
          Previous
        </button>

        <span className="text-xs text-ink-2">
          Page {contactPage} of {contactPageCount}
        </span>

        <button
          type="button"
          disabled={
            contactPage >= contactPageCount ||
            contactConversations.loading
          }
          onClick={() =>
            setContactPage(current =>
              current + 1,
            )
          }
          className="text-sm font-semibold disabled:opacity-40"
        >
          Next
        </button>
      </div>
    </div>
  )}
          {(page > 1 ||
            conversations.data?.hasMore) && (
            <div className="flex items-center justify-between gap-2 pt-2">
              <button
                type="button"
                disabled={page === 1}
                onClick={() =>
                  setPage(current =>
                    Math.max(1, current - 1),
                  )
                }
                className="text-sm font-semibold disabled:opacity-40"
              >
                Previous
              </button>

              <span className="text-xs text-ink-2">
                Private messages · Page {page}
              </span>

              <button
                type="button"
                disabled={
                  !conversations.data?.hasMore
                }
                onClick={() =>
                  setPage(current => current + 1)
                }
                className="text-sm font-semibold disabled:opacity-40"
              >
                Next
              </button>
            </div>
          )}
    </>
  )

  if (panel) {
    const talking = selected && (
      selected.target.kind === 'CONTACT_CLUB' ? (
        <>
          <h3 className="text-[17px] font-bold leading-tight [overflow-wrap:anywhere]">
            {selected.title}
          </h3>
          <div className="mt-2 min-h-0 flex-1">
            <MessagingConversation
              key={inboxTargetKey(selected.target)}
              panel
              accessToken={accessToken}
              context={selected.target.context}
              conversationId={selected.target.conversationId}
              onChanged={refresh}
            />
          </div>
        </>
      ) : (
        <ExpandedMessagingConversation
          panel
          accessToken={accessToken}
          accountId={accountId}
          target={selected.target}
          title={selected.title}
          onChanged={refresh}
        />
      )
    )

    return (
      <section className="student-panel flex min-w-0 flex-col overflow-hidden rounded-[26px] border border-ink/10 bg-card p-5">
        {selected ? (
          <div className="anim-rise flex min-h-0 flex-1 gap-3.5">
            <div className="no-scrollbar -mx-1.5 -mt-1.5 flex w-[62px] shrink-0 flex-col items-center gap-3 overflow-y-auto overscroll-contain px-1.5 pb-1.5 pt-1.5">
              <button
                type="button"
                aria-label="Back to messages"
                title="Back to messages"
                onClick={() => {
                  setSelected(null)
                  setActionError(null)
                  refresh()
                }}
                className="grid size-11 shrink-0 place-items-center rounded-full border border-ink transition hover:bg-paper-2"
              >
                <ArrowLeft size={17} aria-hidden="true" />
              </button>

              {items.map(item => {
                const active = inboxTargetKey(selected.target) === item.key
                return (
                  <button
                    key={item.key}
                    type="button"
                    aria-pressed={active}
                    aria-label={`${item.title}, ${item.subtitle}`}
                    title={`${item.title}, ${item.subtitle}`}
                    onClick={() => selectConversation(item)}
                    className="relative shrink-0"
                  >
                    <ContactTile item={item} active={active} />
                    {item.unreadCount > 0 && (
                      <span className="absolute -right-1.5 -top-1.5 min-w-5 rounded-full bg-rose px-1 text-center text-xs font-bold leading-5 text-white">
                        {item.unreadCount > 99 ? '99+' : item.unreadCount}
                      </span>
                    )}
                  </button>
                )
              })}
            </div>

            <div role="region" aria-label="Conversation" className="flex min-w-0 flex-1 flex-col">
              {talking}
            </div>
          </div>
        ) : (
          <>
            <h2 className="font-display text-[32px] leading-none">Messages</h2>

            <div className="mt-2 space-y-2 empty:hidden">{hasError && listErrors}</div>

            {loading && items.length === 0 && (
              <p role="status" className="py-3 text-sm text-ink-2">
                Loading conversations…
              </p>
            )}

            {!loading && !hasError && items.length === 0 ? (
              <EmptyScene
                scene="cans"
                bare
                className="flex-1 justify-center"
                title="No conversations yet"
              />
            ) : (
              <>
                <div
                  role="region"
                  aria-label="Conversation list"
                  tabIndex={0}
                  className="gold-scroll -mx-2 mt-2.5 min-h-0 flex-1 space-y-0.5 overflow-y-auto overscroll-contain"
                >
                  {items.map(item => (
                    <button
                      key={item.key}
                      type="button"
                      onClick={() => selectConversation(item)}
                      className="flex min-h-[60px] w-full items-center gap-3 rounded-2xl p-2 text-left transition hover:bg-paper-2"
                    >
                      <ContactTile item={item} />
                      <span className="min-w-0 flex-1 leading-tight">
                        <strong className="block truncate">{item.title}</strong>
                        <span className="block truncate text-[13px] text-ink-2">{item.subtitle}</span>
                        {item.lastMessage !== null && (
                          <span dir="auto" className="block truncate text-[13px] text-ink-2">
                            {item.lastMessage}
                          </span>
                        )}
                      </span>
                      {item.readOnly && (
                        <span className="shrink-0 rounded-full bg-paper-2 px-2.5 py-1 text-xs font-semibold">
                          Read-only
                        </span>
                      )}
                      {item.unreadCount > 0 && (
                        <span
                          aria-label={`${item.unreadCount} unread messages`}
                          className="min-w-6 shrink-0 rounded-full bg-rose px-1.5 text-center text-[13px] font-bold leading-6 text-white"
                        >
                          {item.unreadCount > 99 ? '99+' : item.unreadCount}
                        </span>
                      )}
                    </button>
                  ))}
                  <div className="space-y-2 px-2 empty:hidden">{listPagers}</div>
                </div>

                {items.length > 0 && (
                  <div className="flex items-center gap-3.5 border-t border-ink/10 pt-3">
                    <div className="w-[150px] shrink-0"><Cans /></div>
                    <p className="font-display text-[25px] leading-none">Select a conversation</p>
                  </div>
                )}
              </>
            )}
          </>
        )}
      </section>
    )
  }

  return (
    <div className="min-w-0 space-y-4">

      <div className="flex flex-wrap items-center justify-between gap-3">
        <h2 className="font-display text-2xl">
          Messages
        </h2>

        {canCompose && (
          <button
            type="button"
            disabled={creating}
            onClick={() => {
              setSelected(null)
              setComposing(true)
              setSearch('')
              setRecipientCursor(undefined)
              setActionError(null)
            }}
            className="rounded-full bg-ink px-4 py-2 text-sm font-semibold text-white disabled:opacity-50"
          >
            New message
          </button>
        )}
      </div>

      <div className="grid min-w-0 gap-4 lg:grid-cols-[minmax(240px,1fr)_minmax(0,2fr)]">

        <section
          aria-label="Conversation list"
          className={`min-w-0 space-y-3 rounded-2xl border border-ink/10 bg-card p-3 ${
            selected || composing
              ? 'hidden lg:block'
              : ''
          }`}
        >
          {listErrors}

          {loading && items.length === 0 && (
            <p role="status" className="p-3 text-sm text-ink-2">
              Loading conversations…
            </p>
          )}

          {!loading &&
            !hasError &&
            items.length === 0 && (
              <EmptyScene
                scene="cans"
                size="sm"
                bare
                title="No conversations yet"
                text="Your conversations will appear here."
              />
            )}

          {items.map(item => {
            const active =
              selected !== null &&
              inboxTargetKey(
                selected.target,
                ) === item.key

            return (
              <button
                key={item.key}
                type="button"
                aria-pressed={active}
                onClick={() =>
                  selectConversation(item)
                }
                className={`block w-full min-w-0 rounded-xl border p-3 text-left ${
                  active
                    ? 'border-ink/20 bg-mint'
                    : 'border-transparent bg-paper-2 hover:border-ink/20'
                }`}
              >
                <div className="flex items-start justify-between gap-2">
                  <span className="min-w-0 font-semibold [overflow-wrap:anywhere]">
                    {item.title}
                  </span>

                  {item.unreadCount > 0 && (
                    <span
                      aria-label={`${item.unreadCount} unread messages`}
                      className="shrink-0 rounded-full bg-ink px-2 py-1 text-xs font-semibold text-white"
                    >
                      {item.unreadCount > 99
                        ? '99+'
                        : item.unreadCount}
                    </span>
                  )}
                </div>

                <p className="mt-1 text-xs text-ink-2">
                  {item.subtitle}
                </p>
                {item.lastMessage !== null && (
  <p
    dir="auto"
    className="mt-2 truncate text-sm text-ink-2"
  >
    {item.lastMessage}
  </p>
)}

               {item.readOnly && (
                <span className="mt-2 inline-block rounded-full bg-ink/10 px-2 py-1 text-xs font-semibold">
                    Read-only
                </span>
                )}
              </button>
            )
          })}
          {listPagers}
        </section>

        <section
          aria-label="Conversation"
          className={`min-w-0 rounded-2xl border border-ink/10 bg-card ${
            !selected && !composing
              ? 'hidden lg:block'
              : ''
          }`}
        >
          {(selected || composing) && (
            <button
  type="button"
  disabled={creating}
  onClick={() => {
    setSelected(null)
    setComposing(false)
    setActionError(null)
    refresh()
  }}
  className="m-4 text-sm font-semibold underline"
>
  Back to messages
</button>
          )}

          {composing && canCompose ? (
            <div className="space-y-4 p-4 sm:p-5">
              <h3 className="font-display text-xl">
                New message
              </h3>

              <input
                aria-label="Search recipients"
                placeholder="Search recipients…"
                value={search}
                maxLength={150}
                disabled={creating}
                onChange={event => {
                  setSearch(event.target.value)
                  setRecipientCursor(undefined)
                  setActionError(null)
                }}
                className="w-full rounded-xl border border-ink/20 bg-card px-4 py-3 text-sm"
              />

              {actionError && (
                <p role="alert" className="text-sm text-[#6e1630]">
                  {actionError}
                </p>
              )}

              {recipients.error && (
                <p role="alert" className="text-sm text-[#6e1630]">
                  {recipients.error}
                </p>
              )}

              {recipients.loading && (
                <p role="status" className="text-sm text-ink-2">
                  Loading recipients…
                </p>
              )}

              {!recipients.loading &&
                !recipients.error &&
                recipients.data?.items.length === 0 && (
                  <p className="text-sm text-ink-2">
                    No eligible recipients on this page.
                  </p>
                )}

              <div className="max-h-[45dvh] space-y-2 overflow-y-auto">
                {!recipients.error &&
                  recipients.data?.items.map(
                    recipient => (
                      <button
                        key={JSON.stringify([
                          recipient.accountId,
                          recipient.scope.context,
                          recipient.scope.clubId,
                        ])}
                        type="button"
                        disabled={creating}
                        onClick={() =>
                          void selectRecipient(
                            recipient,
                          )
                        }
                        className="block w-full rounded-xl border border-ink/10 bg-paper-2 p-3 text-left hover:border-ink/30 disabled:opacity-50"
                      >
                        <span className="block font-semibold [overflow-wrap:anywhere]">
                          {recipient.displayName}
                        </span>

                        <span className="text-xs text-ink-2">
                          {contextLabel(
                            recipient.scope.context,
                          )}

                          {recipient.clubName
                            ? ` · ${recipient.clubName}`
                            : ''}
                        </span>
                      </button>
                    ),
                  )}
              </div>

              {recipients.data?.hasMore &&
                recipients.data.nextCursor && (
                  <button
                    type="button"
                    disabled={creating}
                    onClick={() =>
                      setRecipientCursor(
                        recipients.data!.nextCursor!,
                      )
                    }
                    className="text-sm font-semibold underline"
                  >
                    Next recipients
                  </button>
                )}

              {creating && (
                <p role="status" className="text-sm text-ink-2">
                  Opening conversation…
                </p>
              )}
            </div>
          ) : selected ? (
  selected.target.kind === 'CONTACT_CLUB' ? (
    <div>
      {selected.target.context.side === 'STUDENT' && (
        <h3 className="px-5 pt-5 font-display text-2xl [overflow-wrap:anywhere]">
          {selected.title}
        </h3>
      )}

      <MessagingConversation
        key={inboxTargetKey(selected.target)}
        accessToken={accessToken}
        context={selected.target.context}
        conversationId={
          selected.target.conversationId
        }
        onChanged={refresh}
      />
    </div>
  ) : (
    <ExpandedMessagingConversation
      accessToken={accessToken}
      accountId={accountId}
      target={selected.target}
      title={selected.title}
      onChanged={refresh}
    />
  )
) : (
            <EmptyScene
              scene="cans"
              size="sm"
              bare
              className="p-8"
              title="Select a conversation"
              text="Choose a conversation to view its messages."
            />
          )}
        </section>
      </div>
    </div>
  )
}