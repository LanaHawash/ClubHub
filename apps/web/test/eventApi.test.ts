import assert from 'node:assert/strict'
import { describe, it } from 'node:test'

import * as api from '../src/api/events.js'

const TOKEN = 'test-access-token'
const EVENT = 'event-123'
const REGISTRATION = 'registration-123'
const PAYMENT = 'payment-123'
const REFUND = 'refund-123'
const REQUEST = 'request-123'
const REVISION = 'revision-123'
const CLUB = 'club-123'
const EXPENSE = 'expense-123'
const NOTIFICATION = 'notification-123'
const EXPENSE_SNAPSHOT = 'a'.repeat(64)

type ExpectedRequest = {
  path: string
  method?: string
  authenticated?: boolean
  body?: unknown
  signal?: AbortSignal
  csv?: boolean
  expenseSnapshot?: string
}

async function verifyRequest(
  execute: () => Promise<unknown>,
  expected: ExpectedRequest,
) {
  const originalFetch = globalThis.fetch

  let calls = 0

  const responseBody = { success: true }

  try {
    globalThis.fetch = async (input, init) => {
      calls += 1

      assert.equal(
        String(input),
        `/api${expected.path}`,
      )

      assert.equal(
        init?.method ?? 'GET',
        expected.method ?? 'GET',
      )

      const headers = new Headers(init?.headers)

      assert.equal(
        headers.get('Authorization'),
        expected.authenticated === false
          ? null
          : `Bearer ${TOKEN}`,
      )

      assert.equal(init?.cache, 'no-store')

      assert.equal(
  headers.get('x-expense-snapshot'),
  expected.expenseSnapshot ?? null,
)

      if (expected.body !== undefined) {
        assert.equal(
          headers.get('Content-Type'),
          'application/json',
        )

        assert.equal(typeof init?.body, 'string')

        assert.deepEqual(
          JSON.parse(init?.body as string),
          expected.body,
        )
      } else {
        assert.equal(init?.body, undefined)
      }

      if (expected.signal) {
        assert.equal(
          init?.signal,
          expected.signal,
        )
      }

      if (expected.csv) {
        assert.equal(
          headers.get('Accept'),
          'text/csv',
        )

        return new Response(
          'Name,Status\nTest Student,CONFIRMED',
          {
            status: 200,
            headers: {
              'Content-Type':
                'text/csv; charset=utf-8',
            },
          },
        )
      }

      return Response.json(responseBody)
    }

    const result = await execute()

    assert.equal(calls, 1)

    if (expected.csv) {
      assert.ok(result instanceof Blob)

      assert.equal(
        await result.text(),
        'Name,Status\nTest Student,CONFIRMED',
      )
    } else {
      assert.deepEqual(result, responseBody)
    }
  } finally {
    globalThis.fetch = originalFetch
  }
}

