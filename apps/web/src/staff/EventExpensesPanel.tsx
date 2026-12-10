import {
  Lock,
  Plus,
} from 'lucide-react'

import type {
  ManagementEvent,
} from '../api/events.types'

import {
  eventLocalDate,
} from '../utils/eventDates'

import { Btn, Panel } from './EventAdminUI'
import { inputCls } from '../utils/uiStyles'

export default function EventExpensesPanel({
  event: e,
}: {
  event: ManagementEvent
}) {
  const now = new Date()

  const ended = e.endsAt
    ? new Date(e.endsAt) <= now
    : e.endDate
      ? e.endDate.slice(0, 10) < eventLocalDate(now)
      : e.startsAt
        ? new Date(e.startsAt) <= now
        : e.startDate !== null &&
          e.startDate.slice(0, 10) < eventLocalDate(now)

  // TODO: Connect actual expense records, totals,
  // filing authorization and submission windows
  // during event finance implementation.

  return (
    <Panel
      className="mt-6"
      title="Expenses"
      action={
        <span className="text-sm font-semibold text-ink-2">
          {ended
            ? 'Not connected yet'
            : 'Opens after the event'}
        </span>
      }
    >
      {!ended ? (
        <p className="rounded-2xl bg-paper p-4 text-sm text-ink-2">
          Once the event has taken place, expenses
          can be recorded here.
        </p>
      ) : (
        <>
          <p className="rounded-2xl bg-paper p-4 text-sm text-ink-2">
            Expense records are not available yet.
          </p>

          <ul className="divide-y divide-ink/10">
            <li className="flex justify-between pt-3 font-semibold">
              <span>Total spent</span>

              <span className="font-mono">
                — ILS
              </span>
            </li>
          </ul>

          <div className="mt-4">
            <div className="flex flex-wrap gap-2">
              <input
                className={inputCls + ' min-w-40 flex-1'}
                placeholder="What was it for?"
                aria-label="Expense description"
                disabled
              />

              <input
                className={inputCls + ' w-32 font-mono'}
                type="number"
                min={0}
                step="0.01"
                placeholder="ILS 0.00"
                aria-label="Amount"
                disabled
              />

              <Btn disabled>
                <Plus size={16} />

                Add
              </Btn>
            </div>

            <Btn
              v="ghost"
              className="mt-4"
              disabled
            >
              File expenses
            </Btn>

            <p className="mt-2 text-xs text-ink-2">
              Filing locks the list.
            </p>
          </div>

          <p className="mt-4 flex items-center gap-2 text-xs text-ink-2">
            <Lock size={13} />

            Expense recording is not connected yet.
          </p>
        </>
      )}
    </Panel>
  )
}