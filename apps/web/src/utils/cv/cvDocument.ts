import type {
  StudentCvAchievement, StudentCvCategory, StudentCvContent, StudentCvProject, StudentCvSources,
} from '../../api/studentCv.types.ts'
import { eventLocalDate } from '../eventDates.ts'
import { eventCategoryLabel } from '../eventPresentation.ts'

export const UNIVERSITY = 'An-Najah National University'
export const UNIVERSITY_CITY = 'Nablus'

export type CvItem = {
  id: string
  title: string
  place: string
  /** In words, such as "28 to 29 Dec 2026" or "Sep 2026 to now". */
  when: string
  /** In numbers, such as "12/2026" or "09/2026 to Present". */
  months: string
  extra: string
  hasCertificate?: boolean
}

export type CvGroupName =
  | 'Leadership'
  | 'Organizing'
  | 'Professional development'
  | 'Competitions'
  | 'Volunteering'
  | 'Community'
  | 'Activities and memberships'

export type CvData = {
  name: string
  major: string
  faculty: string
  email: string
  phone: string
  links: string[]
  summary: string
  education: { id: string; gpa: string; graduation: string; graduationDate: string; year: string } | null
  groups: Record<CvGroupName, CvItem[]>
  projects: CvItem[]
  skills: string[]
  languages: { name: string; level: string }[]
}

const groupNames: Record<StudentCvCategory, CvGroupName> = {
  LEADERSHIP: 'Leadership',
  ORGANIZATIONAL_EXPERIENCE: 'Organizing',
  PROFESSIONAL_DEVELOPMENT: 'Professional development',
  COMPETITIONS: 'Competitions',
  VOLUNTEER_EXPERIENCE: 'Volunteering',
  COMMUNITY_ENGAGEMENT: 'Community',
  EXTRACURRICULAR_ACTIVITIES: 'Activities and memberships',
}

export const cvGroupOrder = Object.values(groupNames)

const localDay = (value: string) => value.length > 10 ? eventLocalDate(new Date(value)) : value
const format = (day: string, options: Intl.DateTimeFormatOptions) =>
  new Date(`${day}T00:00:00Z`).toLocaleDateString('en-GB', { timeZone: 'UTC', ...options })
const month = (day: string) => format(day, { month: 'short', year: 'numeric' })
const fullDay = (day: string) => format(day, { day: 'numeric', month: 'short', year: 'numeric' })
const numbers = (day: string) => `${day.slice(5, 7)}/${day.slice(0, 4)}`

function span(start: string | undefined, end: string | undefined, ongoing: boolean) {
  const join = (write: (day: string) => string, now: string) =>
    [...new Set([start && write(start), ongoing ? now : end && write(end)].filter(Boolean))].join(' to ')
  return { when: join(month, 'now'), months: join(numbers, 'Present') }
}

/** When a project ran, in words. */
export const projectDates = ({ startDate, endDate, ongoing }: StudentCvProject) =>
  span(startDate, endDate, ongoing).when

function eventDays(start: string, end: string | null) {
  if (!end || end === start) return { when: fullDay(start), months: numbers(start) }
  const sameMonth = start.slice(0, 7) === end.slice(0, 7)
  return {
    when: `${sameMonth ? Number(start.slice(8)) : fullDay(start)} to ${fullDay(end)}`,
    months: sameMonth ? numbers(start) : `${numbers(start)} to ${numbers(end)}`,
  }
}

const positionName = (position: string) =>
  position.charAt(0) + position.slice(1).toLowerCase().replaceAll('_', ' ')

