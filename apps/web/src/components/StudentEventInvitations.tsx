import {
  useCallback,
  useState,
} from 'react'

import {
  Clock,
  QrCode,
  RotateCw,
  Video,
  X,
} from 'lucide-react'

import { Modal } from './PaymentUI'
import { Btn, Chip } from './FigmaUI'
import { MonthPicker, NothingHere, SectionHeading } from './DashboardParts'
import Mini from './Mini'

import { QRCodeSVG } from 'qrcode.react'

import {
  getMyEventInvitations,
  getOwnEventInvitation,
} from '../api/events'

import {
  useEventAdminResource,
} from '../hooks/useEventAdminResource'

import {
  useStudentEventActivity,
} from '../hooks/useStudentEventActivity'

import { useKept } from '../hooks/useKept'
import {
  formatEventDate,
  formatEventTime,
} from '../utils/eventDates'
import type { EventRegistration } from '../api/eventRegistrations.types'
import { clubTone, getClubInitials } from '../utils/clubPresentation'
import { formatMonth, getMonthIndex } from '../utils/studentPaymentMonths'
import { buildInviteTickets } from '../utils/inviteTickets'
import type { InviteTicket } from '../utils/inviteTickets'
import { cx } from '../utils/uiStyles'

type Props = {
  registrations: EventRegistration[] | null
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

  const shown = data && valid && !loading && !error ? data : null
  const [background, color] = shown
    ? clubTone(shown.event.club.id)
    : ['var(--color-card)', 'var(--color-ink)']

  return (
    <Modal open onClose={onClose}>
      {!shown && (
        <div className="px-8 text-center">
          <h2 className="font-display text-3xl leading-none">Your invitation</h2>

          {loading && (
            <p role="status" className="mt-3 text-sm">
              Loading invitation...
            </p>
          )}

          {error && (
            <div role="alert" className="mt-3 text-sm">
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
            <p className="mt-3 text-sm text-rose">
              This invitation has changed.
              Close it and refresh your invitations.
            </p>
          )}
        </div>
      )}

      {shown && (
        <div className="-m-6 overflow-hidden rounded-t-3xl sm:-m-8 sm:rounded-3xl">
          <div className="py-6 pl-7 pr-[74px]" style={{ background, color }}>
            <p className="font-display text-[22px] italic leading-none">
              {getClubInitials(shown.event.club.name)}
            </p>
            <h2 className="mt-2.5 break-words font-display text-[38px] leading-none">
              {shown.event.title}
            </h2>
            <p className="mt-2.5 break-words font-semibold">
              {formatEventDate(shown.event)}, {formatEventTime(shown.event)}
              {shown.kind === 'QR' && (
                <span className="block">{shown.event.location ?? 'Location not specified'}</span>
              )}
            </p>
          </div>

          <div className="flex flex-col items-center border-t-[3px] border-dashed border-ink/25 px-7 pb-5 pt-6 text-center">
            {shown.kind === 'QR' && (
              shown.ready && shown.qrPayload && shown.shortCode ? (
                <>
                  <QRCodeSVG
                    value={shown.qrPayload}
                    size={230}
                    level="M"
                    marginSize={4}
                    title="Your QR code"
                    className="h-auto max-w-full rounded-[18px] bg-white"
                  />
                  <p className="mt-3.5 font-mono text-[26px] leading-none tracking-[.14em]">
                    {shown.shortCode}
                  </p>
                  {recipientName && <p className="mt-2 break-words text-lg font-bold"><bdi>{recipientName}</bdi></p>}
                  <div className="mt-3.5 flex items-center gap-3.5 self-stretch rounded-[20px] bg-paper px-4 py-2 text-left">
                    <Mini name="scan" className="w-[92px]" />
                    <p className="text-sm">
                      <strong className="block">Good for one entry.</strong>
                      Scanner not working? Read out the code.
                    </p>
                  </div>
                </>
              ) : (
                <p className="py-4 text-sm">This invite is not available.</p>
              )
            )}

            {shown.kind === 'ONLINE' && (
              <>
                <Mini name="post" className="w-[150px]" />
                {shown.ready && meetingLink ? (
                  <>
                    <p className="mb-4 mt-3.5">
                      This link is only for you and the others who are confirmed.
                    </p>
                    <a
                      href={meetingLink}
                      target="_blank"
                      rel="noopener noreferrer"
                      referrerPolicy="no-referrer"
                      className="mb-2 inline-flex min-h-11 items-center gap-2 rounded-full bg-plum px-5 text-sm font-semibold text-paper"
                    >
                      <Video size={17} aria-hidden="true" />
                      Join online event
                    </a>
                  </>
                ) : (
                  <p className="mb-2 mt-3.5">
                    The meeting link is not available yet. Check again later.
                  </p>
                )}
              </>
            )}
          </div>
        </div>
      )}
    </Modal>
  )
}

