import { useState, type ReactNode } from 'react'
import { Lock, ShieldCheck, Wifi } from 'lucide-react'
import { Btn } from './PaymentUI'
import { cx, inputCls } from '../utils/uiStyles'

const digits = (value: string) => value.replace(/\D/g, '')

const fmtCard = (value: string) =>
  digits(value).slice(0, 16).replace(/(.{4})/g, '$1 ').trim()

function fmtExpiry(value: string) {
  const raw = digits(value).slice(0, 4)
  return raw.length > 2 ? `${raw.slice(0, 2)} / ${raw.slice(2)}` : raw
}

type Props = {
  busy: boolean
  price: string
  heading: ReactNode
  children: ReactNode
  error?: string | null
  onDemoFill?: () => void
  onConfirm: () => void
}

function VisaWordmark({ small = false }: { small?: boolean }) {
  return (
    <span className={cx(
      'inline-block -skew-x-6 font-sans font-black italic leading-none tracking-[-0.075em]',
      small ? 'self-end px-[5cqw] text-[5cqw] text-white/90' : 'text-[13cqw]',
    )}>
      VISA
    </span>
  )
}

export default function AnimatedTestCard({
  busy, price, heading, children, error, onDemoFill, onConfirm,
}: Props) {
  const [num, setNum] = useState('')
  const [name, setName] = useState('')
  const [exp, setExp] = useState('')
  const [cvv, setCvv] = useState('')
  const [flipped, setFlipped] = useState(false)
  const [errors, setErrors] = useState<Record<string, string>>({})

  function fillDemoCard() {
    if (busy) return
    setNum(fmtCard('4242424242424242'))
    setName('Demo Cardholder')
    setExp(`12 / ${String(new Date().getFullYear() + 3).slice(-2)}`)
    setCvv('123')
    setFlipped(true)
    setErrors({})
    onDemoFill?.()
  }

  function validateCard() {
    const issues: Record<string, string> = {}
    if (digits(num).length !== 16) issues.num = 'Enter a 16-digit test card number.'
    if (name.trim().length < 2) issues.name = 'Enter a fictional name of at least two characters.'
    const expiry = digits(exp)
    const month = Number(expiry.slice(0, 2))
    const year = 2000 + Number(expiry.slice(2))
    const now = new Date()
    if (expiry.length !== 4 || month < 1 || month > 12) {
      issues.exp = 'Enter a valid expiry month and year.'
    } else if (year < now.getFullYear() ||
      (year === now.getFullYear() && month < now.getMonth() + 1)) {
      issues.exp = 'This test card has expired.'
    }
    if (!/^\d{3,4}$/.test(cvv)) issues.cvv = 'Enter 3 or 4 test digits.'
    return issues
  }

  function confirmPayment() {
    if (busy) return
    const issues = validateCard()
    setErrors(issues)
    if (Object.keys(issues).length) return

    // The parent receives only confirmation, never the test inputs.
    setNum('')
    setName('')
    setExp('')
    setCvv('')
    setFlipped(false)
    onConfirm()
  }

  const groups = num.split(' ')
  const shown = [0, 1, 2, 3].map(i => (groups[i] ?? '').padEnd(4, '•'))
  const face = 'absolute inset-0 isolate flex flex-col justify-between overflow-hidden rounded-3xl bg-[#1f2a5c] text-white shadow-xl ring-1 ring-inset ring-white/15 [backface-visibility:hidden]'

  return (
    <div className="grid grid-cols-1 gap-x-10 gap-y-6 lg:grid-cols-[1.15fr_1fr] lg:grid-rows-[auto_auto_1fr]">
      {heading}
      <aside className="contents lg:sticky lg:top-10 lg:col-start-2 lg:row-span-3 lg:row-start-1 lg:block lg:min-w-0 lg:self-start">
        <div aria-hidden="true" className="@container sticky top-2 z-10 mx-auto aspect-[1.6/1] w-full max-w-[min(32rem,44svh)] [perspective:1000px] lg:static lg:max-w-lg">
          <div className="relative size-full origin-center [transform-style:preserve-3d] motion-safe:transition-transform motion-safe:duration-500 motion-safe:ease-[cubic-bezier(0.42,0,0.22,1)]"
            style={{ transform: flipped ? 'rotateY(-180deg)' : 'rotateY(0deg)' }}
            onTransitionRun={e => {
              if (e.target !== e.currentTarget || e.propertyName !== 'transform') return
              // Lift the rotating face slightly without moving its layout box.
              e.currentTarget.animate(
                [{ translate: '0 0 0' }, { translate: '0 0 22px' }, { translate: '0 0 0' }],
                { duration: 500, easing: 'ease-in-out' },
              )
            }}>
            <div className={cx(face, 'p-[5cqw]')}>
              <div className="absolute -right-10 -top-16 -z-10 size-56 rounded-full bg-rose/30 blur-2xl" />
              <div className="absolute -bottom-[45cqw] -left-[12cqw] -z-10 size-[86cqw] rounded-full border border-lilac/20 bg-plum/25" />
              <div className="flex items-center justify-between">
                <span className="grid h-[7cqw] w-[10cqw] place-items-center rounded-md bg-linear-to-br from-butter via-amber-100 to-butter shadow-sm">
                  <span className="h-3/5 w-1/2 rounded-sm border border-amber-900/40" />
                </span>
                <Wifi size={20} className="rotate-90 text-white/80" />
              </div>
              <VisaWordmark />
              <div className="flex items-end justify-between font-mono text-xs uppercase text-white/80">
                <span className="truncate pr-4">{name || 'Your name'}</span>
                <span className="shrink-0">Test only</span>
              </div>
            </div>
            <div className={cx(face, 'py-[6cqw] [transform:rotateY(180deg)]')}>
              <div className="h-[12cqw] bg-black/85" />
              <VisaWordmark small />
              <div className="px-[5cqw]">
                <p className="whitespace-nowrap font-mono text-[5.4cqw] tracking-[0.12em]">{shown.join(' ')}</p>
                <div className="mt-[4cqw] flex items-end gap-[6cqw] font-mono text-[3.5cqw]">
                  <div className="shrink-0">
                    <span className="block text-[2.5cqw] uppercase tracking-widest text-white/70">Valid thru</span>
                    {exp || 'MM / YY'}
                  </div>
                  <div className="shrink-0">
                    <span className="block text-[2.5cqw] uppercase tracking-widest text-white/70">CVV</span>
                    {cvv || '•••'}
                  </div>
                  <span className="ml-auto truncate font-display italic">{name || 'Your name'}</span>
                </div>
              </div>
            </div>
          </div>
        </div>
        <div className="order-1 rounded-3xl border border-ink/10 bg-card p-6 lg:mt-6">
          {children}
        </div>
      </aside>
      <fieldset disabled={busy} className="grid min-w-0 grid-cols-2 gap-4"
        onFocus={() => {
          if (num) setFlipped(true)
        }}
        onBlur={e => {
          if (!e.currentTarget.contains(e.relatedTarget) && !Object.keys(validateCard()).length) {
            setFlipped(false)
          }
        }}
        onKeyDown={e => {
          if (e.key === 'Enter' && e.target instanceof HTMLInputElement && !e.nativeEvent.isComposing) {
            e.preventDefault()
            if (!Object.keys(validateCard()).length) e.target.blur()
          }
        }}>
        <legend className="sr-only">Test card details</legend>
        {([
          ['num', 'Card number', num, '•••• •••• •••• ••••', (v: string) => setNum(fmtCard(v))],
          ['name', 'Name on card', name, 'Fictional cardholder', setName],
          ['exp', 'Expiry', exp, 'MM / YY', (v: string) => setExp(fmtExpiry(v))],
          ['cvv', 'CVV', cvv, '•••', (v: string) => setCvv(digits(v).slice(0, 4))],
        ] as const).map(([key, label, value, placeholder, update]) => (
          <label key={key} className={cx('block min-w-0', (key === 'num' || key === 'name') && 'col-span-2')}>
            <span className="mb-1.5 block text-sm font-semibold">{label} · Test only</span>
            <input className={cx(inputCls, 'scroll-mt-[32svh]', key !== 'name' && 'font-mono', key === 'num' && 'tracking-wider')}
              autoComplete="off" spellCheck={false} inputMode={key === 'name' ? 'text' : 'numeric'}
              placeholder={placeholder} value={value} aria-invalid={!!errors[key]}
              onChange={e => {
                if (key === 'num' && !num && digits(e.target.value)) setFlipped(true)
                update(e.target.value)
                if (errors[key]) setErrors(previous => ({ ...previous, [key]: '' }))
              }}
            />
            {errors[key] && <span role="alert" className="mt-1.5 block text-sm font-medium text-[#6e1630]">{errors[key]}</span>}
          </label>
        ))}
      </fieldset>
      <div className="order-2">
        {error && <p role="alert" className="mb-4 text-sm font-medium text-[#6e1630]">{error}</p>}
        <Btn type="button" size="lg" className="w-full" disabled={busy} onClick={confirmPayment}>
          <Lock size={16} /> {busy ? 'Processing payment…' : `Pay ${price}`}
        </Btn>
        {onDemoFill && (
          <button type="button" disabled={busy} onClick={fillDemoCard}
            className="mt-4 w-full rounded-xl border border-dashed border-ink/30 px-4 py-3 text-left text-sm text-ink-2 hover:border-ink hover:text-ink">
            <span className="font-semibold text-ink">Demo card.</span> Tap to fill in a test card. No money moves.
          </button>
        )}
        <p className="mt-4 flex items-center gap-2 text-xs text-ink-2">
          <ShieldCheck size={15} className="shrink-0" /> No money moves. Test details are never sent or saved.
        </p>
      </div>
    </div>
  )
}
