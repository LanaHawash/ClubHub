import { cx } from '../utils/uiStyles'
import { LoadProblem, PageWaiting, WaitingRows } from '../components/PageLoading'
import EmptyScene from '../components/EmptyScene'
import {
  useEffect,
  useRef,
  useState,
} from 'react'
import {
  ArrowLeft,
  Users,
  ShieldCheck,
  BadgeCheck,
  Lock,
} from 'lucide-react'
import { clubTone, getClubInitials } from '../utils/clubPresentation'
import {
  membershipUtcToDate,
  membershipUtcToInclusiveClosingDate,
} from '../utils/membershipDates'
import PaymentSelectionModal from '../components/PaymentSelectionModal'
import MembershipPaymentResult from '../components/MembershipPaymentResult'
import MembershipCardModal from '../components/MembershipCardModal'
import BoardNominationMembership from '../components/BoardNominationMembership'
import { Btn } from '../components/PaymentUI'
import Payment from './Payment'
import {
  createMembershipApplication,
  selectCashPayment,
  getStudentMemberships,
  cancelCashApplication,
} from '../api/membership'
import { useConfirmation } from '../components/ConfirmationProvider'
import type {
  PaymentMethod,
  MembershipAction,
  PendingMembershipApplication,
  PendingBoardNomination,
  ActiveMembership,
  MembershipCheckout,
  StudentMembership,
  MembershipCardStudent,
} from '../api/membership.types'
import EventFeed, {
  type EventFeedData,
} from '../components/EventFeed'

import EventModal from '../components/EventModal'

import { useRequestState } from '../hooks/useRequestState'

import {
  getClubPublicEvents,
} from '../api/events'

import {
  toFeedEvent,
} from '../utils/toFeedEvent'
import ClubMessagingModal from '../components/ClubMessagingModal'
type ApiClub = {
  id: string
  name: string
  description: string
  logoUrl: string | null
    memberCount: number
  classification: string
  foundedYear?: number | null
  contactEmail?: string | null
  meetingInfo?: string | null
  status: string
  labels: { id: string; labelId: string; label: { id: string; name: string } }[]
}

type Leadership = {
  board: { id: string; name: string; role: string; photo: string | null }[]
  supervisor: string | null
}

type MembershipAvailabilityStatus =
  | 'ALWAYS_OPEN'
  | 'SCHEDULED'
  | 'OPEN'
  | 'CLOSED'
  | 'CLOSED_EARLY'
  | 'NOT_SCHEDULED'
  | 'NOT_CONFIGURED'
  | 'CLUB_ARCHIVED'

type MembershipAvailability = {
  registrationMode: 'ALWAYS_OPEN' | 'WINDOWED' | null
  status: MembershipAvailabilityStatus
  registrationAvailable: boolean
  effectiveFees: {
    firstTimeFee: string
    renewalFee: string
    currency: string
    feeVersionId: string
  } | null
  window: {
    id: string
    opensAt: string
    closesAt: string
    closedAt: string | null
  } | null
}

type StudentMembershipEligibility = {
  eligible: boolean

  reason:
    | 'ELIGIBLE'
    | 'FACULTY_NOT_ALLOWED'
    | 'MAJOR_NOT_ALLOWED'
    | 'INVALID_CLUB_CONFIGURATION'
    | 'CLUB_ARCHIVED'

  membership: {
    registrationAvailable: boolean
    availabilityStatus: MembershipAvailabilityStatus

    alreadyActiveMember: boolean
    activeMembershipExpiresAt: string | null

    hasPreviousMembership: boolean

    canApply: boolean

    feeType:
      | 'FIRST_TIME'
      | 'RENEWAL'
      | null

    amount: string | null
    currency: string | null
    feeVersionId: string | null

    action: MembershipAction

    activeMembership: ActiveMembership | null

    hasPendingApplication: boolean
    pendingApplication: PendingMembershipApplication | null

    hasPendingBoardNomination: boolean
    pendingBoardNomination: PendingBoardNomination | null
  }
}

type ClubPageProps = {
    onClubClick: (clubId: string) => void

  isSignedIn: boolean
  clubId: string

  onBack: () => void

  accessToken: string | null

  onSignIn: () => void

  onDashboard: () => void
}

function formatMembershipDate(
  value: string,
  inclusiveClosing = false,
) {
  const date = inclusiveClosing
    ? membershipUtcToInclusiveClosingDate(value)
    : membershipUtcToDate(value)

  const [year, month, day] = date.split('-').map(Number)

  return new Date(
    Date.UTC(year, month - 1, day, 12),
  ).toLocaleDateString('en-GB', {
    day: 'numeric',
    month: 'short',
    year: 'numeric',
    timeZone: 'UTC',
  })
}

function formatMembershipPrice(
  amount: string,
  currency: string
) {
  const formattedAmount = Number(amount).toLocaleString('en-US', {
    minimumFractionDigits: 0,
    maximumFractionDigits: 2,
  })

  return `${formattedAmount} ${currency}`
}

function eligibilityExplanation(
  reason: StudentMembershipEligibility['reason']
): string {
  switch (reason) {
    case 'ELIGIBLE':
      return "You're eligible to join this club."

    case 'FACULTY_NOT_ALLOWED':
      return 'Your faculty does not meet this club’s eligibility requirements.'

    case 'MAJOR_NOT_ALLOWED':
      return 'Your major does not meet this club’s eligibility requirements.'

    case 'CLUB_ARCHIVED':
      return 'This club is not currently accepting memberships.'

    case 'INVALID_CLUB_CONFIGURATION':
      return 'This club’s eligibility configuration needs to be reviewed.'
  }
}

