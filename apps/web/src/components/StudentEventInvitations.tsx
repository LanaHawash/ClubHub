import EmptyScene from './EmptyScene'
import {
  useCallback,
  useState,
} from 'react'

import {
  CheckCircle2,
  Clock,
  Lock,
  QrCode,
  Video,
} from 'lucide-react'

import { Modal } from './PaymentUI'
import { Chip, Eyebrow } from './FigmaUI'

import { QRCodeSVG } from 'qrcode.react'

import {
  getMyEventInvitations,
  getOwnEventInvitation,
} from '../api/events'

import {
  useEventAdminResource,
} from '../hooks/useEventAdminResource'

import {
  formatEventDate,
  formatEventTime,
} from '../utils/eventDates'

type Props = {
  recipientName?: string | null
  accessToken: string
}

function safeMeetingLink(
  value: string | null,
): string | null {
  if (!value) return null

  try {
    const url = new URL(value)

    if (
      url.protocol !== 'https:' ||
      !url.hostname ||
      url.username ||
      url.password
    ) {
      return null
    }

    return url.href
  } catch {
    return null
  }
}

export function InvitationDetails({
  recipientName,
  accessToken,
  registrationId,
  generation,
  onClose,
}: {
  recipientName?: string | null
  accessToken: string
  registrationId: string
  generation: number
  onClose: () => void
}) {
  const load = useCallback(
    (signal: AbortSignal) =>
      getOwnEventInvitation(
        accessToken,
        registrationId,
        signal,
      ),
    [accessToken, registrationId],
  )

  const {
    data,
    loading,
    error,
    refresh,
  } = useEventAdminResource(
    JSON.stringify([
      accessToken,
      registrationId,
      generation,
      'invitation-details',
    ]),
    load,
  )

  const valid =
    data?.registrationId === registrationId &&
    data?.generation === generation

  const meetingLink =
    valid && data?.kind === 'ONLINE'
      ? safeMeetingLink(data.meetingLink)
      : null

  return (
    <Modal open onClose={onClose}>
      <div className="text-center">
        <Eyebrow>
          {valid && !loading && !error && data.kind === 'QR'
            ? 'Event invite · single use'
            : 'Your invitation'}
        </Eyebrow>

        {loading && (
          <p role="status" className="text-sm">
            Loading invitation...
          </p>
        )}

        {error && (
          <div role="alert" className="text-sm">
            <p className="text-rose">
              {error}
            </p>

            <button
              type="button"
              className="mt-3 font-semibold underline"
              onClick={refresh}
            >
              Check again
            </button>
          </div>
        )}

        {data && !loading && !error && !valid && (
          <p className="text-sm text-rose">
            This invitation has changed.
            Close it and refresh your invitations.
          </p>
        )}

        {data && valid && !loading && !error && (
          <>
            <h2 className="mt-2 break-words font-display text-4xl leading-tight">
              {data.event.title}
            </h2>
            <p className="mt-1 break-words text-sm text-ink-2">
              {formatEventDate(data.event)} · {formatEventTime(data.event)}
              {data.kind === 'QR' && ` · ${data.event.location ?? 'Location not specified'}`}
            </p>

            {data.kind === 'QR' && (
              data.ready && data.qrPayload && data.shortCode ? (
                <>
                  <div className="relative mx-auto mt-6 w-fit max-w-full rounded-3xl border border-ink/10 bg-white p-5">
                    <QRCodeSVG
                      value={data.qrPayload}
                      size={208}
                      level="M"
                      marginSize={4}
                      className="h-auto max-w-full"
                    />
                  </div>
                  <p className="mt-4 font-mono text-xl tracking-widest">
                    {data.shortCode}
                  </p>
                  {recipientName && <p className="mt-1 break-words font-semibold"><bdi>{recipientName}</bdi></p>}
                  <p className="mt-4 text-sm text-ink-2">
                    Show this at the door. If the scanner fails, read the code to the organiser.
                  </p>
                </>
              ) : (
                <p className="mt-4 text-sm">Invitation credentials are unavailable.</p>
              )
            )}

            {data.kind === 'ONLINE' && (
              data.ready && meetingLink ? (
                <div className="mt-6">
                  <a
                    href={meetingLink}
                    target="_blank"
                    rel="noopener noreferrer"
                    referrerPolicy="no-referrer"
                    className="inline-flex items-center gap-2 rounded-full bg-ink px-5 py-3 text-sm font-semibold text-paper"
                  >
                    <Video size={17} />
                    Join online event
                  </a>

                  <p className="mt-3 text-xs text-ink-2">
                    This meeting link is intended for
                    confirmed participants only.
                  </p>
                </div>
              ) : (
                <p className="mt-4 text-sm text-ink-2">
                  The meeting link is not available yet. Check again later.
                </p>
              )
            )}
          </>
        )}
      </div>
    </Modal>
  )
}

