import { Btn } from './FigmaUI'
import { ClubTile, NothingHere } from './DashboardParts'
import { formatPaymentDay } from '../utils/membershipPaymentCards'
import { cx } from '../utils/uiStyles'

/** Something that still needs the student, or that they are waiting for. */
export type Bill = {
  key: string
  state: 'pay' | 'confirming' | 'failed' | 'refund'
  club: { id: string; name: string }
  title: string
  about: string
  amount: string
  currency: string
  line: string
  action?: { label: string; onClick: () => void }
  more: { label: string; onClick: () => void }
}

/** Something that is settled. */
export type Receipt = {
  key: string
  stamp: 'Paid' | 'Refunded' | 'Expired' | 'Cancelled'
  club: { id: string; name: string }
  title: string
  about: string
  amount: string
  currency: string
  method: string
  /** ISO time of the moment printed on the receipt. */
  date: string | null
  more: { label: string; onClick: () => void }
}

const billStates = {
  pay: { label: 'To pay', chip: 'bg-butter text-ink', card: 'border-ink/40 bg-[#fff8dc]' },
  confirming: { label: 'Being confirmed', chip: 'bg-lilac text-plum', card: 'border-ink/40 bg-[#f1f4fb]' },
  failed: { label: 'Did not go through', chip: 'bg-rose text-white', card: 'border-rose bg-[#fbeff2]' },
  refund: { label: 'Money coming back', chip: 'bg-lilac text-plum', card: 'border-ink/40 bg-[#f1f4fb]' },
}

const stamps = {
  Paid: { color: 'text-[#1d6b4f]', size: 'text-[26px]', when: 'Paid on' },
  Refunded: { color: 'text-[#2a4a86]', size: 'text-[19px]', when: 'Returned' },
  Expired: { color: 'text-rose', size: 'text-[19px]', when: 'Ended' },
  Cancelled: { color: 'text-rose', size: 'text-[19px]', when: 'Ended' },
}

function money(amount: string) {
  return Number(amount).toLocaleString('en-US', { maximumFractionDigits: 2 })
}

function BillCard({ bill }: { bill: Bill }) {
  const state = billStates[bill.state]
  return (
    <li className={cx('flex min-w-0 flex-col rounded-[22px] border-2 border-dashed px-[18px] pb-[18px] pt-4', state.card)}>
      <div className="flex items-center justify-between gap-2">
        <span className={cx('rounded-full px-3 py-1 text-[13px] font-semibold leading-snug', state.chip)}>{state.label}</span>
        <ClubTile id={bill.club.id} name={bill.club.name} className="size-9 rounded-[11px] text-[13px]" />
      </div>
      <p className="mt-3.5 font-display text-[52px] leading-none">
        {money(bill.amount)} <span className="text-2xl">{bill.currency}</span>
      </p>
      <h4 className="mt-2 break-words text-[15px] font-bold leading-tight">{bill.title}</h4>
      <p className="mt-0.5 text-sm text-ink-2">{bill.about}</p>
      <p className="mt-2.5 text-sm font-semibold">{bill.line}</p>
      <div className="mt-auto flex flex-wrap gap-2 pt-3.5">
        {bill.action && (
          <Btn className="min-h-11 !bg-plum hover:!bg-plum-2" onClick={bill.action.onClick}>{bill.action.label}</Btn>
        )}
        <Btn v="ghost" className="min-h-11" onClick={bill.more.onClick}>{bill.more.label}</Btn>
      </div>
    </li>
  )
}

