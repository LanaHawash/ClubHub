import { useState } from 'react'
import { Award } from 'lucide-react'
import { useStudentCertificates } from '../hooks/useStudentCertificates'
import { Btn, SectionHead } from './FigmaUI'
import StudentCertificateModal, { CertificateMetadata } from './StudentCertificateModal'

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
      <SectionHead eyebrow="Recognition" title="My certificates" />
      <p className="-mt-4 mb-6 text-ink-2">Certificates earned through your university events and club activities.</p>
      {loading && <p role="status" className="text-sm text-ink-2">Loading certificates…</p>}
      {error && (
        <div className="space-y-3">
          <p role="alert" className="text-sm text-[#8a1f47]">{error}</p>
          <Btn v="ghost" size="sm" onClick={refresh}>Retry</Btn>
        </div>
      )}
      {pagination?.total === 0 && (
        <p className="rounded-3xl border border-ink/10 bg-card p-6 text-ink-2">
          You haven't earned any certificates yet.
        </p>
      )}
      <div className="grid gap-4 [grid-template-columns:repeat(auto-fit,minmax(min(100%,19rem),1fr))]">
        {data?.items.map(item => (
          <article key={item.id} className="flex min-w-0 flex-col gap-4 rounded-3xl border border-ink/10 bg-card p-5">
            <div className="flex items-start gap-3">
              <span className="grid size-10 shrink-0 place-items-center rounded-full bg-butter/50">
                <Award size={21} aria-hidden="true" />
              </span>
              <h3 className="font-display text-2xl leading-tight [overflow-wrap:anywhere]" dir="auto">
                {item.event.title}
              </h3>
            </div>
            <CertificateMetadata item={item} />
            <Btn className="mt-auto self-start" v="ghost" size="sm"
              aria-label={'View certificate for ' + item.event.title}
              onClick={() => setSelected(item.id)}>View certificate</Btn>
          </article>
        ))}
      </div>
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
