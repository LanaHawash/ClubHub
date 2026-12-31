import { useEffect, useState } from 'react'

import { MapPin } from 'lucide-react'

import { Btn } from './PaymentUI'
import { Chip } from './FigmaUI'
import AwardRibbon from './AwardRibbon'
import { ClubTile, MonthPicker, NothingHere, SectionHeading } from './DashboardParts'
import NominationTimer from './NominationTimer'

import {
  useStudentBoardNominations,
} from '../hooks/useStudentBoardNominations'

import type {
  StudentBoardNomination,
} from '../api/membership.types'

import { cx } from '../utils/uiStyles'
import {
  formatMonth,
  getMonthIndex,
  getPaymentMonth,
} from '../utils/studentPaymentMonths'

type Props = {
  accessToken: string
  onClub: (clubId: string) => void
}

const endedPresentation = {
  QUALIFIED: { label: 'Qualified', color: 'bg-mint text-[#16342a]' },
  EXPIRED: { label: 'Expired', color: 'bg-rose text-white' },
  WITHDRAWN: { label: 'Withdrawn', color: 'bg-paper-2 text-ink-2' },
}

type EndedNomination = StudentBoardNomination & {
  status: keyof typeof endedPresentation
}

function formatPosition(position: string) {
  return position
    .replaceAll('_', ' ')
    .toLowerCase()
    .replace(/\b\w/g, char => char.toUpperCase())
}

function formatDate(value: string) {
  return new Intl.DateTimeFormat('en-GB', {
    timeZone: 'Asia/Hebron',
    day: 'numeric',
    month: 'long',
    year: 'numeric',
  }).format(new Date(value))
}

function formatDeadline(value: string) {
  return new Intl.DateTimeFormat('en-GB', {
    timeZone: 'Asia/Hebron',
    weekday: 'long',
    day: 'numeric',
    month: 'long',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  }).format(new Date(value))
}

function formatAmount(
  amount: string,
  currency: string,
) {
  return `${Number(amount).toLocaleString('en-US', {
    minimumFractionDigits: 0,
    maximumFractionDigits: 2,
  })} ${currency}`
}

function isPending(
  nomination: StudentBoardNomination,
) {
  return (
    nomination.status === 'PENDING_PAYMENT' ||
    nomination.status === 'PAYMENT_PROCESSING'
  )
}

function isEnded(
  nomination: StudentBoardNomination,
): nomination is EndedNomination {
  return !isPending(nomination)
}

function endedAt(nomination: EndedNomination) {
  return (
    nomination.status === 'QUALIFIED'
      ? nomination.qualifiedAt
      : nomination.status === 'EXPIRED'
        ? nomination.expiredAt
        : nomination.withdrawnAt
  ) ?? nomination.deadlineAt
}

