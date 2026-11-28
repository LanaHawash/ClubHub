import {
  GraduationCap,
  IdCard,
  UserRound,
} from 'lucide-react'

import {
  Btn,
  Eyebrow,
  Modal,
} from '../components/PaymentUI'

import type {
  ClubMember,
  ClubMemberStatus,
} from '../api/clubMembers.types'

type Props = {
  member: ClubMember

  clubName: string

  onClose: () => void
}

const statusPresentation: Record<
  ClubMemberStatus,
  {
    label: string
    color: string
  }
> = {
  ACTIVE: {
    label: 'Active',
    color: 'bg-mint text-[#16342a]',
  },

  UPCOMING: {
    label: 'Upcoming',
    color: 'bg-butter text-ink',
  },

  EXPIRED: {
    label: 'Expired',
    color: 'bg-ink/10 text-ink-2',
  },
}

function formatDate(value: string) {
  return new Intl.DateTimeFormat('en-GB', {
    timeZone: 'Asia/Hebron',

    day: 'numeric',

    month: 'short',

    year: 'numeric',
  }).format(new Date(value))
}

export default function ClubMemberDetailsModal({
  member,

  clubName,

  onClose,
}: Props) {
  const presentation =
    statusPresentation[member.status]

  return (
    <Modal
      open={true}
      onClose={onClose}
      wide
    >
      <Eyebrow className="text-rose opacity-100">
        Club member
      </Eyebrow>

      <div className="mt-5 flex flex-wrap items-center gap-4">

        {member.profilePhotoUrl ? (
          <img
            src={member.profilePhotoUrl}
            alt=""
            className="size-20 rounded-full border-4 border-paper-2 object-cover"
          />
        ) : (
          <span className="grid size-20 shrink-0 place-items-center rounded-full bg-lilac">
            <UserRound size={30} />
          </span>
        )}

        <div className="min-w-0 flex-1">

          <h2 className="font-display text-4xl leading-tight">
            {member.fullName}
          </h2>

          <p className="mt-1 font-mono text-xs text-ink-2">
            {member.universityId}
          </p>

          <span
            className={`mt-2 inline-flex rounded-full px-3 py-1 text-xs font-semibold ${presentation.color}`}
          >
            {presentation.label}
          </span>

        </div>

      </div>

      <div className="mt-6 rounded-2xl bg-paper p-5">

        <h3 className="flex items-center gap-2 font-semibold">

          <GraduationCap size={18} />

          Academic information

        </h3>

        <dl className="mt-4 space-y-3 text-sm">

          <div>
            <dt className="text-xs text-ink-2">
              University email
            </dt>

            <dd className="mt-1 break-all font-semibold">
              {member.email}
            </dd>
          </div>

          <div>
            <dt className="text-xs text-ink-2">
              Faculty
            </dt>

            <dd className="mt-1 font-semibold">
              {member.major.faculty.name}
            </dd>
          </div>

          <div>
            <dt className="text-xs text-ink-2">
              Major
            </dt>

            <dd className="mt-1 font-semibold">
              {member.major.name}
            </dd>
          </div>

        </dl>

      </div>

      <div className="mt-4 rounded-2xl bg-lilac/40 p-5">

        <h3 className="flex items-center gap-2 font-semibold">

          <IdCard size={18} />

          Membership information

        </h3>

        <dl className="mt-4 grid gap-4 sm:grid-cols-2">

          <div>
            <dt className="text-xs text-ink-2">
              Club
            </dt>

            <dd className="mt-1 font-semibold">
              {clubName}
            </dd>
          </div>

          <div>
            <dt className="text-xs text-ink-2">
              Membership number
            </dt>

            <dd className="mt-1 break-all font-mono text-sm font-semibold">
              {member.membership.membershipNumber}
            </dd>
          </div>

          <div>
            <dt className="text-xs text-ink-2">
              Member since
            </dt>

            <dd className="mt-1 text-sm font-semibold">
              {formatDate(member.firstMembershipAt)}
            </dd>
          </div>

          <div>
            <dt className="text-xs text-ink-2">
              Current status
            </dt>

            <dd className="mt-1 text-sm font-semibold">
              {presentation.label}
            </dd>
          </div>

          <div>
            <dt className="text-xs text-ink-2">
              Membership starts
            </dt>

            <dd className="mt-1 text-sm font-semibold">
              {formatDate(
                member.membership.activatedAt,
              )}
            </dd>
          </div>

          <div>
            <dt className="text-xs text-ink-2">
              Membership expires
            </dt>

            <dd className="mt-1 text-sm font-semibold">
              {formatDate(
                member.membership.expiresAt,
              )}
            </dd>
          </div>

        </dl>

      </div>

      <div className="mt-6">

        <h3 className="mb-3 font-display text-2xl">
          Membership history
        </h3>

        <div className="max-h-64 divide-y divide-ink/10 overflow-y-auto overscroll-contain rounded-2xl border border-ink/10 payment-history-scroll">

          {member.membershipHistory.map(period => {
            const status =
              statusPresentation[period.status]

            return (
              <div
                key={period.id}
                className="flex flex-wrap items-center justify-between gap-3 p-4"
              >

                <div className="min-w-0">

                  <p className="font-mono text-xs font-semibold">
                    {period.membershipNumber}
                  </p>

                  <p className="mt-1 text-xs text-ink-2">

                    {formatDate(period.activatedAt)}

                    {' — '}

                    {formatDate(period.expiresAt)}

                  </p>

                </div>

                <span
                  className={`rounded-full px-3 py-1 text-xs font-semibold ${status.color}`}
                >
                  {status.label}
                </span>

              </div>
            )
          })}

        </div>

      </div>

      <Btn
        type="button"
        className="mt-6 w-full"
        onClick={onClose}
      >
        Close
      </Btn>

    </Modal>
  )
}