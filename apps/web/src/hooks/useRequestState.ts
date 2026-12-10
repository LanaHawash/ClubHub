import {
  useCallback,
  useState,
} from 'react'

type RequestState<T> = {
  key: string
  data: T | null
  error: string | null
}

export function useRequestState<T>(
  requestKey: string,
) {
  const [result, setResult] =
    useState<RequestState<T> | null>(null)

  const succeed = useCallback(
    (data: T) => {
      setResult({
        key: requestKey,
        data,
        error: null,
      })
    },
    [requestKey],
  )

  const fail = useCallback(
    (error: string) => {
      setResult({
        key: requestKey,
        data: null,
        error,
      })
    },
    [requestKey],
  )

  const current =
    result?.key === requestKey
      ? result
      : null

  return {
    data: current?.data ?? null,
    error: current?.error ?? null,
    loading: current === null,
    succeed,
    fail,
  }
}