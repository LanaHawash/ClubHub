import { useState } from 'react'
import type {
  EventCancellationRequest,
  OrganizerCancellationDecision,
} from '../api/eventCancellation.types'
import type { ManagementEvent } from '../api/events.types'
import { isActiveFormalRequest, useEventCancellation } from '../hooks/useEventCancellation'
import { adminInput } from '../utils/clubAdminFormat'
import { cx } from '../utils/uiStyles'
import { useKept } from '../hooks/useKept'
import { AdminDialog, AdminField, AdminMessage, AdminNotice, Pill } from './ClubAdminUI'

type Props = {
  accessToken: string
  event: ManagementEvent
  open: boolean
  onClose: () => void
  onChanged: () => void
}

const box = cx(adminInput, 'min-h-28 w-full resize-y py-3')

/** Asking for an event to be cancelled, and answering a co-host who asked. */
export default function EventCancelRequest({
  accessToken, event, open, onClose, onChanged,
}: Props) {
  const cancel = useEventCancellation({ accessToken, eventId: event.id, onChanged })
  const [answer, setAnswer] = useState<{
    request: EventCancellationRequest
    decision: OrganizerCancellationDecision
  } | null>(null)
  const items = useKept(cancel.data)?.items ?? []
  const organizing = event.managementRole === 'ORGANIZER'
  const waiting = event.status === 'PUBLISHED'
  const formal = waiting ? items.find(isActiveFormalRequest) : undefined
  const asked = waiting
    ? items.filter(item => item.kind === 'RECOMMENDATION' && item.status === 'REQUESTED')
    : []

  function askedBy(request: EventCancellationRequest) {
    if (!request.requesterClubId) return 'Your supervisor'
    return event.collaborators.find(item => item.clubId === request.requesterClubId)?.club.name
      ?? 'A co-host'
  }

  return (
    <>
      {cancel.actionError && !open && !answer && (
        <AdminMessage failed className="mt-4">{cancel.actionError}</AdminMessage>
      )}
      {cancel.success && <AdminMessage className="mt-4">{cancel.success}</AdminMessage>}

      {formal && (
        <AdminNotice
          title={organizing && formal.kind === 'FORMAL'
            ? 'You asked to cancel this event.'
            : 'There is a request to cancel this event.'}
        >
          The Deanship will decide.
        </AdminNotice>
      )}
      {asked.map(request => (
        <AdminNotice
          key={request.id}
          title={organizing
            ? `${askedBy(request)} wants to cancel this event.`
            : `${event.club.name} has been asked to cancel this event.`}
          actions={organizing && cancel.data?.permissions.canDecideRecommendation && (
            <>
              <Pill tone="ghost" disabled={cancel.busy}
                onClick={() => setAnswer({ request, decision: 'DECLINE' })}>
                Decline
              </Pill>
              <Pill disabled={cancel.busy || cancel.visibleActiveRequest}
                onClick={() => setAnswer({ request, decision: 'FORWARD' })}>
                Send to the Deanship
              </Pill>
            </>
          )}
        >
          <span className="whitespace-pre-wrap">{request.reason}</span>
        </AdminNotice>
      ))}

      <AdminDialog open={open} title="Cancel this event?" onClose={onClose}>
        {cancel.canRequest ? (
          <form
            onSubmit={event => {
              event.preventDefault()
              void cancel.submitRequest(true).then(onClose)
            }}
          >
            <p className="text-base">
              {organizing
                ? 'The Deanship decides. The event stays open until then.'
                : `${event.club.name} and the Deanship decide. The event stays open until then.`}
            </p>
            <div className="mt-3.5">
              <AdminField label="Why?">
                <textarea
                  className={box}
                  value={cancel.reason}
                  maxLength={1000}
                  required
                  disabled={cancel.busy}
                  onChange={event => cancel.setReason(event.target.value)}
                />
              </AdminField>
            </div>
            {cancel.actionError && (
              <AdminMessage failed className="mt-3">{cancel.actionError}</AdminMessage>
            )}
            <Pill type="submit" className="mt-4" disabled={cancel.busy || !cancel.reason.trim()}>
              {cancel.busy ? 'Sending…' : 'Send request'}
            </Pill>
          </form>
        ) : (
          <div>
            <p role="status" className="text-lg">
              {cancel.loading
                ? 'Loading…'
                : cancel.error
                  ? cancel.error
                  : formal || asked.length > 0
                    ? 'A request to cancel this event is already waiting for an answer.'
                    : 'This event cannot be cancelled now.'}
            </p>
            {cancel.error && (
              <Pill tone="ghost" className="mt-3" onClick={cancel.refresh}>Try again</Pill>
            )}
          </div>
        )}
      </AdminDialog>

      <AdminDialog
        open={answer !== null}
        title={answer?.decision === 'DECLINE' ? 'Decline this request?' : 'Send to the Deanship?'}
        onClose={() => setAnswer(null)}
      >
        {answer && (
          <form
            onSubmit={event => {
              event.preventDefault()
              void cancel
                .decideRecommendation(answer.request, answer.decision, true)
                .then(() => setAnswer(null))
            }}
          >
            <AdminField label="Add a note" optional>
              <textarea
                className={box}
                value={cancel.decisionNotes[answer.request.id] ?? ''}
                maxLength={1000}
                disabled={cancel.busy}
                onChange={event => {
                  const value = event.target.value
                  cancel.setDecisionNotes(previous => ({
                    ...previous,
                    [answer.request.id]: value,
                  }))
                }}
              />
            </AdminField>
            <Pill type="submit" className="mt-4" disabled={cancel.busy}>
              {cancel.busy
                ? 'Saving…'
                : answer.decision === 'DECLINE' ? 'Decline' : 'Send to the Deanship'}
            </Pill>
          </form>
        )}
      </AdminDialog>
    </>
  )
}
