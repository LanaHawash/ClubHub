import type {
  StudentEventActivityItem,
  StudentEventActivityResponse,
} from '../api/studentEventActivity.types.ts'

type LoadActivityPage = (
  page: number,
  signal: AbortSignal,
) => Promise<StudentEventActivityResponse>

export async function loadAllStudentActivityPages(
  loadPage: LoadActivityPage,
  signal: AbortSignal,
): Promise<StudentEventActivityResponse> {
  signal.throwIfAborted()

  const firstPage = await loadPage(1, signal)

  signal.throwIfAborted()

  const {
    total,
    totalPages,
    limit,
  } = firstPage.pagination

  if (
    firstPage.pagination.page !== 1 ||
    !Number.isSafeInteger(total) ||
    total < 0 ||
    !Number.isSafeInteger(limit) ||
    limit < 1 ||
    !Number.isSafeInteger(totalPages) ||
    totalPages < 0 ||
    totalPages > 1_000_000 ||
    (
      totalPages !== Math.ceil(total / limit) &&
      !(total === 0 && totalPages === 1)
    )
  ) {
    throw new Error(
      'Invalid activity pagination response.',
    )
  }

  const items = new Map<
    string,
    StudentEventActivityItem
  >()

  function addItems(
    pageItems: StudentEventActivityItem[],
  ) {
    for (const item of pageItems) {
      items.set(item.event.id, item)
    }
  }

  addItems(firstPage.items)

  for (
    let page = 2;
    page <= totalPages;
    page += 1
  ) {
    signal.throwIfAborted()

    const response = await loadPage(
      page,
      signal,
    )

    signal.throwIfAborted()

    if (
      response.pagination.page !== page ||
      response.pagination.limit !== limit ||
      response.pagination.total !== total ||
      response.pagination.totalPages !== totalPages
    ) {
      throw new Error(
        'Activity changed while loading. Please refresh the calendar.',
      )
    }

    addItems(response.items)
  }

  signal.throwIfAborted()

  if (items.size !== total) {
    throw new Error(
      'Unable to retrieve all activities. Please refresh the calendar.',
    )
  }

  return {
    items: Array.from(items.values()),
    pagination: {
      page: 1,
      limit,
      total,
      totalPages,
    },
  }
}
