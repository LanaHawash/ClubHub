import { type ReactNode, useState } from 'react'
import { Check } from 'lucide-react'
import type { ManagementEvent } from '../api/events.types'
import type { EventAttendanceRoster } from '../api/eventAttendance.types'
import { useCertificateIssuing } from '../hooks/useCertificateIssuing'
import { useKept } from '../hooks/useKept'
import type { PhotoLookup } from '../hooks/useMemberPhotos'
import { formatAdminDate } from '../utils/clubAdminFormat'
import { cx } from '../utils/uiStyles'
import { AdminMessage, AdminNotice, Pager, PersonPhoto, Pill } from './ClubAdminUI'
import { Chip } from './EventAdminUI'
import EventCertificateConfigurationPanel, {
  type CertificateEditorState,
} from './EventCertificateConfigurationPanel'

type Props = {
  accessToken: string
  event: ManagementEvent
  attendance: EventAttendanceRoster | null
  photoOf: PhotoLookup
  onGoToAttendance: () => void
}

function Step({ number, done, title, note }: {
  number: number
  done: boolean
  title: string
  note: string
}) {
  return (
    <li className="flex flex-[1_1_160px] items-center gap-3">
      <span className={cx(
        'grid size-[38px] shrink-0 place-items-center rounded-full font-bold',
        done ? 'bg-mint text-[#16342a]' : 'bg-paper-2',
      )}>
        {done ? <Check size={17} aria-label="Done" /> : number}
      </span>
      <span className="min-w-0">
        <strong className="block">{title}</strong>
        <span className="block text-sm text-ink-2">{note}</span>
      </span>
    </li>
  )
}

/** Design, attendance, send: the three steps of an event's certificates. */
export default function ClubEventCertificates({
  accessToken, event, attendance, photoOf, onGoToAttendance,
}: Props) {
  const live = event.status === 'PUBLISHED' || event.status === 'CANCELLED'
  const cancelled = event.status === 'CANCELLED' || Boolean(event.cancelledAt)
  const [editor, setEditor] = useState<CertificateEditorState | null>(null)
  const [issued, setIssued] = useState(false)
  const [issuing, setIssuing] = useState(false)

  return (
    <>
      {live && (
        <Sending
          accessToken={accessToken}
          event={event}
          attendance={attendance}
          cancelled={cancelled}
          editor={editor}
          issued={issued}
          onIssued={() => setIssued(true)}
          onIssuing={setIssuing}
          onGoToAttendance={onGoToAttendance}
          photoOf={photoOf}
        >
          {sentTo => !cancelled && (
            <EventCertificateConfigurationPanel
              accessToken={accessToken}
              event={event}
              onStateChange={setEditor}
              issuing={issuing}
              batchIssued={issued}
              sentTo={sentTo}
            />
          )}
        </Sending>
      )}
      {!live && (
        <EventCertificateConfigurationPanel
          accessToken={accessToken}
          event={event}
          onStateChange={setEditor}
        />
      )}
    </>
  )
}

