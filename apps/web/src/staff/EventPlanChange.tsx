import { useState } from 'react'
import type { ManagementEvent } from '../api/events.types'
import { useEventRevisions } from '../hooks/useEventRevisions'
import { useKept } from '../hooks/useKept'
import { AdminDialog, AdminMessage, AdminNotice, Pill } from './ClubAdminUI'
import EventMaterialRevisionEditor from './EventMaterialRevisionEditor'
import EventRevisionDetails from './EventRevisionDetails'

type Props = {
  accessToken: string
  event: ManagementEvent
  open: boolean
  onOpen: () => void
  onClose: () => void
  onChanged: () => void
}

/** Date, place, seats and co-hosts of a published event. These need approval. */
export default function EventPlanChange({
  accessToken, event, open, onOpen, onClose, onChanged,
}: Props) {
  const change = useEventRevisions({ accessToken, event, onChanged })
  const [showing, setShowing] = useState(false)
  const active = useKept(change.data)?.active.activeRevision
  const organizing = event.managementRole === 'ORGANIZER'
  const revision = change.revision
  const draft = active?.state === 'DRAFT'
  const waitingForClubs = active?.state === 'AWAITING_COLLABORATORS'
  const answers = waitingForClubs
    ? active?.collaborationSummary
    : active?.approvalSummary
  const agreed = waitingForClubs
    ? active?.collaborationSummary.accepted
    : active?.approvalSummary.approved

  const see = (
    <Pill tone="ghost" disabled={!revision} onClick={() => setShowing(true)}>See the change</Pill>
  )

  return (
    <>
      {change.actionError && (
        <AdminMessage failed className="mt-4">{change.actionError}</AdminMessage>
      )}
      {change.success && !change.actionError && (
        <AdminMessage className="mt-4">{change.success}</AdminMessage>
      )}
      {change.error && (
        <div role="alert" className="mt-4 flex flex-wrap items-center gap-3 rounded-[22px] bg-rose-soft px-5 py-3">
          <p className="min-w-0 flex-1 text-[#6e1630]">{change.error}</p>
          <Pill tone="ghost" onClick={change.refresh}>Try again</Pill>
        </div>
      )}

      {active && draft && organizing && (
        <AdminNotice
          title="You have a change you did not send yet."
          actions={
            <>
              <Pill tone="ghost" disabled={change.busy || !change.canWithdraw}
                onClick={() => void change.changeRevision('withdraw')}>
                Delete it
              </Pill>
              <Pill disabled={change.busy || !change.canEdit} onClick={onOpen}>Continue</Pill>
            </>
          }
        />
      )}
      {active && !draft && (
        <AdminNotice
          title={organizing
            ? `Your change is waiting for ${waitingForClubs ? 'the co-hosts' : 'approval'}.`
            : 'A change to this event is waiting for an answer.'}
          actions={
            <>
              {see}
              {organizing && (
                <Pill disabled={change.busy || !change.canWithdraw}
                  onClick={() => void change.changeRevision('withdraw')}>
                  Take it back
                </Pill>
              )}
            </>
          }
        >
          {answers && answers.total > 0 && `${agreed} of ${answers.total} said yes. `}
          {event.registrationFrozenAt && 'Registration is paused.'}
        </AdminNotice>
      )}
      {!active && event.registrationFrozenAt && !change.loading && (
        <AdminNotice title="Registration is paused.">
          A change to this event is being reviewed.
        </AdminNotice>
      )}

      <AdminDialog open={open} title="Change the plan" sub="Needs approval before students see it." onClose={onClose}>
        {change.canCreate || change.canEdit ? (
          <EventMaterialRevisionEditor
            key={change.canEdit ? revision?.id : `new:${event.revision}`}
            accessToken={accessToken}
            event={event}
            revision={change.canEdit ? revision : undefined}
            onSaved={(result, send) => {
              onClose()
              void change.saved(result, send)
            }}
          />
        ) : (
          <p role="status" className="text-lg">
            {change.loading
              ? 'Loading…'
              : active && !draft
                ? 'A change is already waiting for an answer. Take it back first if you want to write a new one.'
                : change.error || 'The plan of this event cannot be changed now.'}
          </p>
        )}
      </AdminDialog>

      <AdminDialog open={showing && Boolean(revision)} title="The change" onClose={() => setShowing(false)}>
        {revision && <EventRevisionDetails revision={revision} event={event} />}
      </AdminDialog>
    </>
  )
}
