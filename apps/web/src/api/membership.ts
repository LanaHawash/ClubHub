import type {
  CreateMembershipApplicationResponse,
  CashPaymentResponse,
  OnlinePaymentResponse,
  ApplicationStatusResponse,
  StudentMembershipsResponse,
} from './membership.types'
import type {
  StudentBoardNominationsResponse,
} from './membership.types'

export class MembershipApiError extends Error {
  readonly status: number
  readonly code: string | null

  constructor(
    message: string,
    status: number,
    code: string | null = null,
  ) {
    super(message)

    this.name = 'MembershipApiError'
    this.status = status
    this.code = code
  }
}

async function membershipRequest<T>(
  path: string,
  accessToken: string,
  options: RequestInit = {},
): Promise<T> {
  const headers = new Headers(options.headers)

  headers.set(
    'Authorization',
    `Bearer ${accessToken}`,
  )

  if (options.body) {
    headers.set(
      'Content-Type',
      'application/json',
    )
  }

  const response = await fetch(path, {
    ...options,
    headers,
    cache: 'no-store',
  })

  if (!response.ok) {
    let message =
      'Unable to complete the membership request.'

    let code: string | null = null

    try {
      const body = await response.json()

      if (typeof body.message === 'string') {
        message = body.message
      } else if (Array.isArray(body.message)) {
        message = body.message.join(', ')
      }

      if (typeof body.code === 'string') {
        code = body.code
      }
    } catch {
      // Preserve the fallback error message.
    }

    throw new MembershipApiError(
      message,
      response.status,
      code,
    )
  }

  return response.json() as Promise<T>
}

export function createMembershipApplication(
  accessToken: string,
  clubId: string,
): Promise<CreateMembershipApplicationResponse> {
  return membershipRequest<CreateMembershipApplicationResponse>(
    `/api/clubs/${encodeURIComponent(clubId)}/applications`,
    accessToken,
    {
      method: 'POST',
    },
  )
}
export function selectCashPayment(
  accessToken: string,

  applicationId: string,
): Promise<CashPaymentResponse> {
  return membershipRequest<CashPaymentResponse>(
    `/api/membership-applications/${encodeURIComponent(applicationId)}/payments/cash`,

    accessToken,

    {
      method: 'POST',
    },
  )
}
export function initiateOnlinePayment(
  accessToken: string,
  applicationId: string,
): Promise<OnlinePaymentResponse> {
  return membershipRequest<OnlinePaymentResponse>(
    `/api/membership-applications/${encodeURIComponent(applicationId)}/payments/online`,
    accessToken,
    {
      method: 'POST',
    },
  )
}
export function getMembershipApplicationStatus(
  accessToken: string,

  applicationId: string,

  signal?: AbortSignal,
): Promise<ApplicationStatusResponse> {
  return membershipRequest<ApplicationStatusResponse>(
    `/api/membership-applications/${encodeURIComponent(applicationId)}/status`,

    accessToken,

    {
      method: 'GET',

      signal,
    },
  )
}
export function getStudentMemberships(
  accessToken: string,

  signal?: AbortSignal,
): Promise<StudentMembershipsResponse> {
  return membershipRequest<StudentMembershipsResponse>(
    '/api/students/me/memberships',

    accessToken,

    {
      method: 'GET',

      signal,
    },
  )
}
export function getStudentBoardNominations(
  accessToken: string,
  signal?: AbortSignal,
): Promise<StudentBoardNominationsResponse> {
  return membershipRequest<StudentBoardNominationsResponse>(
    '/api/students/me/board-nominations',
    accessToken,
    {
      method: 'GET',
      signal,
    },
  )
}
export function cancelCashApplication(
  accessToken: string,
  applicationId: string,
): Promise<{
  applicationId: string
  status: 'CANCELED'
  endReason: 'WITHDRAWN'
}> {
  return membershipRequest<{
    applicationId: string
    status: 'CANCELED'
    endReason: 'WITHDRAWN'
  }>(
    `/api/membership-applications/${encodeURIComponent(applicationId)}/cancel`,
    accessToken,
    {
      method: 'POST',
    },
  )
}