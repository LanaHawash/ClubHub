import type { ClubTreasury } from '../api/clubFinances.types'
import { amountText, toAmount } from '../utils/clubAdminFormat'
import { BalanceJar } from './ClubAdminUI'

/** What the club holds from all years. It stays the same whichever year is open below. */
export default function TreasuryStrip({ label, treasury, currentYear }: {
  label: string
  treasury: ClubTreasury | undefined
  currentYear: number | undefined
}) {
  const amount = toAmount(treasury?.amount)
  const earlier = toAmount(treasury?.earlierYears)
  const thisYear = toAmount(treasury?.currentYear)
  return (
    <section
      aria-label="Treasury"
      className="mt-6 flex flex-wrap items-center gap-x-[18px] gap-y-3 rounded-3xl border-2 border-[#e0b93c] bg-card px-5 py-3.5 sm:pr-7"
    >
      <BalanceJar left={amount} moneyIn={Math.max(amount, earlier)} size={40} onLight />
      <div className="min-w-0">
        <h2 className="text-[15px] font-bold">{label}</h2>
        <p className={`break-words font-display text-[40px] leading-none ${amount < 0 ? 'text-rose' : ''}`}>
          {treasury ? amountText(amount) : '—'} <span className="text-[22px]">ILS</span>
        </p>
      </div>
      {treasury && (
        <p className="text-[15px] text-ink-2 max-sm:basis-full max-sm:border-t max-sm:border-ink/10 max-sm:pt-3 sm:ml-auto">
          <strong className="text-ink">{amountText(earlier)}</strong> left from earlier years
          <span className="mx-2.5 font-display text-[22px] leading-none text-rose">{thisYear < 0 ? '−' : '+'}</span>
          <strong className="text-ink">{amountText(Math.abs(thisYear))}</strong>
          {thisYear < 0 ? ' used' : ' kept'} in {currentYear}
        </p>
      )}
    </section>
  )
}
