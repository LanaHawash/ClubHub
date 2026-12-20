import {
  useEffect,
  useRef,
  useState,
} from 'react'

import { Download, Search } from 'lucide-react'

import {
  getEventRoster,
  exportEventRoster,
} from '../api/events'

import type {
  EventRoster,
  EventRosterQuery,
} from '../api/eventRoster.types.ts'

import type {
  EventRegistrationStatus,
  EventParticipationType,
} from '../api/eventRegistrations.types.ts'

import {
  useRequestState,
} from '../hooks/useRequestState'

import {
  formatEventFee,
} from '../utils/eventPresentation'

import {
  formatStudentEventDate,
} from '../utils/studentEventPresentation'

import { Btn, Panel } from './EventAdminUI'
import { inputCls } from '../utils/uiStyles'

type Props = {
  accessToken: string
  eventId: string
  refreshVersion: number
}

const PAGE_SIZE = 20

export default function EventRosterPanel({
  accessToken,
  eventId,
  refreshVersion,
}: Props) {
  const [search, setSearch] = useState('')
  const [status, setStatus] =
    useState<EventRegistrationStatus | ''>('')

  const [participation, setParticipation] =
    useState<EventParticipationType | ''>('')

  const [page, setPage] = useState(1)
  const [retry, setRetry] = useState(0)
  const [exporting, setExporting] = useState(false)
  const [exportError, setExportError] = useState('')
  const exportLock = useRef(false)

  const {
    data,
    loading,
    error,
    succeed,
    fail,
  } = useRequestState<EventRoster>(
    JSON.stringify([
      accessToken,
      eventId,
      search,
      status,
      participation,
      page,
      retry,
      refreshVersion,
    ]),
  )

  useEffect(() => {
    const controller = new AbortController()

    const query: EventRosterQuery = {
      search: search.trim() || undefined,
      status: status || undefined,
      participationType: participation || undefined,
      page,
      limit: PAGE_SIZE,
    }

    let inProgress = false

    async function load() {
      if (inProgress || controller.signal.aborted) return

      inProgress = true

      try {
        const result = await getEventRoster(
          accessToken,
          eventId,
          query,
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
              : 'Unable to load registrations.',
          )
        }
      } finally {
        inProgress = false
      }
    }

    const delay = window.setTimeout(
      () => void load(),
      250,
    )

    const interval = window.setInterval(() => {
      if (document.visibilityState === 'visible') {
        void load()
      }
    }, 15000)

    return () => {
      controller.abort()
      window.clearTimeout(delay)
      window.clearInterval(interval)
    }
  }, [
    accessToken,
    eventId,
    search,
    status,
    participation,
    page,
    succeed,
    fail,
  ])

  async function downloadCsv() {
    if (exportLock.current || !data || error) return

    exportLock.current = true
    setExporting(true)
    setExportError('')

    try {
      const blob = await exportEventRoster(
        accessToken,
        eventId,
        {
          search: search.trim() || undefined,
          status: status || undefined,
          participationType: participation || undefined,
        },
      )

      const url = URL.createObjectURL(blob)
      const link = document.createElement('a')

      link.href = url
      link.download = 'event-roster.csv'

      document.body.appendChild(link)

      try {
        link.click()
      } finally {
        link.remove()

        window.setTimeout(() => {
          URL.revokeObjectURL(url)
        }, 1000)
      }
    } catch (cause) {
      setExportError(
        cause instanceof Error
          ? cause.message
          : 'Unable to export registrations.',
      )
    } finally {
      exportLock.current = false
      setExporting(false)
    }
  }

  const totalPages = Math.max(
    1,
    Math.ceil((data?.total ?? 0) / PAGE_SIZE),
  )

  return (
    <Panel
      className="mt-6"
      title="Registrations"
      action={
        <Btn
          size="sm"
          v="ghost"
          disabled={exporting || loading || !!error || !data}
          onClick={() => void downloadCsv()}
        >
          <Download size={14} />
          {exporting ? 'Exporting…' : 'Export CSV'}
        </Btn>
      }
    >
      {data && (
        <div className="mb-5 grid grid-cols-2 gap-3 sm:grid-cols-4">
          {[
            ['Attendees', data.summary.confirmedAttendeeCount],
            ['Organizers', data.summary.confirmedOrganizerCount],
            ['Pending', data.summary.pendingAttendeeCount],
            ['Seats left', data.summary.remainingSeats ?? 'Unlimited'],
          ].map(([label, value]) => (
            <div
              key={label}
              className="rounded-xl bg-paper p-3"
            >
              <p className="text-xs text-ink-2">{label}</p>
              <p className="mt-1 font-display text-3xl">{value}</p>
            </div>
          ))}
        </div>
      )}

      <div className="mb-4 grid gap-3 sm:grid-cols-3">
        <div className="relative">
          <Search size={16} aria-hidden="true" className="absolute left-3.5 top-1/2 -translate-y-1/2 text-ink-2" />
          <input
            className={inputCls + ' rounded-full! pl-10'}
            aria-label="Search registrations"
            placeholder="Name or university ID"
            maxLength={100}
            value={search}
            onChange={event => {
              setSearch(event.target.value)
              setPage(1)
            }}
          />
        </div>

        <select
          className={inputCls}
          aria-label="Registration status"
          value={status}
          onChange={event => {
            setStatus(
              event.target.value as EventRegistrationStatus | '',
            )
            setPage(1)
          }}
        >
          <option value="">All statuses</option>
          <option value="CONFIRMED">Confirmed</option>
          <option value="PENDING_PAYMENT">Pending payment</option>
          <option value="CANCELLED">Cancelled</option>
          <option value="EXPIRED">Expired</option>
        </select>

        <select
          className={inputCls}
          aria-label="Participation type"
          value={participation}
          onChange={event => {
            setParticipation(
              event.target.value as EventParticipationType | '',
            )
            setPage(1)
          }}
        >
          <option value="">All participants</option>
          <option value="ATTENDEE">Attendees</option>
          <option value="ORGANIZER">Organizers</option>
        </select>
      </div>

      {loading && (
        <p role="status">Loading registrations…</p>
      )}

      {error && (
        <div role="alert" className="space-y-3">
          <p className="text-rose">{error}</p>

          <Btn onClick={() => setRetry(n => n + 1)}>
            Try again
          </Btn>
        </div>
      )}

      {exportError && (
        <p role="alert" className="mb-3 text-rose">
          {exportError}
        </p>
      )}

      {data && !error && (
        <>
          <div className="overflow-x-auto">
            <table className="w-full text-left text-sm">
              <thead className="border-b border-ink/10 text-xs uppercase tracking-wider text-ink-2">
                <tr>
                  <th className="px-2 py-2.5">Student</th>
                  <th className="px-2 py-2.5">Participation</th>
                  <th className="px-2 py-2.5">Status</th>
                  <th className="px-2 py-2.5">Payment</th>

                  {data.canViewFinancialDetails && (
                    <>
                      <th className="px-2 py-2.5">Tier</th>
                      <th className="px-2 py-2.5">Amount</th>
                    </>
                  )}

                  <th className="px-2 py-2.5">Registered</th>
                </tr>
              </thead>

              <tbody>
                {data.items.map(item => (
                  <tr
                    key={item.id}
                    className="border-b border-ink/10"
                  >
                    <td className="px-2 py-2.5">
                      <p className="font-semibold">
                        {item.student?.fullName ?? 'Unavailable'}
                      </p>

                      <p className="text-xs text-ink-2">
                        {item.student?.universityId}
                      </p>

                      <p className="text-xs text-ink-2">
                        {item.student?.major.name}
                      </p>
                    </td>

                    <td className="px-2 py-2.5">
                      {item.participationType === 'ORGANIZER'
                        ? 'Organizer'
                        : 'Attendee'}
                    </td>

                    <td className="px-2 py-2.5">
                      {item.status.replaceAll('_', ' ')}
                    </td>

                    <td className="px-2 py-2.5">
                      {item.paymentStatus.replaceAll('_', ' ')}
                    </td>

                    {data.canViewFinancialDetails && (
                      <>
                        <td className="px-2 py-2.5">
                          {item.tier?.replaceAll('_', ' ') ?? '—'}
                        </td>

                        <td className="px-2 py-2.5">
                          {item.amountDue === undefined
                            ? '—'
                            : formatEventFee(item.amountDue)}
                        </td>
                      </>
                    )}

                    <td className="px-2 py-2.5 whitespace-nowrap">
                      {formatStudentEventDate(item.registeredAt)}
                    </td>
                  </tr>
                ))}

                {data.items.length === 0 && (
                  <tr>
                    <td
                      colSpan={data.canViewFinancialDetails ? 7 : 5}
                      className="rounded-2xl bg-paper p-6 text-center text-ink-2"
                    >
                      No matching registrations.
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>

          <div className="mt-4 flex flex-wrap items-center justify-between gap-3">
            <p className="text-sm text-ink-2">
              {data.total} records · Page {page} of {totalPages}
            </p>

            <div className="flex gap-2">
              <Btn
                size="sm"
                v="ghost"
                disabled={page <= 1}
                onClick={() => setPage(n => n - 1)}
              >
                Previous
              </Btn>

              <Btn
                size="sm"
                v="ghost"
                disabled={page >= totalPages}
                onClick={() => setPage(n => n + 1)}
              >
                Next
              </Btn>
            </div>
          </div>
        </>
      )}
    </Panel>
  )
}