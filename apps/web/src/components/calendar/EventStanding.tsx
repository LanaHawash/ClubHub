import { useState, type ReactNode } from 'react'
import { Clock, Hourglass, LogOut, RefreshCw, Star, Ticket, Video, Wallet, type LucideIcon } from 'lucide-react'

import type { EventRegistration } from '../../api/eventRegistrations.types.ts'
import type { useEventPaymentStatus } from '../../hooks/useEventPaymentStatus'
import { useEventWithdrawal, type EventWithdrawalAction } from '../../hooks/useEventWithdrawal'
import { formatStoryTime } from '../../utils/activityStory.ts'
import { resolveEventPaymentView, type EventPaymentView } from '../../utils/eventPaymentPresentation'
import { formatEventFee } from '../../utils/eventPresentation'
import { eventEndReasonLabel } from '../../utils/studentEventPresentation'
import { cx } from '../../utils/uiStyles'
import EventPaymentPanel from '../EventPaymentPanel'
import { Btn, inputCls } from '../FigmaUI'

type PaymentStatus = ReturnType<typeof useEventPaymentStatus>

type Note = {
  title: string
  text?: string
  Icon: LucideIcon
  tone: string
  button?: { label: string; does: 'payment' | 'leave' }
}

const good = 'bg-mint text-[#16342a]'
const waiting = 'bg-butter text-ink'
const calm = 'bg-lilac text-plum'
const bad = 'bg-rose-soft text-[#6e1630]'

function standingNote(
  registration: EventRegistration,
  view: EventPaymentView,
  { online, certificate }: { online: boolean; certificate: boolean },
): Note {
  const fee = formatEventFee(registration.amountDue)
  const withdrawal = registration.withdrawalSummary

  if (registration.status === 'CANCELLED' || registration.status === 'EXPIRED') {
    return {
      title: 'You no longer have a place',
      text: eventEndReasonLabel(registration.endReason) ?? undefined,
      Icon: LogOut, tone: bad,
    }
  }
  if (withdrawal?.status === 'REQUESTED') {
    return {
      title: 'You asked to leave',
      text: `The club has not answered yet. You still have your place. They can answer until ${formatStoryTime(withdrawal.deadlineAt)}.`,
      Icon: Hourglass, tone: waiting,
    }
  }
  if (withdrawal?.status === 'APPROVED') {
    return {
      title: withdrawal.kind === 'VOLUNTARY' ? 'The club said yes' : 'You are leaving this event',
      text: `Your place stays yours until the ${fee} is back with you.`,
      Icon: Wallet, tone: calm,
    }
  }
  if (view === 'REFUND_REQUIRED') {
    return { title: 'Your refund is being arranged', text: 'Payment and refunds shows where it is.', Icon: Wallet, tone: calm }
  }
  if (registration.status === 'PENDING_PAYMENT') {
    const seat = 'Your seat is not held until the payment is confirmed.'
    const until = registration.paymentDeadlineAt ? formatStoryTime(registration.paymentDeadlineAt) : null
    if (view === 'PROCESSING') {
      return { title: 'Your payment is being confirmed', text: 'Nothing else to do.', Icon: Hourglass, tone: calm }
    }
    if (view === 'RETRY') {
      return {
        title: until ? `You can try again until ${until}` : 'You can try the payment again',
        text: seat, Icon: Wallet, tone: bad, button: { label: 'Try the payment again', does: 'payment' },
      }
    }
    if (view === 'AWAITING_CASH') {
      return {
        title: `Pay ${fee} in cash at the club${until ? ` by ${until}` : ''}`,
        text: seat, Icon: Wallet, tone: waiting, button: { label: 'See the payment', does: 'payment' },
      }
    }
    return {
      title: `Pay ${fee}${until ? ` by ${until}` : ''}`,
      text: seat, Icon: Wallet, tone: waiting, button: { label: 'Continue payment', does: 'payment' },
    }
  }
  if (registration.canRequestMaterialChangeWithdrawal) {
    const until = registration.materialChangeWithdrawalDeadlineAt
    return {
      title: 'Does the new plan not suit you?',
      text: `You can leave without asking${until ? ` until ${formatStoryTime(until)}` : ''}.`,
      Icon: RefreshCw, tone: waiting, button: { label: 'Leave this event', does: 'leave' },
    }
  }
  if (registration.participationType === 'ORGANIZER') {
    return { title: 'You are on the team, and it is free', Icon: Star, tone: good }
  }
  return {
    title: 'You have a place',
    text: [
      registration.paymentStatus === 'PAID' && `Paid ${fee}.`,
      certificate && 'Come to every session and you earn a certificate.',
    ].filter(Boolean).join(' ') || undefined,
    Icon: online ? Video : Ticket, tone: good,
  }
}

const leaveForms: Record<EventWithdrawalAction, { title: string; text: string; send: string }> = {
  CANCEL: {
    title: 'Leave this event?',
    text: 'Your place goes to someone else.',
    send: 'Leave this event',
  },
  VOLUNTARY: {
    title: 'Ask to leave this event?',
    text: 'The club answers your request. You keep your place, and your money, until then.',
    send: 'Send my request',
  },
  MATERIAL_CHANGE: {
    title: 'Leave this event?',
    text: 'The plan changed, so you do not need to ask. If you paid, your place stays yours until the money is back with you.',
    send: 'Leave this event',
  },
}

