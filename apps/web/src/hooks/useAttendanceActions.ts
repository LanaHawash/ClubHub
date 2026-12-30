import { useRef, useState } from 'react'

import {
  recordManualAttendance,
  finalizeEventAttendance,
} from '../api/eventAttendance'
import { useConfirmation } from '../components/ConfirmationProvider'
import type { EventAttendanceParticipant } from '../api/eventAttendance.types'
import type { useEventAttendance } from './useEventAttendance'

/** What the signed-in person may do with an event's attendance, and doing it. */
export function useAttendanceActions({ accessToken, eventId, resource }: {
  accessToken: string
  eventId: string
  resource: ReturnType<typeof useEventAttendance>
}) {
  const confirmAction = useConfirmation()

  const { data, loading, error, refresh } = resource

  const [busy, setBusy] =
    useState<string | null>(null)

  const [actionError, setActionError] =
    useState('')

  const [success, setSuccess] =
    useState('')

  const actionLock = useRef(false)

  const [checkInBusy, setCheckInBusy] =
  useState(false)

  const finalized =
    Boolean(data?.attendanceFinalizedAt)

  const issued =
    Boolean(data?.certificatesIssuedAt)

    const canRecordAttendance =
  data?.access === 'PRIMARY_ADMIN' ||
  data?.access === 'COLLABORATOR_ADMIN'

 const recordingAllowed =
  Boolean(
    canRecordAttendance &&
    data?.recordingOpen &&
    !finalized &&
    !issued &&
    !loading &&
    !error,
  )

  const manualAllowed =
    recordingAllowed &&
    data?.deliveryMode === 'ONLINE'

 const canFinalize =
  Boolean(
    data?.canFinalize &&
    data.access === 'PRIMARY_ADMIN' &&
    !finalized &&
    !issued &&
    !loading &&
    !error &&
    !checkInBusy,
  )

  async function updateAttendance(
    participant: EventAttendanceParticipant,
    present: boolean,
  ) {
    if (
      actionLock.current ||
      !manualAllowed
    ) {
      return
    }

    actionLock.current = true

    setBusy(participant.registrationId)
    setActionError('')
    setSuccess('')

    try {
      await recordManualAttendance(
        accessToken,
        eventId,
        {
          registrationId:
            participant.registrationId,

          present,
        },
      )

      setSuccess(
        present
          ? 'Attendance recorded successfully.'
          : 'Attendance corrected successfully.',
      )
    } catch (cause) {
      setActionError(
        cause instanceof Error
          ? cause.message
          : 'Unable to update attendance.',
      )
    } finally {
      refresh()

      actionLock.current = false
      setBusy(null)
    }
  }

  async function finalizeAttendance(alreadyAsked = false) {
    if (
      actionLock.current ||
      !canFinalize
    ) {
      return
    }

   const confirmed = alreadyAsked || await confirmAction(
  'Finalize attendance for this event? ' +
  'Participants without recorded attendance ' +
  'will be marked absent. Attendance cannot ' +
  'be changed after finalization.',
  {
    title: 'Finalize attendance?',
    confirmLabel: 'Finalize',
    destructive: true,
  },
)

if (!confirmed || actionLock.current) {
  return
}

    actionLock.current = true

    setBusy('FINALIZE')
    setActionError('')
    setSuccess('')

    try {
      const result =
        await finalizeEventAttendance(
          accessToken,
          eventId,
        )

      setSuccess(
        result.alreadyFinalized
          ? 'Attendance was already finalized.'
          : `Attendance finalized. ${result.presentCount} present, ${result.absentCount} absent.`,
      )
    } catch (cause) {
      setActionError(
        cause instanceof Error
          ? cause.message
          : 'Unable to finalize attendance.',
      )
    } finally {
      refresh()

      actionLock.current = false
      setBusy(null)
    }
  }

  return {
    data, loading, error, refresh,
    busy, actionError, success, setCheckInBusy,
    finalized, issued, canRecordAttendance,
    recordingAllowed, manualAllowed, canFinalize,
    updateAttendance, finalizeAttendance,
  }
}
