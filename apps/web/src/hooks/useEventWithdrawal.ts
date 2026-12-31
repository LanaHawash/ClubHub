import { useRef, useState } from 'react'

import {
  cancelEventRegistration,
  getOwnEventRegistration,
  requestEventWithdrawal,
  requestMaterialChangeWithdrawal,
} from '../api/events'

import type { EventRegistration } from '../api/eventRegistrations.types.ts'

export type EventWithdrawalAction = 'CANCEL' | 'VOLUNTARY' | 'MATERIAL_CHANGE'

/** Leaving an event: checks the latest registration first, then sends one request. */
export function useEventWithdrawal(
  accessToken: string,
  registration: EventRegistration,
  onChanged: () => void,
) {
  const [action, setAction] = useState<EventWithdrawalAction | null>(null)
  const [reason, setReason] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [message, setMessage] = useState<string | null>(null)
  const [needsRefresh, setNeedsRefresh] = useState(false)
  const busyRef = useRef(false)
  const isAttendee = registration.participationType === 'ATTENDEE'

  function selectAction(value: EventWithdrawalAction | null) {
    if (busyRef.current) return
    setAction(value)
    setReason('')
    setError(null)
    setMessage(null)
  }

  async function submit() {
    if (!action || busyRef.current || !isAttendee || needsRefresh) return

    busyRef.current = true
    setBusy(true)
    setError(null)
    setMessage(null)

    try {
      const current = await getOwnEventRegistration(accessToken, registration.id)

      if (
        current.id !== registration.id ||
        current.generation !== registration.generation ||
        current.participationType !== 'ATTENDEE'
      ) {
        throw new Error('Your registration has changed. Refresh before continuing.')
      }

      if (action === 'CANCEL') {
        if (!current.canCancel) throw new Error('Cancellation is no longer available.')
        await cancelEventRegistration(accessToken, current.id)
        setMessage('Cancellation submitted successfully.')
      }

      if (action === 'VOLUNTARY') {
        if (!current.canRequestWithdrawal) throw new Error('Withdrawal is no longer available.')
        await requestEventWithdrawal(accessToken, current.id, reason.trim() || undefined)
        setMessage('Your withdrawal request has been submitted for review.')
      }

      if (action === 'MATERIAL_CHANGE') {
        if (!current.canRequestMaterialChangeWithdrawal) {
          throw new Error('Material-change withdrawal is no longer available.')
        }
        await requestMaterialChangeWithdrawal(accessToken, current.id, reason.trim() || undefined)
        setMessage(
          'Your material-change withdrawal has been submitted. Review the updated registration and refund status.',
        )
      }

      setAction(null)
      setReason('')
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Unable to complete the request.')
    } finally {
      setNeedsRefresh(true)
      onChanged()
      busyRef.current = false
      setBusy(false)
    }
  }

  async function recheck() {
    if (busyRef.current) return

    busyRef.current = true
    setBusy(true)

    try {
      const current = await getOwnEventRegistration(accessToken, registration.id)

      if (current.id !== registration.id || current.generation !== registration.generation) {
        throw new Error('Your registration has changed. Close and reopen its details.')
      }

      setAction(null)
      setNeedsRefresh(false)
      setError(null)
      onChanged()
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Unable to refresh registration.')
    } finally {
      busyRef.current = false
      setBusy(false)
    }
  }

  return {
    action, selectAction, reason, setReason, busy, error, message, needsRefresh, isAttendee, submit, recheck,
  }
}
