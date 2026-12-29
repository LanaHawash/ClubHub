import { Download, Search } from 'lucide-react'

import type {
  EventRegistrationStatus,
  EventParticipationType,
} from '../api/eventRegistrations.types.ts'
import { useEventRoster } from '../hooks/useEventRoster'
import { formatEventFee } from '../utils/eventPresentation'
import { formatStudentEventDate } from '../utils/studentEventPresentation'
import { inputCls } from '../utils/uiStyles'
import { Btn, Panel } from './EventAdminUI'

type Props = {
  accessToken: string
  eventId: string
  refreshVersion: number
}

export default function EventRosterPanel(props: Props) {
  const {
    data, loading, error, retry,
    search, setSearch, status, setStatus, participation, setParticipation,
    page, setPage, totalPages,
    exporting, exportError, downloadCsv,
  } = useEventRoster(props)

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

          <Btn onClick={retry}>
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