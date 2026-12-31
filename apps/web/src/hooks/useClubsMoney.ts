import { useCallback, useMemo } from 'react'

import { getClubFinances } from '../api/clubFinances'
import type { ClubFinancesResponse } from '../api/clubFinances.types'
import { roundAmount, toAmount } from '../utils/clubAdminFormat'
import { useEventAdminResource } from './useEventAdminResource'
import { useKept } from './useKept'

export type MoneyClub = {
  id: string
  name: string
  logoUrl?: string | null
  status: 'ACTIVE' | 'ARCHIVED'
}

export type ClubMoney = MoneyClub & {
  moneyIn: number
  spent: number
  treasury: number
}

const AT_ONCE = 4

async function loadAll(accessToken: string, clubIds: string[], signal: AbortSignal) {
  const reports: ClubFinancesResponse[] = []
  for (let index = 0; index < clubIds.length; index += AT_ONCE) {
    signal.throwIfAborted()
    reports.push(...await Promise.all(clubIds.slice(index, index + AT_ONCE)
      .map(clubId => getClubFinances(accessToken, clubId, undefined, signal))))
  }
  return reports
}

/**
 * What several clubs hold from all years, and this year's money, added up. The total is only given when
 * every club could be read, so it is never quietly too low.
 */
export function useClubsMoney(accessToken: string, clubs: MoneyClub[] | null) {
  const ids = clubs?.map(club => club.id).sort().join() ?? ''
  const load = useCallback(
    (signal: AbortSignal) => loadAll(accessToken, ids ? ids.split(',') : [], signal),
    [accessToken, ids],
  )
  const { data, error, refresh } = useEventAdminResource(
    JSON.stringify([accessToken, ids, 'clubs-money']),
    load,
    { enabled: ids !== '', pollIntervalMs: 60_000 },
  )
  const reports = useKept(data)

  const money = useMemo(() => {
    if (!reports || !clubs) return null
    const byId = new Map(reports.map(report => [report.clubId, report]))
    if (clubs.some(club => !byId.has(club.id))) return null
    const sum = (read: (report: ClubFinancesResponse) => string) =>
      roundAmount(clubs.reduce((total, club) => total + toAmount(read(byId.get(club.id)!)), 0))

    return {
      year: byId.get(clubs[0]?.id)?.reportingPeriod.year ?? null,
      memberships: sum(report => report.income.membership),
      events: sum(report => report.events.netRevenue),
      spent: sum(report => report.events.expenses),
      result: sum(report => report.balance.amount),
      treasury: sum(report => report.treasury.amount),
      earlier: sum(report => report.treasury.earlierYears),
      clubs: clubs.map((club): ClubMoney => {
        const report = byId.get(club.id)!
        return {
          ...club,
          moneyIn: roundAmount(toAmount(report.income.membership) + toAmount(report.events.netRevenue)),
          spent: toAmount(report.events.expenses),
          treasury: toAmount(report.treasury.amount),
        }
      }).sort((a, b) => b.treasury - a.treasury || a.name.localeCompare(b.name)),
    }
  }, [reports, clubs])

  return { money, error, refresh }
}