function registrationWindowMessage(
  availability: MembershipAvailability
): string | null {
  switch (availability.status) {
    case 'ALWAYS_OPEN':
      return null

    case 'OPEN':
      return availability.window
        ? `Registration is open until ${formatMembershipDate(
            availability.window.closesAt,
            true,
          )}.`
        : 'Registration is open.'

    case 'SCHEDULED':
      return availability.window
        ? `Registration opens on ${formatMembershipDate(
            availability.window.opensAt
          )}.`
        : 'Registration has been scheduled.'

    case 'CLOSED':
    case 'CLOSED_EARLY':
      return 'Membership registration is currently closed.'

    case 'NOT_SCHEDULED':
      return 'Membership registration is not currently scheduled.'

    case 'NOT_CONFIGURED':
      return 'Membership registration is not yet configured.'

    case 'CLUB_ARCHIVED':
      return 'This club is not accepting memberships.'
  }
}
function BoardAvatar({
  name,
  photo,
  backgroundColor,
  textColor,
}: {
  name: string
  photo: string | null
  backgroundColor: string
  textColor: string
}) {
  const initials = name
    .trim()
    .split(/\s+/)
    .map((word) => word[0]?.toUpperCase() ?? '')
    .join('')

  const [photoFailed, setPhotoFailed] = useState(false)

  return photo && !photoFailed ? (
    <img
      src={photo}
      alt={name}
      loading="lazy"
      onError={() => setPhotoFailed(true)}
      className="mb-4 size-12 rounded-full object-cover"
    />
  ) : (
    <div
      className="mb-4 grid size-12 place-items-center rounded-full font-display text-xl"
      style={{
        backgroundColor,
        color: textColor,
      }}
      aria-hidden="true"
    >
      {initials}
    </div>
  )
}

export default function ClubPage(props: ClubPageProps) {
  return (
    <ClubPageContent
      key={JSON.stringify([
        props.clubId,
        props.accessToken,
      ])}
      {...props}
    />
  )
}

function ClubPageContent({
  clubId,

  onBack,

  accessToken,

  onSignIn,

  onDashboard,
    onClubClick,

  isSignedIn,
}: ClubPageProps) {
  const confirmAction = useConfirmation()
  const [club, setClub] = useState<ApiClub | null>(null)
  const [leadership, setLeadership] = useState<Leadership | null>(null)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)
  const [missing, setMissing] = useState(false)
  const [leadershipError, setLeadershipError] = useState(false)


const [eventsRetry, setEventsRetry] =
  useState(0)

  const [eventsRefresh, setEventsRefresh] =
  useState(0)

const [selectedEventId, setSelectedEventId] =
  useState<string | null>(null)

  const [messagingTarget, setMessagingTarget] =
  useState<{
    clubId: string
    accessToken: string
  } | null>(null)

const [membershipAvailability, setMembershipAvailability] =
  useState<MembershipAvailability | null>(null)

const [membershipEligibility, setMembershipEligibility] =
  useState<StudentMembershipEligibility | null>(null)

const [membershipLoading, setMembershipLoading] =
  useState(true)

const [membershipError, setMembershipError] =
  useState<string | null>(null)

  const [joinOpen, setJoinOpen] =
  useState(false)

const [paymentSubmitting, setPaymentSubmitting] =
  useState(false)

const [paymentError, setPaymentError] =
  useState<string | null>(null)

const [membershipRefresh, setMembershipRefresh] =
  useState(0)

const eventsRequestKey = JSON.stringify([
  clubId,
  eventsRetry,
  membershipRefresh,
])

const {
  data: eventResults,
  loading: eventsLoading,
  error: eventsError,
  succeed: setEventResults,
  fail: setEventFailure,
} = useRequestState<EventFeedData[]>(
  eventsRequestKey,
  true,
)

const upcomingEvents = eventResults ?? []

useEffect(() => {
  const controller = new AbortController()

  let inProgress = false

  async function loadEvents() {
    if (
  inProgress ||
  controller.signal.aborted
) {
  return
}

inProgress = true
    try {
      const events = await getClubPublicEvents(
        clubId,
        { period: 'upcoming' },
        controller.signal,
      )

      if (!controller.signal.aborted) {
        setEventResults(
          events.map(toFeedEvent),
        )
      }
    } catch (cause) {
      if (!controller.signal.aborted) {
        setEventFailure(
          cause instanceof Error
            ? cause.message
            : 'Unable to load upcoming events.',
        )
      }
    } finally {
  inProgress = false
}
  }

 void loadEvents()

function refreshVisible() {
  if (
    document.visibilityState === 'visible'
  ) {
    void loadEvents()
  }
}

const interval = window.setInterval(
  refreshVisible,
  30_000,
)

window.addEventListener(
  'focus',
  refreshVisible,
)

return () => {
  controller.abort()

  window.clearInterval(interval)

  window.removeEventListener(
    'focus',
    refreshVisible,
  )
}
}, [
  clubId,
  eventsRetry,
  eventsRefresh,
  membershipRefresh,
  setEventResults,
  setEventFailure,
])

