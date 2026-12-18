import { useCallback } from 'react'
import { getStudentCertificates } from '../api/eventCertificates'
import { useEventAdminResource } from './useEventAdminResource'

export function useStudentCertificates(
  accessToken: string,
  page = 1,
  limit = 20,
  enabled = true,
) {
  const load = useCallback(
    (signal: AbortSignal) => getStudentCertificates(accessToken, page, limit, signal),
    [accessToken, page, limit],
  )
  return useEventAdminResource(
    JSON.stringify(['student-certificates', accessToken, page, limit]),
    load,
    { enabled: enabled && Boolean(accessToken), pollIntervalMs: false },
  )
}
