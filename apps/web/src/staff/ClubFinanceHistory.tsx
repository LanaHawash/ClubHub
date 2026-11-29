import {
  useState,
} from 'react'

import {
  ChevronLeft,
  ChevronRight,
  Search,
  Receipt,
} from 'lucide-react'

import {
  inputCls,
} from '../components/PaymentUI'

import type {
  ConfirmedMembershipPayment,
} from '../api/clubFinances.types'

import {
  formatFinanceAmount,
  formatFinanceDate,
  getConfirmationAuthority,
} from '../utils/financeFormatting'

import ClubFinancePaymentModal
  from './ClubFinancePaymentModal'

type Props = {
  payments: ConfirmedMembershipPayment[]
  clubName: string
  year: number
}

type MethodFilter =
  | 'ALL'
  | 'IN_PERSON'
  | 'ONLINE'

type FeeFilter =
  | 'ALL'
  | 'FIRST_TIME'
  | 'RENEWAL'

const PAGE_SIZE = 10

export default function ClubFinanceHistory({
  payments,
  clubName,
  year,
}: Props) {
  const [query, setQuery] =
    useState('')

  const [method, setMethod] =
    useState<MethodFilter>('ALL')

  const [feeType, setFeeType] =
    useState<FeeFilter>('ALL')

  const [page, setPage] =
    useState(1)

  const [selectedId, setSelectedId] =
    useState<string | null>(null)

  const search =
    query.trim().toLowerCase()

  const filtered = payments.filter(payment => {
    const searchable = [
      payment.student.fullName,
      payment.student.universityId,
      payment.student.email,
      payment.referenceKey,
    ].join(' ').toLowerCase()

    return (
      searchable.includes(search) &&

      (
        method === 'ALL' ||
        payment.method === method
      ) &&

      (
        feeType === 'ALL' ||
        payment.feeType === feeType
      )
    )
  })

  const pageCount = Math.max(
    1,
    Math.ceil(filtered.length / PAGE_SIZE),
  )

  const currentPage =
    Math.min(page, pageCount)

  const offset =
    (currentPage - 1) * PAGE_SIZE

  const visiblePayments =
    filtered.slice(
      offset,
      offset + PAGE_SIZE,
    )

  const selectedPayment =
    payments.find(
      payment =>
        payment.paymentId === selectedId,
    )

  return (
    <section className="mt-6 rounded-3xl border border-ink/10 bg-card p-5 sm:p-6">

      <div>

        <h2 className="font-display text-2xl leading-none">
          Membership payment history
        </h2>

        <p className="mt-2 text-sm text-ink-2">
          Confirmed membership transactions for {year}.
        </p>

      </div>

      <div className="mt-4 flex flex-wrap items-center gap-3">
        <div className="relative w-full max-w-xs">

          <Search
            size={16}
            className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-ink-2"
          />

          <input
            type="search"
            value={query}
            placeholder="Search payments"
            aria-label="Search confirmed payments"
            className={`${inputCls} pl-9`}
            onChange={event => {
              setQuery(event.target.value)
              setPage(1)
            }}
          />

        </div>

        <select
          value={method}
          aria-label="Filter payment method"
          className="rounded-xl border border-ink/20 bg-card px-4 py-3 text-sm"
          onChange={event => {
            setMethod(
              event.target.value as MethodFilter,
            )

            setPage(1)
          }}
        >
          <option value="ALL">
            All methods
          </option>

          <option value="IN_PERSON">
            Cash
          </option>

          <option value="ONLINE">
            Online
          </option>
        </select>

        <select
          value={feeType}
          aria-label="Filter membership fee type"
          className="rounded-xl border border-ink/20 bg-card px-4 py-3 text-sm"
          onChange={event => {
            setFeeType(
              event.target.value as FeeFilter,
            )

            setPage(1)
          }}
        >
          <option value="ALL">
            All fees
          </option>

          <option value="FIRST_TIME">
            First-time
          </option>

          <option value="RENEWAL">
            Renewal
          </option>
        </select>

      </div>

      {filtered.length === 0 ? (
        <div className="py-10 text-center">

          <Receipt
            size={28}
            className="mx-auto mb-3 text-ink-2/50"
          />

          <p className="font-display text-2xl">

            {payments.length === 0
              ? 'No confirmed payments'
              : 'No matching payments'}

          </p>

          <p className="mt-2 text-sm text-ink-2">

            {payments.length === 0
              ? `No membership payments were confirmed in ${year}.`
              : 'Try changing your search or filters.'}

          </p>

        </div>
      ) : (
        <>

          <div className="mt-5 overflow-x-auto">

            <table className="w-full min-w-[720px] text-left text-sm">

              <thead className="border-y border-ink/10 text-xs uppercase tracking-wider text-ink-2">

                <tr>
                  <th scope="col" className="p-3">
                    Student
                  </th>

                  <th scope="col" className="p-3">
                    Membership
                  </th>

                  <th scope="col" className="p-3">
                    Amount
                  </th>

                  <th scope="col" className="p-3">
                    Method
                  </th>

                  <th scope="col" className="p-3">
                    Confirmed
                  </th>

                  <th scope="col" className="p-3">
                    Status
                  </th>
                </tr>

              </thead>

              <tbody className="divide-y divide-ink/10">

                {visiblePayments.map(payment => (
                  <tr
                    key={payment.paymentId}
                    className="hover:bg-paper/60"
                  >

                    <td className="p-3">

                      <button
                        type="button"
                        className="text-left font-semibold hover:underline"
                        onClick={() => {
                          setSelectedId(
                            payment.paymentId,
                          )
                        }}
                      >
                        {payment.student.fullName}
                      </button>

                      <p className="mt-1 font-mono text-xs text-ink-2">
                        {payment.student.universityId}
                      </p>

                    </td>

                    <td className="p-3">

                      {payment.feeType === 'RENEWAL'
                        ? 'Renewal'
                        : 'First-time'}

                      {payment.applicationKind === 'BOARD_ONBOARDING' && (
                        <p className="mt-1 text-xs text-ink-2">
                          Board nomination
                        </p>
                      )}

                    </td>

                    <td className="whitespace-nowrap p-3 font-semibold">
                      {formatFinanceAmount(
                        payment.amount,
                        payment.currency,
                      )}
                    </td>

                    <td className="p-3">

                      {payment.method === 'IN_PERSON'
                        ? 'Cash'
                        : 'Online'}

                      <p className="mt-1 text-xs text-ink-2">
                        {getConfirmationAuthority(payment)}
                      </p>

                    </td>

                    <td className="whitespace-nowrap p-3 text-ink-2">
                      {formatFinanceDate(
                        payment.confirmedAt,
                      )}
                    </td>

                    <td className="p-3">

                      <span className="rounded-full bg-mint px-3 py-1 text-xs font-semibold">
                        Confirmed
                      </span>

                    </td>

                  </tr>
                ))}

              </tbody>

            </table>

          </div>

          <div className="mt-5 flex flex-wrap items-center justify-between gap-3">

            <p className="text-xs text-ink-2">

              Showing {offset + 1}

              {'–'}

              {Math.min(
                offset + PAGE_SIZE,
                filtered.length,
              )}

              {' of '}

              {filtered.length} payments

            </p>

            <div className="flex items-center gap-3">

              <button
                type="button"
                aria-label="Previous payment history page"
                disabled={currentPage <= 1}
                className="grid size-9 place-items-center rounded-full border border-ink/10 disabled:opacity-30"
                onClick={() => {
                  setPage(currentPage - 1)
                }}
              >
                <ChevronLeft size={18} />
              </button>

              <span className="text-sm font-semibold">
                {currentPage} / {pageCount}
              </span>

              <button
                type="button"
                aria-label="Next payment history page"
                disabled={currentPage >= pageCount}
                className="grid size-9 place-items-center rounded-full border border-ink/10 disabled:opacity-30"
                onClick={() => {
                  setPage(currentPage + 1)
                }}
              >
                <ChevronRight size={18} />
              </button>

            </div>

          </div>

        </>
      )}

      {selectedPayment && (
        <ClubFinancePaymentModal
          key={selectedPayment.paymentId}
          payment={selectedPayment}
          clubName={clubName}
          onClose={() => {
            setSelectedId(null)
          }}
        />
      )}

    </section>
  )
}