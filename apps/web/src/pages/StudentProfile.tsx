import { LoadProblem, PageWaiting } from '../components/PageLoading'
import EmptyScene from '../components/EmptyScene'
import { lazy, Suspense, useCallback, useEffect, useState } from 'react'

import {
  GraduationCap,
  Hash,
  Lock,
  Mail,
  QrCode,
} from 'lucide-react'
import { formatCardDate } from '../utils/formatCardDate'

import { clubTone, getClubInitials } from '../utils/clubPresentation'
import StudentProfilePhoto from '../components/StudentProfilePhoto'
import StudentEventCalendar from '../components/StudentEventCalendar'
import { CertificateSession, useCertificateSession } from '../hooks/useStudentCertificates'
import StudentCertificates from '../components/StudentCertificates'
import CvCard from '../components/cv/CvCard'
import { SectionHeading } from '../components/DashboardParts'
import Mini from '../components/Mini'
import { getStudentCv } from '../api/studentCv'
import { useEventAdminResource } from '../hooks/useEventAdminResource'
import { Btn } from '../components/PaymentUI'

import {
  useStudentMemberships,
} from '../hooks/useStudentMemberships'

import type {
  MembershipCardStatus,
} from '../api/membership.types'

const StudentCv = lazy(() => import('../components/cv/StudentCv'))

type StudentProfileData = {
  id: string
  universityId: string
  email: string
  fullName: string

  major: {
    id: string
    name: string

    faculty: {
      id: string
      name: string
    }
  }

  account: {
    id: string
    role: string
    status: string
    profilePhotoUrl: string | null
  } | null
}

type StudentProfileProps = {
  accessToken: string
  onBack: () => void
  onPhotoChanged: (url: string | null) => void
  onClub: (clubId: string) => void
}

const words = [
  ['MEMBER', 'left-[4%] top-[14%]'],
  ['DEBATER', 'right-[3%] top-[22%]'],
  ['BUILDER', 'left-[6%] bottom-[34%]'],
  ['STORYTELLER', 'right-[2%] bottom-[30%]'],
] as const

const statusOrder: Record<
  MembershipCardStatus,
  number
> = {
  ACTIVE: 0,
  UPCOMING: 1,
  EXPIRED: 2,
}

