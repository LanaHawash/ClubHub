import {
  useCallback,
  useRef,
  useState,
} from 'react'

import {
  Lock,
  Plus,
  Pencil,
  Trash2,
} from 'lucide-react'
import { useConfirmation } from '../components/ConfirmationProvider'
import { EventApiError } from '../api/events'

import type {
  ManagementEvent,
} from '../api/events.types'

import type {
  EventExpense,
  EventExpenseList,
  EventExpenseWindowState,
} from '../api/eventFinances.types'

import {
  getEventExpenses,
  createEventExpense,
  updateEventExpense,
  deleteEventExpense,
  fileEventExpenses,
} from '../api/eventFinances'

import {
  useEventAdminResource,
} from '../hooks/useEventAdminResource'

import {
  formatFinanceAmount,
  formatFinanceDateTime,
} from '../utils/financeFormatting'

import {
  validateEventExpense,
} from '../utils/eventExpenseValidation'

import { Btn, Panel } from './EventAdminUI'
import { inputCls } from '../utils/uiStyles'

type Props = {
  accessToken: string
  event: ManagementEvent
  onChanged?: () => void

  /** Uses the simpler club admin wording. */
  simple?: boolean
}

const windowMessages: Record<
  EventExpenseWindowState,
  string
> = {
  UNAVAILABLE:
    'Expense management is unavailable for this event.',

  NOT_OPEN:
    'Expenses can be recorded after the event concludes.',

  OPEN:
    'Expenses can be recorded until the filing deadline.',

  FILED:
    'Expenses have been filed. The expense list is locked.',

  CLOSED:
    'The seven-day expense recording window has ended.',
}

const simpleStates: Record<EventExpenseWindowState, string> = {
  UNAVAILABLE: '',
  NOT_OPEN: 'Opens after the event',
  OPEN: 'Open',
  FILED: 'Submitted, final',
  CLOSED: 'Closed',
}

