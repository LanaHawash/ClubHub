import { stackLabels } from '../utils/stackLabels'
import { useState } from 'react'
import type { ConfirmedMembershipPayment } from '../api/clubFinances.types'
import { useMemberPhotos } from '../hooks/useMemberPhotos'
import {
  adminInput,
  amountText,
  formatAdminDate,
  roundAmount,
  toAmount,
} from '../utils/clubAdminFormat'
import { cx } from '../utils/uiStyles'
import { Chip } from './EventAdminUI'
import { Choice, Pager, PersonPhoto } from './ClubAdminUI'
import ClubFinancePaymentModal from './ClubFinancePaymentModal'

export type FeeFilter = 'ALL' | 'FIRST_TIME' | 'RENEWAL'

type MethodFilter = 'ALL' | 'IN_PERSON' | 'ONLINE'

type Props = {
  accessToken: string
  clubId: string
  payments: ConfirmedMembershipPayment[]
  clubName: string
  year: number
  fee: FeeFilter
  onFee: (fee: FeeFilter) => void
}

const PAGE_SIZE = 8
const FEES: [FeeFilter, string][] = [
  ['ALL', 'Everyone'],
  ['FIRST_TIME', 'First time'],
  ['RENEWAL', 'Renewals'],
]

const METHODS: [MethodFilter, string][] = [
  ['ALL', 'Cash and online'],
  ['IN_PERSON', 'Cash'],
  ['ONLINE', 'Online'],
]

/** Everyone who paid for a membership in the selected year. */
export default function ClubFinanceHistory({
  accessToken, clubId, payments, clubName, year, fee, onFee,
}: Props) {
  const photoOf = useMemberPhotos(accessToken, clubId)
  const [query, setQuery] = useState('')
  const [method, setMethod] = useState<MethodFilter>('ALL')
  const [page, setPage] = useState(1)
  const [selectedId, setSelectedId] = useState<string | null>(null)

  const search = query.trim().toLowerCase()
  const matches = payments.filter(payment =>
    (fee === 'ALL' || payment.feeType === fee) &&
    (method === 'ALL' || payment.method === method) &&
    [
      payment.student.fullName,
      payment.student.universityId,
      payment.student.email,
      payment.referenceKey,
    ].join(' ').toLowerCase().includes(search))
  const pages = Math.max(1, Math.ceil(matches.length / PAGE_SIZE))
  const current = Math.min(page, pages)
  const visible = matches.slice((current - 1) * PAGE_SIZE, current * PAGE_SIZE)
  const total = roundAmount(matches.reduce((sum, payment) => sum + toAmount(payment.amount), 0))
  const selected = payments.find(payment => payment.paymentId === selectedId)

  return (
    <section className="mt-4 rounded-[26px] border border-ink/10 bg-card p-5 sm:p-7">
      <div role="group" aria-label="Which memberships" className="flex flex-wrap items-center gap-2.5">
        <h3 className="mr-auto font-display text-3xl leading-none">Who paid</h3>
        {FEES.map(([value, label]) => (
          <Choice key={value} active={fee === value} onClick={() => {
            onFee(value)
            setPage(1)
          }}>
            {label}
          </Choice>
        ))}
      </div>
      <div className="mt-4 flex flex-wrap items-center gap-2.5">
        <input
          type="search"
          value={query}
          placeholder="Search by name or university ID"
          aria-label="Search membership records"
          className={cx(adminInput, 'mr-auto w-full max-w-[360px]')}
          onChange={event => {
            setQuery(event.target.value)
            setPage(1)
          }}
        />
        <div role="group" aria-label="How they paid" className="flex flex-wrap gap-2.5">
          {METHODS.map(([value, label]) => (
            <Choice key={value} active={method === value} onClick={() => {
              setMethod(value)
              setPage(1)
            }}>
              {label}
            </Choice>
          ))}
        </div>
      </div>
      {matches.length === 0 ? (
        <p className="px-2.5 py-6 text-ink-2">
          {payments.length === 0
            ? `Nobody has paid for a membership in ${year} yet.`
            : 'Nobody matches that search.'}
        </p>
      ) : (
        <div className="mt-3 overflow-x-auto">
          <table style={stackLabels(['', '', '', '', ''])} className="stack-rows w-full min-w-[620px] text-left text-[15px]">
            <thead className="text-[13px] text-ink-2">
              <tr className="border-b border-ink/15">
                <th scope="col" className="w-[32%] px-2.5 py-3 font-semibold">Member</th>
                <th scope="col" className="w-[20%] px-2.5 py-3 font-semibold">Membership</th>
                <th scope="col" className="w-[14%] px-2.5 py-3 font-semibold">Paid</th>
                <th scope="col" className="w-[18%] px-2.5 py-3 font-semibold">Date</th>
                <th scope="col" className="w-[16%] px-2.5 py-3 text-right font-semibold">Amount</th>
              </tr>
            </thead>
            <tbody>
              {visible.map(payment => (
                <tr key={payment.paymentId} className="border-b border-ink/10">
                  <td className="px-2.5 py-2">
                    <button
                      type="button"
                      className="flex min-h-11 items-center gap-3 text-left"
                      onClick={() => setSelectedId(payment.paymentId)}
                    >
                      <PersonPhoto
                        name={payment.student.fullName}
                        photoUrl={photoOf(payment.student.universityId)}
                        seed={payment.student.universityId}
                      />
                      <span className="min-w-0">
                        <strong className="underline decoration-ink/25 underline-offset-4">{payment.student.fullName}</strong>
                        <span className="block text-[13px] text-ink-2">{payment.student.universityId}</span>
                      </span>
                    </button>
                  </td>
                  <td className="px-2.5 py-2">
                    <Chip className={payment.feeType === 'RENEWAL' ? 'bg-butter text-ink' : 'bg-lilac text-plum'}>
                      {payment.feeType === 'RENEWAL' ? 'Renewal' : 'First time'}
                    </Chip>
                    {payment.applicationKind === 'BOARD_ONBOARDING' && (
                      <span className="mt-1 block text-[13px] text-ink-2">Board nomination</span>
                    )}
                  </td>
                  <td className="px-2.5 py-2">{payment.method === 'ONLINE' ? 'Online' : 'In cash'}</td>
                  <td className="whitespace-nowrap px-2.5 py-2">{formatAdminDate(payment.confirmedAt)}</td>
                  <td className="whitespace-nowrap px-2.5 py-2 text-right font-bold">{amountText(payment.amount)} ILS</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      <div className="mt-4 flex flex-wrap items-center justify-between gap-3">
        <p>
          <strong>{matches.length}</strong> {matches.length === 1 ? 'record' : 'records'},{' '}
          <strong>{amountText(total)} ILS</strong>
        </p>
        <Pager page={current} pages={pages} onPage={setPage} label="membership records" />
      </div>
      {selected && (
        <ClubFinancePaymentModal
          key={selected.paymentId}
          payment={selected}
          photoUrl={photoOf(selected.student.universityId)}
          clubName={clubName}
          onClose={() => setSelectedId(null)}
        />
      )}
    </section>
  )
}
