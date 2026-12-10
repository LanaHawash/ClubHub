import { useEffect } from 'react'

import {
  useRequestState,
} from './useRequestState'

type EffectiveFees = {
  firstTimeFee: string
  renewalFee: string
  currency: string
}

type AvailabilityResponse = {
  registrationAvailable: boolean
  effectiveFees: EffectiveFees | null
}

export function useClubMembershipFees(
  accessToken: string,
  clubId: string,
) {
  const requestKey = JSON.stringify([
    accessToken,
    clubId,
  ])

  const {
    data: fees,
    succeed,
    fail,
  } = useRequestState<EffectiveFees | null>(
    requestKey,
  )

  useEffect(() => {
    const controller = new AbortController()

    let requesting = false

    async function load() {
      if (
        requesting ||
        controller.signal.aborted
      ) {
        return
      }

      requesting = true

      try {
        const response = await fetch(
          `/api/clubs/${encodeURIComponent(clubId)}/membership/availability`,
          {
            cache: 'no-store',
            signal: controller.signal,

            headers: {
              Authorization: `Bearer ${accessToken}`,
            },
          },
        )

        if (!response.ok) {
          throw new Error(
            'Unable to load membership fees.',
          )
        }

        const data: AvailabilityResponse =
          await response.json()

        if (!controller.signal.aborted) {
          succeed(
            data.registrationAvailable
              ? data.effectiveFees
              : null,
          )
        }
      } catch {
        if (!controller.signal.aborted) {
          fail('Unable to load membership fees.')
        }
      } finally {
        requesting = false
      }
    }

    function onFocus() {
      void load()
    }

    void load()

    const timer = window.setInterval(() => {
      if (document.visibilityState === 'visible') {
        void load()
      }
    }, 30_000)

    window.addEventListener('focus', onFocus)

    return () => {
      controller.abort()

      window.clearInterval(timer)

      window.removeEventListener(
        'focus',
        onFocus,
      )
    }
  }, [
    accessToken,
    clubId,
    succeed,
    fail,
  ])

  return fees
}