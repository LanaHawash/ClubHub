import { useCallback, useState } from 'react'
import { CalendarDays, Clock, Eye, MapPin, RefreshCw, Star, UserRound, Users, Video, type LucideIcon } from 'lucide-react'

import { getPublicEvent } from '../../api/events'
import type { StudentEventActivityItem } from '../../api/studentEventActivity.types.ts'
import { useEventAdminResource } from '../../hooks/useEventAdminResource'
import { useEventPaymentStatus } from '../../hooks/useEventPaymentStatus'
import { activityStory, changesSinceSignUp, type StoryPayment } from '../../utils/activityStory.ts'
import { clubTone, getClubInitials } from '../../utils/clubPresentation'
import { EVENT_TIME_ZONE, eventLocalDate, formatEventDate, formatEventTime } from '../../utils/eventDates'
import { resolveEventPaymentView } from '../../utils/eventPaymentPresentation'
import { eventCategoryLabel, organiserNames } from '../../utils/eventPresentation'
import { hasActivityEnded, isActiveActivity } from '../../utils/studentActivityCalendar.ts'
import { cx } from '../../utils/uiStyles'
import { Btn } from '../FigmaUI'
import StudentCertificateModal from '../StudentCertificateModal'
import ActivityDialog from './ActivityDialog'
import ActivityStory from './ActivityStory'
import CertificateStamp from './CertificateStamp'
import { categoryDots } from './dayKinds'
import EventStanding, { StandingLoading } from './EventStanding'

type Schedule = Pick<StudentEventActivityItem['event'], 'startsAt' | 'startDate' | 'endsAt' | 'endDate'> & {
  startTime?: string | null
}
type Fact = { label: string; value: string; Icon: LucideIcon }

const localDay = (moment: string | null, day: string | null) =>
  moment ? eventLocalDate(new Date(moment)) : day?.slice(0, 10) ?? null

function dateRange(event: Schedule) {
  const start = formatEventDate(event)
  const end = event.endsAt || event.endDate
    ? formatEventDate({ startsAt: event.endsAt, startDate: event.endDate })
    : start
  return end === start ? start : `${start} to ${end}`
}

function timeRange(event: Schedule) {
  const start = formatEventTime(event)
  if (!event.startsAt || !event.endsAt) return start
  return localDay(event.startsAt, null) === localDay(event.endsAt, null)
    ? `${start} to ${formatEventTime({ startsAt: event.endsAt, startDate: null })}`
    : `From ${start}`
}

function dayChip(event: Schedule) {
  const start = localDay(event.startsAt, event.startDate)
  if (!start) return 'Coming up'
  const days = Math.round((Date.parse(start) - Date.parse(eventLocalDate())) / 86_400_000)
  if (days < 0) return 'Happening now'
  return days === 0 ? 'Today' : days === 1 ? 'Tomorrow' : `In ${days} days`
}

function roleLine({ registration, attendance }: StudentEventActivityItem, ended: boolean) {
  if (registration.participationType === 'ORGANIZER') {
    return ended ? 'You organized this event' : 'You are organizing this event'
  }
  if (ended) return attendance.state === 'PRESENT' ? 'You came as an attendee' : 'You signed up as an attendee'
  return registration.status === 'CONFIRMED' ? 'You are going as an attendee' : 'You signed up as an attendee'
}

/** The date stub and facts of an event that is still ahead. */
function EventTicket({ event, facts }: { event: Schedule; facts: Fact[] }) {
  const start = localDay(event.startsAt, event.startDate)
  const part = (options: Intl.DateTimeFormatOptions) => start
    ? new Date(`${start}T00:00:00Z`).toLocaleDateString('en-GB', { timeZone: 'UTC', ...options }) : ''
  return (
    <div className="ticket mt-5 flex overflow-hidden rounded-[22px] bg-plum text-paper">
      <p className="flex w-[104px] shrink-0 flex-col items-center justify-center bg-rose py-4">
        <span className="font-display text-[58px] leading-[.9]">{part({ day: 'numeric' }) || '?'}</span>
        <span className="text-[15px] font-bold">{part({ month: 'short' })}</span>
      </p>
      <div aria-hidden="true" className="my-3 border-l-[3px] border-dotted border-paper/70" />
      <dl className="grid min-w-0 flex-1 content-center gap-2 px-[18px] py-4">
        {facts.map(({ label, value, Icon }) => (
          <div key={label} className="flex items-center gap-2.5">
            <dt className="text-butter"><Icon size={17} aria-hidden="true" /><span className="sr-only">{label}</span></dt>
            <dd className="min-w-0 text-[15px] font-semibold leading-tight">{value}</dd>
          </div>
        ))}
      </dl>
    </div>
  )
}

