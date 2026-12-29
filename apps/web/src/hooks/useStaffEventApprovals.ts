import {
  useCallback,
  useEffect,
  useState,
} from 'react'

import { useRequestState } from './useRequestState'

import {
  getPendingEventApprovals,
  getStaffApprovalDecisions,
} from '../api/events'

import type {
  PendingEventApproval,
  StaffApprovalDecision,
} from '../api/eventApprovals.types'

import type {
  EventPage,
} from '../api/events.types'

export async function loadAllPages<T>(
  fetchPage: (
    page: number,
    limit: number,
  ) => Promise<Pick<EventPage<T>, 'items' | 'total'>>,
  signal: AbortSignal,
): Promise<T[]> {
  const collected: T[] = []

  let page = 1
  const limit = 100

  while (!signal.aborted) {
    const result = await fetchPage(
      page,
      limit,
    )

    collected.push(...result.items)

    if (
      result.items.length === 0 ||
      page * limit >= result.total
    ) {
      break
    }

    page += 1
  }

  return collected
}

export function useStaffEventApprovals(
  accessToken: string,
) {
  const [retry, setRetry] = useState(0)

  const requestKey = JSON.stringify([
    accessToken,
    retry,
  ])

  const {
    data,
    loading,
    error,
    succeed,
    fail,
  } = useRequestState<{
    pending: PendingEventApproval[]
    decisions: StaffApprovalDecision[]
  }>(requestKey)

  const pending = data?.pending ?? []
  const decisions = data?.decisions ?? []

  const refresh = useCallback(() => {
    setRetry(value => value + 1)
  }, [])

  useEffect(() => {
    const controller = new AbortController()

    let inProgress = false

    async function load() {
      if (
        controller.signal.aborted ||
        inProgress
      ) {
        return
      }

      inProgress = true

      try {
        const [
          pendingResults,
          decisionResults,
        ] = await Promise.all([
          loadAllPages(
            (page, limit) =>
              getPendingEventApprovals(
                accessToken,
                { page, limit },
                controller.signal,
              ),
            controller.signal,
          ),

          loadAllPages(
            (page, limit) =>
              getStaffApprovalDecisions(
                accessToken,
                { page, limit },
                controller.signal,
              ),
            controller.signal,
          ),
        ])

        if (controller.signal.aborted) {
          return
        }

        succeed({
          pending: Array.from(
            new Map(
              pendingResults.map(item => [
                item.approvalId,
                item,
              ]),
            ).values(),
          ),

          decisions: Array.from(
            new Map(
              decisionResults.map(item => [
                item.id,
                item,
              ]),
            ).values(),
          ),
        })
      } catch (cause) {
        if (!controller.signal.aborted) {
          fail(
            cause instanceof Error
              ? cause.message
              : 'Unable to load event approvals.',
          )
        }
      } finally {
        inProgress = false
      }
    }

    void load()

    const interval = window.setInterval(() => {
      if (document.visibilityState === 'visible') {
        void load()
      }
    }, 15000)

    function onFocus() {
      void load()
    }

    window.addEventListener('focus', onFocus)

    return () => {
      controller.abort()

      window.clearInterval(interval)

      window.removeEventListener(
        'focus',
        onFocus,
      )
    }
  }, [
    accessToken,
    retry,
    succeed,
    fail,
  ])

  return {
    pending,
    decisions,

    pendingCount: pending.length,
    decisionCount: decisions.length,

    loading,
    refreshing: loading,
    error: error ?? '',

    refresh,
  }
}

export type StaffEventApprovalsData =
  ReturnType<typeof useStaffEventApprovals>