// Shared folder helpers for the Deanship and Supervisor club pages.
import type { ReactNode } from 'react'

export type ClubFolderKind = 'general' | 'faculty' | 'archived' | 'other'

export type ClubFolder = {
  id: string
  name: string
  kind: ClubFolderKind
}

export type ClubFolderTile = {
  id: string
  name: string
  logoUrl: string | null
  /** Folder ids this club is filed in. A club may sit in several folders. */
  folderIds: string[]
  /** Short line under the name, e.g. who can join. */
  subtitle: string
  /** Bottom row of the tile, e.g. supervisor or member count. */
  footer?: ReactNode
}

type FacultyRef = { id: string; name: string }
type MajorRef = { id: string; facultyId: string }

export const GENERAL_FOLDER_ID = 'general'
export const OTHER_FOLDER_ID = 'other'
export const ARCHIVED_FOLDER_ID = 'archived'

/**
 * Works out which folders a club belongs in, from data the API already returns:
 * general clubs go to "General interest", faculty clubs to their faculty, and
 * major clubs to every faculty that owns one of their eligible majors.
 */
export function folderIdsForClub(
  club: {
    classification: string
    faculty?: { id: string } | null
    eligibleMajors?: { major: { id: string } }[]
  },
  majors: MajorRef[],
): string[] {
  if (club.classification === 'GENERAL') return [GENERAL_FOLDER_ID]

  if (club.classification === 'FACULTY_BASED') {
    return club.faculty?.id ? [club.faculty.id] : [OTHER_FOLDER_ID]
  }

  const facultyByMajor = new Map(majors.map((major) => [major.id, major.facultyId]))
  const ids = new Set<string>()
  for (const item of club.eligibleMajors ?? []) {
    const facultyId = facultyByMajor.get(item.major.id)
    if (facultyId) ids.add(facultyId)
  }
  if (!ids.size && club.faculty?.id) ids.add(club.faculty.id)
  return ids.size ? [...ids] : [OTHER_FOLDER_ID]
}

/** General interest first, then faculties in the university's order, then the rest. */
export function buildFolders(
  faculties: FacultyRef[],
  extra: ClubFolder[] = [],
): ClubFolder[] {
  return [
    { id: GENERAL_FOLDER_ID, name: 'General interest', kind: 'general' },
    ...faculties.map((faculty) => ({ id: faculty.id, name: faculty.name, kind: 'faculty' as const })),
    { id: OTHER_FOLDER_ID, name: 'Not yet filed', kind: 'other' },
    ...extra,
  ]
}
