import { stackLabels } from '../utils/stackLabels'
import {
  useState,
} from 'react'

import {
  Search,
} from 'lucide-react'

import { Btn } from '../components/PaymentUI'
import { inputCls } from '../utils/uiStyles'

import {
  useClubMembers,
} from '../hooks/useClubMembers'

import { PersonPhoto } from './ClubAdminUI'
import ClubMemberDetailsModal
  from './ClubMemberDetailsModal'

import type {
  ClubMemberStatus,
} from '../api/clubMembers.types'

type Props = {
  accessToken: string

  clubId: string

  clubName: string
}

type MemberFilter =
  | 'ACTIVE'
  | 'PREVIOUS'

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

export default function StaffClubMembers({
  accessToken,

  clubId,

  clubName,
}: Props) {
  const {
    data,

    loading,

    error,

    refresh,
  } = useClubMembers(
    accessToken,

    clubId,
  )

  const [filter, setFilter] =
    useState<MemberFilter>('ACTIVE')

  const [query, setQuery] =
    useState('')

  const [selectedStudentId, setSelectedStudentId] =
    useState<string | null>(null)

  const search =
    query.trim().toLowerCase()

  const members =
    data?.members ?? []

  const visibleMembers =
    members.filter(member => {
const matchesFilter =
  filter === 'ACTIVE'
    ? member.status === 'ACTIVE'
    : (
        member.status !== 'ACTIVE' &&
        member.membershipHistory.some(
          period => period.status === 'EXPIRED',
        )
      )

      const searchable = [
        member.fullName,

        member.email,

        member.universityId,

        member.major.name,

        member.membership.membershipNumber,
      ].join(' ').toLowerCase()

      return (
        matchesFilter &&
        searchable.includes(search)
      )
    })

  const selectedMember =
    members.find(
      member =>
        member.studentId === selectedStudentId,
    ) ?? null

  return (
    <section>

      <p className="mb-4 text-sm text-ink-2">

        {data
          ? `${data.stats.activeMembers} active ${
              data.stats.activeMembers === 1
                ? 'member'
                : 'members'
            }.`
          : 'Membership information for this club.'}

      </p>

      <div className="mb-4 flex flex-wrap items-center justify-between gap-3">

        <div className="relative w-full max-w-sm">

          <Search
            size={16}
            className="absolute left-3.5 top-1/2 -translate-y-1/2 text-ink-2"
          />

          <input
            className={inputCls + ' pl-10'}

            placeholder="Search members"

            aria-label="Search members"

            value={query}

            onChange={event => {
              setQuery(event.target.value)
            }}
          />

        </div>

        <select
          value={filter}

          aria-label="Membership directory filter"

          onChange={event => {
            setFilter(
              event.target.value as MemberFilter,
            )

            setSelectedStudentId(null)
          }}

          className="rounded-full border border-ink/20 bg-card py-2 pl-4 pr-6 text-sm font-semibold text-ink outline-none transition focus:border-ink"
        >

          <option value="ACTIVE">
            Active members
          </option>



          <option value="PREVIOUS">
            Previous members
          </option>

        </select>

      </div>

      {loading && (
        <p
          role="status"
          className="py-6 text-ink-2"
        >
          Loading members...
        </p>
      )}

      {error && (
        <div className="rounded-3xl border border-ink/10 bg-card p-5">

          <p
            role="alert"
            className="text-sm text-rose"
          >
            {error}
          </p>

          <Btn
            type="button"
            size="sm"
            v="ghost"
            className="mt-3"
            onClick={refresh}
          >
            Try again
          </Btn>

        </div>
      )}

      {!loading && !error && (
        visibleMembers.length === 0 ? (

          <div className="rounded-3xl border-2 border-dashed border-ink/20 p-10 text-center">

            <p className="font-display text-3xl">

            {search
            ? 'No members match'
            : filter === 'ACTIVE'
                ? 'No active members'
                : 'No previous members'}

            </p>

            <p className="mx-auto mt-2 max-w-sm text-ink-2">

              {search
                ? 'Try a different search.'
                : 'Membership records will appear here when available.'}

            </p>

          </div>

        ) : (

          <div className="overflow-x-auto rounded-3xl border border-ink/10 bg-card">

            <table style={stackLabels(['', '', 'Since', ''])} className="stack-rows w-full min-w-[32rem] text-left text-sm">

              <thead className="border-b border-ink/10 text-xs uppercase tracking-wider text-ink-2">

                <tr>
                  <th className="p-4 font-semibold">
                    Member
                  </th>

                  <th className="p-4 font-semibold">
                    Major
                  </th>

                  <th className="p-4 font-semibold">
                    Since
                  </th>

                  <th className="p-4 font-semibold">
                    Status
                  </th>
                </tr>

              </thead>

              <tbody className="divide-y divide-ink/10">

                {visibleMembers.map(member => {
                  const status =
                    statusPresentation[member.status]

                  return (
                    <tr key={member.studentId}>

                      <td className="p-4">
                        <div className="flex items-center gap-3">
                        <PersonPhoto
                          name={member.fullName}
                          photoUrl={member.profilePhotoUrl}
                          seed={member.universityId}
                        />
                        <div className="min-w-0">

                        <button
                          type="button"

                          className="text-left font-semibold hover:underline"

                          onClick={() => {
                            setSelectedStudentId(
                              member.studentId,
                            )
                          }}
                        >
                          {member.fullName}
                        </button>

                        <p className="text-xs text-ink-2">
                          {member.email}
                        </p>
                        </div>
                        </div>

                      </td>

                      <td className="p-4 text-ink-2">
                        {member.major.name}
                      </td>

                      <td className="p-4 text-ink-2">
                        {formatDate(
                          member.firstMembershipAt,
                        )}
                      </td>

                      <td className="p-4">

                        <span
                          className={`inline-flex rounded-full px-2.5 py-1 text-xs font-semibold ${status.color}`}
                        >
                          {status.label}
                        </span>

                      </td>

                    </tr>
                  )
                })}

              </tbody>

            </table>

          </div>

        )
      )}

      {selectedMember && !error && (
        <ClubMemberDetailsModal
          key={selectedMember.studentId}

          member={selectedMember}

          clubName={clubName}

          onClose={() => {
            setSelectedStudentId(null)
          }}
        />
      )}

    </section>
  )
}