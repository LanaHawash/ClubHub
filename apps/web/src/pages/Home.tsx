import { useEffect, useState } from 'react'
import { ArrowRight, Clock, MapPin, ChevronLeft,ChevronRight,Megaphone, } from 'lucide-react'

import ClubCard from '../components/ClubCard'
import { scopeLabel } from '../utils/clubPresentation'
import { useClubEligibility } from '../hooks/useClubEligibility'
import { useClubs } from '../hooks/usePublicClubs'
import EventCard from '../components/EventCard'
import EventFeed from '../components/EventFeed'
import EventModal from '../components/EventModal'
import type {
  EventFeedData,
} from '../components/EventFeed'

import {
  getPublicEvents,
} from '../api/events'

import {
  toFeedEvent,
} from '../utils/toFeedEvent'

import {
  eventSortTime,
} from '../utils/eventDates'

import {
  Btn,
} from '../staff/EventAdminUI'

import {
  eventFeeLabel,
  formatEventFee,
} from '../utils/eventPresentation'

import {
  useStudentEventQuote,
} from '../hooks/useStudentEventQuote'

type HomeProps = {
  onSignIn: () => void
  onEvents: () => void
  onClubClick: (clubId: string) => void
  isSignedIn: boolean
  accessToken?: string | null
}


