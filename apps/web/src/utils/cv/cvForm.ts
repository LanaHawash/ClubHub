import type { StudentCvContent, StudentCvLanguage, StudentCvProject } from '../../api/studentCv.types.ts'

/** What the student types. Everything is text until it is saved. */
export type CvForm = {
  contactEmail: string
  phone: string
  linkedInUrl: string
  githubUrl: string
  portfolioUrl: string
  summary: string
  gpa: string
  gpaScale: string
  graduationDate: string
  graduationStatus: 'EXPECTED' | 'GRADUATED' | ''
  projects: StudentCvProject[]
  skills: string[]
  languages: StudentCvLanguage[]
  /** Typed, but not added to the lists yet. */
  newSkill: string
  newLanguage: string
  newLevel: string
}

export type CvProjectForm = Record<'title' | 'projectUrl' | 'startDate' | 'endDate' | 'description', string> & {
  ongoing: boolean
}

export type CvField = Exclude<keyof CvForm, 'projects' | 'skills' | 'languages'>
export type CvErrors = Partial<Record<CvField, string>>
export type CvProjectErrors = Partial<Record<keyof CvProjectForm, string>>

export const cvLimits = {
  contactEmail: 255,
  phone: 40,
  url: 2048,
  summary: 2000,
  title: 150,
  description: 2000,
  skill: 100,
  language: 100,
  projects: 50,
  skills: 50,
  languages: 20,
} as const

// Characters a document cannot hold, such as the invisible ones that come with pasted text.
// eslint-disable-next-line no-control-regex
const unprintable = /[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f\ufdd0-\ufdef\ufffe\uffff]|\p{Surrogate}/gu

const lines = (value: string) => value.replace(/\r\n?/g, '\n').replace(unprintable, '').trim()
const oneLine = (value: string) => lines(value).replace(/\s+/g, ' ')
const optional = (value: string) => value || undefined

export function toCvForm({ personalDetails, education, projects, skills, languages }: StudentCvContent): CvForm {
  return {
    contactEmail: personalDetails.contactEmail ?? '',
    phone: personalDetails.phone ?? '',
    linkedInUrl: personalDetails.linkedInUrl ?? '',
    githubUrl: personalDetails.githubUrl ?? '',
    portfolioUrl: personalDetails.portfolioUrl ?? '',
    summary: personalDetails.summary ?? '',
    gpa: education.gpa?.toString() ?? '',
    gpaScale: education.gpaScale?.toString() ?? '',
    graduationDate: education.graduationDate ?? '',
    graduationStatus: education.graduationStatus ?? '',
    projects,
    skills,
    languages,
    newSkill: '',
    newLanguage: '',
    newLevel: '',
  }
}

const toNumber = (value: string) =>
  /^\d+([.,]\d+)?$/.test(value.trim()) ? Number(value.trim().replace(',', '.')) : undefined

export function toCvContent(form: CvForm): StudentCvContent {
  return {
    schemaVersion: 2,
    personalDetails: {
      contactEmail: optional(oneLine(form.contactEmail)),
      phone: optional(oneLine(form.phone)),
      linkedInUrl: optional(oneLine(form.linkedInUrl)),
      githubUrl: optional(oneLine(form.githubUrl)),
      portfolioUrl: optional(oneLine(form.portfolioUrl)),
      summary: optional(lines(form.summary)),
    },
    education: {
      gpa: toNumber(form.gpa),
      gpaScale: toNumber(form.gpaScale),
      graduationDate: optional(form.graduationDate),
      graduationStatus: form.graduationStatus || undefined,
    },
    projects: form.projects,
    // What is still in the boxes counts too, so nothing typed is lost.
    skills: addSkill(form.skills, form.newSkill),
    languages: addLanguage(form.languages, form.newLanguage, form.newLevel),
  }
}

function webAddress(value: string): URL | null {
  if (value.length > cvLimits.url || /[\s\\]/.test(value) || !/^https?:\/\/[^/]/i.test(value) || /%(?![0-9a-f]{2})/i.test(value)) {
    return null
  }
  try {
    const url = new URL(value)
    return url.hostname && !url.username && !url.password ? url : null
  } catch {
    return null
  }
}

