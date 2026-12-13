import {
  useCallback,
  useState,
} from 'react'

import {
  CalendarDays,
  QrCode,
  Video,
} from 'lucide-react'

import { Modal, Btn, Eyebrow } from './PaymentUI'

import { QRCodeSVG } from 'qrcode.react'

import {
  getMyEventInvitations,
  getOwnEventInvitation,
} from '../api/events'

import {
  useEventAdminResource,
} from '../hooks/useEventAdminResource'

import {
  formatEventDeadline,
} from '../utils/eventDates'

type Props = {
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

function InvitationDetails({
  accessToken,
  registrationId,
  generation,
  onClose,
}: {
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
  <Modal open={true} onClose={onClose}>
    <div className="text-center">
      <Eyebrow className="mb-3 text-rose opacity-100">
        Your invitation
      </Eyebrow>
    </div>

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
          {data.kind === 'QR' && (
            <>
              {data.ready &&
                data.qrPayload &&
                data.shortCode ? (
                  <div className="text-center">
                   <div className="relative mx-auto mt-6 w-fit max-w-full rounded-3xl border border-ink/10 bg-white p-5">
                      <QRCodeSVG
                        value={data.qrPayload}
                        size={208}
                        level="M"
                        marginSize={4}
                        style={{
                          maxWidth: '100%',
                          height: 'auto',
                        }}
                      />
                    </div>

                    <p className="mt-4 text-xs uppercase tracking-wide text-ink-2">
                      Invitation code
                    </p>

                   <p className="mt-4 font-mono text-xl tracking-widest">
                    {data.shortCode}
                  </p>

                    <p className="mt-3 text-xs text-ink-2">
                      Keep this invitation private.
                      Attendance verification will be
                      available in Sprint 10.
                    </p>
                  </div>
                ) : (
                  <p className="text-sm">
                    Invitation credentials are unavailable.
                  </p>
                )}
            </>
          )}

          {data.kind === 'ONLINE' && (
            <>
              {data.ready && meetingLink ? (
                <div className="text-center">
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
                <p className="text-sm text-ink-2">
                  The meeting link is not available yet.
                  Check again later.
                </p>
              )}
            </>
          )}
        </>
      )}
    </Modal>
  )
}

export default function StudentEventInvitations({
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
      <div className="mb-5 flex flex-wrap items-center justify-between gap-3">
       <h2 className="mb-1 font-display text-4xl">
  My event invites
</h2>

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
  Your confirmed event invitations will appear here.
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
            <p className="rounded-3xl border border-dashed border-ink/25 p-10 text-center text-ink-2">
              No active event invitations.
              Eligible confirmed registrations and
              organizer participation will appear here.
            </p>
          )}

          <div className="grid gap-4 sm:grid-cols-2">
            {data.items.map(invitation => {
              const selected =
                selectedId === invitation.invitationId

              return (
                <article
                  key={invitation.invitationId}
                  className="min-w-0 rounded-3xl border border-ink/10 bg-card p-5"
                >
                  <div className="flex items-start gap-3">
                   <span
                    className={`grid size-14 shrink-0 place-items-center rounded-2xl ${
                      invitation.ready
                        ? 'bg-ink text-paper'
                        : 'bg-paper-2'
                    }`}
                  >
                      {invitation.kind === 'QR'
                        ? <QrCode size={26} />
                        : <Video size={22} />}
                    </span>

                    <div className="min-w-0 flex-1">
                    <h3 className="mt-4 break-words font-display text-2xl leading-tight">
                        </h3>

                      <p className="mt-1 text-sm text-ink-2">
                        {invitation.event.club.name}
                      </p>
                    </div>
                  </div>

                  <p className="mt-4 flex items-center gap-2 text-sm">
                    <CalendarDays size={16} />

                    {formatEventDeadline(
                      invitation.event.startsAt,
                    )}
                  </p>

                  <p className="mt-2 break-words text-sm text-ink-2">
                    {invitation.event.location ??
                      'Location not specified'}
                  </p>

                  <div className="mt-4 flex flex-wrap gap-2">
                    <span className="rounded-full bg-mint px-3 py-1 text-xs font-semibold">
                      {invitation.participationType === 'ORGANIZER'
                        ? 'Organizer'
                        : 'Attendee'}
                    </span>

                    <span className="rounded-full bg-paper-2 px-3 py-1 text-xs font-semibold">
                      {invitation.kind === 'QR'
                        ? 'QR invitation'
                        : 'Online invitation'}
                    </span>

                    <span className="rounded-full bg-butter px-3 py-1 text-xs font-semibold">
                      {invitation.ready
                        ? 'Ready'
                        : 'Awaiting meeting link'}
                    </span>
                  </div>

                 <Btn
  v="ink"
  className="mt-4"
  aria-haspopup="dialog"
  onClick={() =>
    setSelectedId(invitation.invitationId)
  }
>
 <Btn
  v="ink"
  className="mt-4"
  aria-haspopup="dialog"
  onClick={() =>
    setSelectedId(invitation.invitationId)
  }
>
  {invitation.kind === 'QR'
    ? <QrCode size={16} />
    : <Video size={16} />}

  View invitation
</Btn>
  View invitation
</Btn>

                  {selected && (
                    <InvitationDetails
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
                </article>
              )
            })}
          </div>
        </>
      )}
    </section>
  )
}