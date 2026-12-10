import {
  useRef,
  useState,
} from 'react'

import {
  Download,
} from 'lucide-react'

import {
  Btn,
  Eyebrow,
  Modal,
} from './PaymentUI'

import MembershipCard from '../pages/MembershipCard'
import { formatCardDate } from '../utils/formatCardDate'

import {
  downloadMembershipCard,
} from '../utils/downloadMembershipCard'

import type {
  StudentMembership,
  MembershipCardStudent,
} from '../api/membership.types'

type MembershipCardModalProps = {
  membership: StudentMembership

  student: MembershipCardStudent

  onClose: () => void

  onRenew: (clubId: string) => void
}

export default function MembershipCardModal({
  membership,
  student,
  onClose,
  onRenew,
}: MembershipCardModalProps) {
  const cardRef =
    useRef<HTMLDivElement>(null)

  const downloadInProgress =
    useRef(false)

  const [downloading, setDownloading] =
    useState(false)

  const [downloadError, setDownloadError] =
    useState<string | null>(null)

  const expired =
    membership.status === 'EXPIRED'

  const upcoming =
    membership.status === 'UPCOMING'

  const canRenew =
    expired &&
    membership.club.status === 'ACTIVE'

async function handleDownload() {
  if (
    expired ||
    new Date(membership.expiresAt).getTime() <= Date.now() ||
    !cardRef.current ||
    downloadInProgress.current
  ) {
    return
  }

    downloadInProgress.current = true

    setDownloading(true)

    setDownloadError(null)

    try {
      await downloadMembershipCard(
        cardRef.current,
        membership.membershipNumber,
      )
    } catch {
      setDownloadError(
        'Unable to download your membership card. Please try again.',
      )
    } finally {
      downloadInProgress.current = false

      setDownloading(false)
    }
  }

  function closeModal() {
    if (!downloadInProgress.current) {
      onClose()
    }
  }

  return (
    <Modal
      open={true}
      onClose={closeModal}
    >
      <Eyebrow className="mb-4">
        Membership card
      </Eyebrow>

      <div ref={cardRef}>
        <MembershipCard
          m={membership}
          student={student}
        />
      </div>

      {expired && (
        <p className="mt-4 text-sm text-ink-2">
          This card expired on{' '}

          {formatCardDate(
            membership.expiresAt,
          )}.

          {canRenew
            ? ' Renew to reactivate it.'
            : ' This club is archived.'}
        </p>
      )}

      {upcoming && (
        <p className="mt-4 text-sm text-ink-2">
          This membership becomes active on{' '}

          {formatCardDate(
            membership.activatedAt,
          )}.
        </p>
      )}

      {downloadError && (
        <p
          role="alert"
          className="mt-4 rounded-xl bg-rose-soft p-3 text-sm text-ink"
        >
          {downloadError}
        </p>
      )}

      <div className="mt-5 flex gap-3">
{!expired && (
  <Btn
    type="button"
    className="flex-1"
    disabled={downloading}
    onClick={handleDownload}
  >
    <Download size={16} />

    {downloading
      ? 'Downloading...'
      : 'Download card'}
  </Btn>
)}

        {canRenew && (
          <Btn
            type="button"
            v="rose"
            className="flex-1"
            disabled={downloading}
            onClick={() => {
              onRenew(membership.clubId)
            }}
          >
            Renew
          </Btn>
        )}
      </div>
    </Modal>
  )
}