export default function EventExpensesPanel({
  accessToken,
  event,
  onChanged,
  simple = false,
}: Props) {
  const confirmAction = useConfirmation()

  const [label, setLabel] = useState('')
  const [amount, setAmount] = useState('')

  const [editing, setEditing] =
    useState<EventExpense | null>(null)

  const [editingSnapshot, setEditingSnapshot] =
    useState<string | null>(null)

  const [busy, setBusy] = useState(false)

  const [actionError, setActionError] =
    useState<string | null>(null)

  const [success, setSuccess] =
    useState<string | null>(null)

  const actionLock = useRef(false)

  const load = useCallback(
    (signal: AbortSignal) =>
      getEventExpenses(
        accessToken,
        event.id,
        signal,
      ),
    [accessToken, event.id],
  )

  const {
    data,
    loading,
    error,
    refresh,
 } = useEventAdminResource<EventExpenseList>(
    JSON.stringify([
      accessToken,
      event.id,
      'expenses',
    ]),
    load,
  )

  const expenseWindow = data?.expenseWindow

  const canManage =
    data?.access === 'PRIMARY_ADMIN' &&
    expenseWindow?.canManageExpenses === true

  const canFile =
    data?.access === 'PRIMARY_ADMIN' &&
    expenseWindow?.canFileExpenses === true

  function resetForm() {
    setLabel('')
    setAmount('')
    setEditing(null)
    setEditingSnapshot(null)
  }

  function startEditing(expense: EventExpense) {
    if (!data || !canManage || busy) return

    setEditing(expense)
    setEditingSnapshot(data.snapshot)
    setLabel(expense.label)
    setAmount(expense.amount)
    setActionError(null)
    setSuccess(null)
  }

  async function execute(
    action: () => Promise<unknown>,
    message: string,
  ) {
    if (actionLock.current) return

    actionLock.current = true
    setBusy(true)
    setActionError(null)
    setSuccess(null)

    try {
      await action()

      resetForm()
      setSuccess(message)

      refresh()
      onChanged?.()
    } catch (cause) {
      if (
        cause instanceof EventApiError &&
        cause.code === 'EXPENSE_SNAPSHOT_CHANGED'
      ) {
        setActionError(
          'The expense list was changed in another session. Review the updated expenses before trying again.',
        )

        if (editing) {
          resetForm()
        }
      } else {
        setActionError(
          cause instanceof Error
            ? cause.message
            : 'Unable to complete this expense operation.',
        )
      }

      refresh()
      onChanged?.()
    } finally {
      actionLock.current = false
      setBusy(false)
    }
  }

  async function saveExpense() {
    const validation = validateEventExpense(
      label,
      amount,
    )

    if (validation) {
      setActionError(validation)
      return
    }

    if (!canManage || !data || busy) return

    const expectedSnapshot = editing
      ? editingSnapshot
      : data.snapshot

    if (!expectedSnapshot) {
      setActionError(
        'Refresh the expense list before continuing.',
      )
      return
    }

    const input = {
      label: label.trim(),
      amount: amount.trim(),
    }

    await execute(
      async () => {
        if (editing) {
          await updateEventExpense(
            accessToken,
            event.id,
            editing.id,
            input,
            expectedSnapshot,
          )
        } else {
          await createEventExpense(
            accessToken,
            event.id,
            input,
            expectedSnapshot,
          )
        }
      },

      editing
        ? 'Expense updated.'
        : 'Expense added.',
    )
  }

  async function removeExpense(
    expense: EventExpense,
  ) {
    if (!canManage || !data || busy) return

    const expectedSnapshot = data.snapshot

   if (
  !(await confirmAction(`${expense.label} comes off your list.`, {
    kind: 'care',
    character: 'purse',
    title: 'Delete this expense?',
    cancelLabel: 'Keep it',
    confirmLabel: 'Delete expense',
    name: expense.label,
  }))
) {
  return
}

if (actionLock.current) return

    await execute(
      () =>
        deleteEventExpense(
          accessToken,
          event.id,
          expense.id,
          expectedSnapshot,
        ),

      'Expense deleted.',
    )
  }

  async function submitExpenses() {
    if (
      !canFile ||
      !data ||
      busy ||
      editing !== null ||
      label.trim() !== '' ||
      amount.trim() !== ''
    ) {
      return
    }

    const expectedSnapshot = data.snapshot

   if (
  !(await confirmAction('Check the list once more. This is the final record for the event.', {
    kind: 'ask',
    character: 'money',
    title: 'Finish expenses?',
    points: [['lock', 'You cannot add, edit or delete expenses after this.']],
    cancelLabel: 'Check again',
    confirmLabel: 'Finish expenses',
  }))
) {
  return
}

if (actionLock.current) return

    await execute(
      () =>
        fileEventExpenses(
          accessToken,
          event.id,
          expectedSnapshot,
        ),

      'Expenses filed successfully.',
    )
  }

  return (
    <Panel
      className="mt-6"
      title={simple ? 'What the club spent' : 'Expenses'}
      action={
        <span className="text-sm font-semibold text-ink-2">
          {expenseWindow
            ? simple
              ? simpleStates[expenseWindow.state]
              : expenseWindow.state.replaceAll('_', ' ')
            : 'Loading'}
        </span>
      }
    >
      {loading && (
        <p role="status" className="text-sm text-ink-2">
          Loading expenses...
        </p>
      )}

      {error && (
        <div className="mb-4 rounded-xl bg-rose-soft/40 p-3">
          <p role="alert" className="text-sm text-rose">
            {error}
          </p>

          <Btn
            v="ghost"
            size="sm"
            onClick={refresh}
          >
            Retry
          </Btn>
        </div>
      )}

      {actionError && (
        <p
          role="alert"
          className="mb-4 rounded-xl bg-rose-soft/40 p-3 text-sm text-rose"
        >
          {actionError}
        </p>
      )}

      {success && (
        <p
          role="status"
          className="mb-4 rounded-xl bg-mint/60 p-3 text-sm"
        >
          {success}
        </p>
      )}

      {data && !error && expenseWindow && (
        <>
          <div className="mb-4 rounded-2xl bg-paper p-4">
            <p className="text-sm">
              {windowMessages[expenseWindow.state]}
            </p>

            {expenseWindow.opensAt && (
              <p className="mt-2 text-xs text-ink-2">
                Opens: {formatFinanceDateTime(
                  expenseWindow.opensAt,
                )}
              </p>
            )}

            {expenseWindow.closesAt && (
              <p className="mt-1 text-xs text-ink-2">
                Deadline: {formatFinanceDateTime(
                  expenseWindow.closesAt,
                )}
              </p>
            )}

            {expenseWindow.filedAt && (
              <p className="mt-1 text-xs text-ink-2">
                Filed: {formatFinanceDateTime(
                  expenseWindow.filedAt,
                )}
              </p>
            )}

            {data.access !== 'PRIMARY_ADMIN' && (
              <p className="mt-2 flex items-center gap-2 text-xs text-ink-2">
                <Lock size={14} />
                Read-only financial access.
              </p>
            )}
          </div>

          {data.items.length === 0 && (
            <p className="rounded-2xl bg-paper p-4 text-sm text-ink-2">
              No expenses recorded.
            </p>
          )}

          <ul className="divide-y divide-ink/10">
            {data.items.map(expense => (
              <li
                key={expense.id}
                className="flex flex-wrap items-center gap-3 py-2.5"
              >
                <div className="min-w-0 flex-1">
                  <p className="break-words">
                    {expense.label}
                  </p>

                  <p className="mt-1 text-xs text-ink-2">
                    {formatFinanceDateTime(
                      expense.updatedAt,
                    )}
                  </p>
                </div>

                <div className="flex max-w-full flex-wrap items-center gap-2">
                  <span className="min-w-0 break-words font-mono">
                    {formatFinanceAmount(
                      expense.amount,
                      expense.currency,
                    )}
                  </span>

                  {canManage && (
                    <>
                      <Btn
                        size="sm"
                        v="ghost"
                        disabled={
                          busy ||
                          editing !== null ||
                          label.trim() !== '' ||
                          amount.trim() !== ''
                        }
                        onClick={() => startEditing(expense)}
                      >
                        <Pencil size={14} />
                        Edit
                      </Btn>

                      <Btn
                        size="sm"
                        v="ghost"
                        disabled={
                          busy ||
                          editing !== null ||
                          label.trim() !== '' ||
                          amount.trim() !== ''
                        }
                        onClick={() => void removeExpense(expense)}
                      >
                        <Trash2 size={14} />
                        Delete
                      </Btn>
                    </>
                  )}
                </div>
              </li>
            ))}
            <li className="flex flex-wrap justify-between gap-2 pt-3 font-semibold">
              <span>Total spent</span>
              <span className="min-w-0 break-words font-mono">
                {formatFinanceAmount(
                  data.total,
                  data.currency,
                )}
              </span>
            </li>
          </ul>

          {canManage && (
            <form
              className="mt-4 flex flex-wrap items-end gap-2"
              onSubmit={submit => {
                submit.preventDefault()
                void saveExpense()
              }}
            >
              <label className="min-w-40 max-w-full flex-1 text-sm">
                <span className="sr-only">Expense description</span>

                <input
                  className={`${inputCls} mt-1 w-full`}
                  value={label}
                  maxLength={255}
                  required
                  disabled={busy}
                  placeholder="What was it for?"
                  onChange={e => setLabel(e.target.value)}
                />
              </label>

              <label className="w-32 max-w-full text-sm">
                <span className="sr-only">Amount (ILS)</span>

                <input
                  className={`${inputCls} mt-1 w-full font-mono`}
                  value={amount}
                  inputMode="decimal"
                  required
                  disabled={busy}
                  placeholder="ILS 0.00"
                  onChange={e => setAmount(e.target.value)}
                />
              </label>
              <div className="flex flex-wrap gap-2">
                <Btn
                  type="submit"
                  disabled={busy}
                >
                  <Plus size={16} />
                  {editing ? 'Save changes' : 'Add'}
                </Btn>

                {(
                  editing ||
                  label.trim() !== '' ||
                  amount.trim() !== ''
                ) && (
                  <Btn
                    type="button"
                    v="ghost"
                    disabled={busy}
                    onClick={resetForm}
                  >
                    {editing ? 'Cancel edit' : 'Clear form'}
                  </Btn>
                )}
              </div>
            </form>
          )}

          {canFile && (
            <div className="mt-4">
              <Btn
                v="ghost"
                disabled={
                  busy ||
                  editing !== null ||
                  label.trim() !== '' ||
                  amount.trim() !== ''
                }
                onClick={() => void submitExpenses()}
              >
                <Lock size={15} />
                {data.items.length ? 'File expenses' : 'File with no expenses'}
              </Btn>

              <p className="mt-2 text-xs text-ink-2">
                Filing permanently locks the expense list.
                Save or clear any unfinished expense before filing.
                Review every recorded expense before submitting.
              </p>
            </div>
          )}
        </>
      )}
    </Panel>
  )
}