describe('Sprint 9 event API transport', () => {
  // PUBLIC AVAILABILITY AND ELIGIBILITY

  it('loads public event availability without authentication', async () => {
    await verifyRequest(
      () => api.getPublicEventAvailability(EVENT),
      {
        path: `/events/${EVENT}/availability`,
        authenticated: false,
      },
    )
  })

  it('loads authenticated eligibility and forwards the abort signal', async () => {
    const controller = new AbortController()

    await verifyRequest(
      () => api.getStudentEventQuote(
        TOKEN,
        EVENT,
        controller.signal,
      ),
      {
        path: `/events/${EVENT}/eligibility/me`,
        signal: controller.signal,
      },
    )
  })

  it('encodes event identifiers safely', async () => {
    await verifyRequest(
      () => api.getPublicEventAvailability('event/a?b'),
      {
        path: '/events/event%2Fa%3Fb/availability',
        authenticated: false,
      },
    )
  })

  // REGISTRATIONS

  it('registers using an empty request body', async () => {
    await verifyRequest(
      () => api.registerForEvent(TOKEN, EVENT),
      {
        path: `/events/${EVENT}/registrations`,
        method: 'POST',
        body: {},
      },
    )
  })

  it('loads student registrations without filters', async () => {
    await verifyRequest(
      () => api.getMyEventRegistrations(TOKEN),
      {
        path: '/students/me/registrations',
      },
    )
  })

  it('supports registration filtering and pagination', async () => {
    await verifyRequest(
      () => api.getMyEventRegistrations(TOKEN, {
        status: 'CONFIRMED',
        participationType: 'ORGANIZER',
        period: 'upcoming',
        page: 1,
        limit: 20,
      }),
      {
        path:
          '/students/me/registrations' +
          '?status=CONFIRMED' +
          '&participationType=ORGANIZER' +
          '&period=upcoming&page=1&limit=20',
      },
    )
  })

  it('loads an individual registration', async () => {
    await verifyRequest(
      () => api.getOwnEventRegistration(
        TOKEN,
        REGISTRATION,
      ),
      {
        path: `/event-registrations/${REGISTRATION}`,
      },
    )
  })

  // PAYMENTS

  it('selects cash payment without sending a price', async () => {
    await verifyRequest(
      () => api.selectEventCashPayment(
        TOKEN,
        REGISTRATION,
      ),
      {
        path:
          `/event-registrations/${REGISTRATION}/payments/cash`,
        method: 'POST',
        body: {},
      },
    )
  })

  it('initiates online payment without sending a price', async () => {
    await verifyRequest(
      () => api.initiateEventOnlinePayment(
        TOKEN,
        REGISTRATION,
      ),
      {
        path:
          `/event-registrations/${REGISTRATION}/payments/online`,
        method: 'POST',
        body: {},
      },
    )
  })

  it('loads event payment history', async () => {
    await verifyRequest(
      () => api.getEventPaymentHistory(
        TOKEN,
        REGISTRATION,
      ),
      {
        path:
          `/event-registrations/${REGISTRATION}/payments`,
      },
    )
  })

  it('loads pending cash payments', async () => {
    await verifyRequest(
      () => api.getPendingEventCashPayments(
        TOKEN,
        EVENT,
      ),
      {
        path: `/events/${EVENT}/payments/cash`,
      },
    )
  })

  it('requires cash receipt acknowledgement', async () => {
    await verifyRequest(
      () => api.confirmEventCashPayment(
        TOKEN,
        EVENT,
        PAYMENT,
        true,
      ),
      {
        path:
          `/events/${EVENT}/payments/${PAYMENT}/confirm-cash`,
        method: 'POST',
        body: {
          cashReceived: true,
        },
      },
    )
  })

  // REFUNDS

  it('loads filtered refunds', async () => {
    await verifyRequest(
      () => api.getEventRefunds(TOKEN, EVENT, {
        status: 'REQUIRED',
        method: 'IN_PERSON',
        page: 1,
        limit: 25,
      }),
      {
        path:
          `/events/${EVENT}/refunds` +
          '?status=REQUIRED&method=IN_PERSON&page=1&limit=25',
      },
    )
  })

  it('confirms cash repayment explicitly', async () => {
    await verifyRequest(
      () => api.confirmEventCashRefund(
        TOKEN,
        EVENT,
        REFUND,
        true,
      ),
      {
        path:
          `/events/${EVENT}/refunds/${REFUND}/confirm-cash`,
        method: 'POST',
        body: {
          confirmed: true,
        },
      },
    )
  })

  it('retries an online refund using an empty body', async () => {
    await verifyRequest(
      () => api.retryEventOnlineRefund(
        TOKEN,
        EVENT,
        REFUND,
      ),
      {
        path:
          `/events/${EVENT}/refunds/${REFUND}/retry-online`,
        method: 'POST',
        body: {},
      },
    )
  })

  // WITHDRAWALS

  it('cancels a registration', async () => {
    await verifyRequest(
      () => api.cancelEventRegistration(
        TOKEN,
        REGISTRATION,
      ),
      {
        path:
          `/event-registrations/${REGISTRATION}/cancel`,
        method: 'POST',
        body: {},
      },
    )
  })

  it('requests ordinary withdrawal with a reason', async () => {
    await verifyRequest(
      () => api.requestEventWithdrawal(
        TOKEN,
        REGISTRATION,
        'Schedule conflict',
      ),
      {
        path:
          `/event-registrations/${REGISTRATION}/withdrawals`,
        method: 'POST',
        body: {
          reason: 'Schedule conflict',
        },
      },
    )
  })

  it('omits an undefined withdrawal reason', async () => {
    await verifyRequest(
      () => api.requestEventWithdrawal(
        TOKEN,
        REGISTRATION,
      ),
      {
        path:
          `/event-registrations/${REGISTRATION}/withdrawals`,
        method: 'POST',
        body: {},
      },
    )
  })

  it('requests exceptional material-change withdrawal', async () => {
    await verifyRequest(
      () => api.requestMaterialChangeWithdrawal(
        TOKEN,
        REGISTRATION,
        'Updated event date',
      ),
      {
        path:
          `/event-registrations/${REGISTRATION}/material-change-withdrawal`,
        method: 'POST',
        body: {
          reason: 'Updated event date',
        },
      },
    )
  })

  it('loads withdrawal requests', async () => {
    await verifyRequest(
      () => api.getEventWithdrawals(TOKEN, EVENT, {
        status: 'REQUESTED',
        page: 1,
        limit: 25,
      }),
      {
        path:
          `/events/${EVENT}/withdrawals` +
          '?status=REQUESTED&page=1&limit=25',
      },
    )
  })

  it('approves withdrawal requests', async () => {
    await verifyRequest(
      () => api.decideEventWithdrawal(
        TOKEN,
        EVENT,
        REQUEST,
        'APPROVE',
        'Approved',
      ),
      {
        path:
          `/events/${EVENT}/withdrawals/${REQUEST}/decision`,
        method: 'PATCH',
        body: {
          decision: 'APPROVE',
          note: 'Approved',
        },
      },
    )
  })

  it('declines withdrawal requests', async () => {
    await verifyRequest(
      () => api.decideEventWithdrawal(
        TOKEN,
        EVENT,
        REQUEST,
        'DECLINE',
        'Not approved',
      ),
      {
        path:
          `/events/${EVENT}/withdrawals/${REQUEST}/decision`,
        method: 'PATCH',
        body: {
          decision: 'DECLINE',
          note: 'Not approved',
        },
      },
    )
  })

  // ROSTER

  it('loads the filtered registration roster', async () => {
    await verifyRequest(
      () => api.getEventRoster(TOKEN, EVENT, {
        status: 'CONFIRMED',
        participationType: 'ATTENDEE',
        search: 'Test Student',
        page: 2,
        limit: 20,
      }),
      {
        path:
          `/events/${EVENT}/registrations` +
          '?status=CONFIRMED' +
          '&participationType=ATTENDEE' +
          '&search=Test+Student&page=2&limit=20',
      },
    )
  })

  it('exports all matching roster rows without pagination', async () => {
    await verifyRequest(
      () => api.exportEventRoster(TOKEN, EVENT, {
        status: 'CONFIRMED',
        participationType: 'ATTENDEE',
        search: 'Test Student',
        page: 2,
        limit: 20,
      }),
      {
        path:
          `/events/${EVENT}/registrations/export` +
          '?status=CONFIRMED' +
          '&participationType=ATTENDEE' +
          '&search=Test+Student',
        csv: true,
      },
    )
  })

  // EVENT CANCELLATION

  it('loads cancellation requests', async () => {
    await verifyRequest(
      () => api.getEventCancellationRequests(
        TOKEN,
        EVENT,
        {
          page: 1,
          limit: 25,
        },
      ),
      {
        path:
          `/events/${EVENT}/cancellation-requests` +
          '?page=1&limit=25',
      },
    )
  })

  it('requests event cancellation without choosing the requester role', async () => {
    await verifyRequest(
      () => api.requestEventCancellation(
        TOKEN,
        EVENT,
        'Event unavailable',
      ),
      {
        path:
          `/events/${EVENT}/cancellation-requests`,
        method: 'POST',
        body: {
          reason: 'Event unavailable',
        },
      },
    )
  })

  it('forwards a cancellation recommendation', async () => {
    await verifyRequest(
      () => api.decideCancellationRecommendation(
        TOKEN,
        EVENT,
        REQUEST,
        'FORWARD',
        'Forwarded',
      ),
      {
        path:
          `/events/${EVENT}/cancellation-requests/${REQUEST}/organizer-decision`,
        method: 'PATCH',
        body: {
          decision: 'FORWARD',
          note: 'Forwarded',
        },
      },
    )
  })

  it('supports the Deanship cancellation decision', async () => {
    await verifyRequest(
      () => api.decideEventCancellation(
        TOKEN,
        EVENT,
        REQUEST,
        'APPROVE',
        'Approved',
      ),
      {
        path:
          `/events/${EVENT}/cancellation-requests/${REQUEST}/deanship-decision`,
        method: 'PATCH',
        body: {
          decision: 'APPROVE',
          note: 'Approved',
        },
      },
    )
  })

  it('supports direct Deanship cancellation', async () => {
    await verifyRequest(
      () => api.cancelEventDirectly(
        TOKEN,
        EVENT,
        'Event cancelled',
      ),
      {
        path: `/events/${EVENT}/cancel`,
        method: 'POST',
        body: {
          reason: 'Event cancelled',
        },
      },
    )
  })

  // MATERIAL REVISIONS

  const revisionInput = {
    baseRevision: 1,

    startsAt: '2030-01-10T10:00:00Z',
    endsAt: '2030-01-10T12:00:00Z',

    deliveryMode: 'IN_PERSON' as const,

    location: 'University Hall',

    registrationDeadlineAt:
      '2030-01-09T10:00:00Z',

    capacity: 50,

    issuesCertificate: true,

    collaboratingClubIds: [CLUB],
  }

  it('creates a material revision', async () => {
    await verifyRequest(
      () => api.createEventRevision(
        TOKEN,
        EVENT,
        revisionInput,
      ),
      {
        path: `/events/${EVENT}/revisions`,
        method: 'POST',
        body: revisionInput,
      },
    )
  })

  it('updates a draft material revision', async () => {
    await verifyRequest(
      () => api.updateEventRevision(
        TOKEN,
        EVENT,
        REVISION,
        revisionInput,
      ),
      {
        path:
          `/events/${EVENT}/revisions/${REVISION}`,
        method: 'PUT',
        body: revisionInput,
      },
    )
  })

  it('loads revision history', async () => {
    await verifyRequest(
      () => api.getEventRevisions(TOKEN, EVENT, {
        page: 1,
        limit: 20,
      }),
      {
        path:
          `/events/${EVENT}/revisions?page=1&limit=20`,
      },
    )
  })

  it('discovers the active revision', async () => {
    await verifyRequest(
      () => api.getActiveEventRevision(TOKEN, EVENT),
      {
        path:
          `/events/${EVENT}/revisions/active`,
      },
    )
  })

  it('loads revision details', async () => {
    await verifyRequest(
      () => api.getEventRevision(
        TOKEN,
        EVENT,
        REVISION,
      ),
      {
        path:
          `/events/${EVENT}/revisions/${REVISION}`,
      },
    )
  })

  it('submits a revision', async () => {
    await verifyRequest(
      () => api.submitEventRevision(
        TOKEN,
        EVENT,
        REVISION,
      ),
      {
        path:
          `/events/${EVENT}/revisions/${REVISION}/submit`,
        method: 'PATCH',
        body: {},
      },
    )
  })

  it('withdraws a revision', async () => {
    await verifyRequest(
      () => api.withdrawEventRevision(
        TOKEN,
        EVENT,
        REVISION,
      ),
      {
        path:
          `/events/${EVENT}/revisions/${REVISION}/withdraw`,
        method: 'PATCH',
        body: {},
      },
    )
  })

  it('accepts revision collaboration', async () => {
    await verifyRequest(
      () => api.decideEventRevisionCollaboration(
        TOKEN,
        EVENT,
        REVISION,
        CLUB,
        'ACCEPT',
      ),
      {
        path:
          `/events/${EVENT}/revisions/${REVISION}/clubs/${CLUB}/decision`,
        method: 'PATCH',
        body: {
          decision: 'ACCEPT',
        },
      },
    )
  })

  it('declines revision collaboration', async () => {
    await verifyRequest(
      () => api.decideEventRevisionCollaboration(
        TOKEN,
        EVENT,
        REVISION,
        CLUB,
        'DECLINE',
        'Unavailable',
      ),
      {
        path:
          `/events/${EVENT}/revisions/${REVISION}/clubs/${CLUB}/decision`,
        method: 'PATCH',
        body: {
          decision: 'DECLINE',
          note: 'Unavailable',
        },
      },
    )
  })

  it('approves a material revision', async () => {
    await verifyRequest(
      () => api.approveEventRevision(
        TOKEN,
        EVENT,
        REVISION,
      ),
      {
        path:
          `/events/${EVENT}/revisions/${REVISION}/approve`,
        method: 'PATCH',
        body: {},
      },
    )
  })

  it('rejects a material revision with a reason', async () => {
    await verifyRequest(
      () => api.rejectEventRevision(
        TOKEN,
        EVENT,
        REVISION,
        'Unsuitable date',
      ),
      {
        path:
          `/events/${EVENT}/revisions/${REVISION}/reject`,
        method: 'PATCH',
        body: {
          note: 'Unsuitable date',
        },
      },
    )
  })

  it('updates minor fields using concurrency evidence', async () => {
    const input = {
      expectedRevision: 2,
      expectedUpdatedAt: '2030-01-01T10:00:00Z',
      title: 'Updated event title',
    }

    await verifyRequest(
      () => api.updatePublishedEventMinor(
        TOKEN,
        EVENT,
        input,
      ),
      {
        path: `/events/${EVENT}/minor`,
        method: 'PATCH',
        body: input,
      },
    )
  })

  // FINANCES AND EXPENSES

  it('loads event finances', async () => {
    await verifyRequest(
      () => api.getEventFinances(TOKEN, EVENT),
      {
        path: `/events/${EVENT}/finances`,
      },
    )
  })

  it('loads event expenses', async () => {
    await verifyRequest(
      () => api.getEventExpenses(TOKEN, EVENT),
      {
        path: `/events/${EVENT}/expenses`,
      },
    )
  })

   it('creates an expense using an exact decimal string', async () => {
    await verifyRequest(
      () => api.createEventExpense(
        TOKEN,
        EVENT,
        {
          label: 'Printing',
          amount: '25.50',
        },
        EXPENSE_SNAPSHOT,
      ),
      {
        path: `/events/${EVENT}/expenses`,
        method: 'POST',
        expenseSnapshot: EXPENSE_SNAPSHOT,
        body: {
          label: 'Printing',
          amount: '25.50',
        },
      },
    )
  })

  it('updates an expense without sending unrelated fields', async () => {
    await verifyRequest(
      () => api.updateEventExpense(
        TOKEN,
        EVENT,
        EXPENSE,
        {
          amount: '30.75',
        },
        EXPENSE_SNAPSHOT,
      ),
      {
        path:
          `/events/${EVENT}/expenses/${EXPENSE}`,
        method: 'PATCH',
        expenseSnapshot: EXPENSE_SNAPSHOT,
        body: {
          amount: '30.75',
        },
      },
    )
  })

  it('removes an expense', async () => {
    await verifyRequest(
      () => api.removeEventExpense(
        TOKEN,
        EVENT,
        EXPENSE,
        EXPENSE_SNAPSHOT,
      ),
      {
        path:
          `/events/${EVENT}/expenses/${EXPENSE}`,
        method: 'DELETE',
        expenseSnapshot: EXPENSE_SNAPSHOT,
      },
    )
  })

  it('files expenses with an empty body', async () => {
    await verifyRequest(
      () => api.fileEventExpenses(
        TOKEN,
        EVENT,
        EXPENSE_SNAPSHOT,
      ),
      {
        path: `/events/${EVENT}/expenses/file`,
        method: 'POST',
        expenseSnapshot: EXPENSE_SNAPSHOT,
        body: {},
      },
    )
  })


  // PARTICIPANT INVITATIONS

  it('loads only the authenticated student invitations', async () => {
    await verifyRequest(
      () => api.getMyEventInvitations(TOKEN),
      {
        path: '/students/me/event-invitations',
      },
    )
  })

  it('loads a private participant invitation without caching', async () => {
    await verifyRequest(
      () => api.getOwnEventInvitation(
        TOKEN,
        REGISTRATION,
      ),
      {
        path:
          `/event-registrations/${REGISTRATION}/invitation`,
      },
    )
  })

  // NOTIFICATIONS

  it('loads unread notifications', async () => {
    await verifyRequest(
      () => api.getMyEventNotifications(TOKEN, {
        page: 1,
        limit: 20,
        state: 'UNREAD',
      }),
      {
        path:
          '/event-notifications/me' +
          '?page=1&limit=20&state=UNREAD',
      },
    )
  })

  it('marks an individual notification as read', async () => {
    await verifyRequest(
      () => api.markEventNotificationRead(
        TOKEN,
        NOTIFICATION,
      ),
      {
        path:
          `/event-notifications/${NOTIFICATION}/read`,
        method: 'PATCH',
        body: {},
      },
    )
  })
})

