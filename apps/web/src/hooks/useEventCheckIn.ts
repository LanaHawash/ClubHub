import { useRef, useState } from 'react'

import {
  recordShortCodeAttendance,
  recordQrAttendance,
} from '../api/eventAttendance'
import { EventApiError } from '../api/events'

export type CheckInFeedback = { kind: 'success' | 'error'; message: string }

/** Checking people in with their QR code or their typed invitation code. */
export function useEventCheckIn({
  onFeedback,
  accessToken,
  eventId,
  recordingOpen,
  disabled = false,
  onRecorded,
  onBusyChange,
}: {
  accessToken: string
  eventId: string
  recordingOpen: boolean
  disabled?: boolean
  onRecorded: () => void
  onBusyChange: (busy: boolean) => void
  onFeedback: (feedback: CheckInFeedback | null) => void
}) {
  const [code, setCode] = useState('')

  const [busy, setBusy] = useState(false)

  const [scannerOpen, setScannerOpen] =
  useState(false)

  const setError = (message: string) => onFeedback({ kind: 'error', message })
  const setSuccess = (message: string) => onFeedback({ kind: 'success', message })

  const submissionLock = useRef(false)

 if (scannerOpen && (!recordingOpen || disabled)) {
  setScannerOpen(false)
}

  const canSubmit =
  recordingOpen &&
  !disabled &&
  !busy &&
  !scannerOpen &&
  code.trim().length > 0

    async function submitQr(payload: string) {
  setScannerOpen(false)

  if (
    submissionLock.current ||
    !recordingOpen ||
    disabled
  ) {
    return
  }

  submissionLock.current = true

  setBusy(true)
  onBusyChange(true)

  onFeedback(null)

  try {
    const result =
      await recordQrAttendance(
        accessToken,
        eventId,
        {
          payload,
        },
      )

    setSuccess(
      result.alreadyRecorded
        ? 'This participant has already checked in.'
        : 'Participant checked in successfully.',
    )
  } catch (cause) {
    if (
      cause instanceof EventApiError &&
      cause.status === 429
    ) {
      setError(
        'Too many check-in attempts. Please try again later.',
      )
    } else {
      setError(
        cause instanceof Error
          ? cause.message
          : 'Unable to check in this participant.',
      )
    }
  } finally {
    onRecorded()

    submissionLock.current = false

    setBusy(false)
    onBusyChange(false)
  }
}

  async function submitCode() {
    if (
      submissionLock.current ||
      !canSubmit
    ) {
      return
    }

    const shortCode =
      code.trim().toUpperCase()

    submissionLock.current = true

    setBusy(true)
    onBusyChange(true)

    onFeedback(null)

    try {
      const result =
        await recordShortCodeAttendance(
          accessToken,
          eventId,
          {
            shortCode,
          },
        )

      setSuccess(
        result.alreadyRecorded
          ? 'This participant has already checked in.'
          : 'Participant checked in successfully.',
      )

      setCode('')
    } catch (cause) {
      if (
        cause instanceof EventApiError &&
        cause.status === 429
      ) {
        setError(
          'Too many check-in attempts. Please try again later.',
        )
      } else {
        setError(
          cause instanceof Error
            ? cause.message
            : 'Unable to check in this participant.',
        )
      }
    } finally {
      onRecorded()

      submissionLock.current = false

      setBusy(false)
      onBusyChange(false)
    }
  }

  return {
    code, setCode, busy, scannerOpen, setScannerOpen,
    canSubmit, submitCode, submitQr,
  }
}
