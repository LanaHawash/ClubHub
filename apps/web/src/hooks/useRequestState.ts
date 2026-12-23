import {
  useCallback,
  useState,
} from 'react'

type RequestResult<T> = {
  data: T | null
  error: string | null
  cause?: unknown
}

type RequestState<T> = {
  key: string
  generation: number
  result: RequestResult<T> | null
}

export function useRequestState<T>(
  requestKey: string,
  preserveDataOnError = false,
) {
  const [state, setState] =
    useState<RequestState<T>>({
      key: requestKey,
      generation: 0,
      result: null,
    })

  if (state.key !== requestKey) {
    setState({
      key: requestKey,
      generation: state.generation + 1,
      result: null,
    })
  }

  const generation = state.generation

  const succeed = useCallback(
    (data: T) => {
      setState(current => {
        if (
          current.key !== requestKey ||
          current.generation !== generation
        ) {
          return current
        }

        return {
          ...current,
          result: {
            data,
            error: null,
          },
        }
      })
    },
    [
      requestKey,
      generation,
    ],
  )

  const fail = useCallback(
    (error: string, cause?: unknown) => {
      setState(current => {
        if (
          current.key !== requestKey ||
          current.generation !== generation
        ) {
          return current
        }

        return {
          ...current,
          result: {
            data: preserveDataOnError
              ? current.result?.data ?? null
              : null,
            error,
            cause,
          },
        }
      })
    },
    [
      requestKey,
      generation,
      preserveDataOnError,
    ],
  )

  const current =
    state.key === requestKey
      ? state.result
      : null

  return {
    data: current?.data ?? null,
    error: current?.error ?? null,
    cause: current?.cause,
    loading: current === null,
    succeed,
    fail,
  }
}