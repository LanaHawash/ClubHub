import { PersonPhoto } from './ClubAdminUI'

import { Modal } from '../components/PaymentUI'
import { WindowBody, WindowFacts, WindowHead } from '../components/WindowParts'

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
      flush
      onClose={onClose}
      wide
    >
      <WindowHead
        band="bg-lilac"
        title={member.fullName}
        sub={member.status === 'ACTIVE'
          ? `Active member until ${formatDate(member.membership.expiresAt)}`
          : member.status === 'UPCOMING'
            ? `Member from ${formatDate(member.membership.activatedAt)}`
            : `Membership ended on ${formatDate(member.membership.expiresAt)}`}
      />
      <WindowBody className="pt-5">
        <div className="flex flex-wrap items-start gap-5">
          <PersonPhoto
            name={member.fullName}
            photoUrl={member.profilePhotoUrl}
            seed={member.universityId}
            size={84}
          />
          <div className="min-w-0 flex-[1_1_300px]">
            <WindowFacts
              facts={[
                ['University ID', member.universityId],
                ['Email', member.email],
                ['Major', member.major.name],
                ['Faculty', member.major.faculty.name],
                ['Club', clubName],
                ['Membership number', member.membership.membershipNumber],
                ['Member since', formatDate(member.firstMembershipAt)],
                ['Current status', presentation.label],
                ['Membership starts', formatDate(member.membership.activatedAt)],
                ['Membership expires', formatDate(member.membership.expiresAt)],
              ]}
            />
          </div>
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

                  <p className="font-semibold">
                    {period.membershipNumber}
                  </p>

                  <p className="text-[15px] text-ink-2">

                    {formatDate(period.activatedAt)}

                    {' to '}

                    {formatDate(period.expiresAt)}

                  </p>

                </div>

                <span
                  className={`rounded-full px-3 py-1 text-sm font-semibold ${status.color}`}
                >
                  {status.label}
                </span>

              </div>
            )
          })}

        </div>

      </div>

      </WindowBody>
    </Modal>
  )
}