function PendingNominationCard({
  nomination,
  onClub,
  onRefresh,
}: {
  nomination: StudentBoardNomination
  onClub: (clubId: string) => void
  onRefresh: () => void
}) {
  const [now, setNow] = useState(Date.now)

  useEffect(() => {
    const interval = window.setInterval(() => {
      setNow(Date.now())
    }, 1000)

    return () => window.clearInterval(interval)
  }, [])

  const application = nomination.application

  const awaitingCash =
    application?.payment?.status === 'AWAITING_CASH'

  const processing =
    nomination.status === 'PAYMENT_PROCESSING'

  const expired =
    now >= new Date(nomination.deadlineAt).getTime()

  const failed =
    application?.payment?.status === 'FAILED'

  const state = processing
    ? {
        label: 'Being confirmed',
        color: 'bg-lilac text-plum',
        text: 'Your online payment is being confirmed. Nothing else to do.',
        action: 'View payment status',
      }
    : expired
      ? {
          label: 'Time is up',
          color: 'bg-rose-soft text-[#6e1630]',
          text: 'The payment deadline has passed.',
          action: 'Refresh nomination status',
        }
      : awaitingCash
        ? {
            label: 'Waiting for payment',
            color: 'bg-butter text-ink',
            text: 'You chose to pay in person.',
            action: 'View payment instructions',
          }
        : failed
          ? {
              label: 'Payment failed',
              color: 'bg-rose-soft text-[#6e1630]',
              text: 'Your last payment did not go through. You still have time.',
              action: 'Retry payment',
            }
          : {
              label: 'Waiting for payment',
              color: 'bg-butter text-ink',
              text: nomination.reason === 'INSUFFICIENT_COVERAGE'
                ? 'Your membership ends before the board term does. Renew it to cover the whole term.'
                : 'Pay the membership fee and the place is yours.',
              action: 'Complete payment',
            }

  return (
    <article className="flex flex-wrap gap-x-[34px] gap-y-[26px] rounded-[28px] bg-plum p-6 text-paper sm:p-[26px]">

      <div className="flex min-w-0 flex-[1_1_300px] flex-col">
        <div className="flex items-center gap-3">
          <ClubTile
            id={nomination.club.id}
            name={nomination.club.name}
            className="size-12 rounded-[14px] text-base shadow-[0_0_0_1px_#f6f1e955]"
          />
          <p className="min-w-0 break-words text-sm font-semibold leading-tight">
            {nomination.club.name}
          </p>
        </div>

        <h3 className="mt-5 break-words font-display text-5xl leading-none">
          {formatPosition(nomination.position)}
        </h3>

        <p className="mt-2 text-sm text-lilac">
          Board term {formatDate(nomination.proposedStartDate)} to{' '}
          {formatDate(nomination.proposedEndDate)}
        </p>

        <p className="mt-3.5">{state.text}</p>

        {awaitingCash && !processing && !expired && (
          <p className="mt-3.5 flex items-center gap-3 rounded-2xl bg-butter px-4 py-3 text-ink">
            <MapPin size={20} className="shrink-0" aria-hidden="true" />
            <span>
              <strong className="block">Pay at the Deanship of Student Affairs</strong>
              Bring your student ID.
            </span>
          </p>
        )}

        <div className="mt-auto flex flex-wrap items-center gap-x-[22px] gap-y-3.5 pt-5">
          {application && (
            <p>
              <span className="block font-display text-[40px] leading-none">
                {formatAmount(application.quotedAmount, application.currency)}
              </span>
              <span className="text-[13px] text-lilac">
                {application.feeType === 'RENEWAL' ? 'Renewal fee' : 'Membership fee'}
              </span>
            </p>
          )}
          <Btn
            type="button"
            v="butter"
            className="min-h-11"
            onClick={() => {
              if (expired && !processing) {
                onRefresh()
              } else {
                onClub(nomination.club.id)
              }
            }}
          >
            {state.action}
          </Btn>
        </div>
      </div>

      <div className="min-w-0 flex-[1_1_290px]">
        <NominationTimer
          now={now}
          nominatedAt={nomination.nominatedAt}
          deadlineAt={nomination.deadlineAt}
        >
          <Chip className={cx('px-3 text-[13px]', state.color)}>{state.label}</Chip>
        </NominationTimer>
        <p className="mt-3 text-sm">
          Pay by <strong>{formatDeadline(nomination.deadlineAt)}</strong>
        </p>
      </div>

    </article>
  )
}

function PastNomination({
  nomination,
  onClub,
}: {
  nomination: EndedNomination
  onClub: (clubId: string) => void
}) {
  const presentation = endedPresentation[nomination.status]

  return (
    <li className="flex min-w-0 gap-[18px] rounded-[26px] border border-ink/10 bg-card px-5 pb-[18px] pt-5">
      <AwardRibbon
        clubId={nomination.club.id}
        clubName={nomination.club.name}
        result={nomination.status}
      />

      <div className="flex min-w-0 flex-1 flex-col">
        <Chip className={cx('self-end px-3 text-[13px]', presentation.color)}>
          {presentation.label}
        </Chip>
        <h4 className="mt-1.5 break-words font-display text-[30px] leading-none">
          {formatPosition(nomination.position)}
        </h4>
        <p className="mt-1.5 break-words text-sm font-semibold leading-tight">
          {nomination.club.name}
        </p>
        <p className="mt-2 text-[13px] leading-snug text-ink-2">
          {formatDate(nomination.proposedStartDate)} to {formatDate(nomination.proposedEndDate)}
          <br />
          {presentation.label} on {formatDate(endedAt(nomination))}
        </p>
        {nomination.status === 'QUALIFIED' && nomination.boardAppointment && (
          <p className="mt-1.5 text-[13px] font-semibold text-[#1d6b4f]">On the board</p>
        )}
        {nomination.club.status === 'ACTIVE' && (
          <button
            type="button"
            onClick={() => onClub(nomination.club.id)}
            className="mt-auto min-h-10 self-start text-sm font-bold text-rose underline underline-offset-4"
          >
            View club
          </button>
        )}
      </div>
    </li>
  )
}

