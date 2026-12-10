import {
  useState,
} from 'react'

import {
  Search,
} from 'lucide-react'

import { Btn, Eyebrow } from '../components/PaymentUI'
import { inputCls } from '../utils/uiStyles'

import {
  useClubMembers,
} from '../hooks/useClubMembers'

import {
  useClubMembershipFees,
} from '../hooks/useClubMembershipFees'

import ClubMemberDetailsModal
  from './ClubMemberDetailsModal'

import ClubMemberApplications
  from './ClubMemberApplications'

type Props = {
  accessToken: string
  clubId: string
  clubName: string
  onPayments: () => void
}

type MemberFilter =
  | 'ACTIVE'
  | 'PREVIOUS'

function formatDate(value: string) {
  return new Intl.DateTimeFormat('en-GB', {
    timeZone: 'Asia/Hebron',
    day: 'numeric',
    month: 'short',
    year: 'numeric',
  }).format(new Date(value))
}

function formatAmount(
  amount: string,
  currency: string,
) {
  return `${Number(amount).toLocaleString('en-US', {
    maximumFractionDigits: 2,
  })} ${currency}`
}

export default function ClubAdminMembers({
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

  const fees = useClubMembershipFees(
    accessToken,
    clubId,
  )

  const [q, setQ] =
    useState('')

  const [filter, setFilter] =
    useState<MemberFilter>('ACTIVE')

  const [selectedStudentId, setSelectedStudentId] =
    useState<string | null>(null)

  const members =
    data?.members ?? []

  const search =
    q.trim().toLowerCase()

  const list = members.filter(member => {
    /*
     * The default directory contains active
     * members only.
     *
     * A previous member must have had at least
     * one expired membership and must not
     * currently have active membership coverage.
     */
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
      member.major.name,
      member.universityId,
      member.membership.membershipNumber,
    ].join(' ').toLowerCase()

    return (
      matchesFilter &&
      searchable.includes(search)
    )
  })

  const selectedMember =
    list.find(
      member =>
        member.studentId === selectedStudentId,
    ) ?? null

  const activeCount =
    data?.stats.activeMembers

  const subtitle =
    activeCount === undefined
      ? 'Membership information for your club.'
      : (
          `${activeCount} active ${
            activeCount === 1
              ? 'member'
              : 'members'
          } this period.` +

          (
            fees
              ? ` Membership is ${formatAmount(
                  fees.firstTimeFee,
                  fees.currency,
                )} for first-timers and ${formatAmount(
                  fees.renewalFee,
                  fees.currency,
                )} to renew.`
              : ''
          )
        )

  return (
    <>

      {/* Original Figma PageHead */}

      <div className="mb-8 flex flex-wrap items-end justify-between gap-4">

        <div>

          <Eyebrow className="mb-2 text-rose opacity-100">
            Members
          </Eyebrow>

          <h1 className="font-display text-5xl leading-none sm:text-6xl">
            Your members
          </h1>

          <p className="mt-3 max-w-xl text-ink-2">
            {subtitle}
          </p>

        </div>

      </div>

      {/* Original Figma Applications panel */}

      <ClubMemberApplications
        accessToken={accessToken}
        clubId={clubId}
        clubName={clubName}
        onPaymentConfirmed={refresh}
      />

      {/* Original search with the requested filter */}

      <div className="mb-4 flex flex-wrap items-center justify-between gap-3 px-2 sm:px-3">

        <div className="relative w-full max-w-sm">

          <Search
            size={16}
            className="absolute left-3.5 top-1/2 -translate-y-1/2 text-ink-2"
          />

          <input
            className={inputCls + ' pl-10'}
            placeholder="Search members"
            value={q}
            onChange={event => {
              setQ(event.target.value)
            }}
            aria-label="Search members"
          />

        </div>

        <select
          aria-label="Membership directory filter"
          value={filter}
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
        <p role="status" className="text-ink-2">
          Loading members...
        </p>
      )}

      {error && (
        <div className="rounded-3xl border border-ink/10 bg-card p-5">

          <p role="alert" className="text-sm text-rose">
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
        list.length === 0 ? (

          /* Original Figma Empty component */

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
                : filter === 'ACTIVE'
                  ? 'Students will appear here once their membership becomes active.'
                  : 'Previous members will appear here when their membership expires.'}

            </p>

          </div>

        ) : (

          /* Original Figma member table */

          <div className="overflow-x-auto rounded-3xl border border-ink/10 bg-card">

            <table className="w-full min-w-[32rem] text-left text-sm">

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

                {list.map(member => (
                  <tr key={member.studentId}>

                    <td className="p-4">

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

                      {filter === 'ACTIVE' ? (
                        <span className="inline-flex rounded-full bg-mint px-2.5 py-1 text-xs font-semibold text-[#16342a]">
                          Active
                        </span>
                      ) : (
                        <span className="inline-flex rounded-full bg-ink/10 px-2.5 py-1 text-xs font-semibold text-ink-2">
                          Inactive
                        </span>
                      )}

                    </td>

                  </tr>
                ))}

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

    </>
  )
}