function toItem({ kind, category, evidence }: StudentCvAchievement): CvItem {
  if (kind === 'BOARD_APPOINTMENT') {
    return {
      id: evidence.sourceId,
      title: positionName(evidence.position),
      place: evidence.clubName,
      ...span(localDay(evidence.startDate), evidence.endDate ? localDay(evidence.endDate) : undefined, evidence.ongoing),
      extra: '',
    }
  }
  if (kind === 'MEMBERSHIP') {
    return {
      id: evidence.sourceId,
      title: `Member, ${evidence.clubName}`,
      place: 'Student member',
      ...span(localDay(evidence.activatedAt), localDay(evidence.expiresAt), evidence.status === 'ACTIVE'),
      extra: '',
    }
  }
  const role = evidence.participationType === 'ORGANIZER' ? 'organizer'
    : category === 'PROFESSIONAL_DEVELOPMENT' ? eventCategoryLabel(evidence.eventCategory).toLowerCase() : 'attendee'
  return {
    id: evidence.registrationId,
    title: evidence.eventTitle,
    place: `${evidence.clubName}, ${role}`,
    ...eventDays(localDay(evidence.startDate), evidence.endDate && localDay(evidence.endDate)),
    extra: evidence.certificate ? `Certificate issued ${fullDay(localDay(evidence.certificate.issuedAt))}` : '',
    hasCertificate: evidence.certificate !== null,
  }
}

const shortLink = (link: string) => link.replace(/^https?:\/\/(www\.)?/, '').replace(/\/$/, '')

export const skillId = (skill: string) => `skill:${skill.toLowerCase()}`
export const languageId = (name: string) => `language:${name.toLowerCase()}`

/** Everything the CV can say: what ClubHub knows, and what the student wrote. */
export function buildCvData({ identity, achievements }: StudentCvSources, content: StudentCvContent): CvData {
  const { personalDetails: details, education } = content
  const groups = Object.fromEntries(cvGroupOrder.map(name => [name, [] as CvItem[]])) as CvData['groups']
  for (const achievement of achievements) groups[groupNames[achievement.category]].push(toItem(achievement))

  const { graduationDate: date, graduationStatus: status, gpa, gpaScale } = education
  const graduationDate = date ? format(date, { month: 'long', year: 'numeric' }) : ''
  return {
    name: identity.fullName,
    major: identity.majorName,
    faculty: identity.facultyName,
    email: details.contactEmail ?? '',
    phone: details.phone ?? '',
    links: [details.linkedInUrl, details.githubUrl, details.portfolioUrl].flatMap(link => link ? shortLink(link) : []),
    summary: details.summary ?? '',
    education: {
      id: 'education',
      gpa: gpa !== undefined && gpaScale !== undefined ? `GPA ${gpa} out of ${gpaScale}` : '',
      graduation: graduationDate
        ? `${status === 'GRADUATED' ? 'Graduated' : 'Expected'} ${graduationDate}`
        : status === 'GRADUATED' ? 'Graduated' : '',
      graduationDate,
      year: date?.slice(0, 4) ?? '',
    },
    groups,
    projects: content.projects.map(project => ({
      id: project.id,
      title: project.title,
      place: project.description ?? '',
      ...span(project.startDate, project.endDate, project.ongoing),
      extra: project.projectUrl ?? '',
    })),
    skills: content.skills,
    languages: content.languages.map(({ name, proficiency }) => ({ name, level: proficiency ?? '' })),
  }
}

/** The names of every line that can be taken out, by id. */
export function cvLineNames(data: CvData): Map<string, string> {
  return new Map([
    ...(data.education ? [[data.education.id, data.major] as const] : []),
    ...cvGroupOrder.flatMap(name => data.groups[name]).concat(data.projects).map(item => [item.id, item.title] as const),
    ...data.skills.map(skill => [skillId(skill), skill] as const),
    ...data.languages.map(({ name }) => [languageId(name), name] as const),
  ])
}

export function withoutLines(data: CvData, removed: ReadonlySet<string>): CvData {
  const kept = (items: CvItem[]) => items.filter(item => !removed.has(item.id))
  return {
    ...data,
    education: data.education && removed.has(data.education.id) ? null : data.education,
    groups: Object.fromEntries(cvGroupOrder.map(name => [name, kept(data.groups[name])])) as CvData['groups'],
    projects: kept(data.projects),
    skills: data.skills.filter(skill => !removed.has(skillId(skill))),
    languages: data.languages.filter(({ name }) => !removed.has(languageId(name))),
  }
}