function isLinkedInProfile(value: string): boolean {
  const url = webAddress(value)
  if (url?.protocol !== 'https:' || url.port || !/(^|\.)linkedin\.com$/.test(url.hostname)) return false
  const name = /^\/in\/([^/]+)\/?$/.exec(url.pathname)?.[1]
  try {
    return !!name && /^(?!\.{1,2}$)[\p{L}\p{M}\p{N}_.-]+$/u.test(decodeURIComponent(name))
  } catch {
    return false
  }
}

function isGithubProfile(value: string): boolean {
  const url = webAddress(value)
  if (url?.protocol !== 'https:' || url.port || !/^(www\.)?github\.com$/.test(url.hostname)) return false
  const name = /^\/([a-z0-9-]+)\/?$/i.exec(url.pathname)?.[1]
  return !!name && name.length <= 39 && !/^-|-$|--/.test(name)
}

const emailPattern = /^[^\s@"(),:;<>[\]\\]+@[a-z0-9]([a-z0-9-]*[a-z0-9])?(\.[a-z0-9]([a-z0-9-]*[a-z0-9])?)*\.[a-z]{2,}$/i
const urlHelp = 'Start it with https:// and check the address.'

export function cvErrors(form: CvForm): CvErrors {
  const { personalDetails: details, education } = toCvContent(form)
  const errors: CvErrors = {}

  if (details.contactEmail && !emailPattern.test(details.contactEmail)) {
    errors.contactEmail = 'This is not an email address.'
  }
  if (details.linkedInUrl && !isLinkedInProfile(details.linkedInUrl)) {
    errors.linkedInUrl = 'Use your own profile link, like https://www.linkedin.com/in/your-name'
  }
  if (details.githubUrl && !isGithubProfile(details.githubUrl)) {
    errors.githubUrl = 'Use your own profile link, like https://github.com/your-name'
  }
  if (details.portfolioUrl && !webAddress(details.portfolioUrl)) errors.portfolioUrl = urlHelp
  if (form.gpa.trim() || form.gpaScale.trim()) {
    const { gpa, gpaScale } = education
    if (gpa === undefined || gpaScale === undefined || gpaScale <= 0 || gpa > gpaScale) {
      errors.gpa = 'Fill in both, and keep the GPA below the scale.'
    }
  }
  return errors
}

export const emptyProject: CvProjectForm = {
  title: '', projectUrl: '', startDate: '', endDate: '', description: '', ongoing: false,
}

export const toProjectForm = (project: StudentCvProject): CvProjectForm => ({
  title: project.title,
  projectUrl: project.projectUrl ?? '',
  startDate: project.startDate ?? '',
  endDate: project.endDate ?? '',
  description: project.description ?? '',
  ongoing: project.ongoing,
})

export const toProject = (id: string, form: CvProjectForm): StudentCvProject => ({
  id,
  title: oneLine(form.title),
  projectUrl: optional(oneLine(form.projectUrl)),
  startDate: optional(form.startDate),
  endDate: form.ongoing ? undefined : optional(form.endDate),
  description: optional(lines(form.description)),
  ongoing: form.ongoing,
})

export function projectErrors(form: CvProjectForm): CvProjectErrors {
  const project = toProject('', form)
  return {
    ...(!project.title && { title: 'Give the project a name.' }),
    ...(project.projectUrl && !webAddress(project.projectUrl) && { projectUrl: urlHelp }),
    ...(project.startDate && project.endDate && project.endDate < project.startDate && {
      endDate: 'The end is before the start.',
    }),
  }
}

const sameText = (a: string, b: string) => a.toLowerCase() === b.toLowerCase()

export function addSkill(skills: string[], value: string): string[] {
  const skill = oneLine(value).slice(0, cvLimits.skill)
  return !skill || skills.length >= cvLimits.skills || skills.some(other => sameText(other, skill))
    ? skills : [...skills, skill]
}

export function addLanguage(languages: StudentCvLanguage[], name: string, proficiency: string): StudentCvLanguage[] {
  const language = oneLine(name).slice(0, cvLimits.language)
  return !language || languages.length >= cvLimits.languages || languages.some(other => sameText(other.name, language))
    ? languages
    : [...languages, { name: language, proficiency: optional(oneLine(proficiency).slice(0, cvLimits.language)) }]
}
