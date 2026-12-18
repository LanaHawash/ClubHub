import { useEffect, useId, useLayoutEffect, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import { Download, X } from 'lucide-react'
import { downloadStudentCertificate, getStudentCertificate } from '../api/eventCertificates'
import type { StudentCertificateDetail, StudentCertificateItem } from '../api/eventCertificates.types'
import { formatEventDate } from '../utils/eventDates'
import { Btn, Chip } from './FigmaUI'

type StudentCertificateModalProps = {
  accessToken: string
  certificateId: string
  onClose: () => void
}

export function CertificateMetadata({ item }: { item: StudentCertificateItem }) {
  const { event } = item
  const start = formatEventDate({
    startDate: event.startDate, startsAt: event.startDate ? null : event.startsAt,
  })
  const end = event.endDate || event.endsAt ? formatEventDate({
    startDate: event.endDate, startsAt: event.endDate ? null : event.endsAt,
  }) : null
  const organizer = item.participationType === 'ORGANIZER'

  return (
    <div className="space-y-2 text-sm text-ink-2 [overflow-wrap:anywhere]">
      <p className="font-semibold text-ink"><bdi>{item.primaryClub.name}</bdi></p>
      <Chip className={organizer ? 'bg-lilac/50 text-ink' : 'bg-mint text-ink'}>
        {organizer ? 'Organizer' : 'Attendee'}
      </Chip>
      <p>Event date: {start}{end && end !== start ? ' – ' + end : ''}</p>
      <p>Issued: {formatEventDate({ startsAt: item.issuedAt, startDate: null })}</p>
      <p>Certificate No. <bdi className="font-mono">{item.certificateNumber}</bdi></p>
      {!item.documentAvailable && <p role="status">The certificate document is temporarily unavailable.</p>}
    </div>
  )
}

export default function StudentCertificateModal(props: StudentCertificateModalProps) {
  return <CertificateDialog key={JSON.stringify([props.accessToken, props.certificateId])} {...props} />
}

function CertificateDialog({ accessToken, certificateId, onClose }: StudentCertificateModalProps) {
  const dialog = useRef<HTMLDialogElement>(null)
  const title = useId()
  const [detail, setDetail] = useState<StudentCertificateDetail | null>(null)
  const [error, setError] = useState('')
  const [attempt, setAttempt] = useState(0)

  // Native modal focus containment, with the same sheet sizing as PaymentUI.
  useLayoutEffect(() => {
    const element = dialog.current!
    const previous = document.activeElement
    const overflow = document.body.style.overflow
    element.showModal()
    document.body.style.overflow = 'hidden'
    return () => {
      element.close()
      document.body.style.overflow = overflow
      if (previous instanceof HTMLElement && previous.isConnected) previous.focus()
    }
  }, [])

  useEffect(() => {
    const controller = new AbortController()
    const { signal } = controller
    getStudentCertificate(accessToken, certificateId, signal).then(value => {
      if (!signal.aborted) setDetail(value)
    }).catch(cause => {
      if (!signal.aborted) setError(cause instanceof Error ? cause.message : 'Unable to load certificate details.')
    })
    return () => controller.abort()
  }, [accessToken, certificateId, attempt])

  return createPortal(
    <dialog
      ref={dialog}
      aria-labelledby={title}
      onCancel={event => { event.preventDefault(); onClose() }}
      className="fixed inset-0 m-auto max-h-[92vh] w-full max-w-3xl overflow-y-auto rounded-3xl bg-card p-5 text-ink shadow-2xl backdrop:bg-ink/60 backdrop:backdrop-blur-sm sm:p-8"
    >
      <button type="button" onClick={onClose} aria-label="Close certificate"
        className="absolute right-4 top-4 grid size-9 place-items-center rounded-full bg-paper-2 hover:bg-ink hover:text-paper">
        <X size={16} />
      </button>
      <h2 id={title} className="mb-4 pr-10 font-display text-3xl">Certificate details</h2>
      {error ? (
        <div className="space-y-3">
          <p role="alert" className="text-sm text-[#8a1f47]">{error}</p>
          <Btn v="ghost" onClick={() => { setError(''); setAttempt(n => n + 1) }}>Retry</Btn>
        </div>
      ) : !detail ? (
        <p role="status">Loading certificate details…</p>
      ) : (
        <div className="space-y-3 [overflow-wrap:anywhere]">
          <h3 className="font-display text-2xl" dir="auto">{detail.event.title}</h3>
          <p>Recipient: <bdi className="font-semibold">{detail.recipientName}</bdi></p>
          <CertificateMetadata item={detail} />
          {detail.collaboratingClubs.length > 0 && (
            <p className="text-sm text-ink-2">Collaborating clubs: {detail.collaboratingClubs.map((club, index) =>
              <span key={club.id}>{index > 0 && ' · '}<bdi>{club.name}</bdi></span>)}</p>
          )}
          {detail.documentAvailable ? (
            <IssuedDocument accessToken={accessToken} certificateId={certificateId} />
          ) : (
            <Btn disabled>Download PDF</Btn>
          )}
        </div>
      )}
    </dialog>,
    document.body,
  )
}

function IssuedDocument({ accessToken, certificateId }: Omit<StudentCertificateModalProps, 'onClose'>) {
  const [pdf, setPdf] = useState<{ url: string; filename: string } | null>(null)
  const [error, setError] = useState('')
  const [attempt, setAttempt] = useState(0)

  useEffect(() => {
    const controller = new AbortController()
    const { signal } = controller
    let url: string | undefined
    downloadStudentCertificate(accessToken, certificateId, signal).then(({ blob, filename }) => {
      if (signal.aborted) return
      url = URL.createObjectURL(blob)
      setPdf({ url, filename })
    }).catch(cause => {
      if (!signal.aborted) setError(cause instanceof Error ? cause.message : 'Unable to retrieve the certificate PDF.')
    })
    return () => {
      controller.abort()
      if (url) URL.revokeObjectURL(url)
    }
  }, [accessToken, certificateId, attempt])

  function download() {
    if (!pdf) return
    const anchor = document.createElement('a')
    anchor.href = pdf.url
    anchor.download = pdf.filename
    document.body.appendChild(anchor)
    try {
      anchor.click()
    } finally {
      anchor.remove()
    }
  }

  return (
    <div className="space-y-4">
      {error ? (
        <div className="space-y-2">
          <p role="alert" className="text-sm text-[#8a1f47]">{error}</p>
          <Btn v="ghost" size="sm" onClick={() => { setError(''); setAttempt(n => n + 1) }}>Retry PDF</Btn>
        </div>
      ) : pdf ? (
        <iframe title="Issued certificate PDF" src={pdf.url}
          className="h-[48vh] w-full rounded-xl border border-ink/10 bg-white" />
      ) : <p role="status">Loading certificate PDF…</p>}
      <div className="flex flex-wrap items-center gap-4">
        <Btn disabled={!pdf} onClick={download}><Download size={16} />Download PDF</Btn>
        {pdf && <a href={pdf.url} target="_blank" rel="noopener noreferrer"
          className="text-sm font-semibold underline">Open PDF in a new tab</a>}
      </div>
    </div>
  )
}