const paymentSubmissionRef =
  useRef(false)
const [cancelingApplication, setCancelingApplication] =
  useState(false)

const cancellationRef = useRef(false)

async function handleCancelCashApplication() {
  const pending =
    membershipEligibility?.membership.pendingApplication

  if (
    !accessToken ||
    !pending ||
    pending.kind !== 'ORDINARY' ||
    pending.status !== 'PENDING_PAYMENT' ||
    pending.paymentStatus !== 'AWAITING_CASH' ||
    cancellationRef.current
  ) {
    return
  }

 const confirmed = await confirmAction('You can apply again while registration is open.', {
    kind: 'care',
    character: 'lanyard',
    title: 'Cancel your application?',
    points: [['cash', 'Already paid in cash? Talk to the club first.']],
    cancelLabel: 'Keep my application',
    confirmLabel: 'Cancel it',
  })

if (!confirmed || cancellationRef.current) return

  cancellationRef.current = true
  setCancelingApplication(true)
  setPaymentError(null)

  try {
    await cancelCashApplication(
      accessToken,
      pending.id,
    )

    setJoinOpen(false)
    setCheckout(null)
    setPaymentResult(null)

    setMembershipRefresh(current => current + 1)
  } catch (error) {
    setPaymentError(
      error instanceof Error
        ? error.message
        : 'Unable to cancel your application.',
    )

    setMembershipRefresh(current => current + 1)
  } finally {
    cancellationRef.current = false
    setCancelingApplication(false)
  }
}
  const [checkout, setCheckout] =
  useState<MembershipCheckout | null>(null)

  const [paymentResult, setPaymentResult] =
  useState<MembershipCheckout | null>(null)

  const [cardOpen, setCardOpen] =
  useState(false)

const [selectedMembershipCard, setSelectedMembershipCard] =
  useState<StudentMembership | null>(null)

const [membershipCardStudent, setMembershipCardStudent] =
  useState<MembershipCardStudent | null>(null)

const [cardLoading, setCardLoading] =
  useState(false)

const [cardError, setCardError] =
  useState<string | null>(null)

const cardRequestRef =
  useRef<AbortController | null>(null)

const [cardAccessToken, setCardAccessToken] =
  useState<string | null>(null)

useEffect(() => {
  const controller = new AbortController()

  async function loadMembership() {
    setMembershipLoading(true)
    setMembershipError(null)
    setMembershipAvailability(null)
    setMembershipEligibility(null)

    try {
      const availabilityResponse = await fetch(
        `/api/clubs/${clubId}/membership/availability`,
        {
          signal: controller.signal,
          cache: 'no-store',
        }
      )

      if (!availabilityResponse.ok) {
        throw new Error(
          'Membership information is temporarily unavailable.'
        )
      }

      const availability: MembershipAvailability =
        await availabilityResponse.json()

      if (accessToken) {
        const eligibilityResponse = await fetch(
          `/api/clubs/${clubId}/eligibility/me`,
          {
            headers: {
              Authorization: `Bearer ${accessToken}`,
            },
            signal: controller.signal,
            cache: 'no-store',
          }
        )

        if (!eligibilityResponse.ok) {
          throw new Error(
            'We could not check your membership eligibility.'
          )
        }

        const eligibility: StudentMembershipEligibility =
          await eligibilityResponse.json()

        if (!controller.signal.aborted) {
          setMembershipEligibility(eligibility)
        }
      }

      if (!controller.signal.aborted) {
        setMembershipAvailability(availability)
      }
    } catch (error) {
      if (!controller.signal.aborted) {
        setMembershipError(
          error instanceof Error
            ? error.message
            : 'Membership information is unavailable.'
        )
      }
    } finally {
      if (!controller.signal.aborted) {
        setMembershipLoading(false)
      }
    }
  }

  void loadMembership()

  return () => controller.abort()
}, [
  clubId,

  accessToken,

  membershipRefresh,
])
  useEffect(() => {
    const controller = new AbortController()
    async function loadClub() {
      setError(null)
      setLeadershipError(false)
      try {
const [clubResponse, leadershipResponse] = await Promise.all([
  fetch(`/api/clubs/${clubId}`, {
    signal: controller.signal,
    cache: 'no-store',
  }),

  fetch(`/api/clubs/${clubId}/leadership`, {
    signal: controller.signal,
    cache: 'no-store',
  }),
])
        if (!clubResponse.ok) {
          if (!controller.signal.aborted) setMissing([400, 404].includes(clubResponse.status))
          throw new Error('Unable to load club')
        }
        const data: ApiClub = await clubResponse.json()
        if (!controller.signal.aborted) setClub(data)
        if (leadershipResponse.ok) {
          const info: Leadership = await leadershipResponse.json()
          if (!controller.signal.aborted) setLeadership(info)
        } else if (!controller.signal.aborted) {
          setLeadership(null)
          setLeadershipError(true)
        }
      } catch (err) {
        if (!controller.signal.aborted) setError(err instanceof Error ? err.message : 'Something went wrong')
      } finally {
        if (!controller.signal.aborted) setLoading(false)
      }
    }
    void loadClub()
    return () => controller.abort()
  }, [clubId, membershipRefresh])

 useEffect(() => {
  return () => {
    cardRequestRef.current?.abort()
    cardRequestRef.current = null
  }
}, [])
async function openMembershipCard(
  requestedStatus: 'ACTIVE' | 'EXPIRED',
) {
  if (!accessToken || cardRequestRef.current) {
    return
  }

  const controller = new AbortController()

  cardRequestRef.current = controller

  setCardLoading(true)
  setCardError(null)
  setCardOpen(false)
  setSelectedMembershipCard(null)
  setMembershipCardStudent(null)

  try {
    const result = await getStudentMemberships(
      accessToken,
      controller.signal,
    )

    if (controller.signal.aborted) {
      return
    }

    const membership = result.memberships
      .filter(
        item =>
          item.clubId === clubId &&
          item.status === requestedStatus,
      )
      .sort(
        (a, b) =>
          new Date(b.expiresAt).getTime() -
          new Date(a.expiresAt).getTime(),
      )[0]

    if (!membership) {
      setCardError(
        requestedStatus === 'ACTIVE'
          ? 'No active membership card is available.'
          : 'No expired membership card is available.',
      )

      setMembershipRefresh(
        current => current + 1,
      )

      return
    }

    setSelectedMembershipCard(membership)

    setMembershipCardStudent(result.student)
    setCardAccessToken(accessToken)

    setCardOpen(true)
  } catch (error) {
    if (controller.signal.aborted) {
      return
    }

    setCardError(
      error instanceof Error
        ? error.message
        : 'Unable to load your membership card.',
    )
  } finally {
    if (cardRequestRef.current === controller) {
      cardRequestRef.current = null

      setCardLoading(false)
    }
  }
}

