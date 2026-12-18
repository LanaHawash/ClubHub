import {
  useRef,
  useState,
} from 'react'

import {
  QrCode,
  CheckCircle2,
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

export default function EventCheckInPanel({
  accessToken,
  eventId,
  recordingOpen,
  disabled = false,
  onRecorded,
  onBusyChange,
}: Props) {
  const [code, setCode] = useState('')

  const [busy, setBusy] = useState(false)

  const [scannerOpen, setScannerOpen] =
  useState(false)

  const [error, setError] = useState('')

  const [success, setSuccess] = useState('')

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

  setError('')
  setSuccess('')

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

    setError('')
    setSuccess('')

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
    <Panel
      title="QR check-in"
      className="mt-6"
    >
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
            ' min-w-48 flex-1 font-mono uppercase'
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

            setError('')
            setSuccess('')
          }}
        />

        <Btn
          type="submit"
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
    className="mt-3"
    disabled={
      !recordingOpen ||
      disabled ||
      busy
    }
    onClick={() => {
      setError('')
      setSuccess('')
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

      {success && (
        <div
          role="status"
          className="mt-4 flex items-center gap-2 rounded-xl bg-[#dceee3] p-3 text-sm text-[#16342a]"
        >
          <CheckCircle2
            size={18}
            className="shrink-0"
          />

          {success}
        </div>
      )}

      {error && (
        <p
          role="alert"
          className="mt-4 rounded-xl bg-rose/10 p-3 text-sm text-[#6e1630]"
        >
          {error}
        </p>
      )}
    </Panel>
  )
}