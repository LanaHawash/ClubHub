import {
  useState,
} from 'react'

import {
  ArrowUpRight,
  ChevronLeft,
  ChevronRight,
  RefreshCw,
  Search,
  Users,
} from 'lucide-react'

import {
  Btn,
  inputCls,
} from '../components/PaymentUI'

import {
  useClubMembers,
} from '../hooks/useClubMembers'

import type {
  ClubMemberStatus,
} from '../api/clubMembers.types'

import ClubMemberDetailsModal
  from './ClubMemberDetailsModal'

type Props = {
  accessToken: string

  clubId: string

  clubName: string

  onPayments: () => void
}

type StatusFilter =
  | 'ALL'
  | ClubMemberStatus

const PAGE_SIZE = 10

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

function initials(name: string) {
  return name
    .trim()
    .split(/\s+/)
    .slice(0, 2)
    .map(part => part[0]?.toUpperCase() ?? '')
    .join('')
}

export default function ClubAdminMembers({
  accessToken,

  clubId,

  clubName,

  onPayments,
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

  const [query, setQuery] =
    useState('')

  const [statusFilter, setStatusFilter] =
    useState<StatusFilter>('ALL')

  const [page, setPage] =
    useState(1)

  const [selectedStudentId, setSelectedStudentId] =
    useState<string | null>(null)

  const members =
    data?.members ?? []

  const normalizedQuery =
    query.trim().toLowerCase()

  const filteredMembers =
    members.filter(member => {
      const searchable = [
        member.fullName,

        member.email,

        member.universityId,

        member.major.name,

        member.major.faculty.name,

        member.membership.membershipNumber,
      ].join(' ').toLowerCase()

      const matchesSearch =
        searchable.includes(normalizedQuery)

      const matchesStatus =
        statusFilter === 'ALL' ||
        member.status === statusFilter

      return matchesSearch && matchesStatus
    })

  const pageCount = Math.max(
    1,

    Math.ceil(
      filteredMembers.length / PAGE_SIZE,
    ),
  )

  const currentPage =
    Math.min(page, pageCount)

  const startIndex =
    (currentPage - 1) * PAGE_SIZE

  const visibleMembers =
    filteredMembers.slice(
      startIndex,

      startIndex + PAGE_SIZE,
    )

  const selectedMember =
    members.find(
      member =>
        member.studentId === selectedStudentId,
    ) ?? null

  const stats = [
    {
      label: 'Total members',

      value:
        data?.stats.totalMembers ?? '—',

      color: 'bg-card',
    },

    {
      label: 'Active members',

      value:
        data?.stats.activeMembers ?? '—',

      color: 'bg-mint/60',
    },

    {
      label: 'Upcoming members',

      value:
        data?.stats.upcomingMembers ?? '—',

      color: 'bg-butter/60',
    },

    {
      label: 'Expired members',

      value:
        data?.stats.expiredMembers ?? '—',

      color: 'bg-lilac/40',
    },
  ]

  return (
    <>
      {/* Original Figma page heading */}

      <div className="mb-8 flex flex-wrap items-end justify-between gap-4">

        <div>

          <p className="mb-2 font-mono text-xs uppercase tracking-[0.2em] text-rose">
            Members
          </p>

          <h1 className="font-display text-5xl leading-none sm:text-6xl">
            Your members
          </h1>

          <p className="mt-3 max-w-xl text-ink-2">

            {data
              ? `${data.stats.activeMembers} active ${
                  data.stats.activeMembers === 1
                    ? 'member'
                    : 'members'
                } this period.`
              : 'View and manage membership information for your club.'}

          </p>

        </div>

        <Btn
          type="button"

          v="ghost"

          size="sm"

          disabled={loading}

          onClick={refresh}
        >

          <RefreshCw
            size={15}
            className={
              loading ? 'animate-spin' : ''
            }
          />

          Refresh

        </Btn>

      </div>

      {/* Membership statistics */}

      <div className="mb-6 grid gap-4 sm:grid-cols-2 xl:grid-cols-4">

        {stats.map(stat => (
          <div
            key={stat.label}
            className={`rounded-3xl border border-ink/10 p-5 ${stat.color}`}
          >

            <p className="text-xs font-semibold uppercase tracking-wider text-ink-2">
              {stat.label}
            </p>

            <p className="mt-2 font-display text-4xl leading-none">
              {stat.value}
            </p>

          </div>
        ))}

      </div>

      {/* Original Figma applications section */}

      <section className="mb-6 rounded-3xl border border-ink/10 bg-card p-5 sm:p-6">

        <div className="flex flex-wrap items-center justify-between gap-4">

          <div>

            <h2 className="font-display text-2xl leading-none">
              Applications
            </h2>

            <p className="mt-3 max-w-xl text-sm leading-relaxed text-ink-2">
              Review ordinary membership applications
              awaiting cash payment. Students become
              members after their payment is confirmed.
            </p>

          </div>

          <Btn
            type="button"

            size="sm"

            v="butter"

            onClick={onPayments}
          >
            Manage payments

            <ArrowUpRight size={15} />
          </Btn>

        </div>

      </section>

      {/* Original member search, extended with filtering */}

      <div className="mb-4 flex flex-wrap items-center gap-3">

        <div className="relative w-full max-w-sm">

          <Search
            size={16}
            className="pointer-events-none absolute left-3.5 top-1/2 -translate-y-1/2 text-ink-2"
          />

          <input
            type="search"

            className={`${inputCls} pl-10`}

            placeholder="Search members"

            aria-label="Search members"

            value={query}

            onChange={event => {
              setQuery(event.target.value)
              setPage(1)
            }}
          />

        </div>

        <select
          aria-label="Filter membership status"

          value={statusFilter}

          onChange={event => {
            setStatusFilter(
              event.target.value as StatusFilter,
            )

            setPage(1)
          }}

          className="rounded-xl border border-ink/20 bg-card px-4 py-3 text-sm outline-none focus:border-ink"
        >

          <option value="ALL">
            All statuses
          </option>

          <option value="ACTIVE">
            Active
          </option>

          <option value="UPCOMING">
            Upcoming
          </option>

          <option value="EXPIRED">
            Expired
          </option>

        </select>

      </div>

      {loading && (
        <p
          role="status"
          className="rounded-3xl border border-ink/10 bg-card p-8 text-center text-sm text-ink-2"
        >
          Loading club members...
        </p>
      )}

      {error && (
        <div className="rounded-3xl border border-rose/30 bg-card p-6">

          <p
            role="alert"
            className="text-sm text-rose"
          >
            {error}
          </p>

          <Btn
            className="mt-4"
            size="sm"
            onClick={refresh}
          >
            Try again
          </Btn>

        </div>
      )}

      {!loading &&
        !error &&
        filteredMembers.length === 0 && (
          <div className="rounded-3xl border border-dashed border-ink/20 p-10 text-center">

            <Users
              size={30}
              className="mx-auto mb-4 text-ink-2/50"
            />

            <h2 className="font-display text-3xl">

              {members.length === 0
                ? 'No members yet'
                : 'No members match'}

            </h2>

            <p className="mt-2 text-sm text-ink-2">

              {members.length === 0
                ? 'Students will appear here after completing their membership payments.'
                : 'Try a different search or membership status.'}

            </p>

          </div>
        )}

      {/* Original Figma member table */}

      {!loading &&
        !error &&
        filteredMembers.length > 0 && (
          <>

            <div className="overflow-x-auto rounded-3xl border border-ink/10 bg-card">

              <table className="w-full min-w-[32rem] text-left text-sm">

                <thead className="border-b border-ink/10 text-xs uppercase tracking-wider text-ink-2">

                  <tr>

                    <th
                      scope="col"
                      className="p-4 font-semibold"
                    >
                      Member
                    </th>

                    <th
                      scope="col"
                      className="p-4 font-semibold"
                    >
                      Major
                    </th>

                    <th
                      scope="col"
                      className="p-4 font-semibold"
                    >
                      Since
                    </th>

                    <th
                      scope="col"
                      className="p-4 font-semibold"
                    >
                      Status
                    </th>

                  </tr>

                </thead>

                <tbody className="divide-y divide-ink/10">

                  {visibleMembers.map(member => {
                    const presentation =
                      statusPresentation[member.status]

                    return (
                      <tr
                        key={member.studentId}
                        className="transition hover:bg-paper/60"
                      >

                        <td className="p-4">

                          <button
                            type="button"

                            onClick={() => {
                              setSelectedStudentId(
                                member.studentId,
                              )
                            }}

                            className="flex items-center gap-3 text-left"

                            aria-label={`View details for ${member.fullName}`}
                          >

                            {member.profilePhotoUrl ? (
                              <img
                                src={member.profilePhotoUrl}
                                alt=""
                                className="size-10 shrink-0 rounded-full object-cover"
                              />
                            ) : (
                              <span className="grid size-10 shrink-0 place-items-center rounded-full bg-lilac font-display text-lg">

                                {initials(member.fullName)}

                              </span>
                            )}

                            <div className="min-w-0">

                              <p className="font-semibold hover:underline">
                                {member.fullName}
                              </p>

                              <p className="break-all text-xs text-ink-2">
                                {member.email}
                              </p>

                              <p className="mt-1 font-mono text-[10px] text-ink-2">
                                {member.universityId}
                              </p>

                            </div>

                          </button>

                        </td>

                        <td className="p-4 text-ink-2">
                          {member.major.name}
                        </td>

                        <td className="whitespace-nowrap p-4 text-ink-2">

                          {formatDate(
                            member.firstMembershipAt,
                          )}

                        </td>

                        <td className="p-4">

                          <span
                            className={`inline-flex rounded-full px-3 py-1 text-xs font-semibold ${presentation.color}`}
                          >
                            {presentation.label}
                          </span>

                        </td>

                      </tr>
                    )
                  })}

                </tbody>

              </table>

            </div>

            {/* Pagination */}

            <div className="mt-4 flex flex-wrap items-center justify-between gap-3">

              <p className="text-xs text-ink-2">

                Showing {startIndex + 1}

                {'–'}

                {Math.min(
                  startIndex + PAGE_SIZE,

                  filteredMembers.length,
                )}

                {' of '}

                {filteredMembers.length}

                {' '}

                {filteredMembers.length === 1
                  ? 'member'
                  : 'members'}

              </p>

              <div className="flex items-center gap-3">

                <button
                  type="button"

                  aria-label="Previous page"

                  disabled={currentPage <= 1}

                  onClick={() => {
                    setPage(currentPage - 1)
                  }}

                  className="grid size-9 place-items-center rounded-full border border-ink/10 bg-card transition hover:bg-lilac/40 disabled:cursor-not-allowed disabled:opacity-30"
                >
                  <ChevronLeft size={18} />
                </button>

                <span className="text-sm font-semibold">
                  {currentPage} / {pageCount}
                </span>

                <button
                  type="button"

                  aria-label="Next page"

                  disabled={currentPage >= pageCount}

                  onClick={() => {
                    setPage(currentPage + 1)
                  }}

                  className="grid size-9 place-items-center rounded-full border border-ink/10 bg-card transition hover:bg-lilac/40 disabled:cursor-not-allowed disabled:opacity-30"
                >
                  <ChevronRight size={18} />
                </button>

              </div>

            </div>

          </>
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

    </>
  )
}