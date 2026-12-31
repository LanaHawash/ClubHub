import { useRef, useState } from 'react'
import { AlertCircle, RefreshCw } from 'lucide-react'

import {
  submitEvent,
  EventApiError,
} from '../api/events'

import type {
  ManagementEvent,
} from '../api/events.types'
import { useConfirmation } from '../components/ConfirmationProvider'
import {
  Btn,
  Panel,
} from './EventAdminUI'

type Props = {
  accessToken: string
  event: ManagementEvent
  onChanged: (event: ManagementEvent) => void
  onRefresh: () => void
}

function describeBlocker(
  blocker: string,
  event: ManagementEvent,
) {
  const [code, clubId] = blocker.split(':')

  const clubName =
    clubId === event.clubId
      ? event.club.name
      : event.collaborators.find(
          item => item.clubId === clubId,
        )?.club.name ?? 'A participating club'

  switch (code) {
    case 'EVENT_VALIDATION_FAILED':
      return 'Some event information needs correcting before submission.'

    case 'COLLABORATION_PENDING':
      return `${clubName} has not yet accepted the current proposal.`

    case 'COLLABORATION_DECLINED':
      return `${clubName} declined the collaboration. Remove or reinvite this club before submitting.`

    case 'CLUB_ARCHIVED':
      return `${clubName} is no longer active.`

    case 'SUPERVISOR_REQUIRED':
      return `${clubName} needs an active supervisor before the event can proceed.`

    case 'REVIEWER_ASSIGNMENTS_CHANGED':
      return 'Supervisor assignments have changed. The approval round must be refreshed.'

    case 'COLLABORATION_CONSENT_INCOMPLETE':
      return 'All participating clubs must accept the current proposal.'

    case 'EVENT_START_PASSED_OR_MISSING':
      return 'The event must have a valid future starting date.'

    case 'PARTICIPATING_CLUB_NOT_FOUND':
      return 'A participating club is no longer available.'

    default:
      return 'An additional submission requirement must be resolved.'
  }
}

export default function EventSubmissionBlockers({
  accessToken,
  event,
  onChanged,
  onRefresh,
}: Props) {
  const confirmAction = useConfirmation()
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')

  const lock = useRef(false)

  const isOrganizer =
    event.managementRole === 'ORGANIZER'

  const editableStatus =
    event.status === 'DRAFT' ||
    event.status === 'REJECTED' ||
    event.status === 'AWAITING_COLLABORATORS' ||
    event.status === 'PENDING_APPROVAL'

  const messages = Array.from(
    new Set([
      ...event.blockers
        .filter(
          blocker =>
            blocker !== 'EVENT_VALIDATION_FAILED' ||
            event.submissionErrors.length === 0,
        )
        .map(blocker =>
          describeBlocker(blocker, event),
        ),

      ...event.submissionErrors,
    ]),
  )

  const canRefreshApproval =
    event.status === 'PENDING_APPROVAL' &&
    event.permissions.canSubmit &&
    event.blockers.includes(
      'REVIEWER_ASSIGNMENTS_CHANGED',
    )

  async function refreshApproval() {
    if (!canRefreshApproval || lock.current) {
      return
    }

   const confirmed = await confirmAction('The people who approve this event have changed, so everyone decides again.', {
    kind: 'ask',
    character: 'hourglass',
    title: 'Ask for approval again?',
    cancelLabel: 'Not now',
    confirmLabel: 'Ask again',
  })

if (!confirmed || lock.current) return

    lock.current = true
    setBusy(true)
    setError('')

    try {
      const updated = await submitEvent(
        accessToken,
        event.id,
        event.revision,
      )

      onChanged(updated)
    } catch (cause) {
      setError(
        cause instanceof EventApiError &&
        cause.status === 409
          ? 'The event has changed. Review its latest information before trying again.'
          : cause instanceof Error
            ? cause.message
            : 'Unable to refresh the approval round.',
      )

      if (
        cause instanceof EventApiError &&
        cause.status === 409
      ) {
        onRefresh()
      }
    } finally {
      lock.current = false
      setBusy(false)
    }
  }

  if (
    !isOrganizer ||
    !editableStatus ||
    messages.length === 0
  ) {
    return null
  }

  return (
    <Panel className="mb-6 border-rose/30 bg-rose-soft/30">
      <div className="flex items-start gap-3">
        <AlertCircle
          size={21}
          className="mt-0.5 shrink-0 text-rose"
        />

        <div className="min-w-0 flex-1">
          <p className="font-semibold">
            Needs your attention
          </p>

          <ul className="mt-2 space-y-2 text-sm text-ink-2">
            {messages.map(message => (
              <li key={message}>
                {message}
              </li>
            ))}
          </ul>

          {canRefreshApproval && (
            <Btn
              size="sm"
              className="mt-4"
              disabled={busy}
              onClick={() => void refreshApproval()}
            >
              <RefreshCw size={14} />

              {busy
                ? 'Refreshing…'
                : 'Refresh approval round'}
            </Btn>
          )}

          {error && (
            <p
              role="alert"
              className="mt-3 text-sm font-medium text-[#6e1630]"
            >
              {error}
            </p>
          )}
        </div>
      </div>
    </Panel>
  )
}