function closeMembershipCard() {
  setCardOpen(false)
  setCardAccessToken(null)

  setSelectedMembershipCard(null)

  setMembershipCardStudent(null)

  setCardError(null)
}
function viewNominationPaymentStatus() {
  const pending = membershipEligibility?.membership.pendingApplication
  if (!pending || !club || !accessToken || pending.kind !== 'BOARD_ONBOARDING') return
  setJoinOpen(false)
  setPaymentResult({
    applicationId: pending.id,
    clubId,
    clubName: club.name,
    kind: pending.kind,
    feeType: pending.feeType,
    amount: pending.quotedAmount,
    currency: pending.currency,
    paymentDeadlineAt: pending.paymentDeadlineAt,
  })
  window.scrollTo(0, 0)
}

function openPaymentSelection() {
  setPaymentError(null)

  setJoinOpen(true)
}

function closePaymentSelection() {
  if (paymentSubmissionRef.current) {
    return
  }

  setJoinOpen(false)

  setPaymentError(null)
}

async function submitMembershipPayment(
  method: PaymentMethod,
) {
  if (
    !accessToken ||
    !club ||
    paymentSubmissionRef.current
  ) {
    return
  }

  const membership =
    membershipEligibility?.membership

  if (!membership) {
    return
  }

  const pending =
    membership.pendingApplication

  if (
    !pending &&
    !membership.canApply
  ) {
    return
  }

  if (pending?.kind === 'BOARD_ONBOARDING') {
    if (!membership.pendingBoardNomination ||
        pending.nominalDeadlinePassed ||
        Date.now() >= Math.min(
          Date.parse(pending.paymentDeadlineAt),
          Date.parse(membership.pendingBoardNomination.deadlineAt),
        )) {
      setJoinOpen(false)
      setPaymentError('The nomination payment deadline has passed. Refresh your nomination status.')
      setMembershipRefresh(current => current + 1)
      return
    }
    if (pending.status === 'PAYMENT_PROCESSING' ||
        pending.paymentStatus === 'PROCESSING' ||
        pending.paymentStatus === 'AWAITING_CASH') return
  }

  paymentSubmissionRef.current = true

  setPaymentSubmitting(true)

  setPaymentError(null)

  try {
    /*
     * Reuse the existing application whenever
     * one is already available.
     */
    const application =
      pending ??
      (
        await createMembershipApplication(
          accessToken,

          clubId,
        )
      ).application

    if (method === 'ONLINE') {
      setCheckout({
        applicationId:
          application.id,

        clubId,

        clubName:
          club.name,

        kind:
          application.kind,

        feeType:
          application.feeType,

        amount:
          application.quotedAmount,

        currency:
          application.currency,

        paymentDeadlineAt:
          application.paymentDeadlineAt,
      })

      setJoinOpen(false)

      window.scrollTo(0, 0)

      return
    }

    await selectCashPayment(
      accessToken,

      application.id,
    )

    setJoinOpen(false)

    setMembershipRefresh(
      current => current + 1,
    )
  } catch (error) {
    setPaymentError(
      error instanceof Error
        ? error.message
        : 'Unable to submit your membership application.',
    )

    /*
     * Reconcile the actual application state.
     * A request might have committed before
     * a later network or payment error occurred.
     */
    setMembershipRefresh(
      current => current + 1,
    )
  } finally {
    paymentSubmissionRef.current = false

    setPaymentSubmitting(false)
  }
}
if (
  paymentResult &&
  paymentResult.clubId === clubId &&
  accessToken
) {
  return (
    <MembershipPaymentResult
      key={paymentResult.applicationId}

      checkout={paymentResult}

      accessToken={accessToken}

      onBack={() => {
        setPaymentResult(null)

        setMembershipRefresh(
          current => current + 1,
        )

        window.scrollTo(0, 0)
      }}

      onDashboard={() => {
        setPaymentResult(null)

        onDashboard()
      }}

      onRetry={() => {
        setCheckout(paymentResult)

        setPaymentResult(null)

        window.scrollTo(0, 0)
      }}
    />
  )
}

