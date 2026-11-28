import { UserRound } from 'lucide-react'

import {
  clubTone,
  getClubInitials,
} from '../components/ClubCard'

import {
  cx,
} from '../components/PaymentUI'

import type {
  StudentMembership,
  MembershipCardStudent,
} from '../api/membership.types'

type MembershipCardProps = {
  m: StudentMembership

  student: MembershipCardStudent

  className?: string
}

export function formatCardDate(value: string) {
  return new Intl.DateTimeFormat('en-GB', {
    day: 'numeric',
    month: 'short',
    year: 'numeric',
    timeZone: 'Asia/Hebron',
  }).format(new Date(value))
}

function membershipScope(
  classification: StudentMembership['club']['classification'],
) {
  switch (classification) {
    case 'MAJOR_BASED':
      return 'By major'

    case 'FACULTY_BASED':
      return 'By faculty'

    default:
      return 'General interest'
  }
}

export default function MembershipCard({
  m,

  student,

  className,
}: MembershipCardProps) {
  const club = m.club

  const [bg, fg] = clubTone(club.id)

  const initials =
    getClubInitials(club.name)

  const active =
    m.status === 'ACTIVE'

  const expired =
    m.status === 'EXPIRED'

  const upcoming =
    m.status === 'UPCOMING'

  return (
    <div
      className={cx(
        'relative isolate flex aspect-[1.6/1] w-full flex-col justify-between overflow-hidden rounded-3xl p-5 shadow-lg',

        className,
      )}

      style={{
        background: bg,
        color: fg,
      }}
    >
      <span
        className={
          'pointer-events-none absolute -bottom-10 -right-2 select-none font-display italic leading-none opacity-15 ' +

          (
            initials.length > 3
              ? 'text-[6.5rem]'
              : initials.length === 3
                ? 'text-[8rem]'
                : 'text-[11rem]'
          )
        }

        aria-hidden
      >
        {initials}
      </span>

      <div className="flex items-start justify-between gap-3">

        <div>

          <p className="font-mono text-[10px] uppercase tracking-[0.2em] opacity-70">
            Member · {membershipScope(club.classification)}
          </p>

          <p className="mt-1 max-w-[12rem] font-display text-2xl leading-none">
            {club.name}
          </p>

        </div>

        {student.profilePhotoUrl ? (
          <img
            src={student.profilePhotoUrl}

            alt=""

            className="size-16 shrink-0 rounded-2xl border-2 border-white/60 object-cover"
          />
        ) : (
          <span className="grid size-16 shrink-0 place-items-center rounded-2xl border-2 border-white/60 bg-white/20">
            <UserRound size={28} />
          </span>
        )}

      </div>

      <div className="flex items-end justify-between gap-2">

        <div>

          <p className="font-semibold leading-tight">
            {student.fullName}
          </p>

          <p className="font-mono text-xs opacity-80">
            {m.membershipNumber}
          </p>

        </div>

        <div className="text-right">

          <p className="font-mono text-[10px] uppercase tracking-widest opacity-70">
            {active
              ? 'Valid until'
              : upcoming
                ? 'Valid from'
                : 'Expired'}
          </p>

          <p className="text-sm font-semibold">
            {formatCardDate(
              upcoming
                ? m.activatedAt
                : m.expiresAt,
            )}
          </p>

        </div>

      </div>

      {expired && (
        <div className="absolute inset-0 grid place-items-center bg-ink/30">

          <span className="-rotate-12 rounded-md border-4 border-white px-4 py-1 font-display text-5xl uppercase text-white">
            Expired
          </span>

        </div>
      )}

      {upcoming && (
        <div className="absolute inset-x-0 bottom-0 bg-ink/80 px-3 py-1 text-center font-mono text-[10px] uppercase tracking-widest text-white">
          Upcoming membership
        </div>
      )}

    </div>
  )
}