export default function EventPopup({ accessToken, item, onClose, onChanged }: {
  accessToken: string
  item: StudentEventActivityItem
  onClose: () => void
  onChanged: () => void
}) {
  const { event, certificate } = item
  const { id: eventId, primaryClub: { id: clubId } } = event
  const [certificateOpen, setCertificateOpen] = useState(false)
  const ended = hasActivityEnded(item)
  const live = !ended && isActiveActivity(item)

  const loadDetails = useCallback(async (signal: AbortSignal) => {
    const result = await getPublicEvent(eventId, signal)
    if (result.id !== eventId || result.clubId !== clubId) {
      throw new Error('Event details have changed.')
    }
    return result
  }, [eventId, clubId])
  const { data: details, loading: detailsLoading, error: detailsError, refresh: refreshDetails } = useEventAdminResource(
    JSON.stringify(['calendar-event', eventId, clubId]),
    loadDetails,
    { enabled: event.status === 'PUBLISHED', pollIntervalMs: live ? 30_000 : false, silentRefresh: true },
  )

  const payment = useEventPaymentStatus(accessToken, item.registration.id, live)
  const registration = live ? payment.registration : null
  // The live event is newer than the calendar's record of it.
  const shown = { ...event, ...(live && details) }
  const online = shown.deliveryMode === 'ONLINE'
  const place = details?.location ||
    (online ? 'Online' : shown.deliveryMode === 'IN_PERSON' ? 'In person' : null)
  const seats = live ? details?.remainingSeats : null
  const range = dateRange(shown)

  const facts: Fact[] = [
    { label: 'Date', value: range, Icon: CalendarDays },
    { label: 'Time', value: timeRange(shown), Icon: Clock },
    ...(place ? [{ label: 'Place', value: place, Icon: online ? Video : MapPin }] : []),
    ...(seats != null ? [{
      label: 'Seats',
      value: seats <= 0 ? 'Full' : `${seats} of ${details?.capacity} seats left`,
      Icon: Users,
    }] : []),
  ]

  const image = details?.imageUrl ?? registration?.event.imageUrl
  const [coverBack, coverText] = clubTone(clubId)
  const RoleIcon = item.registration.participationType === 'ORGANIZER' ? Star : UserRound
  const changes = changesSinceSignUp(item)

  const view = resolveEventPaymentView(registration, payment.history)
  const waiting: StoryPayment =
    (registration ?? item.registration).status !== 'PENDING_PAYMENT' ? 'none'
      : view === 'PROCESSING' ? 'checking' : view === 'RETRY' ? 'failed' : 'waiting'

  const record = (
    <>
      {changes.length > 0 && (
        <div className="mt-5 rounded-[20px] bg-paper px-[18px] py-3.5">
          <p className="flex items-center gap-2.5 font-bold"><RefreshCw size={18} aria-hidden="true" /> Changed after you signed up</p>
          <dl className="mt-2 grid gap-2">
            {changes.map(change => (
              <div key={change.label}>
                <dt className="text-[12.5px] text-ink-2">{change.label}</dt>
                <dd className="text-[15px]">
                  <s className="block text-ink-2">{change.before}</s>
                  <strong>{change.after}</strong>
                </dd>
              </div>
            ))}
          </dl>
        </div>
      )}
      <h4 className="mb-3.5 mt-[26px] font-display text-[26px] leading-none">{ended ? 'How it went' : 'Where you are'}</h4>
      <ActivityStory steps={activityStory(item, waiting)} />
      {certificate && (
        <div className="relative mt-1.5 overflow-hidden rounded-[20px] bg-[#fbefc2] p-[18px] ring-[1.5px] ring-inset ring-[#e3b42f]">
          <CertificateStamp className="absolute -right-1.5 -top-2 w-[118px] -rotate-14 opacity-90" />
          <div className="pr-[110px]">
            <p className="font-display text-[27px] leading-tight">Your certificate</p>
            <p className="mt-1.5 text-sm">
              Issued {new Date(certificate.issuedAt).toLocaleDateString('en-GB', {
                timeZone: EVENT_TIME_ZONE, day: 'numeric', month: 'long', year: 'numeric',
              })}
              {certificate.participationType === 'ORGANIZER' && ', as an organizer'}
            </p>
            <p className="mt-0.5 break-all font-mono text-[12.5px] font-medium">{certificate.certificateNumber}</p>
          </div>
          <Btn className="mt-3.5 min-h-11 bg-plum" aria-haspopup="dialog" onClick={() => setCertificateOpen(true)}>
            <Eye size={16} aria-hidden="true" /> Preview certificate
          </Btn>
        </div>
      )}
    </>
  )

  return (
    <ActivityDialog label={shown.title} onClose={onClose}>
      <div className="relative">
        {image ? (
          <img src={image} alt="" className="h-[210px] w-full object-cover" />
        ) : (
          <div aria-hidden="true" className="grid h-[150px] place-items-center overflow-hidden" style={{ background: coverBack, color: coverText }}>
            <span className="font-display text-[120px] italic leading-none opacity-90">{getClubInitials(event.primaryClub.name).slice(0, 4)}</span>
          </div>
        )}
        <span className={cx(
          'absolute left-[18px] top-[18px] rounded-full px-3 py-1 text-[13px] font-semibold ring-2 ring-card',
          ended ? 'bg-lilac text-plum' : 'bg-butter text-ink',
        )}>
          {ended ? 'Past' : dayChip(shown)}
        </span>
      </div>

      <div className="px-[clamp(18px,4vw,30px)] pb-7 pt-[22px]">
        <p className="flex items-center gap-2 text-sm font-semibold">
          <span aria-hidden="true" className="size-3 rounded" style={{ background: categoryDots[shown.category] ?? categoryDots.OTHER }} />
          {eventCategoryLabel(shown.category)}
        </p>
        <h3 className="mt-2 font-display text-[38px] leading-[1.02]">{shown.title}</h3>
        <p className="mt-1.5 text-ink-2">{details ? organiserNames(details) : event.primaryClub.name}</p>
        <p className="mt-2.5 flex items-center gap-2 font-semibold">
          <RoleIcon size={17} aria-hidden="true" /> {roleLine(item, ended)}
        </p>

        {ended ? (
          <dl className="mt-[18px] grid grid-cols-[repeat(auto-fit,minmax(min(100%,150px),1fr))] gap-x-[18px] gap-y-3.5">
            {facts.map(({ label, value, Icon }) => (
              <div key={label} className="flex min-w-0 gap-2.5">
                <Icon size={17} aria-hidden="true" className="mt-[3px] shrink-0 text-rose" />
                <div className="min-w-0">
                  <dt className="text-[12.5px] text-ink-2">{label}</dt>
                  <dd className="text-[15px] font-bold leading-tight">{value}</dd>
                </div>
              </div>
            ))}
          </dl>
        ) : (
          // The stub already shows a single day.
          <EventTicket event={shown} facts={facts.filter(fact => fact.label !== 'Date' || range.includes(' to '))} />
        )}

        {details?.description && <p className="mt-[18px] whitespace-pre-line">{details.description}</p>}
        {live && detailsLoading && <p role="status" className="mt-4 text-sm text-ink-2">Loading the rest of the event…</p>}
        {detailsError && live && (
          <p role="alert" className="mt-4 text-sm">
            The rest of the event did not load.{' '}
            <button type="button" className="font-semibold underline" onClick={refreshDetails}>Try again</button>
          </p>
        )}

        {!live ? record : registration ? (
          <EventStanding
            key={registration.generation}
            accessToken={accessToken}
            payment={payment}
            registration={registration}
            online={online}
            certificate={event.issuesCertificate}
            onChanged={onChanged}
          >
            {record}
          </EventStanding>
        ) : payment.error ? (
          <>
            <div role="alert" className="mt-[18px] rounded-[20px] bg-rose-soft px-[18px] py-4 text-[#6e1630]">
              <p className="font-bold">Your place did not load.</p>
              <p className="text-sm">{payment.error}</p>
              <Btn className="mt-2.5 min-h-11 bg-plum" onClick={payment.refresh}>Try again</Btn>
            </div>
            {record}
          </>
        ) : <StandingLoading />}
      </div>

      {certificate && certificateOpen && (
        <StudentCertificateModal
          accessToken={accessToken}
          certificateId={certificate.id}
          onClose={() => setCertificateOpen(false)}
        />
      )}
    </ActivityDialog>
  )
}
