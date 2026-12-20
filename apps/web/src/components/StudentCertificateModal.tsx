import { useEffect, useId, useLayoutEffect, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import { Award, Download, X } from 'lucide-react'
import CertificateSheet from './CertificateSheet'
import CertificateConfetti from './CertificateConfetti'
import { celebrationKey, certificatePresentation } from '../utils/certificatePresentation'
import { useCertificateDetail } from '../hooks/useStudentCertificates'
import { downloadStudentCertificate } from '../api/eventCertificates'
import type { StudentCertificateItem } from '../api/eventCertificates.types'
import { formatEventDate } from '../utils/eventDates'
import { Btn, Chip } from './FigmaUI'

type StudentCertificateModalProps = {
  accessToken: string
  certificateId: string
  onClose: () => void
}

function CertificateMetadata({ item }: { item: StudentCertificateItem }) {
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
  const closeButton = useRef<HTMLButtonElement>(null)
  const { detail, error, retry, accountId } = useCertificateDetail(certificateId)
  const sheet = certificatePresentation(detail)
  const key = celebrationKey(accountId, certificateId)

  useLayoutEffect(() => {
    const element = dialog.current!
    const previous = document.activeElement
    const overflow = document.body.style.overflow
    element.showModal()
    closeButton.current?.focus({ preventScroll: true })
    document.body.style.overflow = 'hidden'
    return () => {
      element.close()
      document.body.style.overflow = overflow
      if (previous instanceof HTMLElement && previous.isConnected) previous.focus({ preventScroll: true })
    }
  }, [])

  return createPortal(
    <dialog ref={dialog} aria-labelledby={title}
      onCancel={(e) => { e.preventDefault(); onClose(); }}
      onClick={(e) => { if (e.target === e.currentTarget) onClose(); }}
      className="fixed inset-0 m-0 h-dvh max-h-none w-full max-w-none place-items-center overflow-hidden bg-transparent p-3 text-ink open:grid backdrop:bg-[#26231f]/45 backdrop:backdrop-blur-sm">
      <div className="w-full max-w-3xl max-h-[calc(100dvh-1.5rem)] overflow-y-auto overscroll-contain rounded-[1.75rem] border border-[#cec4b4] bg-card shadow-2xl">
        <header className="flex items-center justify-between gap-3 px-4 pb-3 pt-4 sm:px-7 sm:pt-5">
          <div>
            <p className="mb-1 text-sm font-semibold text-ink-2">Event recognition</p>
            <h2 id={title} className="font-display text-3xl leading-none sm:text-4xl">Your certificate</h2>
          </div>
          <button ref={closeButton} type="button" aria-label="Close certificate preview" className="grid size-11 shrink-0 place-items-center rounded-full border border-ink/20 hover:bg-paper-2 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ink" onClick={onClose}><X size={18} aria-hidden="true" /></button>
        </header>
        {error ? (
          <div className="space-y-3 p-5">
            <p role="alert" className="text-sm text-[#8a1f47]">{error}</p>
            <Btn v="ghost" onClick={retry}>Retry</Btn>
          </div>
        ) : !detail ? (
          <p className="p-5" role="status">Loading certificate details…</p>
        ) : (
          <>
            {sheet && (
              <div className="mx-3 rounded-2xl border border-[#e5ddce] bg-paper-2 bg-[radial-gradient(circle_at_top_left,#fcf8ed,transparent_75%)] p-2.5 sm:mx-5 sm:p-5">
                <div className="[&>figure]:shadow-[0_10px_25px_-16px_#53452d80]">
                  <CertificateSheet certificate={sheet} reveal />
                </div>
              </div>
            )}
            <details open={!sheet} className="mx-5 mt-3 text-sm [overflow-wrap:anywhere] sm:mx-7">
              <summary className="cursor-pointer font-semibold">Certificate details</summary>
              <h3 className="font-display text-2xl" dir="auto">{detail.event.title}</h3>
              <p>Recipient: <bdi className="font-semibold">{detail.recipientName}</bdi></p>
              <CertificateMetadata item={detail} />
              {detail.collaboratingClubs.length > 0 && (
                <p>Collaborating clubs: {detail.collaboratingClubs.map((club, index) =>
                  <span key={club.id}>{index > 0 && ' · '}<bdi>{club.name}</bdi></span>)}</p>
              )}
            </details>
            <footer className="flex flex-wrap items-center justify-between gap-3 px-4 py-4 sm:px-7">
              <div className="flex min-w-0 items-center gap-3">
                <span className="grid size-10 shrink-0 place-items-center rounded-full border border-ink/10 bg-paper text-ink"><Award size={19} aria-hidden="true" /></span>
                <div className="min-w-0 [overflow-wrap:anywhere]">
                  <p className="text-sm text-ink-2">Issued by</p>
                  <p className="text-sm font-bold">{detail.primaryClub.name}</p>
                </div>
              </div>
              {detail.documentAvailable ? (
                <IssuedDocument accessToken={accessToken} certificateId={certificateId} legacy={!sheet} />
              ) : (
                <div>
                  <p role="status" className="text-sm">The certificate document is temporarily unavailable.</p>
                  <Btn disabled>Download PDF</Btn>
                </div>
              )}
            </footer>
          </>
        )}
      </div>
      {sheet && accountId && <CertificateConfetti key={key} storageKey={key} />}
    </dialog>, document.body,
  )
}

function IssuedDocument({ accessToken, certificateId, legacy }: Omit<StudentCertificateModalProps, 'onClose'> & { legacy: boolean }) {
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
    <>
      {error ? (
        <div className="space-y-2">
          <p role="alert" className="text-sm text-[#8a1f47]">{error}</p>
          <Btn v="ghost" size="sm" onClick={() => { setError(''); setAttempt(n => n + 1) }}>Retry PDF</Btn>
        </div>
      ) : pdf ? legacy && (
        <iframe title="Issued certificate PDF" src={pdf.url}
          className="order-first h-[48vh] w-full rounded-xl border border-ink/10 bg-white" />
      ) : <p role="status">Loading certificate PDF…</p>}
      {pdf && <a href={pdf.url} target="_blank" rel="noopener noreferrer"
        className="text-sm font-semibold underline">Open official PDF</a>}
      <button type="button" className="inline-flex min-h-11 w-full items-center justify-center gap-2 rounded-full border border-ink/25 bg-rose-soft px-5 py-2.5 text-sm font-bold text-ink transition-colors enabled:hover:border-ink/40 enabled:hover:bg-[#f4bfd3] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ink disabled:cursor-wait motion-reduce:transition-none sm:w-auto" onClick={download} disabled={!pdf} aria-busy={!pdf && !error}>
        <Download size={17} aria-hidden="true" /> Download PDF
      </button>
    </>
  )
}
