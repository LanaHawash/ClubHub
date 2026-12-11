import {
  useRef,
  useState,
  type FormEvent,
  type ReactNode,
} from 'react'

import {
  ArrowLeft,
  BadgeCheck,
  Lock,
  ShieldCheck,
  Wifi,
} from 'lucide-react'

import { Btn, Eyebrow } from '../components/PaymentUI'
import { cx, inputCls } from '../utils/uiStyles'

import {
  initiateOnlinePayment,
} from '../api/membership'

import type {
  MembershipCheckout,
  OnlinePaymentResponse,
} from '../api/membership.types'

type PaymentProps = {
  checkout: MembershipCheckout

  accessToken: string

  onBack: () => void

  onProcessing: (
    result: OnlinePaymentResponse,
  ) => void
}

const digits = (v: string) =>
  v.replace(/\D/g, '')

const fmtCard = (v: string) =>
  digits(v)
    .slice(0, 16)
    .replace(/(.{4})/g, '$1 ')
    .trim()

export default function Payment({
  checkout,

  accessToken,

  onBack,

  onProcessing,
}: PaymentProps) {
  const [num, setNum] =
    useState('')

  const [name, setName] =
    useState('')

  const [exp, setExp] =
    useState('')

  const [cvc, setCvc] =
    useState('')

  const [errs, setErrs] =
    useState<Record<string, string>>({})

  const [busy, setBusy] =
    useState(false)

  const [requestError, setRequestError] =
    useState<string | null>(null)

  const submittingRef =
    useRef(false)

  const price =
    `${Number(checkout.amount).toLocaleString('en-US', {
      minimumFractionDigits: 0,
      maximumFractionDigits: 2,
    })} ${checkout.currency}`

  const title =
    checkout.clubName

  function fillDemoCard() {
    if (busy) return

    setNum('4242 4242 4242 4242')

    setName('Demo Cardholder')

    setExp(
      `12 / ${String(
        new Date().getFullYear() + 3,
      ).slice(-2)}`,
    )

    setCvc('123')

    setErrs({})

    setRequestError(null)
  }

 function validate() {
  const e: Record<string, string> = {}

  const cardNumber = digits(num)

  if (cardNumber.length !== 16) {
    e.num = 'Enter a 16-digit test card number.'
  }

  if (name.trim().length < 2) {
    e.name = 'Enter the name on the card.'
  }

  const expiry = digits(exp)

  if (expiry.length !== 4) {
    e.exp = 'Enter a valid expiry date.'
  } else {
    const month = Number(expiry.slice(0, 2))
    const year = 2000 + Number(expiry.slice(2))

    const now = new Date()

    const currentMonth = now.getMonth() + 1
    const currentYear = now.getFullYear()

    if (month < 1 || month > 12) {
      e.exp = 'Enter a valid expiry month.'
    } else if (
      year < currentYear ||
      (year === currentYear && month < currentMonth)
    ) {
      e.exp = 'This card has expired.'
    }
  }

  if (!/^\d{3,4}$/.test(cvc)) {
    e.cvc = 'Enter a valid CVC.'
  }

  return e
}

  async function submit(
    ev: FormEvent<HTMLFormElement>,
  ) {
    ev.preventDefault()

    if (submittingRef.current) {
      return
    }

    const e = validate()

    setErrs(e)

    if (Object.keys(e).length) {
      return
    }

    submittingRef.current = true

    setBusy(true)

    setRequestError(null)

    try {
      /*
       * The simulated provider does not accept
       * real card credentials.
       *
       * Only the application ID is submitted.
       * The backend determines the amount.
       */
      const result =
        await initiateOnlinePayment(
          accessToken,

          checkout.applicationId,
        )

      setNum('')
      setName('')
      setExp('')
      setCvc('')

      onProcessing(result)
    } catch (error) {
      setRequestError(
        error instanceof Error
          ? error.message
          : 'Unable to initiate payment.',
      )
    } finally {
      submittingRef.current = false

      setBusy(false)
    }
  }

  const brand =
    digits(num).startsWith('4')
      ? 'VISA'
      : digits(num).startsWith('5')
        ? 'MC'
        : 'CARD'

  const groups =
    fmtCard(num).split(' ')

  const shown =
    [0, 1, 2, 3].map(
      i => (groups[i] ?? '').padEnd(4, '•'),
    )

  return (
    <div className="mx-auto max-w-6xl px-5 pb-24 pt-10 sm:px-8">

      <button
        type="button"
        disabled={busy}
        onClick={onBack}
        className="mb-8 inline-flex items-center gap-2 text-sm font-semibold text-ink-2 hover:text-ink"
      >
        <ArrowLeft size={16} />
        Cancel and go back
      </button>

      <div className="grid gap-10 lg:grid-cols-[1.15fr_1fr]">

        <form
          onSubmit={submit}
          noValidate
          className="anim-rise"
        >

          <Eyebrow className="mb-3 text-rose opacity-100">
            Secure checkout
          </Eyebrow>

          <h1 className="font-display text-5xl leading-none sm:text-6xl">
            Card details.
          </h1>

          <p className="mt-3 text-ink-2">
  Enter your test card details to pay {price}.
  Do not enter real card details.
</p>

          <div className="mt-8 space-y-4">

            <Field
              label="Card number"
              err={errs.num}
            >
              <input
  className={inputCls + ' font-mono tracking-wider'}
  inputMode="numeric"
  autoComplete="off"
  placeholder="1234 5678 9012 3456"
  value={num}
  onChange={e => setNum(fmtCard(e.target.value))}
  disabled={busy}
/>
            </Field>

            <Field
              label="Name on card"
              err={errs.name}
            >
              <input
  className={inputCls}
  autoComplete="off"
  value={name}
  onChange={e => setName(e.target.value)}
  disabled={busy}
/>
            </Field>

            <div className="grid grid-cols-2 gap-4">

              <Field
                label="Expiry"
                err={errs.exp}
              >
                <input
  className={inputCls + ' font-mono'}
  inputMode="numeric"
  autoComplete="off"
  placeholder="MM / YY"
  value={exp}
  onChange={e => {
    const value = digits(e.target.value).slice(0, 4)

    setExp(
      value.length > 2
        ? `${value.slice(0, 2)} / ${value.slice(2)}`
        : value,
    )
  }}
  disabled={busy}
/>
              </Field>

              <Field
                label="CVC"
                err={errs.cvc}
              >
                <input
  className={inputCls + ' font-mono'}
  inputMode="numeric"
  autoComplete="off"
  placeholder="123"
  maxLength={4}
  value={cvc}
  onChange={e => {
    setCvc(digits(e.target.value).slice(0, 4))
  }}
  disabled={busy}
/>
              </Field>

            </div>

          </div>

          {requestError && (
            <p
              role="alert"
              className="mt-4 text-sm font-medium text-[#6e1630]"
            >
              {requestError}
            </p>
          )}

          <Btn
            type="submit"
            size="lg"
            className="mt-7 w-full"
            disabled={busy}
          >
            {busy
              ? 'Processing payment…'
              : (
                <>
                  <Lock size={16} />
                  Pay {price}
                </>
              )}
          </Btn>

          <button
            type="button"
            disabled={busy}
            onClick={fillDemoCard}
            className="mt-4 w-full rounded-xl border border-dashed border-ink/30 px-4 py-3 text-left text-sm text-ink-2 hover:border-ink hover:text-ink"
          >
            <span className="font-semibold text-ink">
              Demo card.
            </span>
            {' '}Tap to fill in a test card. No money moves.
          </button>

        </form>

        <aside className="lg:sticky lg:top-24 lg:self-start">

          <div
            className={cx(
              'relative isolate aspect-[1.6/1] overflow-hidden rounded-3xl bg-plum p-6 text-white shadow-xl transition-colors',
              brand === 'VISA' && 'bg-[#1f2a5c]',
              brand === 'MC' && 'bg-[#3d1020]',
            )}
          >

            <div className="absolute -right-10 -top-16 -z-10 size-56 rounded-full bg-rose/30 blur-2xl" />

            <div className="flex items-center justify-between">

              <span className="h-8 w-11 rounded-md bg-butter/90" />

              <span className="flex items-center gap-3 font-mono text-xs tracking-widest text-white/70">
                <Wifi
                  size={18}
                  className="rotate-90"
                />
                {brand}
              </span>

            </div>

            <p className="mt-8 font-mono text-xl tracking-[0.12em] sm:text-2xl">
              {shown.join(' ')}
            </p>

            <div className="mt-6 flex items-end justify-between font-mono text-xs uppercase text-white/80">

              <span className="truncate pr-4">
                {name || 'Your name'}
              </span>

              <span>
                {exp || 'MM / YY'}
              </span>

            </div>

          </div>

          <div className="mt-6 rounded-3xl border border-ink/10 bg-card p-6">

            <Eyebrow>
              Order summary
            </Eyebrow>

            <h2 className="mt-2 font-display text-3xl leading-tight">
              {title}
            </h2>

            <p className="mt-1 flex items-center gap-2 text-sm text-ink-2">

              <BadgeCheck size={15} />

              {checkout.feeType === 'RENEWAL'
                ? 'Renewal'
                : 'First-time'}

              {' '}membership · valid for one year

            </p>

            <div className="mt-5 flex items-end justify-between border-t border-ink/10 pt-4">

              <span className="text-sm text-ink-2">
                Total due today
              </span>

              <span className="font-display text-5xl leading-none">
                {price}
              </span>

            </div>

          </div>

          <p className="mt-4 flex items-center gap-2 text-xs text-ink-2">

            <ShieldCheck size={15} />

            Demo environment. No real card details collected.

          </p>

        </aside>

      </div>

    </div>
  )
}

function Field({
  label,

  err,

  children,
}: {
  label: string
  err?: string
  children: ReactNode
}) {
  return (
    <label className="block">

      <span className="mb-1.5 block text-sm font-semibold">
        {label}
      </span>

      {children}

      {err && (
        <span
          role="alert"
          className="mt-1.5 block text-sm font-medium text-[#6e1630]"
        >
          {err}
        </span>
      )}

    </label>
  )
}