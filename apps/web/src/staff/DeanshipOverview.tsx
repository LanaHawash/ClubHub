import { useDeanshipOverview } from '../hooks/useDeanshipOverview'
import type { StaffRequestsData } from '../hooks/useStaffRequests'
import ClubsMoneyBand from './ClubsMoneyBand'
import StaffOverviewUI, { type SideRow } from './StaffOverviewUI'

type Props = {
  accessToken: string
  requests: StaffRequestsData
  onOpenApprovals: () => void
  onReview: (requestKey: string) => void
  onOpenSupervisors: () => void
  onOpenClubs: () => void
  onOpenClubMoney: (clubId: string) => void
}

const clubs = (count: number) => (count === 1 ? '1 club' : `${count} clubs`)

export default function DeanshipOverview({
  accessToken, requests, onOpenApprovals, onReview, onOpenSupervisors, onOpenClubs, onOpenClubMoney,
}: Props) {
  const { data, loading, error, refresh } = useDeanshipOverview(accessToken)
  const shown = !loading && !error ? data : null

  const rows: SideRow[] = shown?.supervisors.map(item => ({
    id: item.id,
    name: item.name,
    note: clubs(item.clubCount) + (item.active ? '' : ', deactivated'),
    onOpen: onOpenSupervisors,
  })) ?? []
  if (shown?.clubsWithoutSupervisor) {
    rows.push({
      id: 'none',
      name: clubs(shown.clubsWithoutSupervisor),
      note: 'no supervisor yet',
      onOpen: onOpenClubs,
    })
  }

  return (
    <StaffOverviewUI
      eyebrow="Student Affairs"
      hello="Dean’s office"
      requests={requests}
      boxes={[
        {
          label: 'Active clubs',
          value: shown?.activeClubs ?? '—',
          hint: shown ? `${shown.archivedClubs} archived` : 'in the university',
        },
        { label: 'Members', value: shown?.members ?? '—', hint: 'in these clubs' },
        { label: 'Upcoming events', value: shown?.upcomingEvents ?? '—', hint: 'approved and scheduled' },
      ]}
      money={(
        <ClubsMoneyBand
          accessToken={accessToken}
          title="In all club treasuries"
          clubs={data?.clubs ?? null}
          onOpenClub={onOpenClubMoney}
        />
      )}
      error={error}
      onRetry={refresh}
      side={{
        title: 'Supervisors',
        loading,
        empty: error ? 'Supervisors could not be loaded.' : 'No supervisors yet.',
        rows,
      }}
      onOpenApprovals={onOpenApprovals}
      onReview={onReview}
    />
  )
}
