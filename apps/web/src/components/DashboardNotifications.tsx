import { Bell, CheckCheck } from 'lucide-react'

export default function DashboardNotifications() {
  return (
    <aside className="lg:sticky lg:top-24 lg:self-start">
      <div className="rounded-3xl border border-ink/10 bg-card p-5">

        <div className="mb-4 flex items-center justify-between gap-3">

          <h2 className="flex items-center gap-2 font-display text-3xl">
            <Bell size={20} className="text-rose" />
            Notifications
          </h2>

          <button
            type="button"
            disabled
            title="Notifications will be available in a future sprint."
            className="inline-flex items-center gap-1.5 text-sm font-semibold text-ink-2 disabled:cursor-not-allowed disabled:opacity-40"
          >
            <CheckCheck size={16} />
            Read all
          </button>

        </div>

        <div className="mb-4 flex gap-2">

          <button
            type="button"
            disabled
            className="rounded-full bg-ink px-3.5 py-1.5 text-sm font-semibold text-paper"
          >
            All
          </button>

          <button
            type="button"
            disabled
            className="rounded-full bg-paper-2 px-3.5 py-1.5 text-sm font-semibold opacity-60"
          >
            Unread
          </button>

        </div>

        <div className="rounded-2xl bg-paper p-6 text-center text-sm text-ink-2">

          <Bell
            size={24}
            className="mx-auto mb-3 text-ink-2/40"
          />

          <p className="font-semibold">
            Notifications
          </p>

          <p className="mt-2 leading-relaxed">
            Your membership, payment and event notifications
            will appear here when the notification system
            becomes available.
          </p>

        </div>

      </div>
    </aside>
  )
}