import {
  EventApiError,
  eventRequest,
} from './events'

import type {
  EventCertificateConfiguration,
  EventCertificateConfigurationResponse,
  PreviewCertificateConfigurationInput,
  UpdateCertificateConfigurationInput,
} from './eventCertificateConfiguration.types'

function configurationPath(
  eventId: string,
): string {
  return `/events/${encodeURIComponent(eventId)}/certificate-configuration`
}

export function getEventCertificateConfiguration(
  accessToken: string,
  eventId: string,
  signal?: AbortSignal,
): Promise<EventCertificateConfigurationResponse> {
  return eventRequest<EventCertificateConfigurationResponse>(
    configurationPath(eventId),
    {
      accessToken,
      signal,
    },
  )
}

export function updateEventCertificateConfiguration(
  accessToken: string,
  eventId: string,
  configuration: EventCertificateConfiguration,
): Promise<EventCertificateConfigurationResponse> {
  const input: UpdateCertificateConfigurationInput = {
    certificateConfiguration: configuration,
  }

  return eventRequest<EventCertificateConfigurationResponse>(
    configurationPath(eventId),
    {
      method: 'PUT',
      accessToken,
      body: input,
    },
  )
}

export async function previewEventCertificateConfiguration(
  accessToken: string,
  eventId: string,
  configuration: EventCertificateConfiguration,
  participationType: 'ATTENDEE' | 'ORGANIZER',
  signal?: AbortSignal,
): Promise<Blob> {
  const input: PreviewCertificateConfigurationInput = {
    certificateConfiguration: configuration,
    participationType,
  }

  const response = await fetch(`/api${configurationPath(eventId)}/preview`, {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${accessToken}`,
      Accept: 'application/pdf',
      'Content-Type': 'application/json',
    },
    body: JSON.stringify(input),
    cache: 'no-store',
    signal,
  })

  if (!response.ok) {
    const data: unknown = await response.json().catch(() => null)
    const details = data && typeof data === 'object' && !Array.isArray(data)
      ? data as Record<string, unknown>
      : {}
    const message = typeof details.message === 'string'
      ? details.message
      : Array.isArray(details.message)
        ? details.message.filter(item => typeof item === 'string').join(' ')
        : ''

    throw new EventApiError(
      message || `Event request failed (${response.status}).`,
      response.status,
      typeof details.code === 'string' ? details.code : undefined,
      details,
    )
  }

  if (response.headers.get('content-type')?.split(';')[0]?.trim().toLowerCase() !== 'application/pdf') {
    throw new Error('The server returned an invalid certificate preview.')
  }

  return response.blob()
}
