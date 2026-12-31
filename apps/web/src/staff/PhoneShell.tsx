import { type ReactNode, useState } from 'react'
import { Bell, ChevronRight, Ellipsis, Mail, type LucideIcon } from 'lucide-react'
import { Modal } from '../components/PaymentUI'
import { WindowBody, WindowHead } from '../components/WindowParts'
import { cx } from '../utils/uiStyles'

function Count({ value, className }: { value?: number | null; className?: string }) {
  if (!value || value < 0) return null
  return (
    <span
      aria-hidden="true"
      className={cx('absolute min-w-5 rounded-full bg-rose px-1 text-center text-xs font-bold leading-5 text-white', className)}
    >
      {value > 99 ? '99+' : value}
    </span>
  )
}

function withCount(label: string, value: number | null | undefined, what: string) {
  return value ? `${label}, ${value} ${what}` : label
}

/** The bar at the top of the staff pages on a phone: who you are, the bell and the letter. */
export function PhoneTop({ badge, name, dark, current, unreadNotifications, unreadMessages, onNotifications, onMessages }: {
  badge: ReactNode
  name: string
  dark?: boolean
  current?: 'notifications' | 'messages'
  unreadNotifications?: number | null
  unreadMessages?: number | null
  onNotifications: () => void
  onMessages: () => void
}) {
  const icons = [
    ['notifications', 'Notifications', Bell, unreadNotifications, onNotifications],
    ['messages', 'Messages', Mail, unreadMessages, onMessages],
  ] as const
  return (
    <header className={cx(
      'sticky top-0 z-40 flex h-[72px] items-center gap-3 px-4 lg:hidden',
      dark ? 'bg-ink text-paper' : 'border-b border-ink/10 bg-paper-2',
    )}>
      {badge}
      <p className="min-w-0 flex-1 truncate font-display text-[22px] leading-tight">{name}</p>
      {icons.map(([key, label, Icon, unread, onClick]) => (
        <button
          key={key}
          type="button"
          onClick={onClick}
          aria-label={withCount(label, unread, 'unread')}
          aria-current={current === key ? 'page' : undefined}
          className={cx(
            'relative grid size-11 shrink-0 place-items-center rounded-full transition focus-visible:outline-2 focus-visible:outline-rose',
            current === key
              ? dark ? 'bg-paper text-ink' : 'bg-ink text-paper'
              : dark ? 'hover:bg-paper/10' : 'hover:bg-ink/10',
          )}
        >
          <Icon size={20} aria-hidden="true" />
          <Count value={unread} className="right-0 top-0" />
        </button>
      ))}
    </header>
  )
}

type BarItem = {
  key: string
  label: string
  Icon: LucideIcon
  active?: boolean
  count?: number | null
  /** Read after the number, e.g. "pending approvals". */
  countLabel?: string
  onClick: () => void
}

/** The main menu under the thumb. Whatever does not fit is one tap away in More. */
export function PhoneMenu({ label, items, more }: {
  label: string
  items: BarItem[]
  more: BarItem[]
}) {
  const [open, setOpen] = useState(false)
  const button = (active?: boolean) => cx(
    'relative flex min-h-[54px] flex-col items-center justify-center gap-1 rounded-2xl px-0.5 text-xs font-semibold transition focus-visible:outline-2 focus-visible:outline-rose',
    active ? 'bg-plum text-paper' : 'text-[#353e57] hover:bg-ink/5',
  )
  return (
    <>
      <nav
        aria-label={label}
        style={{ gridTemplateColumns: `repeat(${items.length + 1}, minmax(0, 1fr))` }}
        className="fixed inset-x-0 bottom-0 z-40 grid gap-1 border-t border-ink/10 bg-card px-2 pb-[max(8px,env(safe-area-inset-bottom))] pt-2 lg:hidden"
      >
        {items.map(({ key, label: text, Icon, active, count, countLabel = '', onClick }) => (
          <button
            key={key}
            type="button"
            onClick={onClick}
            aria-label={withCount(text, count, countLabel)}
            aria-current={active ? 'page' : undefined}
            className={button(active)}
          >
            <Icon size={20} aria-hidden="true" />
            <span className="max-w-full truncate">{text}</span>
            <Count value={count} className="left-[calc(50%+4px)] top-0.5" />
          </button>
        ))}
        <button
          type="button"
          aria-haspopup="dialog"
          aria-expanded={open}
          onClick={() => setOpen(true)}
          className={button(open || more.some(item => item.active))}
        >
          <Ellipsis size={20} aria-hidden="true" />
          More
        </button>
      </nav>
      <Modal open={open} flush labelledBy="more-title" onClose={() => setOpen(false)}>
        <WindowHead id="more-title" title="More" />
        <WindowBody>
          {more.map(({ key, label: text, Icon, active, onClick }) => (
            <button
              key={key}
              type="button"
              aria-current={active ? 'page' : undefined}
              onClick={() => {
                setOpen(false)
                onClick()
              }}
              className="flex min-h-[58px] w-full items-center gap-3.5 border-t border-ink/10 text-left text-base font-semibold"
            >
              <Icon size={19} aria-hidden="true" />
              <span className="flex-1">{text}</span>
              <ChevronRight size={17} aria-hidden="true" />
            </button>
          ))}
        </WindowBody>
      </Modal>
    </>
  )
}
