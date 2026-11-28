import type {
  PendingCashPaymentsResponse,
} from './adminPayments.types'
import type {
  PendingBoardCashPaymentsResponse,
} from './adminPayments.types'
export class AdminPaymentApiError extends Error {
  readonly status: number

  constructor(
    message: string,
    status: number,
  ) {
    super(message)

    this.name = 'AdminPaymentApiError'

    this.status = status
  }
}

async function adminPaymentRequest<T>(
  path: string,

  accessToken: string,

  options: RequestInit = {},
): Promise<T> {
  const headers = new Headers(options.headers)

  headers.set(
    'Authorization',
    `Bearer ${accessToken}`,
  )

  const response = await fetch(path, {
    ...options,

    headers,

    cache: 'no-store',
  })

  if (!response.ok) {
    let message =
      'Unable to complete the payment request.'

    try {
      const body = await response.json()

      if (typeof body.message === 'string') {
        message = body.message
      } else if (Array.isArray(body.message)) {
        message = body.message.join('. ')
      }
    } catch {
      // Preserve the default message.
    }

    throw new AdminPaymentApiError(
      message,
      response.status,
    )
  }

  return response.json() as Promise<T>
}

export function getPendingCashPayments(
  accessToken: string,

  clubId: string,

  signal?: AbortSignal,
) {
  return adminPaymentRequest<PendingCashPaymentsResponse>(
    `/api/clubs/${encodeURIComponent(clubId)}/admin/payments/cash`,

    accessToken,

    {
      method: 'GET',

      signal,
    },
  )
}

export function confirmCashPayment(
  accessToken: string,

  clubId: string,

  paymentId: string,
) {
  return adminPaymentRequest<unknown>(
    `/api/clubs/${encodeURIComponent(clubId)}/admin/payments/${encodeURIComponent(paymentId)}/confirm-cash`,

    accessToken,

    {
      method: 'POST',
    },
  )
}
export function getPendingBoardCashPayments(
  accessToken: string,

  clubId: string,

  signal?: AbortSignal,
) {
  return adminPaymentRequest<PendingBoardCashPaymentsResponse>(
    `/api/clubs/${encodeURIComponent(clubId)}/board-nominations/payments/cash`,

    accessToken,

    {
      method: 'GET',

      signal,
    },
  )
}

export function confirmBoardCashPayment(
  accessToken: string,

  clubId: string,

  paymentId: string,
) {
  return adminPaymentRequest<unknown>(
    `/api/clubs/${encodeURIComponent(clubId)}/board-nominations/payments/${encodeURIComponent(paymentId)}/confirm-cash`,

    accessToken,

    {
      method: 'POST',
    },
  )
}