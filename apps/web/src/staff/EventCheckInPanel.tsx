import {
  useRef,
  useState,
} from 'react'

import {
  QrCode,
  CheckCircle2,
  X,
} from 'lucide-react'

import {
  recordShortCodeAttendance,
  recordQrAttendance,
} from '../api/eventAttendance'

import EventQrScanner from './EventQrScanner'

import {
  EventApiError,
} from '../api/events'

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

type Feedback = { kind: 'success' | 'error'; message: string }

// Roster refreshes temporarily remove authorization data. The event's result
// stays mounted while the form and camera remain subject to the original guards.
export default function EventCheckInPanel({ showControls, ...props }: Props & { showControls: boolean }) {
  const [feedback, setFeedback] = useState<Feedback | null>(null)
  if (!showControls && !feedback) return null

  const success = feedback?.kind === 'success'
  return (
    <Panel title="QR check-in" className="mt-6">
      {feedback && (
        <div className={'mb-3 flex items-center gap-2 rounded-xl px-4 py-2.5 text-sm font-semibold ' +
          (success ? 'bg-mint/60 text-[#16342a]' : 'bg-rose-soft text-[#8a1f47]')}>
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
}: Props & { onFeedback: (feedback: Feedback | null) => void }) {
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
