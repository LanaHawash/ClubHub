import { stackLabels } from '../utils/stackLabels'
import EmptyScene from '../components/EmptyScene'
import {
  useState,
} from 'react'


import { adminInput, formatAdminDate } from '../utils/clubAdminFormat'
import { cx } from '../utils/uiStyles'
import { AdminHead, Choice, Pager, PersonPhoto, Pill } from './ClubAdminUI'
import { Chip } from './EventAdminUI'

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
}

type MemberFilter =
  | 'ACTIVE'
  | 'PREVIOUS'

const PAGE_SIZE = 8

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
  const [page, setPage] = useState(1)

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

  const pages = Math.max(1, Math.ceil(list.length / PAGE_SIZE))
  const current = Math.min(page, pages)
  const visible = list.slice((current - 1) * PAGE_SIZE, current * PAGE_SIZE)

  function showFilter(next: MemberFilter) {
    setFilter(next)
    setPage(1)
    setSelectedStudentId(null)
  }

  return (
    <>
      <AdminHead eyebrow="Members" title="Your" em="members" />
      <p className="mt-3 max-w-xl text-ink-2">{subtitle}</p>

      <ClubMemberApplications
        accessToken={accessToken}
        clubId={clubId}
        clubName={clubName}
        members={members}
        onPaymentConfirmed={refresh}
      />

      <section aria-label="Member directory" className="mt-4 rounded-[26px] border border-ink/10 bg-card p-5 sm:p-7">
        <div className="flex flex-wrap items-center gap-2.5">
          <input
            type="search"
            className={cx(adminInput, 'mr-auto min-w-0 flex-[0_1_320px]')}
            placeholder="Search by name or university ID"
            value={q}
            aria-label="Search members"
            onChange={event => {
              setQ(event.target.value)
              setPage(1)
            }}
          />
          <div role="group" aria-label="Which members" className="flex flex-wrap gap-2.5">
            <Choice active={filter === 'ACTIVE'} onClick={() => showFilter('ACTIVE')}>Active</Choice>
            <Choice active={filter === 'PREVIOUS'} onClick={() => showFilter('PREVIOUS')}>Previous</Choice>
          </div>
        </div>

        {loading && (
          <p role="status" className="px-2.5 py-6 text-ink-2">Loading members…</p>
        )}
        {error && (
          <div className="px-2.5 py-6">
            <p role="alert" className="text-sm text-[#6e1630]">{error}</p>
            <Pill tone="ghost" className="mt-3" onClick={refresh}>Try again</Pill>
          </div>
        )}
        {!loading && !error && list.length === 0 && (
          <EmptyScene
            bare
            className="px-2.5 pb-8 pt-2"
            scene={search ? 'search' : filter === 'ACTIVE' ? 'door' : 'album'}
            title={search
              ? 'Looked everywhere, found nothing'
              : filter === 'ACTIVE' ? 'The door is open' : 'The album is still empty'}
            text={search
              ? 'Nobody matches that search.'
              : filter === 'ACTIVE'
                ? 'No active members yet. Students appear here once their membership starts.'
                : 'No previous members. Students appear here when their membership ends.'}
          />
        )}
        {!loading && !error && list.length > 0 && (
          <>
            <div className="mt-3 overflow-x-auto">
              <table style={stackLabels(['', '', '', 'Since'])} className="stack-rows w-full min-w-[620px] text-left text-[15px]">
                <thead className="text-[13px] text-ink-2">
                  <tr className="border-b border-ink/15">
                    <th scope="col" className="w-[34%] px-2.5 py-3 font-semibold">Member</th>
                    <th scope="col" className="w-[28%] px-2.5 py-3 font-semibold">Major</th>
                    <th scope="col" className="w-[20%] px-2.5 py-3 font-semibold">Membership</th>
                    <th scope="col" className="w-[18%] px-2.5 py-3 font-semibold">Since</th>
                  </tr>
                </thead>
                <tbody>
                  {visible.map(member => {
                    const renewed = member.membershipHistory.length > 1
                    return (
                      <tr key={member.studentId} className="border-b border-ink/10">
                        <td className="px-2.5 py-2">
                          <button
                            type="button"
                            className="flex min-h-11 items-center gap-3 text-left"
                            onClick={() => setSelectedStudentId(member.studentId)}
                          >
                            <PersonPhoto
                              name={member.fullName}
                              photoUrl={member.profilePhotoUrl}
                              seed={member.universityId}
                            />
                            <span className="min-w-0">
                              <strong className="underline decoration-ink/25 underline-offset-4">{member.fullName}</strong>
                              <span className="block text-[13px] text-ink-2">{member.universityId}</span>
                            </span>
                          </button>
                        </td>
                        <td className="px-2.5 py-2">{member.major.name}</td>
                        <td className="px-2.5 py-2">
                          <Chip className={renewed ? 'bg-butter text-ink' : 'bg-lilac text-plum'}>
                            {renewed ? 'Renewed' : 'First time'}
                          </Chip>
                        </td>
                        <td className="whitespace-nowrap px-2.5 py-2">{formatAdminDate(member.firstMembershipAt)}</td>
                      </tr>
                    )
                  })}
                </tbody>
              </table>
            </div>
            <div className="mt-4 flex flex-wrap items-center justify-between gap-3">
              <p><strong>{list.length}</strong> {list.length === 1 ? 'member' : 'members'}</p>
              <Pager page={current} pages={pages} onPage={setPage} label="members" />
            </div>
          </>
        )}
      </section>

      {selectedMember && !error && (
        <ClubMemberDetailsModal
          key={selectedMember.studentId}
          member={selectedMember}
          clubName={clubName}
          onClose={() => setSelectedStudentId(null)}
        />
      )}
    </>
  )
}
