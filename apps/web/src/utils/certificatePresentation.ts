import type { CertificatePerson, EventCertificateConfiguration } from '../api/eventCertificateConfiguration.types.ts'
import { formatEventDate } from './eventDates.ts'

type DatedEvent = { startDate: string | null; startsAt: string }

type IssuedDesign = {
  event: DatedEvent & { title: string }
  primaryClub: { name: string }
  recipientName: string
  participationType: 'ATTENDEE' | 'ORGANIZER'
  certificateConfiguration?: EventCertificateConfiguration
}

export function certificateDate({ event }: { event: DatedEvent }) {
  return formatEventDate({ startDate: event.startDate, startsAt: event.startDate ? null : event.startsAt })
}

function person(value: CertificatePerson | null) {
  return value && [value.name, value.professionalTitle, value.affiliation].filter(Boolean).join(', ')
}

export function certificatePresentation(detail?: IssuedDesign) {
  const config = detail?.certificateConfiguration
  if (!detail || !config || config.version !== 1 || typeof config.showEventDate !== 'boolean' || !['classic', 'midnight', 'ribbon'].includes(config.layout) ||
      !config.title?.trim() || !config.presentedToLabel?.trim() || !detail.recipientName?.trim() ||
      !detail.primaryClub.name.trim() || !detail.event.title.trim()) return null

  const a = config.appearance
  const hex = /^#[0-9a-f]{6}$/i
  if (!a || a.borderStyle !== 'double' ||
      ![a.backgroundColor, a.textColor, a.accentColor, a.trimColor ?? a.accentColor].every(c => hex.test(c))) return null

  const recognition = detail.participationType === 'ORGANIZER'
    ? 'In recognition of your contribution as an organizer of'
    : 'In recognition of your participation in'

  return {
    club: detail.primaryClub.name,
    recipient: detail.recipientName,
    event: detail.event.title,
    title: config.title,
    label: config.presentedToLabel,
    message: [config.description?.trim(), recognition].filter(Boolean).join('\n'),
    presenter: person(config.presenter),
    institution: config.hostingInstitution,
    preparedBy: config.preparedBy,
    signOff: [config.showEventDate && certificateDate(detail), person(config.signOff)].filter(Boolean).join(' · '),
    style: config.layout[0].toUpperCase() + config.layout.slice(1),
    ...a,
  }
}

export type SheetData = NonNullable<ReturnType<typeof certificatePresentation>>

const seen = new Set<string>()

export function celebrationKey(accountId: string, certificateId: string) {
  return 'clubhub:certificate-corner-burst:' + JSON.stringify([accountId, certificateId])
}

export function shouldCelebrate(key: string, reduced: boolean) {
  if (reduced || seen.has(key)) return false
  try { return globalThis.localStorage.getItem(key) !== '1' }
  catch { return true }
}

export function markCelebrated(key: string) {
  seen.add(key)
  try { globalThis.localStorage.setItem(key, '1') }
  catch { /* Storage may be disabled. Keep session memory only. */ }
}
