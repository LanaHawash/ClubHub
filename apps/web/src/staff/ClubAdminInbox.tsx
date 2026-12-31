import EmptyScene from '../components/EmptyScene'
import { useEffect, useRef, useState } from 'react'
import { Check, Users, X } from 'lucide-react'
import {
  acceptEventInvitation,
  declineEventInvitation,
  getEventInvitations,
  EventApiError,
} from '../api/events'

import EventRevisionInbox from './EventRevisionInbox'

import type {
  EventInvitation,
  ManagementEvent,
} from '../api/events.types'
import DashboardNotifications from '../components/DashboardNotifications'

import {
  useEventNotifications,
} from '../hooks/useEventNotifications'

import {
  formatEventDate,
  formatEventTime,
  formatEventDeadline,
} from '../utils/eventDates'
import { useConfirmation } from '../components/ConfirmationProvider'
import type { ClubConversation } from '../api/messages.types'
import type { EventNotification } from '../api/eventParticipation.types'
import type { InboxTab } from '../utils/clubAdminNavigation'
import { AdminHead, Choice, DateTile } from './ClubAdminUI'
import { Btn, Chip } from './EventAdminUI'
import { inputCls } from '../utils/uiStyles'
import ExpandedMessagingInbox from '../components/ExpandedMessagingInbox'
type Props = {
  accessToken: string
  accountId: string
  clubId: string
  messagingAccessDenied: boolean
  onMessagingChanged: () => void
  notifications: ReturnType<typeof useEventNotifications>
  unreadMessages: number | null
  initialTab?: InboxTab
  initialConversation?: ClubConversation | null
  initialNotification?: EventNotification | null
  onEditEvent: (event: ManagementEvent) => void
}

const statusStyle = {
  PENDING: 'bg-butter text-ink',
  ACCEPTED: 'bg-mint text-[#16342a]',
  DECLINED: 'bg-rose-soft text-[#6e1630]',
}

const statusLabel = {
  PENDING: 'Pending',
  ACCEPTED: 'Accepted',
  DECLINED: 'Declined',
}