export default function StudentEventInvitations({
  recipientName,
  accessToken,
}: Props) {
  const [selectedId, setSelectedId] =
    useState<string | null>(null)

  const load = useCallback(
    (signal: AbortSignal) =>
      getMyEventInvitations(
        accessToken,
        signal,
      ),
    [accessToken],
  )

  const {
    data,
    loading,
    error,
    refresh,
  } = useEventAdminResource(
    JSON.stringify([
      accessToken,
      'student-invitations',
    ]),
    load,
  )

  return (
    <section id="student-event-invitations">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h2 className="mb-1 font-display text-4xl">My event invites</h2>

        <button
          type="button"
          disabled={loading}
          onClick={() => {
            setSelectedId(null)
            refresh()
          }}
          className="rounded-full border border-ink/20 px-4 py-2 text-sm font-semibold disabled:opacity-40"
        >
          Refresh
        </button>
      </div>

      <p className="mb-5 text-ink-2">
        Show the QR at the door. Each invite works once.
      </p>

      {loading && (
        <p role="status" className="text-sm text-ink-2">
          Loading invitations...
        </p>
      )}

      {error && (
        <p role="alert" className="rounded-2xl bg-rose-soft p-4 text-sm">
          {error}
        </p>
      )}

      {!loading && !error && data && (
        <>
          {data.items.length === 0 && (
            <EmptyScene
              scene="megaphone"
              size="sm"
              beside
              title="Your next invite lands here"
              text="No active event invitations. Register for an event or help organize one to get yours."
            />
          )}

          <ul className="grid gap-4 sm:grid-cols-2">
            {data.items.map(invitation => {
              const { event, ready, invitationId } = invitation
              const online = invitation.kind === 'ONLINE'
              const body = (
                <>
                  <div className="flex items-start justify-between gap-3">
                    <span
                      className={`grid size-14 shrink-0 place-items-center rounded-2xl ${
                        ready && !online ? 'bg-ink text-paper' : 'bg-paper-2'
                      }`}
                    >
                      {online ? <Video size={22} /> : <QrCode size={26} />}
                    </span>
                    {online ? (
                      <Chip className="bg-lilac text-plum">
                        {ready ? <Video size={12} /> : <Clock size={12} />} Online
                      </Chip>
                    ) : ready ? (
                      <Chip className="bg-mint text-[#16342a]"><CheckCircle2 size={12} /> Ready</Chip>
                    ) : (
                      <Chip className="bg-ink/10"><Lock size={12} /> Unavailable</Chip>
                    )}
                  </div>
                  <p className="mt-4 break-words font-display text-2xl leading-tight">
                    {event.title}
                  </p>
                  <p className="mt-1 text-sm text-ink-2">
                    {formatEventDate(event)} · {formatEventTime(event)}
                  </p>
                  <p className="mt-3 text-sm font-semibold">
                    {online
                      ? ready ? 'View meeting link' : 'Awaiting meeting link'
                      : ready ? 'Tap to show your QR' : 'Invitation credentials are unavailable.'}
                  </p>
                </>
              )

              return (
                <li key={invitationId} className="min-w-0">
                  {ready || online ? (
                    <button
                      type="button"
                      aria-haspopup="dialog"
                      onClick={() => setSelectedId(invitationId)}
                      className="block w-full rounded-3xl border border-ink/10 bg-card p-5 text-left transition hover:-translate-y-0.5 hover:shadow-md"
                    >
                      {body}
                    </button>
                  ) : (
                    <div className="rounded-3xl border border-ink/10 bg-card p-5">
                      {body}
                    </div>
                  )}

                  {selectedId === invitationId && (ready || online) && (
                    <InvitationDetails
                      recipientName={recipientName}
                      key={JSON.stringify([
                        accessToken,
                        invitation.invitationId,
                        invitation.generation,
                      ])}
                      accessToken={accessToken}
                      registrationId={
                        invitation.registrationId
                      }
                      generation={
                        invitation.generation
                      }
                      onClose={() =>
                        setSelectedId(null)
                      }
                    />
                  )}
                </li>
              )
            })}
          </ul>
        </>
      )}
    </section>
  )
}
