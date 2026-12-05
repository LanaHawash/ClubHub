import {
  useCallback,
  useEffect,
  useRef,
  useState,
} from 'react'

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

async function loadAllPages<T>(
  fetchPage: (
    page: number,
    limit: number,
  ) => Promise<EventPage<T>>,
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
  const [pending, setPending] =
    useState<PendingEventApproval[]>([])

  const [decisions, setDecisions] =
    useState<StaffApprovalDecision[]>([])

  const [loading, setLoading] =
    useState(true)

  const [error, setError] =
    useState('')

  const [refreshing, setRefreshing] =
    useState(false)

  const [retry, setRetry] =
    useState(0)

  const requestVersion = useRef(0)

  const refresh = useCallback(() => {
    requestVersion.current += 1
    setRefreshing(true)
    setRetry(value => value + 1)
  }, [])

  useEffect(() => {
    const controller = new AbortController()

    let inProgress = false

    setRefreshing(true)

    async function load() {
      if (
        controller.signal.aborted ||
        inProgress
      ) {
        return
      }

      inProgress = true

      const version = requestVersion.current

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

        if (
          controller.signal.aborted ||
          version !== requestVersion.current
        ) {
          return
        }

        setPending(
          Array.from(
            new Map(
              pendingResults.map(item => [
                item.approvalId,
                item,
              ]),
            ).values(),
          ),
        )

        setDecisions(
          Array.from(
            new Map(
              decisionResults.map(item => [
                item.id,
                item,
              ]),
            ).values(),
          ),
        )

        setError('')
      } catch (cause) {
        if (
          !controller.signal.aborted &&
          version === requestVersion.current
        ) {
          setError(
            cause instanceof Error
              ? cause.message
              : 'Unable to load event approvals.',
          )
        }
      } finally {
        inProgress = false

        if (
          !controller.signal.aborted &&
          version === requestVersion.current
        ) {
          setLoading(false)
          setRefreshing(false)
        }
      }
    }

    void load()

    const interval = window.setInterval(() => {
      if (
        document.visibilityState === 'visible'
      ) {
        void load()
      }
    }, 15000)

    function onFocus() {
      void load()
    }

    window.addEventListener(
      'focus',
      onFocus,
    )

    return () => {
      controller.abort()

      window.clearInterval(interval)

      window.removeEventListener(
        'focus',
        onFocus,
      )
    }
  }, [accessToken, retry])

  return {
    pending,
    decisions,

    pendingCount: pending.length,
    decisionCount: decisions.length,

    loading,
    refreshing,
    error,

    refresh,
  }
}

export type StaffEventApprovalsData =
  ReturnType<typeof useStaffEventApprovals>