const stamps = {
  USED: { label: 'Used', veil: '#16342acc' },
  OVER: { label: 'Event over', veil: '#2b3550d9' },
  CANCELLED: { label: 'Cancelled', veil: '#6e1630ee' },
  EXPIRED: { label: 'Expired', veil: '#4a4438d9' },
}

function Ticket({ ticket, onOpen }: { ticket: InviteTicket; onOpen: () => void }) {
  const [background, tone] = clubTone(ticket.club.id)
  const stamp = ticket.stamp && stamps[ticket.stamp]
  const online = ticket.kind === 'ONLINE'
  const date = ticket.date
  const open = 'min-h-11 !bg-card !text-ink hover:!bg-paper-2'

  return (
    <li
      className="ticket relative flex min-h-[194px] min-w-0 overflow-hidden rounded-[22px]"
      style={{ background, color: stamp ? '#fff' : tone }}
    >
      {stamp && <span aria-hidden="true" className="absolute inset-0" style={{ background: stamp.veil }} />}

      <div className="relative grid w-[104px] shrink-0 place-content-center border-r-2 border-dashed border-current text-center font-display">
        <span className="text-[62px] leading-none">{date?.day ?? '?'}</span>
        <span className="mt-1 text-2xl italic leading-none">{date?.month ?? 'Soon'}</span>
      </div>

      <div className="relative flex min-w-0 flex-1 flex-col px-[18px] py-4">
        <div className="flex items-center justify-between gap-2">
          <span className="truncate font-display text-xl italic leading-tight" title={ticket.club.name}>
            {getClubInitials(ticket.club.name)}
          </span>
          {!stamp && (
            <Chip className="shrink-0 bg-card px-3 text-[13px] text-ink">
              {online ? 'Online' : ticket.ready ? 'Ready' : 'Unavailable'}
            </Chip>
          )}
        </div>

        <h3 className="mt-2 break-words font-display text-[25px] leading-none">{ticket.title}</h3>
        <p className="mt-1.5 break-words text-sm">
          {[ticket.time, online ? 'Online' : ticket.location].filter(Boolean).join(', ')}
        </p>

        <div className="mt-auto pt-3">
          {stamp ? (
            <p className="mb-1.5 mr-1 flex min-h-12 justify-end">
              <span className="-rotate-[10deg] whitespace-nowrap rounded-md border-4 border-white px-3.5 pb-[5px] pt-0.5 font-display text-[32px] uppercase leading-none text-white">
                {stamp.label}
              </span>
            </p>
          ) : online ? (
            ticket.ready ? (
              <Btn className={open} aria-haspopup="dialog" onClick={onOpen}>
                <Video size={17} aria-hidden="true" />
                Join online
              </Btn>
            ) : (
              <button
                type="button"
                aria-haspopup="dialog"
                onClick={onOpen}
                className="flex min-h-11 items-center gap-2 text-sm font-semibold"
              >
                <Clock size={17} aria-hidden="true" />
                Link coming soon
              </button>
            )
          ) : ticket.ready ? (
            <Btn className={open} aria-haspopup="dialog" onClick={onOpen}>
              <QrCode size={17} aria-hidden="true" />
              Show QR
            </Btn>
          ) : (
            <p className="flex min-h-11 items-center gap-2 text-sm font-semibold">
              <X size={17} aria-hidden="true" />
              Invite not available
            </p>
          )}
        </div>
      </div>
    </li>
  )
}

const PER_PAGE = 4

