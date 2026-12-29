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
import { Choice, Pill } from './ClubAdminUI'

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

  return (
    <div className="flex min-w-0 flex-wrap items-center justify-end gap-x-3 gap-y-1">
      {error && <p role="alert" className="text-sm text-[#6e1630]">{error}</p>}
      {invalid && <p className="text-sm text-ink-2">Fill in the missing boxes first.</p>}
      {url ? (
        <a
          className="inline-flex min-h-11 items-center rounded-full border border-ink/25 px-5 text-sm font-semibold focus-visible:outline-3 focus-visible:outline-offset-2 focus-visible:outline-rose"
          href={url} target="_blank" rel="noopener noreferrer"
        >
          Open as PDF
        </a>
      ) : (
        <Pill tone="ghost" onClick={openPreview} disabled={busy || invalid || paused} aria-busy={busy}>
          {busy ? 'Preparing…' : 'Open as PDF'}
        </Pill>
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
    <section aria-label="Certificate preview" className="min-w-0">
      <div className="mb-3 flex flex-wrap items-center gap-2">
        <div role="group" aria-label="Preview for" className="mr-auto flex flex-wrap gap-2">
          {(['ATTENDEE', 'ORGANIZER'] as const).map(type => (
            <Choice key={type} active={type === participation} onClick={() => setParticipation(type)}>
              {type === 'ATTENDEE' ? 'Attendee' : 'Organizer'}
            </Choice>
          ))}
        </div>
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
      </div>
      {sheet ? (
        <div className="shadow-[0_14px_34px_rgb(18_26_46/.18)]"><CertificateSheet certificate={sheet} /></div>
      ) : (
        <p role="status" className="rounded-[26px] border border-ink/10 bg-card p-7 text-ink-2">
          Write a title and the line above the name to see the certificate.
        </p>
      )}
    </section>
  )
}
