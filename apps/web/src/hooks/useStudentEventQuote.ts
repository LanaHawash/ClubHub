import {
  useEffect,
  useState,
} from 'react'

import {
  getStudentEventQuote,
} from '../api/events'

import type {
  StudentEventQuote,
} from '../api/events.types'

type QuoteState = {
  accessToken: string
  eventId: string
  quote: StudentEventQuote | null
  error: string
}

export function useStudentEventQuote(
  accessToken: string | null,
  eventId: string | null,
) {
  const [result, setResult] =
    useState<QuoteState | null>(null)

  useEffect(() => {
    if (!accessToken || !eventId) {
      return
    }

    const controller = new AbortController()

    const token = accessToken
    const id = eventId

    async function load() {
      try {
        const quote =
          await getStudentEventQuote(
            token,
            id,
            controller.signal,
          )

        if (!controller.signal.aborted) {
          setResult({
            accessToken: token,
            eventId: id,
            quote,
            error: '',
          })
        }
      } catch (cause) {
        if (!controller.signal.aborted) {
          setResult({
            accessToken: token,
            eventId: id,
            quote: null,
            error:
              cause instanceof Error
                ? cause.message
                : 'Unable to load your event price.',
          })
        }
      }
    }

    void load()

    return () => controller.abort()
  }, [accessToken, eventId])

  const current =
    result &&
    result.accessToken === accessToken &&
    result.eventId === eventId
      ? result
      : null

  return {
    quote: current?.quote ?? null,

    loading:
      !!accessToken &&
      !!eventId &&
      current === null,

    error: current?.error ?? '',
  }
}