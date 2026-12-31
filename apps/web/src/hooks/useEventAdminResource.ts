import {
  useEffect,
  useState,
  useCallback,
} from 'react'

import { useRequestState } from './useRequestState'

type ResourceOptions = {
  enabled?: boolean
  pollIntervalMs?: number | false
  silentRefresh?: boolean
}

export function useEventAdminResource<T>(
  requestKey: string,
  loadResource: (signal: AbortSignal) => Promise<T>,
  options: ResourceOptions = {},
) {
 const {
  enabled = true,
  pollIntervalMs = 15_000,
  silentRefresh = false,
} = options

  const [version, setVersion] = useState(0)

  const {
    data,
    loading,
    error,
    cause,
    succeed,
    fail,
  } = useRequestState<T>(
  JSON.stringify([
    requestKey,
    silentRefresh ? 0 : version,
    enabled,
  ]),
)

  const refresh = useCallback(() => {
    setVersion(n => n + 1)
  }, [])

  useEffect(() => {
    if (!enabled) return

    const controller = new AbortController()

    let inProgress = false

    async function load() {
      if (
        inProgress ||
        controller.signal.aborted
      ) {
        return
      }

      inProgress = true

      try {
        const result = await loadResource(
          controller.signal,
        )

        if (!controller.signal.aborted) {
          succeed(result)
        }
      } catch (cause) {
        if (!controller.signal.aborted) {
          fail(
            cause instanceof Error
              ? cause.message
              : 'Unable to load information.',
            cause,
          )
        }
      } finally {
        inProgress = false
      }
    }

    void load()

    function refreshVisible() {
      if (
        document.visibilityState === 'visible'
      ) {
        void load()
      }
    }

    const interval =
      pollIntervalMs === false
        ? null
        : window.setInterval(
            refreshVisible,
            pollIntervalMs,
          )

    window.addEventListener(
      'focus',
      refreshVisible,
    )

    document.addEventListener(
      'visibilitychange',
      refreshVisible,
    )

    return () => {
      controller.abort()

      if (interval !== null) {
        window.clearInterval(interval)
      }

      window.removeEventListener(
        'focus',
        refreshVisible,
      )

      document.removeEventListener(
        'visibilitychange',
        refreshVisible,
      )
    }
  }, [
  enabled,
  pollIntervalMs,
  loadResource,
  succeed,
  fail,
  version,
])

  return {
    data: enabled ? data : null,
    loading: enabled && loading,
    error: enabled ? error : null,
    cause: enabled ? cause : undefined,
    refresh,
  }
}
