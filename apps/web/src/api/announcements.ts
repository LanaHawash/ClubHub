import { eventRequest } from './events'

import type {
  AnnouncementDraftInput,
  AnnouncementDraftUpdate,
  AnnouncementManagementQuery,
  AnnouncementPage,
  AnnouncementPagination,
  ManagedAnnouncement,
  PublicAnnouncement,
} from './announcements.types'

const PUBLIC_PATH = '/announcements'

const MANAGEMENT_PATH =
  '/announcements/manage'

function announcementQuery(
  query: AnnouncementManagementQuery,
): string {
  const params = new URLSearchParams()

  if (query.page !== undefined) {
    params.set('page', String(query.page))
  }

  if (query.limit !== undefined) {
    params.set('limit', String(query.limit))
  }

  if (query.status !== undefined) {
    params.set('status', query.status)
  }

  if (query.category !== undefined) {
    params.set('category', query.category)
  }

  const value = params.toString()

  return value ? `?${value}` : ''
}

function managementPath(id: string): string {
  return `${MANAGEMENT_PATH}/${encodeURIComponent(id)}`
}

// Public and personalized homepage announcements.

export function listPublicAnnouncements(
  accessToken: string | null,
  query: AnnouncementPagination = {},
  signal?: AbortSignal,
) {
  return eventRequest<
    AnnouncementPage<PublicAnnouncement>
  >(
    `${PUBLIC_PATH}${announcementQuery(query)}`,
    {
      accessToken: accessToken ?? undefined,
      signal,
    },
  )
}

// Deanship management history.

export function listManagedAnnouncements(
  accessToken: string,
  query: AnnouncementManagementQuery = {},
  signal?: AbortSignal,
) {
  return eventRequest<
    AnnouncementPage<ManagedAnnouncement>
  >(
    `${MANAGEMENT_PATH}${announcementQuery(query)}`,
    {
      accessToken,
      signal,
    },
  )
}

// Retrieve one announcement.

export function getManagedAnnouncement(
  accessToken: string,
  id: string,
  signal?: AbortSignal,
) {
  return eventRequest<ManagedAnnouncement>(
    managementPath(id),
    {
      accessToken,
      signal,
    },
  )
}

// Create a draft.

export function createAnnouncementDraft(
  accessToken: string,
  input: AnnouncementDraftInput,
  signal?: AbortSignal,
) {
  return eventRequest<ManagedAnnouncement>(
    MANAGEMENT_PATH,
    {
      method: 'POST',
      accessToken,
      body: input,
      signal,
    },
  )
}

// Edit an existing draft.

export function updateAnnouncementDraft(
  accessToken: string,
  id: string,
  input: AnnouncementDraftUpdate,
  signal?: AbortSignal,
) {
  return eventRequest<ManagedAnnouncement>(
    managementPath(id),
    {
      method: 'PATCH',
      accessToken,
      body: input,
      signal,
    },
  )
}

// Delete an unpublished draft.

export function deleteAnnouncementDraft(
  accessToken: string,
  id: string,
  signal?: AbortSignal,
) {
  return eventRequest<void>(
    managementPath(id),
    {
      method: 'DELETE',
      accessToken,
      signal,
    },
  )
}

// Publish a draft.

export function publishAnnouncement(
  accessToken: string,
  id: string,
  signal?: AbortSignal,
) {
  return eventRequest<ManagedAnnouncement>(
    `${managementPath(id)}/publish`,
    {
      method: 'POST',
      accessToken,
      signal,
    },
  )
}

// Withdraw a published announcement.

export function withdrawAnnouncement(
  accessToken: string,
  id: string,
  signal?: AbortSignal,
) {
  return eventRequest<ManagedAnnouncement>(
    `${managementPath(id)}/withdraw`,
    {
      method: 'POST',
      accessToken,
      signal,
    },
  )
}

// Create a replacement draft from withdrawn history.

export function createAnnouncementRepublication(
  accessToken: string,
  id: string,
  signal?: AbortSignal,
) {
  return eventRequest<ManagedAnnouncement>(
    `${managementPath(id)}/republication`,
    {
      method: 'POST',
      accessToken,
      signal,
    },
  )
}

// Defensive validation before rendering external links.

export function safeAnnouncementLink(
  value: string | null | undefined,
): string | null {
  if (!value) return null

  if (/[\u0000-\u001F\u007F-\u009F]/u.test(value)) {
    return null
  }

  try {
    const url = new URL(value.trim())

    if (
      !['http:', 'https:'].includes(url.protocol) ||
      url.username ||
      url.password ||
      url.href.length > 2048
    ) {
      return null
    }

    return url.href
  } catch {
    return null
  }
}