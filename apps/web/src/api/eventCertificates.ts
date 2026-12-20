import { EventApiError, eventRequest } from './events'
import type {
  CertificateIssuanceResponse,
  EventCertificateOverview,
  StudentCertificateDetail,
  StudentCertificateList,
} from './eventCertificates.types'

const batch = (id: string) => '/events/' + encodeURIComponent(id) + '/certificates'
const certificate = (id: string) => '/certificates/' + encodeURIComponent(id)
const pages = (page: number, limit: number) => '?' + new URLSearchParams({
  page: String(page), limit: String(limit),
})

export function getEventCertificates(
  accessToken: string, eventId: string, page = 1, limit = 20, signal?: AbortSignal,
): Promise<EventCertificateOverview> {
  return eventRequest<EventCertificateOverview>(batch(eventId) + pages(page, limit), { accessToken, signal })
}

export function issueEventCertificates(
  accessToken: string, eventId: string,
): Promise<CertificateIssuanceResponse> {
  return eventRequest<CertificateIssuanceResponse>(batch(eventId), { method: 'POST', accessToken })
}

export function getStudentCertificates(
  accessToken: string, page = 1, limit = 20, signal?: AbortSignal,
): Promise<StudentCertificateList> {
  return eventRequest<StudentCertificateList>('/students/me/certificates' + pages(page, limit), { accessToken, signal })
}

export function getStudentCertificate(
  accessToken: string, certificateId: string, signal?: AbortSignal,
): Promise<StudentCertificateDetail> {
  return eventRequest<StudentCertificateDetail>(certificate(certificateId), { accessToken, signal })
}

function safeFilename(header: string): string {
  const extended = /(?:^|;)\s*filename\*=UTF-8''([^;]+)/i.exec(header)
  const plain = /(?:^|;)\s*filename\s*=\s*(?:"([^"]+)"|([^;]+))/i.exec(header)
  let name = plain?.[1] ?? plain?.[2] ?? ''
  if (extended) {
    try {
      name = decodeURIComponent(extended[1])
    } catch {
      // Retain the plain filename if the encoded value is malformed.
    }
  }
  const stem = name.trim().replace(/\.pdf$/i, '').replace(/[^a-z0-9_-]+/gi, '-')
    .slice(0, 120).replace(/^-+|-+$/g, '')
  return !stem || /^(con|prn|aux|nul|com\d|lpt\d)$/i.test(stem)
    ? 'certificate.pdf'
    : stem + '.pdf'
}

export async function downloadStudentCertificate(
  accessToken: string, certificateId: string, signal?: AbortSignal,
): Promise<{ blob: Blob; filename: string }> {
  const response = await fetch('/api' + certificate(certificateId) + '/download', {
    headers: { Authorization: 'Bearer ' + accessToken, Accept: 'application/pdf' },
    signal,
    cache: 'no-store',
  })
  if (!response.ok) {
    const data: unknown = await response.json().catch(() => null)
    const details = data && typeof data === 'object' && !Array.isArray(data)
      ? data as Record<string, unknown> : {}
    const message = typeof details.message === 'string' ? details.message
      : Array.isArray(details.message)
        ? details.message.filter(item => typeof item === 'string').join(' ') : ''
    throw new EventApiError(
      message || `Event request failed (${response.status}).`,
      response.status,
      typeof details.code === 'string' ? details.code : undefined,
      details,
    )
  }

  const blob = await response.blob()
  if (blob.type.split(';')[0].trim().toLowerCase() !== 'application/pdf' ||
      await blob.slice(0, 5).text() !== '%PDF-') {
    throw new EventApiError('The server returned an invalid certificate PDF.', response.status)
  }
  return { blob, filename: safeFilename(response.headers.get('content-disposition') ?? '') }
}