describe('Event API error handling', () => {
  it('preserves conflict status, code and details', async () => {
    const originalFetch = globalThis.fetch

    try {
      globalThis.fetch = async () =>
        Response.json(
          {
            code: 'EVENT_FULL',
            message: 'No remaining seats.',
            remainingSeats: 0,
          },
          {
            status: 409,
          },
        )

      await assert.rejects(
        () => api.registerForEvent(TOKEN, EVENT),
        (error: unknown) => {
          assert.ok(error instanceof api.EventApiError)

          assert.equal(error.status, 409)
          assert.equal(error.code, 'EVENT_FULL')
          assert.equal(error.message, 'No remaining seats.')

          assert.deepEqual(error.details, {
            code: 'EVENT_FULL',
            message: 'No remaining seats.',
            remainingSeats: 0,
          })

          return true
        },
      )
    } finally {
      globalThis.fetch = originalFetch
    }
  })

  it('preserves validation messages', async () => {
    const originalFetch = globalThis.fetch

    try {
      globalThis.fetch = async () =>
        Response.json(
          {
            message: [
              'Invalid amount.',
              'Invalid label.',
            ],
          },
          {
            status: 400,
          },
        )

      await assert.rejects(
        () => api.getEventExpenses(TOKEN, EVENT),
        (error: unknown) => {
          assert.ok(error instanceof api.EventApiError)

          assert.equal(error.status, 400)

          assert.equal(
            error.message,
            'Invalid amount. Invalid label.',
          )

          return true
        },
      )
    } finally {
      globalThis.fetch = originalFetch
    }
  })

  it('handles non-JSON server errors', async () => {
    const originalFetch = globalThis.fetch

    try {
      globalThis.fetch = async () =>
        new Response('Service unavailable', {
          status: 503,
        })

      await assert.rejects(
        () => api.getPublicEventAvailability(EVENT),
        (error: unknown) => {
          assert.ok(error instanceof api.EventApiError)

          assert.equal(error.status, 503)

          assert.equal(
            error.message,
            'Event request failed (503).',
          )

          return true
        },
      )
    } finally {
      globalThis.fetch = originalFetch
    }
  })

  it('preserves CSV export authorization failures', async () => {
    const originalFetch = globalThis.fetch

    try {
      globalThis.fetch = async () =>
        Response.json(
          {
            message: 'Forbidden',
          },
          {
            status: 403,
          },
        )

      await assert.rejects(
        () => api.exportEventRoster(TOKEN, EVENT),
        (error: unknown) => {
          assert.ok(error instanceof api.EventApiError)
          assert.equal(error.status, 403)

          return true
        },
      )
    } finally {
      globalThis.fetch = originalFetch
    }
  })

  it('rejects an invalid CSV content type', async () => {
    const originalFetch = globalThis.fetch

    try {
      globalThis.fetch = async () =>
        Response.json({
          unexpected: true,
        })

      await assert.rejects(
        () => api.exportEventRoster(TOKEN, EVENT),
        /invalid roster export/,
      )
    } finally {
      globalThis.fetch = originalFetch
    }
  })

  it('preserves aborted requests', async () => {
    const originalFetch = globalThis.fetch

    const controller = new AbortController()

    controller.abort()

    try {
      globalThis.fetch = async (_input, init) => {
        assert.equal(init?.signal, controller.signal)

        init?.signal?.throwIfAborted()

        throw new Error('Expected request cancellation')
      }

      await assert.rejects(
        () => api.getStudentEventQuote(
          TOKEN,
          EVENT,
          controller.signal,
        ),
        {
          name: 'AbortError',
        },
      )
    } finally {
      globalThis.fetch = originalFetch
    }
  })
})