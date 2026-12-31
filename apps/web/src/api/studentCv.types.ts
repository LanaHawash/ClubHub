import type { EventParticipationType } from './eventRegistrations.types.ts'

export type StudentCvProject = {
  id: string
  title: string
  startDate?: string
  endDate?: string
  ongoing: boolean
  description?: string
  projectUrl?: string
}

export type StudentCvLanguage = { name: string; proficiency?: string }

export type StudentCvContent = {
  schemaVersion: 2
  personalDetails: {
    contactEmail?: string
    phone?: string
    linkedInUrl?: string
    portfolioUrl?: string
    githubUrl?: string
    summary?: string
  }
  education: {
    gpa?: number
    gpaScale?: number
    graduationDate?: string
    graduationStatus?: 'EXPECTED' | 'GRADUATED'
  }
  projects: StudentCvProject[]
  skills: string[]
  languages: StudentCvLanguage[]
}

export type StudentCvDraft = {
  exists: boolean
  version: number
  content: StudentCvContent
  createdAt: string | null
  updatedAt: string | null
}

export type StudentCvCategory =
  | 'LEADERSHIP'
  | 'ORGANIZATIONAL_EXPERIENCE'
  | 'PROFESSIONAL_DEVELOPMENT'
  | 'COMPETITIONS'
  | 'VOLUNTEER_EXPERIENCE'
  | 'COMMUNITY_ENGAGEMENT'
  | 'EXTRACURRICULAR_ACTIVITIES'

export type StudentCvAchievement =
  | {
    kind: 'BOARD_APPOINTMENT'
    category: StudentCvCategory
    evidence: {
      sourceId: string
      clubName: string
      position: string
      startDate: string
      endDate: string | null
      ongoing: boolean
    }
  }
  | {
    kind: 'MEMBERSHIP'
    category: StudentCvCategory
    evidence: {
      sourceId: string
      clubName: string
      activatedAt: string
      expiresAt: string
      status: 'ACTIVE' | 'EXPIRED'
    }
  }
  | {
    kind: 'EVENT_ACHIEVEMENT'
    category: StudentCvCategory
    evidence: {
      registrationId: string
      eventTitle: string
      eventCategory: string
      clubName: string
      participationType: EventParticipationType
      startDate: string
      endDate: string | null
      certificate: { issuedAt: string } | null
    }
  }

export type StudentCvSources = {
  identity: {
    fullName: string
    universityEmail: string
    majorName: string
    facultyName: string
  }
  achievements: StudentCvAchievement[]
  warnings: { message: string }[]
}