export default function ClubAdminInbox({
  accessToken,
  accountId,
  clubId,
  messagingAccessDenied,
  onMessagingChanged,
  notifications,
  unreadMessages,
  initialTab = 'messages',
  initialConversation,
  initialNotification,
  onEditEvent,
}: Props) {
  const confirmAction = useConfirmation()
  const [tab, setTab] = useState<InboxTab>(initialTab)
  const [changeCount, setChangeCount] = useState(0)


  const [invitations, setInvitations] =
    useState<EventInvitation[]>([])

  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  const [actionError, setActionError] = useState('')
  const [retry, setRetry] = useState(0)

  const [openId, setOpenId] =
    useState<string | null>(null)

  const [decliningId, setDecliningId] =
    useState<string | null>(null)

  const [note, setNote] = useState('')

  const [busyId, setBusyId] =
    useState<string | null>(null)

  const lock = useRef(false)
  const generation = useRef(0)

  useEffect(() => {
    const controller = new AbortController()

    let inProgress = false

    async function load() {
      if (
        controller.signal.aborted ||
        inProgress ||
        lock.current
      ) {
        return
      }

      inProgress = true

      const requestGeneration = generation.current

      try {
        const collected: EventInvitation[] = []

        let page = 1
        const limit = 100
        let total = 0

        do {
          const result = await getEventInvitations(
            accessToken,
            clubId,
            { page, limit },
            controller.signal,
          )

          collected.push(...result.items)
          total = result.total
          page += 1

          if (result.items.length === 0) break
        } while (
          collected.length < total &&
          !controller.signal.aborted
        )

        if (
          !controller.signal.aborted &&
          requestGeneration === generation.current &&
          !lock.current
        ) {
          setInvitations(
            Array.from(
              new Map(
                collected.map(item => [item.id, item]),
              ).values(),
            ),
          )

          setError('')
        }
      } catch (cause) {
        if (
          !controller.signal.aborted &&
          requestGeneration === generation.current
        ) {
          setError(
            cause instanceof Error
              ? cause.message
              : 'Unable to load invitations.',
          )
        }
      } finally {
        inProgress = false

        if (!controller.signal.aborted) {
          setLoading(false)
        }
      }
    }

    void load()

    const interval = window.setInterval(() => {
      if (document.visibilityState === 'visible') {
        void load()
      }
    }, 15000)

    function onFocus() {
      void load()
    }

    window.addEventListener('focus', onFocus)

    return () => {
      controller.abort()
      window.clearInterval(interval)
      window.removeEventListener('focus', onFocus)
    }
  }, [accessToken, clubId, retry])

  const pendingCount = invitations.filter(
    item =>
      item.status === 'PENDING' &&
      item.event.permissions.canRespond,
  ).length

  async function respond(
    invitation: EventInvitation,
    accept: boolean,
  ) {
    if (
      lock.current ||
      error ||
      !invitation.event.permissions.canRespond ||
      invitation.clubId !== clubId
    ) {
      return
    }

    lock.current = true
    generation.current += 1

    setBusyId(invitation.id)
    setActionError('')

    try {
      const updated = accept
        ? await acceptEventInvitation(
            accessToken,
            invitation.event.id,
            clubId,
            invitation.event.revision,
          )
        : await declineEventInvitation(
            accessToken,
            invitation.event.id,
            clubId,
            invitation.event.revision,
            note.trim() || undefined,
          )

      const collaboration = updated.collaborators.find(
        item => item.clubId === clubId,
      )

      setInvitations(previous =>
        previous.map(item =>
          item.id === invitation.id
            ? {
                ...item,
                event: updated,
                status:
                  collaboration?.status ??
                  (accept ? 'ACCEPTED' : 'DECLINED'),
                acceptedRevision:
                  collaboration?.acceptedRevision ?? null,
                respondedAt:
                  collaboration?.respondedAt ?? null,
                responseNote:
                  collaboration?.responseNote ?? null,
              }
            : item,
        ),
      )

      setDecliningId(null)
      setNote('')
    } catch (cause) {
      setActionError(
        cause instanceof EventApiError &&
        cause.status === 409
          ? 'The proposal has changed. Review the latest version before responding again.'
          : cause instanceof Error
            ? cause.message
            : 'Unable to respond to invitation.',
      )

      setDecliningId(null)
      setOpenId(null)
    } finally {
      lock.current = false
      setBusyId(null)
      setRetry(n => n + 1)
    }
  }

  return (
    <>
      <AdminHead eyebrow="Inbox" title="Messages and" em="news" />

      <div role="group" aria-label="Inbox sections" className="mb-4 mt-6 flex flex-wrap gap-2.5">
        <Choice
          active={tab === 'messages'}
          count={messagingAccessDenied ? 0 : unreadMessages}
          countLabel="unread"
          onClick={() => setTab('messages')}
        >
          Messages
        </Choice>
        <Choice active={tab === 'notifications'} count={notifications.unreadCount} countLabel="unread"
          onClick={() => setTab('notifications')}>
          Notifications
        </Choice>
        <Choice active={tab === 'invitations'} count={pendingCount} countLabel="to answer"
          onClick={() => setTab('invitations')}>
          Invitations
        </Choice>
        <Choice active={tab === 'changes'} count={changeCount} countLabel="to answer"
          onClick={() => setTab('changes')}>
          Event changes
        </Choice>
      </div>

      {/* Every section stays mounted, so a half-written reply survives a tab change. */}
      <section hidden={tab !== 'messages'}>
       <h2 className="sr-only">Club messages</h2>
        {messagingAccessDenied ? (
          <div role="alert" className="rounded-[26px] border border-rose/30 bg-card p-6">
            <p className="font-semibold text-[#6e1630]">
              You no longer have access to this club's messages.
            </p>
          </div>
        ) : (
         <ExpandedMessagingInbox
          accessToken={accessToken}
          accountId={accountId}
          scope={{
            context: 'CLUB_ADMIN',
            clubId,
          }}
          onChanged={onMessagingChanged}
          initialConversation={initialConversation}
        />
        )}
      </section>

      <section hidden={tab !== 'notifications'}>
        <h2 className="sr-only">Notifications</h2>
        <DashboardNotifications
          key={`admin-notifications:${clubId}`}
          accessToken={accessToken}
          notifications={notifications}
          context={{ mode: 'club-admin', clubId, onEditEvent }}
          initialNotification={initialNotification}
        />
      </section>

      <section hidden={tab !== 'changes'}>
        <EventRevisionInbox
          key={JSON.stringify([accessToken, clubId])}
          accessToken={accessToken}
          clubId={clubId}
          onCount={setChangeCount}
        />
      </section>

      <section hidden={tab !== 'invitations'}>
        <h2 className="sr-only">Invitations</h2>
      {loading && (
        <p role="status" className="mb-8 text-sm text-ink-2">
          Loading collaboration invitations…
        </p>
      )}

      {error && (
        <div
          role="alert"
          className="mb-8 rounded-2xl border border-rose/30 bg-card p-5"
        >
          <p className="text-sm text-[#6e1630]">
            {error}
          </p>

          <Btn
            size="sm"
            v="ghost"
            className="mt-3"
            onClick={() => setRetry(n => n + 1)}
          >
            Retry
          </Btn>
        </div>
      )}

      {actionError && (
        <p
          role="alert"
          className="mb-4 text-sm font-semibold text-[#6e1630]"
        >
          {actionError}
        </p>
      )}

      {!loading && !error && invitations.length === 0 && (
        <EmptyScene
          scene="door"
          title="The door is open"
          text="No invitations from other clubs."
        />
      )}

      {invitations.length > 0 && (
        <section className="mb-8">

          <ul className="space-y-3">
            {invitations.map(invitation => {
              const e = invitation.event
              const open = openId === invitation.id
              const declining =
                decliningId === invitation.id

              const canRespond =
                invitation.status === 'PENDING' &&
                e.permissions.canRespond

              const busy = busyId === invitation.id

              return (
                <li
                  key={invitation.id}
                  className="rounded-[26px] border border-ink/10 bg-card p-6"
                >
                  <div className="flex flex-wrap items-center gap-4">
                    <DateTile eventId={e.id} date={e.startsAt ?? e.startDate} size={84} />
                    <div className="min-w-0 flex-[1_1_260px]">
                      <Chip className={statusStyle[invitation.status]}>
                        {statusLabel[invitation.status]}
                      </Chip>
                      <p className="mt-2 text-ink-2">
                        <strong className="text-rose">{e.club.name}</strong> invited you to co-host
                      </p>
                      <h3 className="mt-1 break-words font-display text-[32px] leading-none">{e.title}</h3>
                      <p className="mt-1.5 text-sm text-ink-2">
                        {formatEventDate(e)}, {formatEventTime(e)}
                        {' · '}
                        {e.location || (e.deliveryMode === 'ONLINE' ? 'Online' : 'In person')}
                      </p>
                    </div>
                    <Btn
                      size="sm"
                      v="ghost"
                      aria-expanded={open}
                      disabled={busyId !== null}
                      onClick={() => {
                        setOpenId(
                          open ? null : invitation.id,
                        )

                        setDecliningId(null)
                        setNote('')
                        setActionError('')
                      }}
                    >
                      {open ? 'Close' : 'Review proposal'}
                    </Btn>
                  </div>

                  {open && (
                    <div className="anim-rise mt-5 border-t border-ink/10 pt-5">
                      <div className="grid gap-5 sm:grid-cols-[1fr_1.5fr]">
                        {e.imageUrl ? (
                          <img
                            src={e.imageUrl}
                            alt=""
                            className="aspect-video w-full rounded-2xl object-cover"
                          />
                        ) : (
                          <div className="grid aspect-video place-items-center rounded-2xl bg-paper-2 text-ink-2">
                            <Users size={28} />
                          </div>
                        )}

                        <div className="min-w-0">
                          <h3 className="font-display text-3xl leading-tight">
                            {e.title}
                          </h3>

                          <p className="mt-2 text-sm font-semibold">
                            Organized by {e.club.name}
                          </p>

                          <p className="mt-3 whitespace-pre-wrap break-words rounded-2xl bg-paper p-4 text-sm leading-relaxed">
                            {e.description ||
                              'No description provided.'}
                          </p>
                        </div>
                      </div>

                      <dl className="mt-5 grid gap-4 rounded-2xl bg-paper p-4 text-sm sm:grid-cols-2">
                        <div>
                          <dt className="text-ink-2">
                            Event type
                          </dt>
                          <dd className="font-semibold capitalize">
                            {e.category
                              .toLowerCase()
                              .replaceAll('_', ' ')}
                          </dd>
                        </div>

                        <div>
                          <dt className="text-ink-2">
                            Starts
                          </dt>
                          <dd className="font-semibold">
                            {formatEventDate(e)}
                            {' · '}
                            {formatEventTime(e)}
                          </dd>
                        </div>

                        <div>
                          <dt className="text-ink-2">
                            Ends
                          </dt>
                          <dd className="font-semibold">
                            {formatEventDeadline(e.endsAt)}
                          </dd>
                        </div>

                        <div>
                          <dt className="text-ink-2">
                            Location
                          </dt>
                          <dd className="font-semibold">
                            {e.location || 'Location TBA'}
                          </dd>
                        </div>

                        <div>
                          <dt className="text-ink-2">
                            Seats
                          </dt>
                          <dd className="font-semibold">
                            {!e.registrationOpen
                              ? 'Registration not required'
                              : e.capacity ?? 'Unlimited'}
                          </dd>
                        </div>

                        <div>
                          <dt className="text-ink-2">
                            Registration closes
                          </dt>
                          <dd className="font-semibold">
                            {e.registrationOpen
                              ? formatEventDeadline(
                                  e.registrationDeadlineAt,
                                )
                              : 'Not applicable'}
                          </dd>
                        </div>

                        <div>
                          <dt className="text-ink-2">
                            Fee
                          </dt>
                          <dd className="font-semibold">
                            {e.isFree ? (
                              'Free'
                            ) : (
                              <>
                                <span className="block">
                                  Members: {e.memberFee} ILS
                                </span>

                                {e.eligibility !==
                                  'CLUB_MEMBERS' && (
                                  <span className="block">
                                    Nonmembers: {e.nonMemberFee} ILS
                                  </span>
                                )}
                              </>
                            )}
                          </dd>
                        </div>

                        <div>
                          <dt className="text-ink-2">
                            Certificate
                          </dt>
                          <dd className="font-semibold">
                            {e.issuesCertificate
                              ? 'Issues a certificate'
                              : 'No certificate'}
                          </dd>
                        </div>

                        <div className="sm:col-span-2">
                          <dt className="text-ink-2">
                            Eligibility
                          </dt>

                          <dd className="font-semibold">
                            {e.eligibility ===
                            'CLUB_MEMBERS'
                              ? 'Participating club members only'
                              : 'Membership not required'}

                            {[
                              ...e.eligibleFaculties,
                              ...e.eligibleMajors,
                            ].length > 0 ? (
                              <span className="mt-1 block">
                                {[
                                  ...e.eligibleFaculties,
                                  ...e.eligibleMajors,
                                ]
                                  .map(item => item.name)
                                  .join(' · ')}
                              </span>
                            ) : (
                              <span className="mt-1 block">
                                Any major
                              </span>
                            )}
                          </dd>
                        </div>

                        <div className="sm:col-span-2">
                          <dt className="text-ink-2">
                            Invited clubs
                          </dt>

                          <dd className="mt-2 flex flex-wrap gap-2">
                            {e.collaborators.map(item => (
                              <Chip
                                key={item.id}
                                className="bg-lilac text-plum"
                              >
                                {item.club.name}
                                {' · '}
                                {statusLabel[item.status]}
                              </Chip>
                            ))}
                          </dd>
                        </div>
                      </dl>

                      {invitation.responseNote && (
                        <p className="mt-4 whitespace-pre-wrap rounded-xl bg-paper p-3 text-sm">
                          {invitation.responseNote}
                        </p>
                      )}

                      {canRespond && !declining && (
                        <div className="mt-5 flex flex-wrap gap-2">
                          <Btn
                            size="sm"
                            disabled={
                              busyId !== null || !!error
                            }
                            onClick={async () => {
  if (
    await confirmAction(`Your club joins ${e.title} as a co-host.`, {
    kind: 'good',
    character: 'party',
    title: 'Host this event together?',
    cancelLabel: 'Not now',
    confirmLabel: 'Accept',
    name: e.title,
  })
  ) {
    void respond(invitation, true)
  }
}}
                          >
                            <Check size={15} />
                            {busy ? 'Responding…' : 'Accept'}
                          </Btn>

                          <Btn
                            size="sm"
                            v="ghost"
                            disabled={
                              busyId !== null || !!error
                            }
                            onClick={() => {
                              setDecliningId(invitation.id)
                              setNote('')
                            }}
                          >
                            <X size={15} />
                            Decline
                          </Btn>
                        </div>
                      )}

                      {canRespond && declining && (
                        <div className="mt-5 rounded-2xl bg-paper p-4">
                          <label className="block text-sm font-semibold">
                            Reason for declining (optional)

                            <textarea
                              className={
                                inputCls +
                                ' mt-2 min-h-24'
                              }
                              value={note}
                              maxLength={500}
                              disabled={busy}
                              onChange={ev =>
                                setNote(ev.target.value)
                              }
                            />
                          </label>

                          <div className="mt-3 flex flex-wrap gap-2">
                            <Btn
                              size="sm"
                              v="rose"
                              disabled={busy || !!error}
                              onClick={() =>
                                void respond(invitation, false)
                              }
                            >
                              Confirm decline
                            </Btn>

                            <Btn
                              size="sm"
                              v="ghost"
                              disabled={busy}
                              onClick={() => {
                                setDecliningId(null)
                                setNote('')
                              }}
                            >
                              Cancel
                            </Btn>
                          </div>
                        </div>
                      )}

                      {!canRespond && (
                        <p className="mt-4 text-sm text-ink-2">
                          {invitation.status === 'ACCEPTED'
                            ? 'Your club has accepted this proposal.'
                            : invitation.status === 'DECLINED'
                              ? 'Your club declined this invitation.'
                              : 'This invitation cannot currently be answered.'}
                        </p>
                      )}
                    </div>
                  )}
                </li>
              )
            })}
          </ul>
        </section>
      )}

      </section>
    </>
  )
}
