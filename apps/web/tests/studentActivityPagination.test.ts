import test from 'node:test'
import assert from 'node:assert/strict'

import {
  loadAllStudentActivityPages,
} from '../src/utils/studentActivityPagination.ts'

import type {
  StudentEventActivityItem,
  StudentEventActivityResponse,
} from '../src/api/studentEventActivity.types.ts'

const PAGE_SIZE = 100

function createActivity(
  index: number,
): StudentEventActivityItem {
  return {
    event: {
      id: `event-${index}`,
      title: `Test event ${index}`,
      category: 'WORKSHOP',
      status: 'PUBLISHED',
      revision: 1,
      deliveryMode: null,
      issuesCertificate: false,
      cancelledAt: null,
      effectiveEndAt: null,
      startsAt: null,
      endsAt: null,
      startDate: '2026-12-20',
      endDate: '2026-12-20',

      primaryClub: {
        id: 'club-1',
        name: 'Test Club',
      },
    },

    registration: {
      id: `registration-${index}`,
      generation: 1,
      status: 'CONFIRMED',
      participationType: 'ATTENDEE',
      registeredRevision: 1,
      registeredAt: '2026-12-01T10:00:00Z',
      confirmedAt: '2026-12-01T10:00:00Z',
      cancelledAt: null,
      endReason: null,
    },

    attendance: {
      state: 'NOT_APPLICABLE',
      finalized: false,
      generation: null,
      eventRevision: null,
      participationType: null,
      markedAt: null,
    },

    certificate: null,
    history: [],
    withdrawals: [],
    historicalEvents: [],
  }
}

function createPage(
  page: number,
  total: number,
): StudentEventActivityResponse {
  const offset = (page - 1) * PAGE_SIZE

  const count = Math.max(
    0,
    Math.min(PAGE_SIZE, total - offset),
  )

  return {
    items: Array.from(
      { length: count },
      (_, index) =>
        createActivity(offset + index + 1),
    ),

    pagination: {
      page,
      limit: PAGE_SIZE,
      total,
      totalPages: Math.ceil(
        total / PAGE_SIZE,
      ),
    },
  }
}

// 1. Empty activity response

test('returns an empty result for zero activities', async () => {
  const calls: number[] = []

  const result =
    await loadAllStudentActivityPages(
      async page => {
        calls.push(page)
        return createPage(page, 0)
      },
      new AbortController().signal,
    )

  assert.deepEqual(calls, [1])
  assert.deepEqual(result.items, [])
  assert.equal(result.pagination.total, 0)
})

// 2. Single partial page

test('retrieves 20 activities using one request', async () => {
  const calls: number[] = []

  const result =
    await loadAllStudentActivityPages(
      async page => {
        calls.push(page)
        return createPage(page, 20)
      },
      new AbortController().signal,
    )

  assert.deepEqual(calls, [1])
  assert.equal(result.items.length, 20)
})

// 3. Exactly one full page

test('retrieves exactly 100 activities using one request', async () => {
  const calls: number[] = []

  const result =
    await loadAllStudentActivityPages(
      async page => {
        calls.push(page)
        return createPage(page, 100)
      },
      new AbortController().signal,
    )

  assert.deepEqual(calls, [1])
  assert.equal(result.items.length, 100)
})

// 4. Two pages

test('retrieves 101 activities across two pages', async () => {
  const calls: number[] = []

  const result =
    await loadAllStudentActivityPages(
      async page => {
        calls.push(page)
        return createPage(page, 101)
      },
      new AbortController().signal,
    )

  assert.deepEqual(calls, [1, 2])
  assert.equal(result.items.length, 101)
  assert.equal(
    result.items[100].event.id,
    'event-101',
  )
})

// 5. Three pages

test('retrieves 250 activities in the original page order', async () => {
  const calls: number[] = []

  const result =
    await loadAllStudentActivityPages(
      async page => {
        calls.push(page)
        return createPage(page, 250)
      },
      new AbortController().signal,
    )

  assert.deepEqual(calls, [1, 2, 3])
  assert.equal(result.items.length, 250)

  assert.deepEqual(
    result.items.map(item => item.event.id),
    Array.from(
      { length: 250 },
      (_, index) => `event-${index + 1}`,
    ),
  )

  assert.equal(result.pagination.total, 250)
  assert.equal(result.pagination.totalPages, 3)
})

