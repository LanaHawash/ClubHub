import { useEffect, useRef, useState } from 'react'
import { issueEventCertificates } from '../api/eventCertificates'
import type { CertificateIssuanceResponse } from '../api/eventCertificates.types'
import { useEventCertificates } from './useEventCertificates'
import { useConfirmation } from '../components/ConfirmationProvider'
/** The certificates of one event, and sending them once. */
export function useCertificateIssuing({ accessToken, eventId, onIssued, onIssuing, blockedReason }: {
  accessToken: string
  eventId: string
  onIssued?: () => void
  onIssuing?: (pending: boolean) => void
  blockedReason?: string
}) {
  const confirmAction = useConfirmation()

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

  async function issue(alreadyAsked = false) {
    if (!canIssue || submitting.current) return
   if (
  !alreadyAsked &&
  !(await confirmAction(
    count === 0
      ? 'Nobody can get one, so this event ends without certificates.'
      : 'Everyone who came gets one on their profile.',
    {
      kind: 'good',
      character: 'party',
      title: count === 0
        ? 'Finish without certificates?'
        : `Send ${count} ${count === 1 ? 'certificate' : 'certificates'}?`,
      points: [['lock', 'The design cannot change after this.']],
      cancelLabel: 'Not yet',
      confirmLabel: count === 0 ? 'Finish' : 'Send certificates',
    },
  ))
) return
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

  return {
    data, loading, error, refresh, setPage,
    count, canIssue, issue, pending, result, failure,
  }
}
