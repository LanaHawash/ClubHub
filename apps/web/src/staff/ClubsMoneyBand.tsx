import { useState } from 'react'

import { useClubsMoney, type MoneyClub } from '../hooks/useClubsMoney'
import { amountText } from '../utils/clubAdminFormat'
import { clubTone, getClubInitials } from '../utils/clubPresentation'
import { AdminDialog, BalanceJar, Pill } from './ClubAdminUI'

function ClubBadge({ club }: { club: MoneyClub }) {
  const [failedUrl, setFailedUrl] = useState<string | null>(null)
  if (club.logoUrl && club.logoUrl !== failedUrl) {
    return (
      <img
        src={club.logoUrl}
        alt=""
        className="size-[50px] shrink-0 rounded-2xl object-cover"
        onError={() => setFailedUrl(club.logoUrl ?? null)}
      />
    )
  }
  const [background, color] = clubTone(club.id)
  return (
    <span
      aria-hidden="true"
      style={{ background, color }}
      className="grid size-[50px] shrink-0 place-items-center rounded-2xl font-display text-[17px] italic leading-none"
    >
      {getClubInitials(club.name).slice(0, 4)}
    </span>
  )
}

/** What all these clubs hold together, and a list to open one club's finances. */
export default function ClubsMoneyBand({ accessToken, title, clubs, onOpenClub }: {
  accessToken: string
  title: string
  clubs: MoneyClub[] | null
  onOpenClub: (clubId: string) => void
}) {
  const [open, setOpen] = useState(false)
  const { money, error, refresh } = useClubsMoney(accessToken, clubs)

  if (clubs?.length === 0) return null

  const show = (value: number | undefined) => (value === undefined ? '—' : amountText(value))
  const parts = [
    ['', money?.memberships, 'from memberships'],
    ['+', money?.events, 'from events'],
    ['−', money?.spent, 'spent'],
    ['=', money?.result, 'so far'],
  ] as const

  return (
    <>
      <section
        aria-label={title}
        className="mt-4 flex flex-wrap items-center justify-between gap-x-6 gap-y-5 rounded-[26px] bg-plum px-6 py-6 text-paper sm:px-[30px]"
      >
        <div className="flex min-w-0 items-center gap-6">
          <BalanceJar left={money?.treasury ?? 0} moneyIn={money ? Math.max(money.treasury, money.earlier) : 0} size={84} />
          <div className="min-w-0">
            <h2 className="text-[17px] font-bold">{title}</h2>
            <p className="mt-2 break-words font-display text-[clamp(3rem,7vw,4.5rem)] leading-none text-butter">
              {show(money?.treasury)}
            </p>
            <p className="mt-1.5 text-sm">ILS, all years together</p>
          </div>
        </div>
        <div className="min-w-0">
          <h3 className="mb-2.5 text-[15px] font-bold">{money?.year ? `In ${money.year}` : 'This year'}</h3>
          <div className="flex flex-wrap items-start gap-x-4 gap-y-2.5">
            {parts.map(([sign, value, label]) => (
              <div key={label} className="flex items-start gap-4">
                {sign && <span aria-hidden="true" className="font-display text-[34px] leading-none text-lilac">{sign}</span>}
                <p>
                  <span className="block font-display text-[34px] leading-none">{show(value)}</span>
                  <span className="mt-1 block text-sm text-lilac">{label}</span>
                </p>
              </div>
            ))}
          </div>
        </div>
        <Pill tone="butter" disabled={!money} onClick={() => setOpen(true)} className="focus-visible:outline-butter">
          See every club
        </Pill>
        {error && (
          <div role="alert" className="flex basis-full flex-wrap items-center gap-3 rounded-2xl bg-rose-soft px-5 py-3 text-[#6e1630]">
            <p className="min-w-0 flex-1">The clubs' money could not be loaded. {error}</p>
            <Pill tone="ghost" onClick={refresh}>Try again</Pill>
          </div>
        )}
      </section>

      <AdminDialog wide open={open && money !== null} title="Money by club" onClose={() => setOpen(false)}>
        <p className="text-ink-2">What each club has in its treasury. Choose a club to open its finances.</p>
        <ul className="gold-scroll mt-3 max-h-[min(470px,60dvh)] overflow-y-auto overscroll-contain pr-3">
          {money?.clubs.map(club => (
            <li key={club.id} className="border-t border-ink/10">
              <button
                type="button"
                onClick={() => {
                  setOpen(false)
                  onOpenClub(club.id)
                }}
                className="group flex w-full items-center gap-3.5 py-3 text-left focus-visible:outline-3 focus-visible:-outline-offset-3 focus-visible:outline-rose"
              >
                <ClubBadge club={club} />
                <span className="min-w-0 flex-1">
                  <strong className="block break-words leading-snug group-hover:underline">{club.name}</strong>
                  <span className="text-sm text-ink-2">
                    In {money.year}: {amountText(club.moneyIn)} in, {amountText(club.spent)} spent
                    {club.status === 'ARCHIVED' && ', archived club'}
                  </span>
                </span>
                <span className="shrink-0 whitespace-nowrap font-display text-[28px] leading-none">
                  {amountText(club.treasury)} ILS
                </span>
              </button>
            </li>
          ))}
        </ul>
      </AdminDialog>
    </>
  )
}