function Sending({
  accessToken, event, attendance, cancelled, editor, issued, onIssued, onIssuing,
  onGoToAttendance, photoOf, children,
}: {
  accessToken: string
  event: ManagementEvent
  attendance: EventAttendanceRoster | null
  cancelled: boolean
  editor: CertificateEditorState | null
  issued: boolean
  onIssued: () => void
  onIssuing: (pending: boolean) => void
  onGoToAttendance: () => void
  photoOf: PhotoLookup
  children: (sentTo: ReactNode) => ReactNode
}) {
  const [asking, setAsking] = useState(false)
  const blockedReason = issued || editor?.locked
    ? 'The certificate design is locked.'
    : editor?.saving
      ? 'Wait until the design is saved.'
      : editor?.dirty
        ? 'Save or undo your design changes first.'
        : !editor?.loaded
          ? 'The design is still loading.'
          : undefined
  const sending = useCertificateIssuing({
    accessToken, eventId: event.id, blockedReason, onIssued, onIssuing,
  })
  const data = useKept(sending.data)
  const sent = data?.state === 'ISSUED' || Boolean(sending.result)
  const counted = Boolean(data?.attendanceFinalizedAt)
  const owner = data?.access === 'PRIMARY_ADMIN'
  const people = sending.count ?? data?.summary.eligibleCount ?? 0
  const sentCount = data?.summary.issuedCount || sending.result?.issuedCount || 0
  const designed = Boolean(editor?.loaded && !editor.dirty)
  const universityIds = new Map(
    (attendance?.items ?? []).map(item => [item.student?.fullName, item.student?.universityId]),
  )

  const sentTo = data?.state === 'ISSUED' && (
    <section className="min-w-0 rounded-[26px] border border-ink/10 bg-card px-6 pb-4 pt-6">
      <h2 className="font-display text-3xl leading-none">Sent to</h2>
      {data.certificatesIssuedAt && (
        <p className="mt-1 text-sm text-ink-2">On {formatAdminDate(data.certificatesIssuedAt)}</p>
      )}
      <div className="mt-3" />
      {data.items.length === 0 && (
        <p className="border-t border-ink/10 py-4 text-ink-2">Nobody came, so no certificates were sent.</p>
      )}
      <ul className="gold-scroll max-h-[460px] overflow-y-auto overscroll-contain pr-3" tabIndex={0} aria-label="People who got a certificate">
        {data.items.map(item => (
          <li key={item.id} className="flex items-center gap-3 border-t border-ink/10 py-2.5">
            <PersonPhoto
              name={item.recipientName}
              photoUrl={photoOf(universityIds.get(item.recipientName))}
              seed={universityIds.get(item.recipientName) ?? item.recipientName}
            />
            <div className="min-w-0 flex-1">
              <p className="break-words font-bold"><bdi>{item.recipientName}</bdi></p>
              <p className="break-all text-xs text-ink-2">{item.certificateNumber}</p>
            </div>
            {item.participationType === 'ORGANIZER' && (
              <Chip className="bg-lilac text-plum">Organizer</Chip>
            )}
          </li>
        ))}
      </ul>
      {data.pagination.totalPages > 1 && (
        <div className="flex justify-end border-t border-ink/10 pt-3">
          <Pager page={data.pagination.page} pages={data.pagination.totalPages}
            onPage={sending.setPage} label="certificates" />
        </div>
      )}
    </section>
  )

  return (
    <>
      <section className="mt-5 flex flex-wrap items-center gap-4 rounded-[26px] border border-ink/10 bg-card px-6 py-[18px]">
        <ol className="flex flex-[1_1_480px] flex-wrap gap-3.5">
          <Step number={1} done={designed || sent} title="Design"
            note={sent || editor?.locked ? 'Locked' : !editor?.loaded ? 'Loading…' : editor.dirty ? 'Not saved yet' : 'Saved'} />
          <Step number={2} done={counted} title="Attendance"
            note={counted
              ? sent ? 'Finished' : `${people} came`
              : attendance?.recordingOpen ? 'Not finished' : 'On the day'} />
          <Step number={3} done={sent} title="Send" note={sent ? `${sentCount} sent` : 'Last step'} />
        </ol>
        {attendance?.recordingOpen && !counted && (
          <Pill onClick={onGoToAttendance}>Go to attendance</Pill>
        )}
        {counted && !sent && owner && !asking && (
          <Pill disabled={!sending.canIssue} onClick={() => setAsking(true)}>
            {sending.pending ? 'Sending…' : `Send ${people} ${people === 1 ? 'certificate' : 'certificates'}`}
          </Pill>
        )}
        {counted && !sent && !owner && data && (
          <span className="text-sm text-ink-2">{event.club.name} sends the certificates.</span>
        )}
        {counted && !sent && owner && blockedReason && editor?.dirty && (
          <p className="basis-full text-sm text-ink-2">{blockedReason}</p>
        )}
        {counted && !sent && data && !data.concluded && (
          <p className="basis-full text-sm text-ink-2">You can send them after the event ends.</p>
        )}
      </section>

      {asking && !sent && (
        <AdminNotice
          title={people === 0
            ? 'Nobody came. Finish without sending any certificates?'
            : `Send to ${people} ${people === 1 ? 'person' : 'people'}?`}
          actions={
            <>
              <Pill tone="ghost" disabled={sending.pending} onClick={() => setAsking(false)}>Back</Pill>
              <Pill disabled={!sending.canIssue}
                onClick={() => void sending.issue(true).then(() => setAsking(false))}>
                {sending.pending ? 'Sending…' : 'Yes, send'}
              </Pill>
            </>
          }
        >
          The design cannot change afterwards.
        </AdminNotice>
      )}
      {sending.failure && !sent && (
        <AdminMessage failed className="mt-4">{sending.failure}</AdminMessage>
      )}
      {sending.error && (
        <div role="alert" className="mt-4 flex flex-wrap items-center gap-3 rounded-[22px] bg-rose-soft px-5 py-3">
          <p className="min-w-0 flex-1 text-[#6e1630]">{sending.error}</p>
          <Pill tone="ghost" onClick={sending.refresh}>Try again</Pill>
        </div>
      )}
      {children(sentTo)}
      {cancelled && sentTo && <div className="mt-4">{sentTo}</div>}
    </>
  )
}
