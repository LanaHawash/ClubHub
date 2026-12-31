import ExpandedMessagingInbox from './ExpandedMessagingInbox'

type Props = {
  accessToken: string
  accountId: string
  onChanged: () => void
}

export default function DashboardMessages({
  accessToken,
  accountId,
  onChanged,
}: Props) {
  return (
    <ExpandedMessagingInbox
      panel
      accessToken={accessToken}
      accountId={accountId}
      scope={{ context: 'STUDENT' }}
      onChanged={onChanged}
    />
  )
}