import { useCallback } from 'react'

import {
  getManagedAnnouncement,
  listManagedAnnouncements,
  listPublicAnnouncements,
} from '../api/announcements'

import {
  getEventAcademicOptions,
} from '../api/eventAcademics'

import type {
  AnnouncementCategory,
  AnnouncementStatusFilter,
} from '../api/announcements.types'

import {
  useEventAdminResource,
} from './useEventAdminResource'

export function useManagedAnnouncements(
  accessToken: string,
  page: number,
  status: AnnouncementStatusFilter,
  category: AnnouncementCategory | undefined,
  enabled = true,
) {
  const load = useCallback(
    (signal: AbortSignal) =>
      listManagedAnnouncements(
        accessToken,
        {
          page,
          limit: 20,
          status,
          category,
        },
        signal,
      ),
    [
      accessToken,
      page,
      status,
      category,
    ],
  )

  return useEventAdminResource(
    JSON.stringify([
      'managed-announcements',
      accessToken,
      page,
      status,
      category,
    ]),
    load,
    {
      enabled: enabled && Boolean(accessToken),
      pollIntervalMs: 15_000,
    },
  )
}

export function useManagedAnnouncement(
  accessToken: string,
  announcementId: string | null,
  enabled = true,
) {
  const load = useCallback(
    (signal: AbortSignal) => {
      if (!announcementId) {
        throw new Error(
          'No announcement selected.',
        )
      }

      return getManagedAnnouncement(
        accessToken,
        announcementId,
        signal,
      )
    },
    [accessToken, announcementId],
  )

  return useEventAdminResource(
    JSON.stringify([
      'managed-announcement',
      accessToken,
      announcementId,
    ]),
    load,
    {
      enabled:
        enabled &&
        Boolean(accessToken) &&
        Boolean(announcementId),

      pollIntervalMs: false,
    },
  )
}

export function useAnnouncementAcademicOptions(
  enabled = true,
) {
  const load = useCallback(
    (signal: AbortSignal) =>
      getEventAcademicOptions(signal),
    [],
  )

  return useEventAdminResource(
    'announcement-academic-options',
    load,
    {
      enabled,
      pollIntervalMs: false,
    },
  )
}

export function usePublicAnnouncements(
  accessToken: string | null,
  page = 1,
  enabled = true,
) {
  const load = useCallback(
    (signal: AbortSignal) =>
      listPublicAnnouncements(
        accessToken,
        {
          page,
          limit: 20,
        },
        signal,
      ),
    [accessToken, page],
  )

  return useEventAdminResource(
    JSON.stringify([
      'public-announcements',
      accessToken,
      page,
    ]),
    load,
    {
      enabled,
      pollIntervalMs: 15_000,
    },
  )
}