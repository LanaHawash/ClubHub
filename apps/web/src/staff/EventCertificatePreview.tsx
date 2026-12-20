import { useLayoutEffect, useRef, useState } from 'react'
import { requestPdfPreview } from '../utils/requestPdfPreview'
import { previewEventCertificateConfiguration } from '../api/eventCertificateConfiguration'
import type { EventCertificateConfiguration } from '../api/eventCertificateConfiguration.types'
import {
  certificateConfigurationKey,
  validateCertificateConfigurationInput,
} from '../utils/eventCertificateConfiguration'
import CertificateSheet from '../components/CertificateSheet'
import { certificatePresentation } from '../utils/certificatePresentation'
import { Btn } from './EventAdminUI'

export type PreviewEvent = {
  title: string
  club: { name: string }
  startDate: string | null
  startsAt: string | null
}

type EventCertificatePreviewProps = {
  event: PreviewEvent
  official?: { accessToken: string; eventId: string }
  configuration: EventCertificateConfiguration
  disabled?: boolean
}

type Participation = 'ATTENDEE' | 'ORGANIZER'

type RequestProps = {
  accessToken: string
  eventId: string
  serialized: string
  participation: Participation
  paused: boolean
  invalid: boolean
}

// Keyed by draft and participation so a response can never open for a later edit.
function OfficialPreviewLink({ accessToken, eventId, serialized, participation, paused, invalid }: RequestProps) {
  const pending = useRef<AbortController | null>(null)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [url, setUrl] = useState('')

  useLayoutEffect(() => () => {
    pending.current?.abort()
    if (url) URL.revokeObjectURL(url)
  }, [url])

  async function openPreview() {
    if (invalid || paused || pending.current) return
    // Reserve a tab during the click so awaiting the authenticated POST doesn't block it.
    const tab = window.open('about:blank', '_blank')
    if (tab) {
      tab.opener = null
      tab.document.title = 'Preparing PDF preview…'
      tab.document.body.textContent = 'Preparing official PDF preview…'
    }
    const controller = new AbortController()
    pending.current = controller
    const closeTab = () => {
      if (tab && !tab.closed) tab.close()
    }
    controller.signal.addEventListener('abort', closeTab, { once: true })
    setBusy(true)
    setError('')
    try {
      const blob = await requestPdfPreview(
        signal => previewEventCertificateConfiguration(
          accessToken, eventId, JSON.parse(serialized), participation, signal,
        ),
        controller.signal,
      )
      if (controller.signal.aborted) return
      const href = URL.createObjectURL(blob)
      setUrl(href)
      if (tab && !tab.closed) tab.location.replace(href)
      else if (!tab) setError('Your browser blocked the new tab. Open the prepared PDF using the link below.')
    } catch (cause) {
      if (controller.signal.aborted) return
      closeTab()
      setError(cause instanceof Error ? cause.message : 'Unable to generate the preview.')
    } finally {
      controller.signal.removeEventListener('abort', closeTab)
      pending.current = null
      if (!controller.signal.aborted) setBusy(false)
    }
  }

  const linkStyle = 'text-sm font-semibold underline underline-offset-4 hover:text-plum disabled:opacity-60'
  return (
    <div className="space-y-1 px-1">
      {error && <p role="alert" className="text-sm text-[#8a1f47]">{error}</p>}
      {invalid && <p className="text-sm text-ink-2">Correct the highlighted fields to open the PDF.</p>}
      {url ? (
        <a className={linkStyle} href={url} target="_blank" rel="noopener noreferrer">Open official PDF preview</a>
      ) : (
        <button type="button" className={linkStyle} onClick={openPreview}
          disabled={busy || invalid || paused} aria-busy={busy}>
          {busy ? 'Preparing official PDF preview…' : 'Open official PDF preview'}
        </button>
      )}
    </div>
  )
}

export default function EventCertificatePreview(props: EventCertificatePreviewProps) {
  return <PreviewSession key={JSON.stringify([props.official?.accessToken, props.official?.eventId])} {...props} />
}

function PreviewSession({ event, official, configuration, disabled }: EventCertificatePreviewProps) {
  const [participation, setParticipation] = useState<Participation>('ATTENDEE')
  const serialized = certificateConfigurationKey(configuration)
  const normalized: EventCertificateConfiguration = JSON.parse(serialized)
  const invalid = Object.keys(validateCertificateConfigurationInput(normalized)).length > 0
  const sheet = certificatePresentation({
    participationType: participation,
    primaryClub: event.club,
    event: {
      title: event.title.trim() || 'Your event name',
      startDate: event.startDate,
      startsAt: event.startsAt ?? '',
    },
    recipientName: 'Sample Student',
    certificateConfiguration: {
      ...normalized,
      showEventDate: normalized.showEventDate && Boolean(event.startDate || event.startsAt),
    },
  })

  return (
    <section className="min-w-0 space-y-3 rounded-2xl border border-ink/10 bg-paper-2 p-2.5 sm:p-3">
      <h3 className="px-1 text-sm font-bold text-ink-2">Live preview · Sample student</h3>
      <p className="px-1 text-sm text-ink-2">Preview only — not a valid certificate.</p>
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
      {sheet ? (
        <CertificateSheet certificate={sheet} />
      ) : (
        <p role="status" className="text-sm text-ink-2">
          Complete the title, presented-to label and colors to see the design.
        </p>
      )}
      {official && (
        <OfficialPreviewLink
          key={JSON.stringify([serialized, participation, disabled])}
          accessToken={official.accessToken}
          eventId={official.eventId}
          participation={participation}
          serialized={serialized}
          invalid={invalid}
          paused={Boolean(disabled)}
        />
      )}
    </section>
  )
}
