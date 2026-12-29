import type { ManagementEvent } from '../api/events.types'
import type { EventRevisionRecord } from '../api/eventRevisions.types'
import { useEventClubDirectory } from '../hooks/useEventClubDirectory'
import { Chip } from './EventAdminUI'

function formatDate(value: string | null) {
  if (!value) return 'Not set'

  return new Intl.DateTimeFormat(
    'en-GB',
    {
      dateStyle: 'medium',
      timeStyle: 'short',
      timeZone: 'Asia/Hebron',
    },
  ).format(new Date(value))
}

/** Everything a change to an event would alter, and who has answered. */
export default function RevisionDetails({
  revision,
  event,
}: {
  revision: EventRevisionRecord
  event: ManagementEvent
}) {
 const s = revision.snapshot

const {
  clubs,
  loading: clubsLoading,
} = useEventClubDirectory()

const resolved =
  revision.state === 'APPLIED' ||
  revision.state === 'REJECTED' ||
  revision.state === 'SUPERSEDED'

function name(id: string) {
  return (
    id === event.clubId
      ? event.club.name
      : event.collaborators.find(
          item => item.clubId === id,
        )?.club.name ??
        clubs.find(
          club => club.id === id,
        )?.name ??
        (
          clubsLoading
            ? 'Loading club name…'
            : `Unavailable club (${id})`
        )
  )
}

  const facts: [string, string | number][] = [
    ['Starts', formatDate(s.startsAt)],
    ['Ends', formatDate(s.endsAt)],
    [s.deliveryMode === 'ONLINE' ? 'Platform' : 'Place', s.location ?? 'Not set'],
    ['How it happens', s.deliveryMode === 'ONLINE' ? 'Online' : 'In person'],
    ['Seats', !s.registrationOpen ? 'No registration' : s.capacity ?? 'No limit'],
    ['Registration closes', formatDate(s.registrationDeadlineAt)],
    ['Certificates', s.issuesCertificate ? 'Yes' : 'No'],
  ]

  const answers = [
    ...revision.collaborators.map(item => ({
      id: item.id,
      name: name(item.clubId),
      covers: '',
      status: item.status === 'ACCEPTED'
        ? 'Agreed'
        : item.status === 'DECLINED'
          ? 'Declined'
          : resolved ? 'No longer needed' : revision.state === 'DRAFT' ? 'Not asked yet' : 'Waiting',
      note: item.decisionNote,
    })),
    ...revision.approvals.map(item => ({
      id: item.id,
      name: item.reviewerType === 'DEANSHIP' ? 'Deanship' : 'Supervisor',
      covers: item.reviewerType === 'SUPERVISOR' ? item.coveredClubIds.map(name).join(', ') : '',
      status: item.status === 'APPROVED'
        ? 'Approved'
        : item.status === 'REJECTED'
          ? 'Turned down'
          : item.status === 'SUPERSEDED' ? 'No longer needed' : 'Waiting',
      note: item.note,
    })),
  ]
  const tone = (status: string) =>
    status === 'Agreed' || status === 'Approved'
      ? 'bg-mint text-[#16342a]'
      : status === 'Declined' || status === 'Turned down'
        ? 'bg-rose-soft text-[#6e1630]'
        : status === 'Waiting' ? 'bg-butter text-ink' : 'bg-paper-2 text-ink-2'

  return (
    <div>
      <dl className="grid gap-x-4 gap-y-3 sm:grid-cols-2">
        {facts.map(([label, value]) => (
          <div key={label} className="min-w-0">
            <dt className="text-[13px] text-ink-2">{label}</dt>
            <dd className="break-words font-semibold">{value}</dd>
          </div>
        ))}
      </dl>
      {answers.length > 0 && (
        <ul className="mt-4">
          {answers.map(answer => (
            <li key={answer.id} className="border-t border-ink/10 py-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="min-w-0 break-words font-semibold">
                  {answer.name}
                  {answer.covers && <span className="block text-[13px] font-normal text-ink-2">{answer.covers}</span>}
                </span>
                <Chip className={tone(answer.status)}>{answer.status}</Chip>
              </div>
              {answer.note && (
                <p className="mt-1.5 whitespace-pre-wrap break-words text-ink-2">{answer.note}</p>
              )}
            </li>
          ))}
        </ul>
      )}
      {revision.note && (
        <p className="mt-3 whitespace-pre-wrap break-words rounded-[18px] bg-paper-2 px-4 py-3">{revision.note}</p>
      )}
    </div>
  )
}