export default function Home({
  onSignIn,
  onEvents,
  onClubClick,
  isSignedIn,
  accessToken = null,
}: HomeProps) {
  const { clubs, loading: clubsLoading, error: clubsError } = useClubs()
  const clubBadges = useClubEligibility(clubs, accessToken)
  const [upcomingEvents, setUpcomingEvents] = useState<EventFeedData[]>([])
const [selectedEvent, setSelectedEvent] = useState<EventFeedData | null>(null)
const [eventsLoading, setEventsLoading] = useState(true)
const [eventsError, setEventsError] = useState<string | null>(null)

useEffect(() => {
  const controller = new AbortController()

  async function loadEvents() {
    setEventsLoading(true)
    setEventsError(null)

    try {
const data = await getPublicEvents(
  { period: 'upcoming' },
  controller.signal,
)

const mapped = data
  .slice()
  .sort(
    (a, b) =>
      eventSortTime(a) -
      eventSortTime(b),
  )
  .map(toFeedEvent)
      if (!controller.signal.aborted) {
        setUpcomingEvents(mapped)
      }
    } catch (error) {
      if (!controller.signal.aborted) {
        setEventsError(
          error instanceof Error ? error.message : 'Unable to load events',
        )
      }
    } finally {
      if (!controller.signal.aborted) {
        setEventsLoading(false)
      }
    }
  }

  void loadEvents()
  return () => controller.abort()
}, [])
const featuredEvents = upcomingEvents
  .slice(0, 3)
  .map(event => {
    const date = event.date
      ? new Date(`${event.date}T12:00:00Z`)
      : null

    return {
      id: event.id,

      event,

      title: event.title,

      description:
        event.description ||
        'Discover upcoming campus activities.',

dateLabel: date
  ? date.toLocaleDateString('en-GB', {
      weekday: 'short',
      day: 'numeric',
      month: 'short',
      timeZone: 'UTC',
    })
  : 'Date TBA',

      time:
        event.startTime || 'Time TBA',

      day: date
        ? String(date.getUTCDate())
        : '—',

      month: date
        ? date.toLocaleDateString('en-GB', {
            month: 'long',
            timeZone: 'UTC',
          })
        : 'Upcoming',

      location:
        event.location || 'Location TBA',

      image: event.imageUrl,
    }
  })
  const [activeIndex, setActiveIndex] = useState(0)
  const [selectedCategory, setSelectedCategory] =useState<
    'major' | 'faculty' | 'general'
  >('major')
    const [isPlaying, setIsPlaying] = useState(true)

useEffect(() => {
  if (
    !isPlaying ||
    featuredEvents.length <= 1
  ) {
    return
  }

  const timer = window.setInterval(() => {
    setActiveIndex(
      previous =>
        (previous + 1) %
        featuredEvents.length,
    )
  }, 7000)

  return () =>
    window.clearInterval(timer)
}, [
  isPlaying,
  featuredEvents.length,
])

const safeActiveIndex =
  featuredEvents.length > 0
    ? activeIndex % featuredEvents.length
    : 0

const featuredEventData =
  featuredEvents[safeActiveIndex] ?? null
  const featuredPublicEvent =
  featuredEventData?.event.publicEvent

const {
  quote: featuredQuote,
  loading: featuredQuoteLoading,
  error: featuredQuoteError,
} = useStudentEventQuote(
  accessToken,
  featuredPublicEvent?.registrationOpen
    ? featuredPublicEvent.id
    : null,
)

let featuredActionLabel = 'See details'

if (
  featuredPublicEvent &&
  featuredPublicEvent.registrationOpen &&
  (
    featuredQuote?.registrationState ??
    featuredPublicEvent.registrationState
  ) === 'OPEN'
) {
  if (accessToken) {
    if (featuredQuoteLoading) {
      featuredActionLabel = 'See details'
    } else if (
      featuredQuoteError ||
      !featuredQuote ||
      !featuredQuote.eligible ||
      featuredQuote.amount === null
    ) {
      featuredActionLabel = 'See details'
    } else if (
      Number(featuredQuote.amount) === 0
    ) {
      featuredActionLabel = 'Reserve a seat'
    } else {
      featuredActionLabel =
        `Get tickets \u00B7 ${formatEventFee(featuredQuote.amount)}`
    }
  } else if (featuredPublicEvent.isFree) {
    featuredActionLabel = 'Reserve a seat'
  } else {
    featuredActionLabel =
      `Get tickets \u00B7 ${eventFeeLabel(featuredPublicEvent)}`
  }
}
function changeSlide(direction: number) {
  if (featuredEvents.length <= 1) {
    return
  }

  setActiveIndex(previous =>
    (
      previous +
      direction +
      featuredEvents.length
    ) % featuredEvents.length,
  )
}
    const matchingClubs = clubs.filter((club) => club.scope === selectedCategory)

    return (
    <div id="home" className="min-h-screen bg-paper text-ink">

      <main>
        {featuredEventData ? (
<section
        className="grain relative overflow-hidden bg-plum text-white"
        onMouseEnter={() => setIsPlaying(false)}
        onMouseLeave={() => setIsPlaying(true)}
        onFocusCapture={() => setIsPlaying(false)}
        onBlurCapture={(event) => {
            if (!event.currentTarget.contains(event.relatedTarget)) {
            setIsPlaying(true)
            }
        }}
      >
        <div
      aria-hidden="true"
      className="absolute -left-40 top-10 size-[36rem] rounded-full bg-rose/25 blur-3xl"
    />

    <div className="relative mx-auto grid max-w-7xl items-center gap-10 px-5 pb-20 pt-14 sm:px-8 lg:grid-cols-[1.1fr_1fr] lg:pb-28 lg:pt-20">    
        <div>
      <div key={featuredEventData.id} className="anim-rise">
        <p className="mb-6 flex items-center gap-2 font-mono text-xs uppercase tracking-[0.2em] text-butter">
          <span
            aria-hidden="true"
            className="size-2 rounded-full bg-butter"
          />
Featured {'\u00B7'} {safeActiveIndex + 1}/{featuredEvents.length}
        </p>

        <h1 className="font-display text-6xl leading-tight sm:text-7xl">
           {featuredEventData.title}
        </h1>

<p className="mt-6 line-clamp-3 max-w-lg text-lg text-white/75">
  {featuredEventData.description}
</p>

       <div className="mt-6 flex flex-wrap items-center gap-x-5 gap-y-2 text-sm text-white/80">
          <span className="inline-flex items-center gap-2">
            <Clock size={16} aria-hidden="true" className="text-rose" />
{featuredEventData.dateLabel}, {featuredEventData.time}
          </span>

          <span className="inline-flex items-center gap-2">
            <MapPin size={16} aria-hidden="true" className="text-rose" />
            {featuredEventData.location}
          </span>
          <span className="inline-flex items-center gap-1 rounded-full bg-white/15 px-2.5 py-1 text-xs font-semibold">
  {featuredEventData.event.organizerName}
</span>
        </div>

<div className="mt-9 flex flex-wrap items-center gap-3">

  <Btn
    v="butter"
    size="lg"
    onClick={() =>
      setSelectedEvent(
        featuredEventData.event,
      )
    }
  >
    {featuredActionLabel}
    <ArrowRight size={18} />
  </Btn>

  {!isSignedIn && (
    <Btn
      v="light"
      size="lg"
      onClick={onSignIn}
    >
      Student sign-in
    </Btn>
  )}

</div>
        </div>
        <div className="mt-12 flex items-center gap-4">
        <button
            type="button"
            aria-label="Previous featured event"
            onClick={() => changeSlide(-1)}
            className="grid size-11 place-items-center rounded-full border border-white/30 transition-colors hover:bg-white hover:text-ink focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-butter"
        >
            <ChevronLeft size={18} aria-hidden="true" />
        </button>

        <button
            type="button"
            aria-label="Next featured event"
            onClick={() => changeSlide(1)}
            className="grid size-11 place-items-center rounded-full border border-white/30 transition-colors hover:bg-white hover:text-ink focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-butter"
        >
            <ChevronRight size={18} aria-hidden="true" />
        </button>
         

  <div className="ml-2 flex gap-2">
    {featuredEvents.map((event, index) => (
      <button
        key={event.id}
        type="button"
        aria-label={`Show ${event.title}`}
        aria-pressed={index === safeActiveIndex}
        onClick={() => {
             
            setActiveIndex(index)
        }}
        className={`h-1.5 rounded-full transition-all focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-butter ${
          index === safeActiveIndex
            ? 'w-10 bg-butter'
            : 'w-4 bg-white/30 hover:bg-white/60'
        }`}
      />
    ))}
  </div>
</div>
</div>
     
      <div key={`image-${featuredEventData.id}`} className="anim-pop relative mx-auto w-full max-w-md lg:max-w-none">
  <div className="relative overflow-hidden rounded-t-[12rem] rounded-b-3xl">
{featuredEventData.image ? (
  <img
    src={featuredEventData.image}
    alt=""
    className="aspect-[4/5] w-full object-cover"
  />
) : (
  <div
    aria-hidden="true"
    className="grid aspect-[4/5] w-full place-items-center bg-lilac font-display text-9xl italic text-ink"
  >
    CH
  </div>
)}
    


    <div
      aria-hidden="true"
      className="absolute inset-0 bg-gradient-to-t from-plum/60 to-transparent"
    />
    
  </div>
        <div className="absolute -left-3 bottom-10 -rotate-4 rounded-2xl bg-butter px-5 py-3 text-ink shadow-xl sm:-left-6">
        <p className="font-display text-5xl leading-none">
            {featuredEventData.day}
        </p>

        <p className="mt-1 font-mono text-xs uppercase tracking-widest">
            {featuredEventData.month}
        </p>
        </div>
        </div>
    </div>
    </section>
    ) : (
  <section className="grain relative overflow-hidden bg-plum px-6 py-20 text-white">
    <div className="mx-auto max-w-7xl">
      <p className="mb-6 font-mono text-xs uppercase tracking-[0.2em] text-butter">
        University Club Hub
      </p>

      <h1 className="font-display text-6xl leading-[0.93] sm:text-7xl xl:text-8xl">
        Discover campus life.
      </h1>

      <p className="mt-6 max-w-lg text-lg text-white/75">
        {eventsLoading
          ? 'Loading upcoming campus events…'
          : eventsError
            ? 'Upcoming events are temporarily unavailable.'
            : 'Explore student clubs and discover new opportunities on campus.'}
      </p>

      <button
        type="button"
        onClick={onEvents}
        className="mt-9 inline-flex items-center gap-2 rounded-full border border-white/30 px-6 py-3 font-semibold hover:bg-white hover:text-ink"
      >
        Explore events
        <ArrowRight size={18} />
      </button>
    </div>
  </section>
)}
    <section className="border-b border-line bg-paper-2/60 py-10">
    <div className="mx-auto max-w-7xl px-6">
        <h2 className="mb-4 flex items-center gap-2 font-mono text-xs uppercase tracking-[0.2em] text-ink-2">
        <Megaphone size={16} aria-hidden="true" />
        Announcements from the clubs
        </h2>

        <div  tabIndex={0}
        aria-label="Club announcements"
        className="no-scrollbar flex gap-4 overflow-x-auto pb-3 focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-plum">
        <article className="flex min-h-48 w-72 shrink-0 flex-col rounded-2xl bg-butter p-5 sm:w-80">
            <p className="text-xs font-bold uppercase tracking-wider">
            Engineering Club
            </p>
            <h3 className="mt-3 font-display text-2xl leading-tight">
            New members welcome
            </h3>
            <p className="mt-auto pt-4 text-xs text-ink-2">
            Sample announcement
            </p>
        </article>

        <article className="flex min-h-48 w-72 shrink-0 flex-col rounded-2xl bg-lilac p-5">
            <p className="text-xs font-bold uppercase tracking-wider">
            Arts Club
            </p>
            <h3 className="mt-3 font-display text-2xl leading-tight">
            Share your creative ideas
            </h3>
            <p className="mt-auto pt-4 text-xs text-ink-2">
            Sample announcement
            </p>
        </article>

        <article className="flex min-h-48 w-72 shrink-0 flex-col rounded-2xl bg-mint p-5">
            <p className="text-xs font-bold uppercase tracking-wider">
            Volunteer Club
            </p>
            <h3 className="mt-3 font-display text-2xl leading-tight">
            Make a difference together
            </h3>
            <p className="mt-auto pt-4 text-xs text-ink-2">
            Sample announcement
            </p>
        </article>
        </div>
    </div>
    </section>
    {/* Club discovery section */}
<section
  id="clubs"
  className="relative overflow-hidden bg-paper pt-10 pb-16 md:pt-14"
>
  <div className="relative z-10 mx-auto max-w-7xlpx-5 sm:px-8">

    <p className="mb-4 font-mono text-xs uppercase tracking-[0.2em] text-rose">
      Find your club
    </p>

    <h2 className="max-w-3xl font-display text-5xl leading-tight text-ink sm:text-6xl lg:text-8xl">
      Three ways to{' '}
      <em className="text-rose">belong</em>
    </h2>

    <div
      className="mt-10 grid gap-3 sm:grid-cols-3"
      aria-label="Club categories"
    >
      {(
        [
          {
            id: 'major',
            number: '01',
            title: 'By major',
            description: 'Clubs built around one discipline.',
          },
          {
            id: 'faculty',
            number: '02',
            title: 'By faculty',
            description: 'Communities for a wholefaculty.',
          },
          {
            id: 'general',
            number: '03',
            title: 'General interest',
            description: 'Open to every student on campus.',
          },
        ] as const
      ).map((category) => {
        const isSelected = selectedCategory === category.id

        return (
          <button
            key={category.id}
            type="button"
            onClick={() => setSelectedCategory(category.id)}
            aria-pressed={isSelected}
            className={`rounded-2xl border-2 p-5 text-left transition-colors ${
              isSelected
                ? 'border-ink bg-ink text-paper'
                : 'border-ink/15 bg-transparent text-ink hover:border-ink/50'
            }`}
          >
            <span className="font-mono text-xs opacity-60">
              {category.number}
            </span>

            <h3 className="mt-1 font-display text-3xl">
              {category.title}
            </h3>

            <p
              className={`mt-2 text-sm ${
                isSelected ? 'text-paper/70' : 'text-ink-2'
              }`}
            >
              {category.description}
            </p>
          </button>
        )
      })}
    </div>
    {/* Club discovery results */}
    <div className="mt-8">
      {clubsLoading && <p className="text-sm text-ink-2">Loading clubs...</p>}
      {clubsError && <p role="alert" className="text-sm text-rose">{clubsError}</p>}
      {!clubsLoading && !clubsError && (
        matchingClubs.length > 0 ? (
          <div className="grid gap-5 sm:grid-cols-2 lg:grid-cols-3">
            {matchingClubs.map((club) => (
              <ClubCard
                key={club.id}
                club={{ ...club, scope: scopeLabel(club.scope) }}
                badgeStatus={accessToken ? clubBadges[club.id] : null}
                onClick={() => onClubClick(club.id)}
              />
            ))}
          </div>
        ) : (
          <p className="rounded-3xl border border-dashed border-ink/20 p-10 text-center text-ink-2">
            No clubs in this category yet.
          </p>
        )
      )}
    </div>
  </div>
  </section>

  {/* Upcoming Events */}
  {/* Events feed â€” Figma layout */}
  <section id="events" className="bg-card">
    <div className="mx-auto max-w-7xl px-5 sm:px-8">

      <div className="pb-6 pt-20 md:pt-24">

        <p className="mb-3 font-mono text-xs uppercase tracking-[0.2em] text-rose">
          Events feed
        </p>

        <h2 className="max-w-3xl font-display text-5xl leading-[0.92] text-ink md:text-7xl xl:text-8xl">
          Coming up{' '}
          <em className="text-rose">on campus</em>
        </h2>

        <div className="mt-10 grid gap-5 md:grid-cols-3">
  {eventsLoading ? (
    <p className="text-sm text-ink-2">Loading upcoming events...</p>
  ) : eventsError ? (
    <p role="alert" className="text-sm text-rose">
      Unable to load upcoming events: {eventsError}
    </p>
  ) : upcomingEvents.length === 0 ? (
    <p className="text-sm text-ink-2">
      No upcoming events available.
    </p>
  ) : (
    upcomingEvents.slice(0, 3).map((event) => (
      <EventCard
        key={event.id}
        event={{
          id: event.id,
          title: event.title,
          imageUrl: event.imageUrl ?? '',
          date: event.date,
          time: event.startTime ?? 'Time TBA',
          organizerName: event.organizerName,
        }}
        onClick={() => setSelectedEvent(event)}
      />
    ))
  )}
</div>

      </div>

    </div>
  </section>
  {/* Event feed â€” structure from Figma Home.tsx */}
<section className="bg-card pb-16 pt-6">
  <div className="mx-auto max-w-7xl px-5 sm:px-8">

    <div className="mb-6 flex justify-end">
  <button
    type="button"
    onClick={onEvents}
    className="inline-flex items-center gap-2 rounded-full border border-ink/20 px-5 py-3 text-sm font-semibold text-ink transition-colors hover:border-ink hover:bg-ink hover:text-paper focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-plum"
  >
    Full calendar
    <ArrowRight size={16} aria-hidden="true" />
  </button>
</div>

<EventFeed
  events={upcomingEvents}
  accessToken={accessToken}
  onEventClick={(id) => {
    const event = upcomingEvents.find((item) => item.id === id)
    if (event) setSelectedEvent(event)
  }}
  emptyMessage="No upcoming events available."
/>

  </div>
</section>



</main>
<EventModal
  event={selectedEvent}
  accessToken={accessToken}
onClubClick={onClubClick}
  isPast={false}
  isSignedIn={isSignedIn}
  onSignIn={onSignIn}
  onClose={() => setSelectedEvent(null)}
/>
    </div>
  )
}