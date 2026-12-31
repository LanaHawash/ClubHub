import type { StaffRequestsData } from '../hooks/useStaffRequests'
import { useSupervisorOverview } from '../hooks/useSupervisorOverview'
import { staffName } from '../utils/staffRequests'
import ClubsMoneyBand from './ClubsMoneyBand'
import StaffOverviewUI from './StaffOverviewUI'

type Props = {
  accessToken: string
  name?: string
  requests: StaffRequestsData
  onOpenApprovals: () => void
  onReview: (requestKey: string) => void
  onOpenClub: (clubId: string) => void
  onOpenClubMoney: (clubId: string) => void
}

export default function SupervisorOverview({
  accessToken, name, requests, onOpenApprovals, onReview, onOpenClub, onOpenClubMoney,
}: Props) {
  const { data, loading, error, refresh } = useSupervisorOverview(accessToken)
  const shown = !loading && !error ? data : null

  return (
    <StaffOverviewUI
      eyebrow="Supervisor"
      hello={staffName(name).greeting}
      requests={requests}
      boxes={[
        { label: 'Your clubs', value: shown?.activeClubs.length ?? '—', hint: 'assigned to you' },
        { label: 'Members', value: shown?.members ?? '—', hint: 'in these clubs' },
        { label: 'Upcoming events', value: shown?.upcomingEvents ?? '—', hint: 'approved and scheduled' },
      ]}
      money={(
        <ClubsMoneyBand
          accessToken={accessToken}
          title="In your clubs' treasuries"
          clubs={data?.clubs ?? null}
          onOpenClub={onOpenClubMoney}
        />
      )}
      error={error}
      onRetry={refresh}
      side={{
        title: 'Your clubs',
        loading,
        empty: error ? 'Your clubs could not be loaded.' : 'No active clubs are assigned to you.',
        rows: shown?.activeClubs.map(club => ({
          id: club.id,
          name: club.name,
          note: club.memberCount === 1 ? '1 member' : `${club.memberCount} members`,
          onOpen: () => onOpenClub(club.id),
        })) ?? [],
      }}
      onOpenApprovals={onOpenApprovals}
      onReview={onReview}
    />
  )
}
