import EmptyScene from './EmptyScene'
import { useState } from 'react'
import { Award, Eye } from 'lucide-react'
import { certificateDate, certificatePresentation } from '../utils/certificatePresentation'
import type { StudentCertificateItem } from '../api/eventCertificates.types'
import { cx } from './figmaUIUtils'
import { useCertificateDetail, useStudentCertificates } from '../hooks/useStudentCertificates'
import { Btn, SectionHead } from './FigmaUI'
import StudentCertificateModal from './StudentCertificateModal'

type StudentCertificatesProps = {
  accessToken: string
}

export default function StudentCertificates({ accessToken }: StudentCertificatesProps) {
  if (!accessToken) return null
  return <CertificateList key={accessToken} accessToken={accessToken} />
}

function CertificateList({ accessToken }: StudentCertificatesProps) {
  const [page, setPage] = useState(1)
  const [selected, setSelected] = useState<string | null>(null)
  const { data, loading, error, refresh } = useStudentCertificates(accessToken, page, 20)
  const pagination = data?.pagination

  return (
    <section className="min-w-0">
      <SectionHead eyebrow="Recognition" title="Certificates" />
      {loading && <p role="status" className="text-sm text-ink-2">Loading certificates…</p>}
      {error && (
        <div className="space-y-3">
          <p role="alert" className="text-sm text-[#6e1630]">{error}</p>
          <Btn v="ghost" size="sm" onClick={refresh}>Retry</Btn>
        </div>
      )}
      {pagination?.total === 0 && (
        <EmptyScene
          scene="waiting"
          size="lg"
          beside
          title="Any day now…"
          text="Go to an event that gives certificates, and yours will land right here."
        />
      )}
      <ul className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
        {data?.items.map(item => (
          <CertificateCard key={item.id} item={item} onPreview={() => setSelected(item.id)} />
        ))}
      </ul>
      {pagination && pagination.totalPages > 1 && (
        <nav aria-label="My certificate pages" className="mt-5 flex flex-wrap items-center gap-3 text-sm">
          <Btn size="sm" v="ghost" disabled={pagination.page <= 1}
            onClick={() => setPage(pagination.page - 1)}>Previous</Btn>
          Page {pagination.page} of {pagination.totalPages}
          <Btn size="sm" v="ghost" disabled={pagination.page >= pagination.totalPages}
            onClick={() => setPage(pagination.page + 1)}>Next</Btn>
        </nav>
      )}
      {selected && <StudentCertificateModal
        accessToken={accessToken}
        certificateId={selected}
        onClose={() => setSelected(null)}
      />}
    </section>
  )
}

function CertificateCard({ item, onPreview }: { item: StudentCertificateItem; onPreview: () => void }) {
  const { detail, error, retry } = useCertificateDetail(item.id)
  const design = certificatePresentation(detail)
  return (
    <li className="flex min-w-0 flex-col items-start rounded-3xl border border-ink/15 bg-card p-5 [overflow-wrap:anywhere] hover:border-ink/40 focus-within:border-ink/40 sm:p-6">
      <span className="flex w-full items-center justify-between gap-3">
        <span className={cx("grid size-11 shrink-0 place-items-center rounded-full border-2", design?.style === "Midnight" ? "bg-[#292a29] text-butter" : "bg-paper text-plum")} style={{ borderColor: design?.accentColor }}><Award size={22} aria-hidden="true" /></span>
        {design && <span className="rounded-full bg-paper-2 px-3 py-1 text-xs font-bold text-ink">{design.style}</span>}
      </span>
      <span className="mt-4 text-sm font-bold text-ink-2">{design?.title ?? (error ? <button type="button" className="underline" onClick={retry}>Retry certificate details</button> : detail ? 'Official certificate' : 'Loading certificate…')}</span>
      <span className="mt-1 font-display text-3xl leading-tight">{item.event.title}</span>
      <span className="mb-4 mt-1 text-sm text-ink-2">{item.primaryClub.name} · {certificateDate(item)}</span>
      {!item.documentAvailable && <p className="mb-3 text-sm">Document temporarily unavailable</p>}
      <button type="button" aria-haspopup="dialog" aria-label={`Preview certificate for ${item.event.title}`}
        onClick={(e) => {
          e.currentTarget.focus();
          onPreview();
        }}
        className="mt-auto inline-flex min-h-11 items-center gap-2 rounded-full border border-ink/25 bg-card px-4 text-sm font-bold text-ink transition-colors hover:border-ink/40 hover:bg-paper-2 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ink">
        <Eye size={16} aria-hidden="true" /> Preview certificate
      </button>
    </li>
  )
}
