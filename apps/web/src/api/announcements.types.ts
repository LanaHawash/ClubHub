export const ANNOUNCEMENT_CATEGORIES = [
  'ACADEMIC_CALENDAR',
  'POLICY',
  'REGISTRATION',
  'OPPORTUNITIES',
  'OPERATIONS',
  'STAFF_INSTRUCTIONS',
  'GENERAL',
] as const

export type AnnouncementCategory =
  (typeof ANNOUNCEMENT_CATEGORIES)[number]

export const ANNOUNCEMENT_CATEGORY_LABELS:
  Record<AnnouncementCategory, string> = {
    ACADEMIC_CALENDAR: 'Academic calendar',
    POLICY: 'Policy',
    REGISTRATION: 'Registration',
    OPPORTUNITIES: 'Opportunities',
    OPERATIONS: 'Operations',
    STAFF_INSTRUCTIONS: 'Staff instructions',
    GENERAL: 'General',
  }

export type AnnouncementPriority =
  | 'NORMAL'
  | 'IMPORTANT'

export type AnnouncementStatus =
  | 'DRAFT'
  | 'PUBLISHED'
  | 'WITHDRAWN'

export type AnnouncementEffectiveStatus =
  | AnnouncementStatus
  | 'EXPIRED'

export type AnnouncementStatusFilter =
  | 'ALL'
  | AnnouncementEffectiveStatus

export type AnnouncementFaculty = {
  id: string
  name: string
}

export type AnnouncementMajor = {
  id: string
  name: string
  facultyId: string
}

export type PublicAnnouncement = {
  id: string
  title: string
  content: string
  category: AnnouncementCategory
  priority: AnnouncementPriority
  linkUrl: string | null
  publishedAt: string
  displayUntil: string | null
}

export type ManagedAnnouncement =
  Omit<PublicAnnouncement, 'publishedAt'> & {
    status: AnnouncementStatus
    effectiveStatus: AnnouncementEffectiveStatus

    targetAll: boolean
    faculties: AnnouncementFaculty[]
    majors: AnnouncementMajor[]

    createdByAccountId: string
    publishedByAccountId: string | null
    withdrawnByAccountId: string | null

    publishedAt: string | null
    withdrawnAt: string | null

    previousAnnouncementId: string | null

    nextAnnouncement: {
      id: string
      status: AnnouncementStatus
    } | null

    createdAt: string
    updatedAt: string
  }

export type AnnouncementDraftInput = {
  title: string
  content: string
  category: AnnouncementCategory
  priority?: AnnouncementPriority
  linkUrl?: string | null
  displayUntil?: string | null

  targetAll: boolean
  facultyIds?: string[]
  majorIds?: string[]
}

export type AnnouncementDraftUpdate =
  Partial<AnnouncementDraftInput>

export type AnnouncementPagination = {
  page?: number
  limit?: number
}

export type AnnouncementManagementQuery =
  AnnouncementPagination & {
    status?: AnnouncementStatusFilter
    category?: AnnouncementCategory
  }

export type AnnouncementPage<T> = {
  items: T[]
  total: number
  page: number
  limit: number
  hasMore: boolean
}