function PastNominations({
  nominations,
  onClub,
}: {
  nominations: EndedNomination[]
  onClub: (clubId: string) => void
}) {
  const [picked, setPicked] = useState<number | null>(null)

  const thisMonth = getMonthIndex(new Date())
  const months = nominations.map(
    nomination => getPaymentMonth(endedAt(nomination)) ?? thisMonth,
  )
  const last = Math.max(thisMonth, ...months)
  const first = Math.min(thisMonth - 12, ...months)

  // Opens on the newest month that has something to show.
  const month = picked ?? Math.max(...months)

  const visible = nominations
    .filter((_, index) => months[index] === month)
    .sort((a, b) => Date.parse(endedAt(b)) - Date.parse(endedAt(a)))

  const scrolls = visible.length > 4

  return (
    <div>
      <div className="mb-3.5 flex flex-wrap items-center justify-between gap-2.5">
        <h3 className="font-display text-[28px] leading-none">Past nominations</h3>
        <MonthPicker
          label="Month of past nominations"
          month={month}
          first={first}
          last={last}
          onChange={setPicked}
        />
      </div>

      {visible.length === 0 ? (
        <NothingHere
          mini="telescope"
          title={`Nothing in ${formatMonth(month)}`}
          text="Try another month."
        />
      ) : (
        <div
          key={month}
          className={cx('anim-rise', scrolls && 'gold-scroll max-h-[506px] overflow-y-auto overscroll-contain pr-3')}
          {...(scrolls ? { tabIndex: 0, role: 'region', 'aria-label': 'Past nominations' } : {})}
        >
          <ul className="grid gap-4 md:grid-cols-2">
            {visible.map(nomination => (
              <PastNomination
                key={nomination.id}
                nomination={nomination}
                onClub={onClub}
              />
            ))}
          </ul>
        </div>
      )}
    </div>
  )
}

export default function StudentBoardNominations({
  accessToken,
  onClub,
}: Props) {
  const {
    data,
    loading,
    error,
    refresh,
  } = useStudentBoardNominations(accessToken)

  const nominations = data?.nominations ?? []

  if (loading) return null

  if (!error && nominations.length === 0) {
    return null
  }

  const pending = nominations.filter(isPending)

  const history = nominations.filter(isEnded)

  return (
    <section className="mb-14 mt-10">

      <SectionHeading
        title="Board nominations"
        mini="nominee"
        says={pending.length > 0 ? 'They picked you!' : undefined}
      />

      {error && (
        <div className="mb-5 rounded-3xl border border-ink/10 bg-card p-6">

          <p role="alert" className="text-sm text-ink-2">
            {error}
          </p>

          <Btn className="mt-4" onClick={refresh}>
            Try again
          </Btn>

        </div>
      )}

      {pending.length > 0 && (
        <div className="space-y-5">
          {pending.map(nomination => (
            <PendingNominationCard
              key={nomination.id}
              nomination={nomination}
              onClub={onClub}
              onRefresh={refresh}
            />
          ))}
        </div>
      )}

      {history.length > 0 && (
        <div className={pending.length > 0 ? 'mt-[30px]' : ''}>
          <PastNominations nominations={history} onClub={onClub} />
        </div>
      )}

    </section>
  )
}