// 6. Duplicate events

test('rejects incomplete results caused by duplicate event IDs', async () => {
  await assert.rejects(
    loadAllStudentActivityPages(
      async page => {
        const response = createPage(page, 101)

        if (page === 2) {
          response.items = [
            createActivity(100),
          ]
        }

        return response
      },
      new AbortController().signal,
    ),
    /Unable to retrieve all activities/,
  )
})

// 7. Missing activity

test('rejects a response with a missing activity', async () => {
  await assert.rejects(
    loadAllStudentActivityPages(
      async page => {
        const response = createPage(page, 101)

        if (page === 2) {
          response.items = []
        }

        return response
      },
      new AbortController().signal,
    ),
    /Unable to retrieve all activities/,
  )
})

// 8. Later page failure

test('rejects the complete retrieval when page two fails', async () => {
  const calls: number[] = []

  await assert.rejects(
    loadAllStudentActivityPages(
      async page => {
        calls.push(page)

        if (page === 2) {
          throw new Error('Network failure')
        }

        return createPage(page, 250)
      },
      new AbortController().signal,
    ),
    /Network failure/,
  )

  assert.deepEqual(calls, [1, 2])
})

// 9. Already cancelled request

test('does not request any page when already aborted', async () => {
  const controller = new AbortController()
  const calls: number[] = []

  controller.abort()

  await assert.rejects(
    loadAllStudentActivityPages(
      async page => {
        calls.push(page)
        return createPage(page, 250)
      },
      controller.signal,
    ),
    { name: 'AbortError' },
  )

  assert.deepEqual(calls, [])
})

// 10. Cancellation after first page

test('stops requesting pages when aborted during retrieval', async () => {
  const controller = new AbortController()
  const calls: number[] = []

  await assert.rejects(
    loadAllStudentActivityPages(
      async (page, signal) => {
        calls.push(page)

        assert.equal(
          signal,
          controller.signal,
        )

        controller.abort()

        return createPage(page, 250)
      },
      controller.signal,
    ),
    { name: 'AbortError' },
  )

  assert.deepEqual(calls, [1])
})

// 11. Changing activity total

test('rejects inconsistent totals between pages', async () => {
  await assert.rejects(
    loadAllStudentActivityPages(
      async page =>
        createPage(
          page,
          page === 1 ? 250 : 251,
        ),
      new AbortController().signal,
    ),
    /Activity changed while loading/,
  )
})

// 12. Incorrect first page number

test('rejects an incorrect first page number', async () => {
  await assert.rejects(
    loadAllStudentActivityPages(
      async () => createPage(2, 250),
      new AbortController().signal,
    ),
    /Invalid activity pagination response/,
  )
})

// 13. Incorrect subsequent page number

test('rejects an incorrect subsequent page number', async () => {
  await assert.rejects(
    loadAllStudentActivityPages(
      async page =>
        createPage(
          page === 2 ? 3 : page,
          250,
        ),
      new AbortController().signal,
    ),
    /Activity changed while loading/,
  )
})

// 14. Invalid page size

test('rejects invalid pagination limits', async () => {
  await assert.rejects(
    loadAllStudentActivityPages(
      async page => {
        const response = createPage(page, 20)

        response.pagination.limit = 0

        return response
      },
      new AbortController().signal,
    ),
    /Invalid activity pagination response/,
  )
})

// 15. Invalid total page count

test('rejects an inconsistent total page count', async () => {
  await assert.rejects(
    loadAllStudentActivityPages(
      async page => {
        const response = createPage(page, 250)

        response.pagination.totalPages = 1

        return response
      },
      new AbortController().signal,
    ),
    /Invalid activity pagination response/,
  )
})

// 16. Empty response with one reported page

test('accepts an empty response reporting one total page', async () => {
  const calls: number[] = []

  const result =
    await loadAllStudentActivityPages(
      async page => {
        calls.push(page)

        const response = createPage(page, 0)

        response.pagination.totalPages = 1

        return response
      },
      new AbortController().signal,
    )

  assert.deepEqual(calls, [1])
  assert.equal(result.items.length, 0)
  assert.equal(result.pagination.total, 0)
})