if (
  checkout &&
  checkout.clubId === clubId &&
  accessToken
) {
  return (
    <Payment
      checkout={checkout}

      accessToken={accessToken}

      onBack={() => {
        setCheckout(null)

        setMembershipRefresh(
          current => current + 1,
        )

        window.scrollTo(0, 0)
      }}

      onProcessing={() => {
        setPaymentResult(checkout)

        setCheckout(null)

        window.scrollTo(0, 0)
      }}
    />
  )
}
  if (loading) return <PageWaiting page="club" />
  if (error && !missing) {
    return (
      <LoadProblem
        what="this club"
        className="py-20"
        onRetry={() => {
          setLoading(true)
          setMembershipRefresh(value => value + 1)
        }}
      />
    )
  }
  if (error || !club) return (
    <div className="mx-auto max-w-7xl px-6 py-24">
      <h1 className="font-display text-5xl">Club not found.</h1>
      <button type="button" onClick={onBack} className="mt-6 rounded-full bg-ink px-6 py-3 text-white">Browse clubs</button>
    </div>
  )

  const initials = getClubInitials(club.name)
  const [coverBg, coverFg] = clubTone(club.id)
  //const fallbackClass = 'bg-ink/10 text-ink'
  return (
    <div className="min-h-screen bg-paper text-ink">
      <section className="relative isolate overflow-hidden" style={{ background: coverBg, color: coverFg }}>
        {club.logoUrl && <img src={club.logoUrl} alt="" className="absolute inset-0 -z-10 h-full w-full object-cover opacity-30 mix-blend-multiply" />}
        <span aria-hidden="true" className="pointer-events-none absolute -bottom-24 right-0 select-none font-display text-[18rem] italic leading-none opacity-20">{initials}</span>
        <div className="relative mx-auto max-w-7xl px-5 pb-16 pt-8 sm:px-8 sm:pb-24">
          <button type="button" onClick={onBack} className="mb-16 inline-flex items-center gap-2 text-sm font-semibold opacity-80 hover:opacity-100"><ArrowLeft size={16} /> All clubs</button>
          <div className="flex flex-wrap items-center gap-2">
            <span className="rounded-full bg-white/70 px-4 py-2 text-xs font-semibold">{club.classification.replaceAll('_', ' ')}</span>
            {club.labels.map(({ label }) => <span key={label.id} className="rounded-full border border-current/30 px-4 py-2 text-xs font-semibold">#{label.name}</span>)}
          </div>
          <h1 className="anim-rise mt-5 max-w-4xl font-display text-6xl leading-[0.92] sm:text-8xl">{club.name}</h1>
          <p className="mt-5 max-w-xl text-lg opacity-85">{club.description}</p>
        </div>
      </section>
      <div className="mx-auto grid max-w-7xl gap-12 px-5 py-14 sm:px-8 lg:grid-cols-[1fr_380px]">
        <div className="space-y-16">
          <section>
            <p className="mb-3 font-mono text-xs uppercase tracking-[0.2em] text-rose">About</p>
            <p className="max-w-2xl font-display text-3xl leading-snug sm:text-4xl">{club.description}</p>
            <div className="mt-10 grid gap-4 sm:grid-cols-3"><div className="rounded-2xl border border-ink/10 bg-card p-5">
              <Users size={18} className="mb-3 text-rose" />
              <p className="font-semibold">
  {club.memberCount.toLocaleString('en-US')}{' '}
  {club.memberCount === 1 ? 'member' : 'members'}
</p>
              {club.foundedYear && <p className="text-sm text-ink-2">Since {club.foundedYear}</p>}
            </div></div>
            
          </section>
          <section>
            <p className="font-mono text-xs uppercase tracking-[0.2em] text-rose">Leadership</p>
            <h2 className="mt-2 font-display text-5xl">The board</h2>
            {/* Same Figma card layout: 3 responsive columns, circular photo/initials, name, then role. */}
            <div className="mt-8 grid grid-cols-2 gap-3 sm:grid-cols-3 sm:gap-4">
              {leadership?.board.map(member => (
                <div
                  key={member.id}
                  className={cx(
                    'flex min-w-0 flex-col rounded-2xl border border-ink/10 bg-card p-4 max-sm:items-center max-sm:text-center sm:p-5',
                    member.role.trim().toLowerCase() === 'president' && 'max-sm:-order-1 max-sm:col-span-2 max-sm:bg-lilac',
                  )}
                >
                  <BoardAvatar
                    name={member.name}
                    photo={member.photo}
                    backgroundColor={coverBg}
                    textColor={coverFg}
                  />
                  <p className="max-w-full break-words font-semibold">{member.name}</p>
                  <p className="max-w-full break-words text-sm text-ink-2">{member.role}</p>
                </div>
              ))}
              {!leadershipError && leadership?.board.length === 0 && <p className="col-span-full text-ink-2">No board recorded.</p>}
              {leadershipError && <p role="status" className="col-span-full text-ink-2">Board information could not be loaded.</p>}
            </div>
            {leadership?.supervisor && <p className="mt-4 flex items-center gap-2 text-sm text-ink-2"><ShieldCheck size={16} /> Supervised by {leadership.supervisor}</p>}
            {!leadership?.supervisor && !leadershipError && <p className="mt-4 flex items-center gap-2 text-sm text-ink-2"><ShieldCheck size={16} /> No supervisor assigned.</p>}
          </section>
{club.status === 'ACTIVE' && (
  <section>
    <p className="font-mono text-xs uppercase tracking-[0.2em] text-rose">
      What's on
    </p>

    <h2 className="mt-2 font-display text-5xl">
      Upcoming events
    </h2>

    <div className="mt-6">

      {eventsError && eventResults !== null && (
  <p
    role="status"
    className="mb-3 rounded-xl bg-butter/30 p-3 text-sm text-ink"
  >
    Event information could not be refreshed.
    Displayed availability may be outdated.
  </p>
)}

      {eventsLoading ? (
        <WaitingRows count={2} />
     ) : eventsError && eventResults === null ? (
        <div role="alert">
          <p className="text-sm text-rose">
            Unable to load upcoming events.
          </p>

          <button
            type="button"
            onClick={() =>
              setEventsRetry(value => value + 1)
            }
            className="mt-3 rounded-full border border-ink/20 px-4 py-2 text-sm font-semibold hover:border-ink"
          >
            Retry
          </button>
        </div>
      ) : (
       <EventFeed
  events={upcomingEvents}
  accessToken={accessToken}
  refreshVersion={eventsRefresh}
  filterable={false}
  limit={Number.POSITIVE_INFINITY}
  onEventClick={setSelectedEventId}
  empty={
    <EmptyScene
      scene="ladder"
      size="lg"
      title="The next one is on its way"
      text="This club is getting things ready. New events show up here first."
    />
  }
/>
      )}
    </div>
  </section>
)}
        </div>
        <aside className="lg:sticky lg:top-24 lg:self-start">
  <div className="rounded-3xl bg-plum p-7 text-white shadow-xl">

    <p className="font-mono text-xs uppercase tracking-[0.2em] text-butter">
      Membership
    </p>

    {membershipLoading ? (

      <p className="mt-5 text-sm text-white/70" role="status">
        Checking membership information...
      </p>

    ) : membershipError || !membershipAvailability ? (

      <p className="mt-5 text-sm text-rose-soft" role="alert">
        {membershipError ??
          'Membership information is currently unavailable.'}
      </p>

    ) : membershipEligibility?.membership.pendingBoardNomination &&
        membershipEligibility.membership.pendingApplication?.kind === 'BOARD_ONBOARDING' ? (
      <>
        <BoardNominationMembership
          nomination={membershipEligibility.membership.pendingBoardNomination}
          application={membershipEligibility.membership.pendingApplication}
          alreadyActiveMember={membershipEligibility.membership.alreadyActiveMember}
          submitting={paymentSubmitting}
          onPayment={openPaymentSelection}
          onRefresh={() => setMembershipRefresh(current => current + 1)}
          onViewPaymentStatus={viewNominationPaymentStatus}
        />
        {membershipEligibility.membership.alreadyActiveMember && (
          <Btn v="light" className="mt-3 w-full" disabled={cardLoading}
            onClick={() => void openMembershipCard('ACTIVE')}>
            {cardLoading ? 'Loading membership card...' : 'View my membership card'}
          </Btn>
        )}
      </>
   ) : membershipEligibility?.membership.action === 'AWAITING_CASH' ? (

  <>
    <p className="mt-3 font-display text-4xl">
      Application pending
    </p>

    {membershipEligibility.membership.pendingApplication && (
      <p className="mt-2 text-sm text-white/70">
        Pay{' '}

        {formatMembershipPrice(
          membershipEligibility.membership.pendingApplication.quotedAmount,

          membershipEligibility.membership.pendingApplication.currency,
        )}

        {' '}in person to the{' '}

        {membershipEligibility.membership.pendingApplication.kind === 'BOARD_ONBOARDING'
          ? 'Deanship'
          : 'club treasurer'}

        {' '}before{' '}

        <strong className="text-white">
          {new Date(
            membershipEligibility.membership.pendingApplication.paymentDeadlineAt,
          ).toLocaleString('en-GB', {
            timeZone: 'Asia/Hebron',

            day: 'numeric',

            month: 'short',

            year: 'numeric',

            hour: '2-digit',

            minute: '2-digit',
          })}
        </strong>.

        {' '}After that it expires.
      </p>
    )}

    <div className="mt-6 rounded-2xl bg-white/10 p-4 text-sm">
      Awaiting payment confirmation.
    </div>

<button
  type="button"
  disabled={cancelingApplication}
  onClick={() => {
    setMembershipRefresh(
      current => current + 1,
    )
  }}
  className="mt-3 w-full rounded-full border border-white/30 px-6 py-3 text-sm font-semibold transition hover:bg-white/10 disabled:opacity-50"
>
  Refresh payment status
</button>

{membershipEligibility.membership.pendingApplication?.kind ===
  'ORDINARY' &&
  membershipEligibility.membership.pendingApplication?.status ===
    'PENDING_PAYMENT' &&
  membershipEligibility.membership.pendingApplication?.paymentStatus ===
    'AWAITING_CASH' && (
    <button
      type="button"
      disabled={cancelingApplication}
      onClick={() => void handleCancelCashApplication()}
      className="mt-2 w-full rounded-full border border-paper/50 px-6 py-3 text-sm font-semibold text-rose-soft transition hover:bg-rose/40 disabled:opacity-50"
    >
      {cancelingApplication
        ? 'Canceling application...'
        : 'Cancel application'}
    </button>
  )}
  </>

) : membershipEligibility?.membership.action === 'PAYMENT_PROCESSING' ? (

  <>
  <p className="mt-3 font-display text-4xl">
    Payment processing
  </p>

  <p className="mt-2 text-sm text-white/70">
    Your payment is awaiting confirmation.
  </p>

  <button
    type="button"
    onClick={() => {
      const pending =
        membershipEligibility.membership.pendingApplication

      if (!pending) return

      setPaymentResult({
        applicationId: pending.id,

        clubId,

        clubName: club.name,

        kind: pending.kind,

        feeType: pending.feeType,

        amount: pending.quotedAmount,

        currency: pending.currency,

        paymentDeadlineAt:
          pending.paymentDeadlineAt,
      })

      window.scrollTo(0, 0)
    }}
    className="mt-6 w-full rounded-full border border-white/30 px-6 py-3 text-sm font-semibold transition hover:bg-white/10"
  >
    Refresh payment status
  </button>
</>

) : membershipEligibility?.membership.action === 'CONTINUE_PAYMENT' ? (

  <>
    <p className="mt-3 font-display text-4xl">
      Application pending
    </p>

    {membershipEligibility.membership.pendingApplication && (
      <p className="mt-2 text-sm text-white/70">
        {formatMembershipPrice(
          membershipEligibility.membership.pendingApplication.quotedAmount,

          membershipEligibility.membership.pendingApplication.currency,
        )}
      </p>
    )}

    <button
      type="button"
      onClick={openPaymentSelection}
      disabled={paymentSubmitting}
      className="mt-6 w-full rounded-full bg-butter px-6 py-3 font-semibold text-ink transition hover:opacity-90 disabled:opacity-60"
    >
      Continue payment
    </button>
  </>

) : membershipEligibility?.membership.alreadyActiveMember ? (

      <>
  <p className="mt-3 flex items-center gap-2 font-display text-4xl">
    <BadgeCheck className="text-mint" />

    You're a member
  </p>

  {membershipEligibility?.membership.activeMembership
    ?.membershipNumber && (
    <p className="mt-3 font-mono text-sm text-white/70">
      {
        membershipEligibility.membership
          .activeMembership.membershipNumber
      }
    </p>
  )}

  {membershipEligibility?.membership
    .activeMembershipExpiresAt && (
    <p className="text-sm text-white/70">
      Active until{' '}

      {formatMembershipDate(
        membershipEligibility.membership
          .activeMembershipExpiresAt,
      )}
    </p>
  )}

  <Btn
    type="button"
    v="butter"
    className="mt-6 w-full"
    disabled={cardLoading}
    onClick={() => {
      void openMembershipCard('ACTIVE')
    }}
  >
    {cardLoading
      ? 'Loading membership card...'
      : 'View my membership card'}
  </Btn>
</>

    ) : (

      <>
        {(() => {
          const eligibility = membershipEligibility

          const membership = eligibility?.membership

          const isStudent = accessToken !== null

          const isEligible = eligibility?.eligible === true

          const registrationOpen =
            membershipAvailability.registrationAvailable

          const isReturning =
            membership?.hasPreviousMembership === true

          const personalizedPrice =
            membership?.amount ?? null

          const personalizedCurrency =
            membership?.currency ?? null

          const publicFees =
            membershipAvailability.effectiveFees

          const displayPrice = isStudent
            ? personalizedPrice
            : publicFees?.firstTimeFee ?? null

          const displayCurrency = isStudent
            ? personalizedCurrency
            : publicFees?.currency ?? null

          const windowMessage =
            registrationWindowMessage(membershipAvailability)

          const canApply =
            membership?.canApply === true

          return (
            <>
              {displayPrice !== null &&
                displayCurrency !== null && (

                <div className="mt-4 flex items-end gap-3">
                  <p className="font-display text-7xl leading-none">
                    {formatMembershipPrice(
                      displayPrice,
                      displayCurrency
                    )}
                  </p>

                  <p className="pb-2 text-sm text-white/70">
                    {isStudent
                      ? membership?.feeType === 'RENEWAL'
                        ? 'renewal fee'
                        : 'first-time fee'
                      : 'first-time'}
                  </p>
                </div>

              )}

              {!isStudent && publicFees && (

                <p className="mt-1 text-sm text-white/60">
                  Renewal{' '}
                  {formatMembershipPrice(
                    publicFees.renewalFee,
                    publicFees.currency
                  )}
                </p>

              )}

              {!displayPrice && (
                <h2 className="mt-4 font-display text-4xl">
                  Join this club
                </h2>
              )}

              {isReturning && (
                <p className="mt-1 text-sm text-mint">
                  Welcome back. You've been a member before.
                </p>
              )}

              {windowMessage && (

                <p
                  className={`mt-5 rounded-xl p-3 text-sm ${
                    registrationOpen
                      ? 'bg-mint/15 text-mint'
                      : 'bg-butter/15 text-butter'
                  }`}
                >
                  {windowMessage}
                </p>

              )}

              {isStudent && eligibility && (

                <p
                  className={`mt-5 flex items-start gap-2 rounded-xl p-3 text-sm ${
                    isEligible
                      ? 'bg-mint/15 text-mint'
                      : 'bg-rose/15 text-rose-soft'
                  }`}
                >

                  {isEligible ? (
                    <BadgeCheck
                      size={18}
                      className="mt-0.5 shrink-0"
                    />
                  ) : (
                    <Lock
                      size={18}
                      className="mt-0.5 shrink-0"
                    />
                  )}

                  <span>
                    {eligibilityExplanation(eligibility.reason)}
                  </span>

                </p>

              )}

              {!isStudent ? (

                <button
                  type="button"
                  onClick={onSignIn}
                  className="mt-6 w-full rounded-full bg-butter px-6 py-3 font-semibold text-ink transition hover:opacity-90"
                >
                  Sign in to join
                </button>

              ) : (

                <button
                  type="button"
                  disabled={
                    !canApply ||
                    paymentSubmitting
                  }
                  aria-disabled={
                    !canApply ||
                    paymentSubmitting
                  }
                  onClick={openPaymentSelection}
                  title={
                    !isEligible
                      ? 'You do not meet this club’s eligibility requirements.'
                      : !registrationOpen
                        ? 'Membership registration is not currently open.'
                        : undefined
                  }
                  className="mt-6 w-full rounded-full bg-butter px-6 py-3 font-semibold text-ink transition hover:opacity-90 disabled:cursor-not-allowed disabled:opacity-60"
                >
                  {isReturning
                    ? 'Renew membership'
                    : 'Apply to join'}
                </button>
              )}

              {isStudent && isReturning && !membership?.alreadyActiveMember && (
                <button
                  type="button"
                  disabled={cardLoading}
                  onClick={() => {
                    void openMembershipCard('EXPIRED')
                  }}
                  className="mt-3 w-full text-center text-sm text-white/70 underline underline-offset-4 hover:text-white disabled:opacity-50"
                >
                  {cardLoading
                    ? 'Loading membership card...'
                    : 'View my expired card'}
                </button>
              )}
            </>
          )
        })()}
      </>

    )}

    {paymentError && !joinOpen && (
      <p role="alert" className="mt-4 rounded-xl bg-rose/15 p-3 text-sm text-rose-soft">{paymentError}</p>
    )}

    {cardError && (
      <p role="alert" className="mt-4 rounded-xl bg-rose/15 p-3 text-sm text-rose-soft">
        {cardError}
      </p>
    )}

   {club.status === 'ACTIVE' && (
  <button
    type="button"
    onClick={() => {
      if (!isSignedIn || !accessToken) {
        onSignIn()
        return
      }

      setMessagingTarget({
        clubId,
        accessToken,
      })
    }}
    className="mt-3 block w-full rounded-full border border-white/30 px-6 py-3 text-center text-sm font-semibold transition hover:bg-white/10"
  >
    Contact the club
  </button>
)}

    

  </div>
</aside>
      </div>

      {messagingTarget &&
  accessToken &&
  messagingTarget.accessToken === accessToken &&
  messagingTarget.clubId === clubId &&
  club.status === 'ACTIVE' && (
    <ClubMessagingModal
      accessToken={accessToken}
      clubId={clubId}
      clubName={club.name}
      onClose={() => setMessagingTarget(null)}
    />
  )}
<EventModal
  event={
    upcomingEvents.find(
      event => event.id === selectedEventId,
    ) ?? null
  }
  isPast={false}
  isSignedIn={isSignedIn}
  accessToken={accessToken}
  onRegistrationChanged={() => {
  setEventsRefresh(current => current + 1)
}}
  onSignIn={onSignIn}
  onClose={() => setSelectedEventId(null)}
  onClubClick={targetClubId => {
    setSelectedEventId(null)

    if (targetClubId !== clubId) {
      onClubClick(targetClubId)
    }
  }}
/>
      {joinOpen &&
        membershipEligibility?.membership &&
        (
          membershipEligibility.membership.pendingApplication ||
          membershipEligibility.membership.canApply
        ) && (

        <PaymentSelectionModal
          open={joinOpen}

          clubName={club.name}

          feeType={
            membershipEligibility.membership.pendingApplication?.feeType ??
            membershipEligibility.membership.feeType ??
            'FIRST_TIME'
          }

          applicationKind={
            membershipEligibility.membership.pendingApplication?.kind ??
            'ORDINARY'
          }

          amount={
            membershipEligibility.membership.pendingApplication?.quotedAmount ??
            membershipEligibility.membership.amount ??
            ''
          }

          currency={
            membershipEligibility.membership.pendingApplication?.currency ??
            membershipEligibility.membership.currency ??
            ''
          }

          submitting={paymentSubmitting}

          error={paymentError}

          onClose={closePaymentSelection}

          onSubmit={method => {
            void submitMembershipPayment(method)
          }}

          onlineAvailable={true}
        />

      )}

      {cardOpen &&
        accessToken &&
        cardAccessToken === accessToken &&
        selectedMembershipCard &&
        membershipCardStudent &&
        selectedMembershipCard.clubId === clubId && (
          <MembershipCardModal
            key={selectedMembershipCard.id}
            membership={selectedMembershipCard}
            student={membershipCardStudent}
            onClose={closeMembershipCard}
            onRenew={() => {
              closeMembershipCard()
              setMembershipRefresh(current => current + 1)
            }}
          />
        )}

    </div>
  )
}
