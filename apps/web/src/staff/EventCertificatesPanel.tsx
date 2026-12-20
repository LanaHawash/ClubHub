import { Award } from 'lucide-react'
import { useEffect, useRef, useState } from 'react'
import { issueEventCertificates } from '../api/eventCertificates'
import type { CertificateIssuanceResponse } from '../api/eventCertificates.types'
import { useEventCertificates } from '../hooks/useEventCertificates'
import { formatEventDate, formatEventTime } from '../utils/eventDates'
import { Btn, Chip, Panel } from './EventAdminUI'

type EventCertificatesPanelProps = {
  accessToken: string
  eventId: string
  onIssued?: () => void
  onIssuing?: (pending: boolean) => void
  blockedReason?: string
}

export default function EventCertificatesPanel(props: EventCertificatesPanelProps) {
  return <Overview key={JSON.stringify([props.accessToken, props.eventId])} {...props} />
}

function Overview({ accessToken, eventId, onIssued, onIssuing, blockedReason }: EventCertificatesPanelProps) {
  const [page, setPage] = useState(1)
  const { data, loading, error, refresh } = useEventCertificates(accessToken, eventId, page, 20)
  const [result, setResult] = useState<CertificateIssuanceResponse | null>(null)
  const [failure, setFailure] = useState('')
  const [pending, setPending] = useState(false)
  const submitting = useRef(false)
  const notified = useRef(false)

  // Also reconcile an issuance completed elsewhere or after a lost POST response.
  useEffect(() => {
    if (data?.state === 'ISSUED' && !notified.current) {
      notified.current = true
      onIssued?.()
    }
  }, [data?.state, onIssued])

  const count = data?.summary.eligibleCount
  const canIssue = data?.state === 'FINALIZED' && data.access === 'PRIMARY_ADMIN' &&
    data.concluded && data.canIssue && count != null && !blockedReason && !result && !pending

  async function issue() {
    if (!canIssue || submitting.current) return
    const question = count === 0
      ? 'There are zero eligible recipients. Complete issuance with zero certificates?'
      : `Issue certificates to all ${count} eligible attendees and organizers?`
    if (!window.confirm(question +
      ' This permanently locks the saved certificate design. This batch cannot be issued again.')) return
    if (!canIssue || submitting.current) return

    submitting.current = true
    setPending(true)
    onIssuing?.(true)
    setFailure('')
    try {
      const response = await issueEventCertificates(accessToken, eventId)
      setResult(response)
      if (!notified.current) {
        notified.current = true
        onIssued?.()
      }
    } catch (cause) {
      setFailure(cause instanceof Error ? cause.message : 'Unable to confirm certificate issuance.')
    } finally {
      // A fresh resource generation clears stale permissions before another attempt.
      refresh()
      submitting.current = false
      setPending(false)
      onIssuing?.(false)
    }
  }

  const issued = data?.state === 'ISSUED'
  const timestamp = data?.certificatesIssuedAt ?? result?.issuedAt
  const schedule = { startsAt: timestamp ?? null, startDate: null }

  return (
    <Panel title="Certificates" className="mt-6 min-w-0">
      <div className="space-y-4">
        {result && <p role="status" className="rounded-xl bg-mint/60 px-4 py-2.5 text-sm font-semibold text-[#16342a]">
          {result.alreadyIssued ? 'This batch has already been issued.' : 'Issuance complete.'}
          {' '}Certificates issued: {result.issuedCount}
        </p>}
        {failure && !issued && <p role="alert" className="rounded-xl bg-rose-soft px-4 py-2.5 text-sm text-[#8a1f47]">{failure}</p>}
        {loading && <p role="status">Loading certificate overview…</p>}
        {error && <div>
          <p role="alert" className="mb-2 text-sm text-[#8a1f47]">{error}</p>
          <Btn v="ghost" size="sm" onClick={refresh}>Retry overview</Btn>
        </div>}
        {data && <>
          <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl bg-paper p-4">
            <div className="min-w-0 space-y-1 text-sm">
              <p className="font-semibold">
                <Award size={16} aria-hidden="true" className="mr-2 inline text-rose" />
                Eligible recipients: {count ?? '—'} · Certificates issued: {data.summary.issuedCount}
              </p>
              {data.state === 'NOT_APPLICABLE' && <p>Certificates are not available for this event.</p>}
              {data.state === 'NOT_FINALIZED' && (
                <p className="text-ink-2">
                  {data.access === 'PRIMARY_ADMIN'
                    ? 'Finalize attendance before issuing certificates to attendees and organizers.'
                    : 'Attendance must be finalized by the primary event administrator before certificates can be issued.'}
                </p>
              )}
              {data.state === 'FINALIZED' && !result && (
                <>
                  <p>Attendance finalized.</p>
                  {!data.concluded && <p>Certificates can be issued after the event concludes.</p>}
                  {data.access === 'PRIMARY_ADMIN' && blockedReason && <p className="text-ink-2">{blockedReason}</p>}
                </>
              )}
              {issued && (
                <p className="text-ink-2">
                  Issuance complete. {timestamp && <time dateTime={timestamp}>
                    {formatEventDate(schedule)} · {formatEventTime(schedule)}
                  </time>}
                </p>
              )}
            </div>
            {data.state === 'FINALIZED' && !result && data.access === 'PRIMARY_ADMIN' && (
              <Btn size="sm" className="min-h-11" disabled={!canIssue} onClick={issue}>
                {pending ? 'Issuing certificates…' : 'Issue certificates'}
              </Btn>
            )}
          </div>
          {issued && <>
            {data.items.length > 0 && (
              <div className="overflow-x-auto">
                <table className="w-full text-left text-sm">
                  <caption className="sr-only">Issued certificates</caption>
                  <thead className="text-xs uppercase tracking-wider text-ink-2"><tr>
                    {['Recipient name', 'Participation type', 'Certificate number', 'Issued date'].map(label =>
                      <th key={label} scope="col" className="px-3 py-2">{label}</th>)}
                  </tr></thead>
                  <tbody>{data.items.map(item => (
                    <tr key={item.id} className="border-t border-ink/10">
                      <td className="p-3"><bdi>{item.recipientName}</bdi></td>
                      <td className="p-3">
                        <Chip className={item.participationType === 'ORGANIZER' ? 'bg-lilac/50' : 'bg-mint'}>
                          {item.participationType === 'ORGANIZER' ? 'Organizer' : 'Attendee'}
                        </Chip>
                      </td>
                      <td className="p-3 font-mono">{item.certificateNumber}</td>
                      <td className="p-3">{formatEventDate({ startsAt: item.issuedAt, startDate: null })}</td>
                    </tr>
                  ))}</tbody>
                </table>
              </div>
            )}
            {data.pagination.totalPages > 1 && (
              <nav aria-label="Issued certificate pages" className="flex flex-wrap items-center gap-3 text-sm">
                <Btn v="ghost" size="sm" disabled={data.pagination.page <= 1}
                  onClick={() => setPage(data.pagination.page - 1)}>Previous</Btn>
                Page {data.pagination.page} of {data.pagination.totalPages}
                <Btn v="ghost" size="sm" disabled={data.pagination.page >= data.pagination.totalPages}
                  onClick={() => setPage(data.pagination.page + 1)}>Next</Btn>
              </nav>
            )}
          </>}
        </>}
      </div>
    </Panel>
  )
}