function ReceiptCard({ receipt }: { receipt: Receipt }) {
  const stamp = stamps[receipt.stamp]
  return (
    <li className="flex min-w-0 drop-shadow-[0_8px_10px_#121a2e24]">
      <div className="receipt flex w-full min-w-0 flex-col rounded-t-[14px] bg-card px-[18px] pb-[30px] pt-4">
        <div className="flex items-center gap-2.5">
          <ClubTile id={receipt.club.id} name={receipt.club.name} className="size-9 rounded-[11px] text-[13px]" />
          <div className="min-w-0">
            <h4 className="break-words text-[15px] font-bold leading-tight">{receipt.title}</h4>
            <p className="text-[13px] text-ink-2">{receipt.about}</p>
          </div>
        </div>
        <dl className="mt-3 border-t-2 border-dashed border-ink/20 pt-1.5 text-sm">
          <div className="flex justify-between gap-2.5 py-[7px]">
            <dt className="text-ink-2">{stamp.when}</dt>
            <dd className="text-right font-bold">{receipt.date ? formatPaymentDay(receipt.date) : 'Not recorded'}</dd>
          </div>
          <div className="flex justify-between gap-2.5 py-[7px]">
            <dt className="text-ink-2">How</dt>
            <dd className="text-right font-bold">{receipt.method}</dd>
          </div>
        </dl>
        <div className="mt-1 flex items-center justify-between gap-2 border-t-2 border-dashed border-ink/20 pt-3.5">
          <p className="font-display text-[42px] leading-none">
            {money(receipt.amount)} <span className="text-xl">{receipt.currency}</span>
          </p>
          <span className={cx('-rotate-12 rounded-md border-[3px] border-current px-[9px] pb-[5px] pt-[3px] font-display uppercase leading-none', stamp.color, stamp.size)}>
            {receipt.stamp}
          </span>
        </div>
        <button
          type="button"
          onClick={receipt.more.onClick}
          className="mt-3 min-h-11 self-start text-sm font-bold text-rose underline underline-offset-4"
        >
          {receipt.more.label}
        </button>
      </div>
    </li>
  )
}

function Heading({ dot, children }: { dot: string; children: string }) {
  return (
    <h3 className="mb-3 flex items-center gap-[9px] font-sans text-base font-bold">
      <span aria-hidden="true" className={cx('size-[11px] rounded-full', dot)} />
      {children}
    </h3>
  )
}

/** Open bills first, then receipts, then what came back or ran out. */
export default function PaymentCards({
  bills, receipts, emptyTitle, ready = true,
}: {
  bills: Bill[]
  receipts: Receipt[]
  emptyTitle: string
  ready?: boolean
}) {
  const paid = receipts.filter(receipt => receipt.stamp === 'Paid')
  const others = receipts.filter(receipt => receipt.stamp !== 'Paid')
  const grid = 'grid gap-4 sm:grid-cols-2'
  const scroller = (list: Receipt[], label: string) => list.length > 4
    ? { className: 'gold-scroll max-h-[560px] overflow-y-auto overscroll-contain pb-3.5 pr-3', tabIndex: 0, role: 'region', 'aria-label': label }
    : {}

  return (
    <div className="space-y-7">
      {bills.length > 0 && (
        <div>
          <Heading dot="bg-[#e3b42f]">Still open</Heading>
          <ul className={grid}>
            {bills.map(bill => <BillCard key={bill.key} bill={bill} />)}
          </ul>
        </div>
      )}

      {paid.length > 0 && (
        <div>
          <Heading dot="bg-[#5fbf9b]">Went through</Heading>
          <div {...scroller(paid, 'Receipts')}>
            <ul className={grid}>
              {paid.map(receipt => <ReceiptCard key={receipt.key} receipt={receipt} />)}
            </ul>
          </div>
        </div>
      )}

      {others.length > 0 && (
        <div>
          <Heading dot="bg-rose">Returned or expired</Heading>
          <div {...scroller(others, 'Returned or expired payments')}>
            <ul className={grid}>
              {others.map(receipt => <ReceiptCard key={receipt.key} receipt={receipt} />)}
            </ul>
          </div>
        </div>
      )}

      {ready && receipts.length === 0 && <NothingHere mini="purse" title={emptyTitle} />}
    </div>
  )
}
