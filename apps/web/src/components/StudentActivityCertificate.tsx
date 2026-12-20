import { useState } from 'react'
import { Award } from 'lucide-react'

import type {
  StudentEventActivityItem,
} from '../api/studentEventActivity.types.ts'

import {
  formatActivityTimestamp,
} from '../utils/studentActivityPresentation.ts'

import { Btn, Chip, Eyebrow } from './FigmaUI'

import StudentCertificateModal
  from './StudentCertificateModal'

type StudentActivityCertificateProps = {
  accessToken: string
  item: StudentEventActivityItem
}

export default function StudentActivityCertificate({
  accessToken,
  item,
}: StudentActivityCertificateProps) {
  const [openCertificateId, setOpenCertificateId] =
    useState<string | null>(null)

  const { event, attendance, certificate } = item

  if (!certificate && !event.issuesCertificate) {
    return null
  }

  const emptyMessage = (() => {
    if (event.status === 'CANCELLED') {
      return 'No certificate was issued for this event.'
    }

    if (
      attendance.state === 'INELIGIBLE' ||
      attendance.state === 'NOT_APPLICABLE'
    ) {
      return 'This registration is not eligible for a certificate.'
    }

    if (attendance.state === 'ABSENT') {
      return 'A certificate was not earned because attendance was not fulfilled.'
    }

    if (!attendance.finalized) {
      return 'Certificates can be issued after attendance has been finalized.'
    }

    if (attendance.state === 'PRESENT') {
      return 'Your attendance has been finalized. Your certificate has not been issued yet.'
    }

    return 'No certificate has been issued yet.'
  })()

  return (
    <section className="mt-5 rounded-2xl border border-ink/10 bg-paper p-4">
      <Eyebrow>Certificate</Eyebrow>

      {certificate ? (
        <>
          <div className="mt-3 flex flex-wrap items-center gap-2">
            <Chip className="bg-mint text-ink">
              Certificate earned
            </Chip>

            <Chip className="bg-lilac text-ink">
              {certificate.participationType === 'ORGANIZER'
                ? 'Organizer'
                : 'Attendee'}
            </Chip>
          </div>

          <div className="mt-4 space-y-3 text-sm">
            <div>
              <p className="text-xs text-ink-2">
                Certificate number
              </p>

              <p className="mt-1 break-all font-mono font-medium">
                {certificate.certificateNumber}
              </p>
            </div>

            <div>
              <p className="text-xs text-ink-2">
                Issued on
              </p>

              <p className="mt-1 font-medium">
                {formatActivityTimestamp(
                  certificate.issuedAt,
                )}
              </p>
            </div>
          </div>

          <div className="mt-4 border-t border-ink/10 pt-3 text-xs text-ink-2">
            <p>
              Registration generation{' '}
              {certificate.generation}
            </p>

            <p className="mt-1">
              Event revision{' '}
              {certificate.eventRevision}
            </p>
          </div>

          <div className="mt-4">
            <Btn
              type="button"
              onClick={() =>
                setOpenCertificateId(certificate.id)
              }
            >
              <Award size={16} />
              View certificate
            </Btn>
          </div>

          {openCertificateId === certificate.id && (
            <StudentCertificateModal
              accessToken={accessToken}
              certificateId={certificate.id}
              onClose={() => setOpenCertificateId(null)}
            />
          )}
        </>
      ) : (
        <>
          <div className="mt-3">
            <Chip className="bg-paper-2 text-ink-2">
              Not issued
            </Chip>
          </div>

          <p className="mt-3 text-sm text-ink-2">
            {emptyMessage}
          </p>
        </>
      )}
    </section>
  )
}