export default function StudentProfile({
  accessToken,
  onBack,
  onPhotoChanged,
  onClub,
}: StudentProfileProps) {
  const [profile, setProfile] =
    useState<StudentProfileData | null>(null)

  const certificateSession = useCertificateSession(accessToken, profile?.account?.id ?? profile?.id ?? '')
  const [loading, setLoading] =
    useState(true)

  const [attempt, setAttempt] = useState(0)

  const [error, setError] =
    useState('')

  const [photoError, setPhotoError] =
    useState('')

  const [cvStep, setCvStep] = useState<1 | 3 | null>(null)
  const loadCv = useCallback((signal: AbortSignal) => getStudentCv(accessToken, signal), [accessToken])
  const cv = useEventAdminResource('student-cv', loadCv, { pollIntervalMs: false, silentRefresh: true })

  const {
    data: membershipData,
    loading: membershipLoading,
    error: membershipError,
    refresh: refreshMemberships,
  } = useStudentMemberships(accessToken)

  useEffect(() => {
    const controller = new AbortController()

    async function load() {
      setLoading(true)
      setError('')
      setProfile(null)


      try {
        const response = await fetch(
          '/api/students/me',
          {
            headers: {
              Authorization: `Bearer ${accessToken}`,
            },

            signal: controller.signal,

            cache: 'no-store',
          },
        )

        if (!response.ok) {
          throw new Error(
            'Unable to load your student profile.',
          )
        }

        const data: StudentProfileData =
          await response.json()

        if (!controller.signal.aborted) {
          setProfile(data)
        }
      } catch (reason) {
        if (!controller.signal.aborted) {
          setError(
            reason instanceof Error
              ? reason.message
              : 'Unable to load profile.',
          )
        }
      } finally {
        if (!controller.signal.aborted) {
          setLoading(false)
        }
      }
    }

    void load()

    return () => controller.abort()
  }, [accessToken, attempt])

  if (loading) return <PageWaiting page="profile" />

  if (error || !profile) {
    return (
      <main className="mx-auto max-w-7xl px-5 py-16 text-center">
        <LoadProblem what="your profile" onRetry={() => setAttempt(count => count + 1)} />
        <button type="button" onClick={onBack} className="min-h-11 px-3 font-semibold underline">
          Back to dashboard
        </button>
      </main>
    )
  }

  if (cvStep) {
    return (
      <Suspense fallback={<PageWaiting page="plain" />}>
        <StudentCv
          accessToken={accessToken}
          startAt={cvStep}
          onClose={() => {
            setCvStep(null)
            cv.refresh()
            window.scrollTo(0, 0)
          }}
        />
      </Suspense>
    )
  }

  function openCv(step: 1 | 3) {
    setCvStep(step)
    window.scrollTo(0, 0)
  }

  const firstName =
    profile.fullName.trim().split(/\s+/)[0] ?? ''

  const student = {
    fullName: profile.fullName,

    profilePhotoUrl:
      profile.account?.profilePhotoUrl ?? null,
  }
  function handlePhotoChanged(
    profilePhotoUrl: string | null,
  ) {
    setProfile(current => {
      if (!current?.account) {
        return current
      }

      return {
        ...current,

        account: {
          ...current.account,

          profilePhotoUrl,
        },
      }
    })

    onPhotoChanged(profilePhotoUrl)

    refreshMemberships()
  }
  const memberships =
    membershipData?.memberships ?? []

const sortedMemberships =
  [...memberships].sort((a, b) => {
    const priority =
      statusOrder[a.status] -
      statusOrder[b.status]

    if (priority !== 0) {
      return priority
    }

    if (a.status === 'UPCOMING') {
      return (
        new Date(a.activatedAt).getTime() -
        new Date(b.activatedAt).getTime()
      )
    }

    return (
      new Date(b.expiresAt).getTime() -
      new Date(a.expiresAt).getTime()
    )
  })

const seenClubIds = new Set<string>()

const profileClubs =
  sortedMemberships.filter(membership => {
    if (seenClubIds.has(membership.clubId)) {
      return false
    }

    seenClubIds.add(membership.clubId)

    return true
  })



  const activeCount =
    membershipData?.stats.activeMemberships

  const rows = [
    {
      label: 'Major',
      value: profile.major.name,
      Icon: GraduationCap,
    },
    {
      label: 'Faculty',
      value: profile.major.faculty.name,
      Icon: GraduationCap,
    },
    {
      label: 'University ID',
      value: profile.universityId,
      Icon: Hash,
    },
    {
      label: 'Email',
      value: profile.email,
      Icon: Mail,
    },
  ]

  return (
    <div>

      <section className="grain relative overflow-hidden bg-plum text-white">

        <div
          aria-hidden="true"
          className="absolute left-1/2 top-1/3 size-[40rem] -translate-x-1/2 rounded-full bg-rose/25 blur-3xl"
        />

        <p
          aria-hidden="true"
          className="pointer-events-none absolute inset-x-0 top-6 select-none text-center font-display text-[22vw] leading-none text-white/[0.05]"
        >
          {firstName.toUpperCase()}
        </p>

        {words.map(([word, position]) => (
          <span
            key={word}
            aria-hidden="true"
            className={`absolute hidden font-sans text-3xl font-extrabold tracking-tight text-white/90 md:block xl:text-5xl ${position}`}
          >
            {word}
          </span>
        ))}

        <svg
          viewBox="0 0 1440 220"
          preserveAspectRatio="none"
          aria-hidden="true"
          className="absolute -bottom-px left-0 block h-[clamp(110px,15vw,220px)] w-full fill-paper"
        >
          <path d="M0 60C260 170 520 10 800 70S1240 150 1440 40V220H0Z" fillOpacity=".12" />
          <path d="M0 110C300 200 600 60 880 112S1280 190 1440 92V220H0Z" fillOpacity=".28" />
          <path d="M0 160C320 236 620 112 920 154S1300 216 1440 146V220H0Z" />
        </svg>

        <div className="relative mx-auto flex max-w-7xl flex-col items-center px-5 pb-[clamp(120px,16vw,232px)] pt-10 sm:px-8">

          <div className="anim-sway">

            <div className="mx-auto h-28 w-7 rounded-b bg-rose-soft shadow-md" />

            <div className="-mt-1 mx-auto h-3 w-16 rounded-full bg-lilac/70" />

            <div className="relative w-72 rounded-[2rem] border-[5px] border-lilac/70 bg-paper p-4 text-ink shadow-[0_30px_80px_-20px_rgba(0,0,0,0.7)]">

              <div className="pointer-events-none absolute -right-1 -top-[89px] z-10">
                <Mini name="sitting" className="w-[150px]" />
              </div>

              <StudentProfilePhoto
                accessToken={accessToken}
                fullName={profile.fullName}
                profilePhotoUrl={student.profilePhotoUrl}
                onPhotoChanged={handlePhotoChanged}
                onError={setPhotoError}
              />

              <div className="flex items-end justify-between gap-3 pt-4">

                <div className="min-w-0">

                  <p className="truncate font-sans text-4xl font-extrabold leading-none tracking-tight">
                    {firstName.toUpperCase()}
                  </p>

                  <p className="mt-1 text-sm font-semibold">
                    {profile.major.name}
                  </p>

                  <p className="text-xs text-ink-2">
                    {profile.major.faculty.name}
                  </p>

                </div>

                <QrCode
                  size={44}
                  strokeWidth={1.4}
                  className="shrink-0"
                  aria-hidden="true"
                />

              </div>

              <div className="mt-3 rounded-xl bg-rose-soft px-3 py-2 font-mono text-xs">
                ID {profile.universityId}
              </div>

              <div className="mt-2 flex items-center justify-between rounded-xl bg-mint px-3 py-2 text-xs font-semibold text-[#16342a]">

                <span>Active memberships</span>

                <span className="font-mono">
                  {activeCount ?? '—'}
                </span>

              </div>

            </div>

          </div>

          <h1 className="mt-10 text-center font-display text-6xl sm:text-7xl">
            {profile.fullName}
          </h1>

          <p className="mt-2 text-center text-white/80">
            {profile.major.name}, {profile.major.faculty.name}
          </p>

          {photoError && (
            <p
              role="alert"
              className="mt-4 rounded-xl bg-rose-soft px-4 py-2 text-sm font-semibold text-[#6e1630]"
            >
              {photoError}
            </p>
          )}

          <p className="mt-3 text-center text-[13px] text-white/70">
            Your photo shows on your membership cards. JPG, PNG or WebP, up to 5 MB.
          </p>

        </div>

      </section>

      <div className="mx-auto max-w-7xl space-y-[84px] px-5 pb-[90px] pt-9 sm:px-8">

        <section className="grid grid-cols-1 gap-10 lg:grid-cols-[1fr_1.4fr]">

          <div>

            <p className="font-mono text-xs uppercase tracking-[0.2em] text-rose">
              Student record
            </p>

            <h2 className="mb-6 mt-2 font-display text-5xl">
              Details
            </h2>

            <dl className="divide-y divide-ink/10 rounded-3xl border border-ink/10 bg-card px-4">

              {rows.map(({ label, value, Icon }) => (
                <div
                  key={label}
                  className="flex items-center gap-4 py-4"
                >

                  <span className="grid size-10 shrink-0 place-items-center rounded-full bg-paper-2">
                    <Icon size={16} />
                  </span>

                  <div className="min-w-0">

                    <dt className="text-xs uppercase tracking-wider text-ink-2">
                      {label}
                    </dt>

                    <dd className="break-words font-semibold">
                      {value}
                    </dd>

                  </div>

                  <Lock
                    size={14}
                    className="ml-auto shrink-0 text-ink-2/60"
                    aria-label="Read-only field"
                  />

                </div>
              ))}

            </dl>

            <p className="mt-3 flex items-start gap-2 text-sm text-ink-2">

              <Lock
                size={14}
                className="mt-0.5 shrink-0"
              />

              Your academic records are read-only
              and provided by the university.

            </p>

          </div>

          {/* Real membership information */}

          <div>

<div className="mb-6 flex items-end justify-between gap-4">

  <div>
    <p className="font-mono text-xs uppercase tracking-[0.2em] text-rose">
      Involvement
    </p>

    <h2 className="mt-2 font-display text-5xl">
      Clubs I'm in
    </h2>
  </div>

  <Btn
    type="button"
    v="ghost"
    size="sm"
    className="shrink-0"
    onClick={onBack}
  >
    Dashboard
  </Btn>

</div>

            {membershipLoading && (
              <div
                role="status"
                className="rounded-3xl border border-dashed border-ink/25 bg-card p-8 text-ink-2"
              >
                Loading your memberships...
              </div>
            )}

            {membershipError && (
              <div className="rounded-3xl border border-ink/10 bg-card p-6">

                <p
                  role="alert"
                  className="text-sm text-ink-2"
                >
                  {membershipError}
                </p>

                <Btn
                  className="mt-4"
                  onClick={refreshMemberships}
                >
                  Try again
                </Btn>

              </div>
            )}

            {!membershipLoading &&
              !membershipError &&
              sortedMemberships.length === 0 && (
                <EmptyScene
                  scene="door"
                  title="The door is open"
                  text="You haven't joined any clubs yet."
                />
              )}

{profileClubs.length > 0 && (
  <div className="grid gap-3 sm:grid-cols-2">

    {profileClubs.map(membership => {
      const club = membership.club

      const initials =
        getClubInitials(club.name)

      const [bg, fg] =
        clubTone(club.id)

      const active =
        membership.status === 'ACTIVE'

      const upcoming =
        membership.status === 'UPCOMING'

      return (
        <button
          key={club.id}
          type="button"
          onClick={() => onClub(club.id)}
          title={club.name}
          className="flex items-center gap-4 rounded-3xl border border-ink/10 bg-card p-4 text-left transition hover:-translate-y-0.5"
        >

          <span
            className={
              'grid size-14 shrink-0 place-items-center rounded-2xl font-display italic leading-none tracking-tight ' +
              (
                initials.length > 3
                  ? 'text-base'
                  : initials.length === 3
                    ? 'text-xl'
                    : 'text-2xl'
              )
            }
            style={{
              background: bg,
              color: fg,
            }}
          >
            {initials}
          </span>

          <span className="min-w-0 flex-1">

            <span className="block font-semibold leading-tight [overflow-wrap:anywhere]">
              {club.name}
            </span>

            <span className="text-sm text-ink-2">
              {upcoming ? 'Starts' : 'Since'}{' '}
              {formatCardDate(
                membership.activatedAt,
              )}
            </span>

          </span>

          <span
            className={
              'inline-flex shrink-0 items-center rounded-full px-2.5 py-1 text-xs font-semibold ' +
              (
                active
                  ? 'bg-mint text-[#16342a]'
                  : upcoming
                    ? 'bg-butter'
                    : 'bg-ink/10'
              )
            }
          >
            {active
              ? 'Active'
              : upcoming
                ? 'Upcoming'
                : 'Expired'}
          </span>

        </button>
      )
    })}

  </div>
)}



          </div>

        </section>

        <CertificateSession.Provider value={certificateSession}>
          <section>
            <SectionHeading title="My calendar" mini="calendar" large />
            <StudentEventCalendar accessToken={accessToken} />
          </section>

          <StudentCertificates accessToken={accessToken} />
        </CertificateSession.Provider>

        <section>
          <h2 className="mb-6 border-b-2 border-ink pb-3.5 font-display text-5xl leading-none">My CV</h2>
          <CvCard
            name={profile.fullName}
            major={profile.major.name}
            draft={cv.data}
            loading={cv.loading}
            error={cv.error}
            onRetry={cv.refresh}
            onOpen={openCv}
          />
        </section>

      </div>
    </div>
  )
}
