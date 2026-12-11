import {
  useEffect,
  useState,
  useCallback,
} from 'react'

import { useRequestState } from './useRequestState'

export function useEventAdminResource<T>(
  requestKey: string,
  loadResource: (signal: AbortSignal) => Promise<T>,
) {
  const [version, setVersion] = useState(0)

  const {
    data,
    loading,
    error,
    succeed,
    fail,
  } = useRequestState<T>(
    JSON.stringify([requestKey, version]),
  )

  const refresh = useCallback(() => {
    setVersion(n => n + 1)
  }, [])

  useEffect(() => {
    const controller = new AbortController()

    let inProgress = false

    async function load() {
      if (inProgress || controller.signal.aborted) return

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

    return () => {
      controller.abort()
      window.clearInterval(interval)
    }
  }, [
    loadResource,
    succeed,
    fail,
  ])

  return {
    data,
    loading,
    error,
    refresh,
  }
}