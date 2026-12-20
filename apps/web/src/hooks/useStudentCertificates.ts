import { createContext, useCallback, useContext, useMemo, useSyncExternalStore } from 'react'
import { createCertificateDetails } from '../utils/certificateDetails'
import { getStudentCertificate, getStudentCertificates } from '../api/eventCertificates'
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

export function useCertificateSession(accessToken: string, accountId: string) {
  return useMemo(() => ({
    accountId,
    details: createCertificateDetails((id, signal) => getStudentCertificate(accessToken, id, signal)),
  }), [accountId, accessToken])
}

export const CertificateSession = createContext<ReturnType<typeof useCertificateSession> | null>(null)

export function useCertificateDetail(id: string) {
  const session = useContext(CertificateSession)
  if (!session) throw new Error('Missing certificate session')
  const { accountId, details } = session
  const subscribe = useCallback((notify: () => void) => details.subscribe(id, notify), [details, id])
  const result = useSyncExternalStore(subscribe, () => details.snapshot(id))
  return { ...result, accountId, retry: () => details.retry(id) }
}
