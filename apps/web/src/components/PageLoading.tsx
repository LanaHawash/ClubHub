import { Component, type ReactNode } from 'react'
import { cx } from '../utils/uiStyles'
import Mini from './Mini'
import { WindowButton } from './WindowParts'

export type LoadingPage = 'home' | 'clubs' | 'club' | 'events' | 'dashboard' | 'profile' | 'staff' | 'plain'

function Bone({ className, dark }: { className?: string; dark?: boolean }) {
  return <span className={cx('bone block rounded-2xl', dark && 'bone-dark', className)} />
}

/** The whole block is one "Loading" message; its shapes are only for the eye. */
function Waiting({ children, label = 'Loading', className }: {
  children: ReactNode
  label?: string
  className?: string
}) {
  return (
    <div role="status" className={cx('waiting', className)}>
      <span className="sr-only">{label}</span>
      <div aria-hidden="true">{children}</div>
    </div>
  )
}

export function WaitingClubs({ count = 6, className }: { count?: number; className?: string }) {
  return (
    <Waiting label="Loading clubs" className={className}>
      <div className="grid gap-5 sm:grid-cols-2 lg:grid-cols-3">
        {Array.from({ length: count }, (_, index) => (
          <div key={index} className={cx('rounded-3xl border border-ink/10 bg-card p-5', index > 2 && 'max-sm:hidden')}>
            <Bone className="size-[74px] rounded-[22px]" />
            <Bone className="mt-4 h-6 w-3/5" />
            <Bone className="mt-3 h-3.5 w-4/5" />
            <Bone className="mt-3 h-3.5 w-2/5" />
          </div>
        ))}
      </div>
    </Waiting>
  )
}

export function WaitingRows({ count = 4, className, label = 'Loading events' }: {
  count?: number
  className?: string
  label?: string
}) {
  return (
    <Waiting label={label} className={className}>
      <div className="grid gap-3.5">
        {Array.from({ length: count }, (_, index) => (
          <div key={index} className="flex items-center gap-4 rounded-3xl border border-ink/10 bg-card p-5">
            <Bone className="size-[74px] shrink-0 rounded-[20px]" />
            <div className="min-w-0 flex-1">
              <Bone className="h-6 w-3/5" />
              <Bone className="mt-3 h-3.5 w-2/5" />
            </div>
          </div>
        ))}
      </div>
    </Waiting>
  )
}

export function WaitingEventCards({ className }: { className?: string }) {
  return (
    <Waiting label="Loading events" className={className}>
      <div className="grid gap-5 md:grid-cols-3">
        {[0, 1, 2].map(index => (
          <div key={index} className={cx('overflow-hidden rounded-3xl border border-ink/10 bg-card', index > 0 && 'max-md:hidden')}>
            <Bone className="h-40 rounded-none" />
            <div className="p-5">
              <Bone className="h-5 w-1/3" />
              <Bone className="mt-3 h-6 w-3/4" />
              <Bone className="mt-3 h-3.5 w-1/2" />
            </div>
          </div>
        ))}
      </div>
    </Waiting>
  )
}

export function PageWaiting({ page }: { page: LoadingPage }) {
  const inner = 'mx-auto max-w-7xl px-5 sm:px-8'
  if (page === 'home') {
    return (
      <div className={cx(inner, 'pb-24 pt-10')}>
        <Waiting label="Loading page"><Bone className="h-[300px] rounded-[32px]" /></Waiting>
        <WaitingEventCards className="mt-6" />
      </div>
    )
  }
  if (page === 'clubs') {
    return (
      <div className={cx(inner, 'pb-24 pt-14')}>
        <Waiting label="Loading page">
          <Bone className="h-16 w-2/3 max-w-xl" />
          <div className="mt-10 flex gap-3">
            {[0, 1, 2].map(index => <Bone key={index} className="h-10 w-28 rounded-full" />)}
          </div>
        </Waiting>
        <WaitingClubs className="mt-10" />
      </div>
    )
  }
  if (page === 'events') {
    return (
      <div className={cx(inner, 'pb-24 pt-14')}>
        <Waiting label="Loading page"><Bone className="mb-10 h-16 w-1/2 max-w-md" /></Waiting>
        <WaitingRows />
      </div>
    )
  }
  if (page === 'dashboard' || page === 'staff') {
    return (
      <div className={page === 'staff' ? 'mx-auto max-w-[66rem]' : cx(inner, 'pb-24 pt-12')}>
        <Waiting label="Loading page">
          <div className="flex items-center gap-5">
            {page === 'dashboard' && <Bone className="size-20 shrink-0 rounded-full" />}
            <Bone className="h-14 w-2/3 max-w-sm" />
          </div>
          <div className="mt-8 grid grid-cols-2 gap-3.5 lg:grid-cols-4">
            {[0, 1, 2, 3].map(index => <Bone key={index} className="h-32 rounded-3xl" />)}
          </div>
          <div className="mt-6 grid gap-5 lg:grid-cols-3">
            {[0, 1, 2].map(index => (
              <Bone key={index} className={cx('h-48 rounded-3xl', index > 0 && 'max-lg:hidden')} />
            ))}
          </div>
        </Waiting>
      </div>
    )
  }
  if (page === 'profile' || page === 'club') {
    return (
      <Waiting label="Loading page">
        <div className={cx('bg-plum', page === 'profile' ? 'py-10' : 'py-14')}>
          <div className={inner}>
            {page === 'profile' ? (
              <>
                <Bone dark className="mx-auto h-64 w-52 rounded-[28px]" />
                <Bone dark className="mx-auto mt-5 h-10 w-64 max-w-full" />
              </>
            ) : (
              <>
                <Bone dark className="h-14 w-2/3 max-w-lg" />
                <Bone dark className="mt-5 h-4 w-4/5 max-w-2xl" />
              </>
            )}
          </div>
        </div>
        <div className={cx(inner, 'grid gap-5 pb-24 pt-8 md:grid-cols-2')}>
          <Bone className="h-52 rounded-3xl" />
          <Bone className="h-52 rounded-3xl" />
        </div>
      </Waiting>
    )
  }
  return (
    <Waiting label="Loading page" className="mx-auto w-full max-w-md px-5 py-16">
      <Bone className="h-12 w-2/3" />
      <Bone className="mt-8 h-12" />
      <Bone className="mt-4 h-12" />
      <Bone className="mt-4 h-12 w-1/2 rounded-full" />
    </Waiting>
  )
}

/** Says what is missing and offers another try. */
export function LoadProblem({ what = 'this page', onRetry, className }: {
  what?: string
  onRetry: () => void
  className?: string
}) {
  return (
    <div role="alert" className={cx('flex flex-col items-center px-5 py-10 text-center', className)}>
      <Mini name="telescope" className="w-44" />
      <h2 className="mt-3 font-display text-4xl leading-tight">We could not load {what}</h2>
      <p className="mb-5 mt-2 text-ink-2">Check your connection and try again.</p>
      <WindowButton onClick={onRetry}>Try again</WindowButton>
    </div>
  )
}

/** Catches a page that could not be fetched, without losing the nav bar. */
export class PageBoundary extends Component<
  { children: ReactNode; onRetry: () => void },
  { failed: boolean }
> {
  state = { failed: false }

  static getDerivedStateFromError() {
    return { failed: true }
  }

  render() {
    if (!this.state.failed) return this.props.children
    return <LoadProblem onRetry={this.props.onRetry} className="py-20" />
  }
}