export default function StudentEventInvitations({
  registrations,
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
    { silentRefresh: true },
  )

  // Attendance tells a used invite from one that was simply missed.
  const activity = useStudentEventActivity(accessToken, { limit: 100 })
  const attendance = useKept(activity.data)

  const [picked, setPicked] = useState<number | null>(null)
  const [page, setPage] = useState(0)

  const tickets = buildInviteTickets(
    data?.items ?? [],
    registrations ?? [],
    attendance?.items ?? [],
  )

  const thisMonth = getMonthIndex(new Date())
  const months = tickets.map(ticket => ticket.month ?? thisMonth)
  const last = Math.max(thisMonth, ...months)
  const first = Math.min(thisMonth - 12, ...months)

  // Opens on the next event you can still go to, or the newest month with one.
  const open = months.filter((_, index) => !tickets[index].stamp)
  const month = picked ?? (
    open.length > 0
      ? Math.min(...open)
      : months.length > 0 ? Math.max(...months) : thisMonth
  )

  const inMonth = tickets.filter((_, index) => months[index] === month)
  const pages = Math.ceil(inMonth.length / PER_PAGE)
  const current = Math.min(page, Math.max(0, pages - 1))
  const visible = inMonth.slice(current * PER_PAGE, (current + 1) * PER_PAGE)

  const selected = data?.items.find(item => item.invitationId === selectedId)

  return (
    <section id="student-event-invitations">
      <SectionHeading
        title="My event invites"
        mini="scan"
        says={<>One scan,<br />you are in</>}
      >
        <button
          type="button"
          aria-label="Refresh"
          title="Refresh"
          disabled={loading}
          onClick={() => {
            setSelectedId(null)
            refresh()
            activity.refresh()
          }}
          className="grid size-11 shrink-0 place-items-center rounded-full border border-ink transition hover:bg-paper-2 disabled:opacity-40"
        >
          <RotateCw size={17} aria-hidden="true" />
        </button>
        <MonthPicker
          label="Month of invites"
          month={month}
          first={first}
          last={last}
          onChange={next => {
            setPicked(next)
            setPage(0)
          }}
        />
      </SectionHeading>

      {loading && (
        <p role="status" className="text-sm text-ink-2">
          Loading invitations...
        </p>
      )}

      {error && (
        <div role="alert" className="rounded-[26px] border border-ink/10 bg-card px-6 py-3.5">
          <NothingHere mini="purse" title="Your invites did not load" text={error}>
            <Btn onClick={refresh}>Check again</Btn>
          </NothingHere>
        </div>
      )}

      {!loading && !error && data && (
        visible.length === 0 ? (
          <NothingHere mini="mailbox" title={`No invites in ${formatMonth(month)}`} />
        ) : (
          <>
            <ul key={`${month}:${current}`} className="anim-rise grid gap-4 sm:grid-cols-2">
              {visible.map(ticket => (
                <Ticket
                  key={ticket.key}
                  ticket={ticket}
                  onOpen={() => setSelectedId(ticket.invitationId)}
                />
              ))}
            </ul>

            {pages > 1 && (
              <div role="group" aria-label="More invites this month" className="mt-2.5 flex justify-center">
                {Array.from({ length: pages }, (_, index) => (
                  <button
                    key={index}
                    type="button"
                    aria-label={`Page ${index + 1}`}
                    aria-current={index === current ? 'page' : undefined}
                    onClick={() => setPage(index)}
                    className="grid h-11 min-w-11 place-items-center"
                  >
                    <span className={cx('block h-2.5 rounded-full transition-all duration-300', index === current ? 'w-7 bg-rose' : 'w-2.5 bg-ink/25')} />
                  </button>
                ))}
              </div>
            )}
          </>
        )
      )}

      {selected && (selected.ready || selected.kind === 'ONLINE') && (
        <InvitationDetails
          key={JSON.stringify([
            accessToken,
            selected.invitationId,
            selected.generation,
          ])}
          recipientName={recipientName}
          accessToken={accessToken}
          registrationId={selected.registrationId}
          generation={selected.generation}
          onClose={() => setSelectedId(null)}
        />
      )}
    </section>
  )
}
