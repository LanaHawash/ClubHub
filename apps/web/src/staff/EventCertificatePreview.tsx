import { useEffect, useState } from 'react'
import { previewEventCertificateConfiguration } from '../api/eventCertificateConfiguration'
import type { EventCertificateConfiguration } from '../api/eventCertificateConfiguration.types'
import {
  certificateConfigurationKey,
  validateCertificateConfigurationInput,
} from '../utils/eventCertificateConfiguration'
import { Btn } from './EventAdminUI'

type EventCertificatePreviewProps = {
  accessToken: string
  eventId: string
  configuration: EventCertificateConfiguration
  disabled?: boolean
}

type Participation = 'ATTENDEE' | 'ORGANIZER'

type RequestProps = {
  accessToken: string
  eventId: string
  serialized: string
  participation: Participation
  refreshing: boolean
  onReady: (ready: boolean) => void
}

// Each keyed request owns its timer, controller, viewer and URL together.
function PdfRequest({
  accessToken, eventId, serialized, participation, refreshing, onReady,
}: RequestProps) {
  const [url, setUrl] = useState('')
  const [error, setError] = useState('')
  const [attempt, setAttempt] = useState(0)

  useEffect(() => {
    const controller = new AbortController()
    let ownedUrl: string | undefined
    const timer = window.setTimeout(async () => {
      try {
        const blob = await previewEventCertificateConfiguration(
          accessToken, eventId, JSON.parse(serialized), participation, controller.signal,
        )
        if (controller.signal.aborted) return
        ownedUrl = URL.createObjectURL(blob)
        setUrl(ownedUrl)
        onReady(true)
      } catch (cause) {
        if (!controller.signal.aborted) {
          setError(cause instanceof Error ? cause.message : 'Unable to generate the preview.')
        }
      }
    }, 700)

    return () => {
      window.clearTimeout(timer)
      controller.abort()
      if (ownedUrl) URL.revokeObjectURL(ownedUrl)
    }
  }, [accessToken, eventId, serialized, participation, attempt, onReady])

  if (error) {
    return (
      <div className="space-y-3">
        <p role="alert" className="text-sm text-[#8a1f47]">{error}</p>
        <Btn v="ghost" size="sm" onClick={() => {
          setError('')
          setAttempt(n => n + 1)
        }}>Retry preview</Btn>
      </div>
    )
  }

  if (!url) {
    return <p role="status" className="text-sm text-ink-2">
      {refreshing ? 'Refreshing preview…' : 'Loading preview…'}
    </p>
  }

  return (
    <>
      <iframe
        title="Certificate design preview"
        className="h-[55vh] w-full min-w-0 rounded-xl border border-ink/10 bg-white"
        src={url}
      />
      <a href={url} target="_blank" rel="noopener noreferrer" className="text-sm font-semibold underline">
        Open preview in a new tab
      </a>
    </>
  )
}

export default function EventCertificatePreview(props: EventCertificatePreviewProps) {
  return <PreviewSession key={JSON.stringify([props.accessToken, props.eventId])} {...props} />
}

function PreviewSession({ accessToken, eventId, configuration, disabled }: EventCertificatePreviewProps) {
  const [participation, setParticipation] = useState<Participation>('ATTENDEE')
  const [refreshing, setRefreshing] = useState(false)
  const serialized = certificateConfigurationKey(configuration)
  const invalid = Object.keys(validateCertificateConfigurationInput(JSON.parse(serialized))).length > 0

  return (
    <section className="min-w-0 space-y-4 rounded-2xl bg-paper-2 p-4">
      <h3 className="font-display text-xl">Certificate preview</h3>
      <p className="text-sm font-semibold">Preview only — not a valid certificate.</p>
      <div role="group" aria-label="Preview participation" className="flex flex-wrap gap-2">
        {(['ATTENDEE', 'ORGANIZER'] as const).map(type => (
          <Btn
            key={type}
            size="sm"
            v={type === participation ? 'ink' : 'ghost'}
            aria-pressed={type === participation}
            disabled={disabled}
            onClick={() => setParticipation(type)}
          >
            {type === 'ATTENDEE' ? 'Attendee' : 'Organizer'}
          </Btn>
        ))}
      </div>
      {invalid ? (
        <p role="status" className="text-sm text-ink-2">Correct the highlighted fields to preview this design.</p>
      ) : disabled ? (
        <p role="status" className="text-sm text-ink-2">Preview paused.</p>
      ) : (
        <PdfRequest
          key={participation + serialized}
          accessToken={accessToken}
          eventId={eventId}
          participation={participation}
          serialized={serialized}
          refreshing={refreshing}
          onReady={setRefreshing}
        />
      )}
    </section>
  )
}