/** What the student has for an event that is still ahead, and everything they can do about it. */
export default function EventStanding({
  accessToken, payment, registration, online, certificate, onChanged, children,
}: {
  accessToken: string
  payment: PaymentStatus
  registration: EventRegistration
  online: boolean
  certificate: boolean
  onChanged: () => void
  /** Shown between the note and the buttons. */
  children: ReactNode
}) {
  const [paymentOpen, setPaymentOpen] = useState(false)
  const { history, refresh } = payment
  const view = resolveEventPaymentView(registration, history)
  const note = standingNote(registration, view, { online, certificate })

  function refreshAll() {
    refresh()
    onChanged()
  }

  const leaving = useEventWithdrawal(accessToken, registration, refreshAll)
  const { action, selectAction, reason, setReason, busy, error, message, needsRefresh } = leaving
  const form = action && leaveForms[action]
  const canChoose = leaving.isAttendee && !action && !needsRefresh

  const hasPayment =
    Boolean(history?.payments.length) ||
    registration.status === 'PENDING_PAYMENT' ||
    registration.paymentStatus === 'PAID' ||
    registration.paymentStatus === 'REFUNDED'
  const paymentButton = hasPayment && (paymentOpen || note.button?.does !== 'payment')
  const noteButton = note.button?.does === 'payment'
    ? !paymentOpen && note.button
    : canChoose && note.button

  return (
    <>
      <div className={cx('mt-5 flex flex-wrap items-center gap-3 rounded-[20px] px-[18px] py-3.5', note.tone)}>
        <note.Icon size={22} aria-hidden="true" className="shrink-0" />
        <div className="min-w-0 flex-[1_1_200px]">
          <p className="font-bold">{note.title}</p>
          {note.text && <p className="text-sm">{note.text}</p>}
        </div>
        {noteButton && (
          <Btn
            className="min-h-11 bg-plum"
            onClick={() => noteButton.does === 'payment' ? setPaymentOpen(true) : selectAction('MATERIAL_CHANGE')}
          >
            {noteButton.label}
          </Btn>
        )}
      </div>

      {paymentOpen && (
        <div className="mt-4">
          <EventPaymentPanel
            accessToken={accessToken}
            registrationId={registration.id}
            generation={registration.generation}
            eventTitle={registration.event.title}
            clubName={registration.event.club.name}
            onRegistrationChanged={refreshAll}
            resource={payment}
          />
        </div>
      )}

      {form && !needsRefresh && (
        <div className="anim-pop mt-5 rounded-[20px] bg-paper p-[18px]">
          <p className="font-display text-[25px] leading-tight">{form.title}</p>
          <p className="mt-1.5 text-[14.5px]">{form.text}</p>
          {action !== 'CANCEL' && (
            <label className="mt-3 block text-[13px] font-semibold text-ink-2">
              Why, if you want to say
              <textarea
                value={reason}
                maxLength={1000}
                rows={2}
                disabled={busy}
                onChange={event => setReason(event.target.value)}
                className={cx(inputCls, 'mt-1.5 text-ink')}
              />
              <span className="mt-1 block text-right font-medium">{reason.length} of 1000</span>
            </label>
          )}
          <div className="mt-3 flex flex-wrap gap-2">
            <Btn v="rose" className="min-h-11" disabled={busy} onClick={() => void leaving.submit()}>
              {busy ? 'Sending…' : form.send}
            </Btn>
            <Btn v="ghost" className="min-h-11" disabled={busy} onClick={() => selectAction(null)}>Keep my place</Btn>
          </div>
        </div>
      )}

      {message && <p role="status" className={cx('mt-4 rounded-2xl px-4 py-3 text-sm font-semibold', good)}>{message}</p>}
      {error && <p role="alert" className={cx('mt-4 rounded-2xl px-4 py-3 text-sm font-semibold', bad)}>{error}</p>}

      {children}

      <div className="mt-3 flex flex-wrap gap-2">
        {paymentButton && (
          <Btn className="min-h-11 bg-plum" aria-expanded={paymentOpen} onClick={() => setPaymentOpen(open => !open)}>
            {paymentOpen ? 'Hide payment details' : 'Payment and refunds'}
          </Btn>
        )}
        {canChoose && registration.canRequestWithdrawal && (
          <Btn v="ghost" className="min-h-11" onClick={() => selectAction('VOLUNTARY')}>Ask to leave</Btn>
        )}
        {canChoose && registration.canCancel && (
          <Btn v="ghost" className="min-h-11" onClick={() => selectAction('CANCEL')}>Leave this event</Btn>
        )}
        {needsRefresh ? (
          <Btn v="ghost" className="min-h-11" disabled={busy} onClick={() => void leaving.recheck()}>Refresh my place</Btn>
        ) : (
          <Btn v="ghost" className="min-h-11" onClick={refreshAll}>Refresh</Btn>
        )}
      </div>
    </>
  )
}

export function StandingLoading() {
  return (
    <div role="status" className="mt-[18px]">
      <p className="flex items-center gap-2 font-semibold"><Clock size={16} aria-hidden="true" /> Loading the event…</p>
      <div className="mt-3 h-[54px] rounded-[14px] bg-paper-2 motion-safe:animate-pulse" />
      <div className="mt-2.5 h-[120px] rounded-[14px] bg-paper-2 motion-safe:animate-pulse" />
    </div>
  )
}
