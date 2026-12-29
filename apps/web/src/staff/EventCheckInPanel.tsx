import { useState } from 'react'

import {
  QrCode,
  CheckCircle2,
  X,
} from 'lucide-react'

import EventQrScanner from './EventQrScanner'

import { useEventCheckIn, type CheckInFeedback } from '../hooks/useEventCheckIn'

import {
  Btn,
  Panel,
} from './EventAdminUI'

import {
  inputCls,
} from '../utils/uiStyles'

type Props = {
  accessToken: string
  eventId: string
  recordingOpen: boolean
  disabled?: boolean
  onRecorded: () => void
  onBusyChange: (busy: boolean) => void
}


// Roster refreshes temporarily remove authorization data. The event's result
// stays mounted while the form and camera remain subject to the original guards.
export default function EventCheckInPanel({ showControls, ...props }: Props & { showControls: boolean }) {
  const [feedback, setFeedback] = useState<CheckInFeedback | null>(null)
  if (!showControls && !feedback) return null

  const success = feedback?.kind === 'success'
  return (
    <Panel title="QR check-in" className="mt-6">
      {feedback && (
        <div className={'mb-3 flex items-center gap-2 rounded-xl px-4 py-2.5 text-sm font-semibold ' +
          (success ? 'bg-mint/60 text-[#16342a]' : 'bg-rose-soft text-[#6e1630]')}>
          {success && <CheckCircle2 size={18} aria-hidden="true" className="shrink-0" />}
          <p className="min-w-0 flex-1 break-words" role={success ? 'status' : 'alert'}>{feedback.message}</p>
          <button type="button" aria-label="Dismiss check-in feedback" onClick={() => setFeedback(null)}
            className="grid size-8 shrink-0 place-items-center rounded-full hover:bg-ink/10 focus-visible:outline-2">
            <X size={16} aria-hidden="true" />
          </button>
        </div>
      )}
      {showControls && <CheckInControls {...props} onFeedback={setFeedback} />}
    </Panel>
  )
}

function CheckInControls({
  onFeedback,
  accessToken,
  eventId,
  recordingOpen,
  disabled = false,
  onRecorded,
  onBusyChange,
}: Props & { onFeedback: (feedback: CheckInFeedback | null) => void }) {
  const {
    code, setCode, busy, scannerOpen, setScannerOpen,
    canSubmit, submitCode, submitQr,
  } = useEventCheckIn({
    onFeedback, accessToken, eventId, recordingOpen, disabled, onRecorded, onBusyChange,
  })

  return (
    <>
      <p className="text-sm text-ink-2">
        Scan the participant's QR code or enter
        their individual invitation code.
      </p>

      {!recordingOpen && (
        <p className="mt-3 rounded-xl bg-paper p-3 text-sm text-ink-2">
          Check-in is currently unavailable.
        </p>
      )}

      <form
        className="mt-4 flex flex-wrap gap-2"
        onSubmit={event => {
          event.preventDefault()
          void submitCode()
        }}
      >
        <input
          className={
            inputCls +
            ' min-w-48 flex-1 font-mono uppercase tracking-widest'
          }
          placeholder="XXXXXXXX"
          aria-label="Invite code"
          autoComplete="off"
          autoCapitalize="characters"
          spellCheck={false}
          maxLength={32}
          value={code}
         disabled={
  !recordingOpen ||
  disabled ||
  busy ||
  scannerOpen
}
          onChange={event => {
            setCode(
              event.target.value.toUpperCase(),
            )
          }}
        />

        <Btn
          type="submit"
          className="min-h-11"
          disabled={!canSubmit}
        >
          <QrCode size={16} />

          {busy
            ? 'Checking in…'
            : 'Check in'}
        </Btn>
      </form>

      {!scannerOpen && (
  <Btn
    type="button"
    v="ghost"
    className="mt-3 min-h-11"
    disabled={
      !recordingOpen ||
      disabled ||
      busy
    }
    onClick={() => {
      setScannerOpen(true)
    }}
  >
    <QrCode size={16} />
    Scan QR code
  </Btn>
)}

{scannerOpen &&
  recordingOpen &&
  !disabled &&
  !busy && (
    <EventQrScanner
      onDetected={payload =>
        void submitQr(payload)
      }
      onClose={() =>
        setScannerOpen(false)
      }
    />
  )}
    </>
  )
}
