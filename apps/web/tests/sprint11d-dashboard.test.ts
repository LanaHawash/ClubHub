/// <reference lib="dom" />
import { test, before, after, type TestContext } from 'node:test'
import assert from 'node:assert/strict'
import { build } from 'vite'
import react from '@vitejs/plugin-react'
import { chromium, type Browser } from 'playwright'
import { fileURLToPath } from 'node:url'
import { readFileSync, readdirSync, existsSync } from 'node:fs'
import { setTimeout as delay } from 'node:timers/promises'

// Bundle the real dashboard, hooks and clients. No server, credentials or live payments.
let browser: Browser, bundle: string
const root = fileURLToPath(new URL('../', import.meta.url))
before(async () => {
  const entry = root + 'tests/sprint11d-dashboard.fixture.tsx'
  const result = await build({
    root,
    configFile: false,
    envFile: false,
    logLevel: 'error',
    plugins: [react()],
    define: { 'process.env.NODE_ENV': '"production"' },
    build: {
      write: false,
      lib: { entry, formats: ['iife'], name: 'DashboardFixture' },
    },
  })
  const output = Array.isArray(result) ? result[0] : result
  if (!('output' in output)) throw Error('Unexpected watch mode')
  bundle = output.output[0].code
  browser = await chromium.launch({ executablePath: chromium.executablePath() })
})
after(async () => {
  await browser?.close()
})
// Receipts are filed by month, so "4 hours ago" must not fall in the previous one
// when the suite runs just after midnight on the 1st. The page gets the same date.
const NOW = Date.parse('2027-01-15T10:00:00.000Z')
const at = (hours: number) =>
  new Date(NOW + hours * 3600000).toISOString()
const membership = (
  id: string,
  status: string,
  payment: string | null,
  extra = {},
) => ({
  id,
  clubId: id,
  club: { id, name: id },
  kind: 'ORDINARY',
  status,
  quotedAmount: '30.00',
  currency: 'ILS',
  feeType: 'FIRST_TIME',
  submittedAt: at(0),
  paymentDeadlineAt: at(36),
  payment: payment
    ? {
        id,
        method: payment === 'AWAITING_CASH' ? 'IN_PERSON' : 'ONLINE',
        status: payment,
        latestAttempt: { status: payment },
      }
    : null,
  ...extra,
})
const reg = (id: string, status = 'PENDING_PAYMENT', extra = {}) => ({
  id,
  generation: 2,
  status,
  paymentStatus: status === 'CONFIRMED' ? 'PAID' : 'PENDING',
  amountDue: '20.00',
  currency: 'ILS',
  paymentDeadlineAt: at(24),
  registeredAt: at(-10),
  canPay: status === 'PENDING_PAYMENT',
  participationType: 'ATTENDEE',
  withdrawalSummary: null,
  event: {
    id,
    title: id,
    startsAt: at(72),
    endsAt: at(73),
    status: 'PUBLISHED',
    club: { id, name: 'Host' },
  },
  ...extra,
})
const pay = (status: string, extra = {}) => ({
  id: status,
  amount: '20.00',
  currency: 'ILS',
  generation: 2,
  method: 'ONLINE',
  createdAt: at(-4),
  confirmedAt: null,
  status,
  refund: null,
  attempts: [],
  ...extra,
})
type Data = {
  controlledClock?: boolean
  freeMember?: boolean
  board?: boolean
  apps?: ReturnType<typeof membership>[]
  regs?: ReturnType<typeof reg>[]
  payments?: Record<string, ReturnType<typeof pay>[]>
  fail?: string
  mismatch?: string
  hold?: Promise<void>
  membershipError?: boolean
}
async function dashboard(t: TestContext, data: Data, other: Data = {}) {
  const page = await browser.newPage()
  await page.clock.install({ time: new Date(NOW) })
  if (data.controlledClock) {
    await page.clock.pauseAt(new Date(NOW + 1000))
  }
  t.after(() => page.close())
  page.setDefaultTimeout(5000)
  const errors: string[] = [],
    requests: string[] = [],
    tokens: string[] = []
  page.on('pageerror', (e) => errors.push(e.message))
  let active = 0,
    peak = 0
  await page.route('**/*', async (route) => {
    const req = route.request(),
      url = new URL(req.url()),
      path = url.pathname
    if (path === '/')
      return route.fulfill({
        contentType: 'text/html',
        body: '<!doctype html><div id="root"></div>',
      })
    if (!path.startsWith('/api/')) return route.abort()
    const token = req.headers().authorization
    tokens.push(token)
    const d = token === 'Bearer B' ? other : data
    const regs = d.regs ?? []
    requests.push(path + url.search)
    const respond = (json: unknown, status = 200) =>
      route.fulfill({ json, status }).catch(() => {})
    if (path.endsWith('/memberships'))
      return d.membershipError
        ? respond({ message: 'Membership unavailable' }, 503)
        : respond({
            student: { fullName: 'Student' },
            memberships: d.freeMember
              ? [
                  {
                    id: 'free',
                    status: 'ACTIVE',
                    membershipNumber: 'Free member',
                    activatedAt: at(-20),
                    expiresAt: at(8000),
                    club: {
                      id: 'arts',
                      name: 'Arts',
                      status: 'ACTIVE',
                      classification: 'GENERAL',
                    },
                  },
                ]
              : [],
            applications: d.apps ?? [],
            stats: { pendingApplications: 0 },
          })
    if (path.endsWith('/board-nominations'))
      return respond({
        nominations: d.board
          ? [
              {
                id: 'seat',
                status: 'PENDING_PAYMENT',
                club: d.apps![0].club,
                position: 'President',
                proposedStartDate: at(72),
                proposedEndDate: at(7000),
                nominatedAt: at(-36),
                deadlineAt: d.apps![0].paymentDeadlineAt,
                application: d.apps![0],
                reason: 'NO_MEMBERSHIP',
              },
            ]
          : [],
      })
    if (path.endsWith('/registrations')) return respond(regs)
    const match = path.match(
      /^\/api\/event-registrations\/([^/]+)(\/payments)?$/,
    )
    if (match) {
      const r = regs.find((item) => item.id === decodeURIComponent(match[1]))
      if (!r) return respond({ message: 'Not owned' }, 404)
      if (!match[2]) return respond(r)
      active++
      peak = Math.max(active, peak)
      try {
        await d.hold
        await delay(d.fail === r.id ? 120 : 15)
        if (d.fail === r.id)
          return respond({ message: 'History unavailable' }, 503)
        return await respond({
          registrationId: d.mismatch === r.id ? 'unrelated' : r.id,
          generation: r.generation,
          registrationStatus: r.status,
          paymentStatus: r.paymentStatus,
          payments: d.payments?.[r.id] ?? [],
        })
      } finally {
        active--
      }
    }
    return respond({ items: [], total: 0, unreadCount: 0 })
  })
  await page.goto('http://dashboard.test/')
  const dir = root + 'dist/assets'
  if (existsSync(dir))
    for (const css of readdirSync(dir).filter((n) => n.endsWith('.css')))
      await page.addStyleTag({
        content: readFileSync(dir + '/' + css, 'utf8').replace(
          /@import "[^"]+";/g,
          '',
        ),
      })
  await page.addScriptTag({ content: bundle })
  const show = (id: string | null) =>
    page.evaluate((id) => (window as any).show(id), id)
  await show('A')
  const panel = page.locator('#event-payments')
  const eventTab = page.getByRole('button', { name: /^Event payments/ })
  const apps = page.locator('section').filter({
    has: page.getByRole('heading', { name: 'Applications and payments' }),
  })
  const ready = async () => {
    await apps.first().waitFor()
    await page
      .getByText('Loading event payments\u2026', { exact: true })
      .waitFor({ state: 'hidden' })
    assert.deepEqual(errors, [])
  }
  return {
    page,
    panel,
    eventTab,
    apps,
    requests,
    tokens,
    show,
    ready,
    peak: () => peak,
    errors,
  }
}

test('dashboard keeps cash, renewal, board, reconciliation and retry actions with correct amounts', async (t) => {
  const { apps, page, ready } = await dashboard(t, {
    apps: [
      membership('Board fee', 'PENDING_PAYMENT', 'AWAITING_CASH', {
        kind: 'BOARD_ONBOARDING',
      }),
      membership('Renewal fee', 'PENDING_PAYMENT', 'FAILED', {
        feeType: 'RENEWAL',
      }),
      membership('Captured fee', 'EXPIRED', 'REFUND_REQUIRED'),
      membership('Paid fee', 'PAID', 'CONFIRMED'),
      membership('Expired unpaid', 'EXPIRED', 'FAILED'),
      membership('Free cancellation', 'CANCELED', null),
      membership('Online fee', 'PAYMENT_PROCESSING', 'PROCESSING'),
    ],
  })
  await ready()
  const text = await apps.innerText()
  for (const expected of [
    'Board nomination membership',
    'Pay at the Deanship by',
    '30 ILS',
    'Renewal',
    'You can try until',
    'Money coming back',
    'Being confirmed',
    'Paid fee',
  ])
    assert.ok(text.includes(expected), text)
const history = apps.locator('section').filter({
  has: page.getByRole('heading', {
    name: 'Application history',
    exact: true,
  }),
})

const primaryPayments = page.locator('#membership-payments')

assert.doesNotMatch(
  await primaryPayments.innerText(),
  /Expired unpaid|Free cancellation/,
)

assert.match(await history.innerText(), /Expired unpaid/)
assert.match(await history.innerText(), /Free cancellation/)
  await apps.getByText('Retry payment', { exact: true }).click()
  assert.equal(await page.evaluate(() => (window as any).chosen), 'Renewal fee')
})
test('finalized unpaid application remains accessible outside the primary payment list', async (t) => {
  const { page, ready } = await dashboard(t, {
    apps: [membership('Finalized robotics', 'EXPIRED', 'FAILED')],
  })
  await ready()
  assert.doesNotMatch(
  await page.locator('#membership-payments').innerText(),
  /Finalized robotics/,
)
  assert.match(await page.locator('main').innerText(), /Finalized robotics/)
})
test('past refunds, late captures and previous generations survive; free and unpaid rows stay out', async (t) => {
  const old = {
    ...reg('Archive', 'CANCELLED'),
    event: {
      ...reg('Archive').event,
      status: 'CANCELLED',
      startsAt: at(-400),
      endsAt: at(-395),
    },
  }
  const { panel, eventTab, requests, page, errors } = await dashboard(t, {
    regs: [
      old,
      reg('Free', 'CONFIRMED', {
        paymentStatus: 'NOT_REQUIRED',
        amountDue: '0',
      }),
      reg('Expired', 'EXPIRED'),
      reg('Organizer', 'CONFIRMED', {
        participationType: 'ORGANIZER',
        paymentStatus: 'NOT_REQUIRED',
        amountDue: '0',
      }),
    ],
    payments: {
      Archive: [
        pay('REFUNDED', {
          generation: 1,
          refund: { status: 'COMPLETED', reason: 'VOLUNTARY' },
        }),
        pay('REFUND_REQUIRED', {
          refund: { status: 'REQUIRED', reason: 'EVENT_CANCELLED' },
        }),
        pay('FAILED'),
      ],
      Expired: [pay('FAILED')],
      Organizer: [
        pay('REFUNDED', {
          generation: 1,
          refund: { status: 'COMPLETED', reason: 'ORGANIZER_CONVERSION' },
        }),
      ],
    },
  })
  await eventTab.click()
  await panel.getByText('Archive').first().waitFor()
  const text = await panel.innerText()
  assert.match(text, /earlier registration/)
  assert.match(text, /Your refund is being arranged/)
  assert.match(text, /REFUNDED/i)
  assert.match(text, /You became an organizer/)
  assert.doesNotMatch(text, /Free|Expired|unsuccessful/)
  // One card for each payment: two for Archive, one for Organizer.
  assert.equal(await panel.locator('li').count(), 3)
  assert.ok(requests.includes('/api/students/me/registrations?period=all'))
  await panel
    .locator('li', { hasText: 'Archive' })
    .first()
    .getByRole('button', { name: 'View registration' })
    .click()
  await page.getByText('Hide payment details', { exact: true }).waitFor()
  assert.ok(requests.includes('/api/event-registrations/Archive'))
  assert.deepEqual(errors, [])
})
test('retryable event retains amount, deadline, detailed failed attempt and payment action', async (t) => {
  const { panel, eventTab, page, errors } = await dashboard(t, {
    regs: [reg('Retry', 'PENDING_PAYMENT', { paymentStatus: 'FAILED' })],
    payments: {
      Retry: [
        pay('FAILED', {
          attempts: [
            {
              id: 'attempt',
              status: 'FAILED',
              initiatedAt: at(-5),
              resolvedAt: at(-4),
            },
          ],
        }),
      ],
    },
  })
  await eventTab.click()
  await panel.getByText('Retry', { exact: true }).waitFor()
  assert.match(await panel.innerText(), /20 ILS[\s\S]*You can try until/)
  await panel.getByRole('button', { name: 'Retry payment' }).click()
  await page.getByText('Payment history (1)').click()
  assert.match(await page.locator('main').innerText(), /Unsuccessful/i)
  await page.getByText('Pay online', { exact: true }).first().waitFor()
  assert.deepEqual(errors, [])
})
test('processing appears once for the same pending event obligation', async (t) => {
  const { panel, eventTab } = await dashboard(t, {
    regs: [reg('Processing')],
    payments: {
      Processing: [pay('PROCESSING', { attempts: [{ status: 'PROCESSING' }] })],
    },
  })
  await eventTab.click()
  await panel.getByText('Being confirmed').waitFor()
  assert.equal(((await panel.innerText()).match(/20 ILS/g) ?? []).length, 1)
})
test('a failed history must not hide another successfully loaded capture', async (t) => {
  const { panel, eventTab, page } = await dashboard(t, {
    regs: [reg('Good', 'CONFIRMED'), reg('Bad', 'EXPIRED')],
    fail: 'Bad',
    payments: { Good: [pay('CONFIRMED')] },
  })
  await eventTab.click()
  await page.getByText('History unavailable').waitFor()
  assert.match(await panel.innerText(), /Good/)
})
test('loading, account switch, stale completion and logout clear old financial data', async (t) => {
  let release!: () => void
  const hold = new Promise<void>((r) => {
    release = r
  })
  const { page, eventTab, show, tokens } = await dashboard(
    t,
    {
      hold,
      apps: [membership('A-private', 'PAID', 'CONFIRMED')],
      regs: [reg('A-event', 'CONFIRMED')],
      payments: { 'A-event': [pay('CONFIRMED')] },
    },
    {
      regs: [reg('B-event', 'CONFIRMED')],
      payments: { 'B-event': [pay('CONFIRMED')] },
    },
  )
  await page.getByText('A-private').first().waitFor()
  await eventTab.click()
  await page.getByText('Loading event payments\u2026').waitFor()
  await show('B')
  await eventTab.click()
  await page.locator('#event-payments').getByText('B-event').waitFor()
  release()
  await delay(80)
  assert.doesNotMatch(
    await page.locator('main').innerText(),
    /A-private|A-event/,
  )
  assert.ok(tokens.includes('Bearer A') && tokens.includes('Bearer B'))
  await show(null)
  await page.locator('main').waitFor({ state: 'detached' })
  assert.equal(await page.locator('body').innerText(), '')
})
test('dashboard loads every historical event in one bounded four-worker pass', async (t) => {
  const regs = Array.from({ length: 53 }, (_, i) => reg('old-' + i, 'EXPIRED'))
  const { requests, panel, eventTab, peak } = await dashboard(t, {
    regs,
    payments: { 'old-52': [pay('REFUND_REQUIRED')] },
  })
  await eventTab.click()
  await panel.getByText('old-52').waitFor()
  assert.equal(requests.filter((s) => s.endsWith('/payments')).length, 53)
  assert.ok(peak() <= 4)
})
test('membership request errors are distinct from empty history', async (t) => {
  const { page } = await dashboard(t, { membershipError: true })
  await page
    .getByText('Membership unavailable', { exact: false })
    .first()
    .waitFor()
  assert.doesNotMatch(
    await page.locator('main').innerText(),
    /No applications in|No receipts in/,
  )
})

test('one unchanged 30-second refresh fetches each registration history at most once', async (t) => {
  const { page, panel, eventTab, requests } = await dashboard(t, {
    controlledClock: true,
    regs: [reg('Polling', 'CONFIRMED')],
    payments: { Polling: [pay('CONFIRMED')] },
  })
  await eventTab.click()
  await panel.getByText('Polling').waitFor()
  const histories = () =>
    requests.filter((path) => path.endsWith('/payments')).length
  assert.equal(histories(), 1)
  const refresh = page.waitForResponse((r) =>
    r.url().includes('/registrations?period=all'),
  )
  await page.clock.fastForward(30000)
  await refresh
  await delay(350)
  assert.equal(histories(), 2)
})

test('a free membership card does not synthesize a payment', async (t) => {
  const { page, apps, eventTab, ready } = await dashboard(t, {
    freeMember: true,
  })
  await ready()
  await page.getByText('Free member').waitFor()
 const text = await apps.innerText()

assert.match(text, /No receipts in/)
assert.match(text, /No applications in/)
  await eventTab.click()
  assert.match(await apps.innerText(), /No receipts in/)
  assert.doesNotMatch(await apps.innerText(), /Arts|ILS/)
})

test('board retry links the nomination and single payment row to its own club', async (t) => {
  const { page, apps, ready } = await dashboard(t, {
    board: true,
    apps: [
      membership('Chess', 'PENDING_PAYMENT', 'FAILED', {
        kind: 'BOARD_ONBOARDING',
      }),
    ],
  })
  await ready()
  assert.equal(await apps.getByText('Chess', { exact: true }).count(), 1)
  const nomination = page
    .locator('article')
    .filter({ hasText: 'Board term' })
  await nomination.getByText('Retry payment', { exact: true }).click()
  assert.equal(await page.evaluate(() => (window as any).chosen), 'Chess')
})

test('expired unpaid registrations retain detailed failed history only', async (t) => {
  const { page, panel, eventTab } = await dashboard(t, {
    regs: [reg('Old unpaid', 'EXPIRED', { paymentStatus: 'FAILED' })],
    payments: {
      'Old unpaid': [
        pay('FAILED', {
          attempts: [{ id: 'a', status: 'FAILED', initiatedAt: at(-40) }],
        }),
      ],
    },
  })
  const list = page.locator('#student-event-registrations')
  await list.getByText('Cancelled and expired', { exact: true }).click()
  await list.getByText('Old unpaid', { exact: true }).click()
  await list.getByText('Payment and refund history').click()
  await list.getByText('Payment history (1)').click()
  await list.getByText('Unsuccessful', { exact: true }).waitFor()
 await eventTab.click()
 assert.equal(await panel.locator('li').count(), 0)

assert.doesNotMatch(
  await panel.innerText(),
  /Old unpaid/,
)
})

test('mismatched history identity cannot attach to the current account', async (t) => {
  const { page, panel, eventTab } = await dashboard(t, {
    regs: [reg('Mismatch', 'CONFIRMED')],
    payments: { Mismatch: [pay('CONFIRMED')] },
    mismatch: 'Mismatch',
  })
  await eventTab.click()
  await page.getByText(/Payment information changed/).waitFor()
  assert.equal(await panel.locator('li').count(), 0)
})

test('cash obligation uses refreshed deadline and retains the owned registration', async (t) => {
  const row = reg('Cash')
  const { page, panel, eventTab } = await dashboard(t, {
    regs: [row],
    payments: { Cash: [pay('AWAITING_CASH', { method: 'IN_PERSON' })] },
  })
  await eventTab.click()
  await panel.getByText('Cash', { exact: true }).waitFor()
  await panel.getByText(/Pay the club by/).waitFor()
  const old = await panel.innerText()
  row.paymentDeadlineAt = at(48)
  await page.evaluate(() => window.dispatchEvent(new Event('focus')))
  await page.waitForFunction(
    (old) =>
      document.querySelector('#event-payments')?.textContent?.includes('Pay the club by') &&
      (document.querySelector('#event-payments') as HTMLElement).innerText !==
        old,
    old,
  )
  assert.match(await panel.innerText(), /To pay[\s\S]*20 ILS[\s\S]*Pay the club by/)
  assert.equal(await panel.locator('li').count(), 1)
})

test('full cash and online refunds remain visible across voluntary and material withdrawals', async (t) => {
  const { panel, eventTab } = await dashboard(t, {
    regs: [
      reg('Cash return', 'CANCELLED', { paymentStatus: 'REFUNDED' }),
      reg('Online return', 'CANCELLED', { paymentStatus: 'REFUNDED' }),
    ],
    payments: {
      'Cash return': [
        pay('REFUNDED', {
          method: 'IN_PERSON',
          refund: { amount: '20.00', reason: 'VOLUNTARY', status: 'COMPLETED' },
        }),
      ],
      'Online return': [
        pay('REFUNDED', {
          refund: {
            amount: '20.00',
            reason: 'MATERIAL_CHANGE',
            status: 'COMPLETED',
          },
        }),
      ],
    },
  })
  await eventTab.click()
  await panel.getByText('Cash return').waitFor()
  assert.equal(await panel.getByText('Refunded', { exact: true }).count(), 2)
})

test('older monthly refund remains reachable across an empty month', async (t) => {
  const submittedAt = at(-24 * 80)

  const { apps, ready } = await dashboard(t, {
    apps: [
      membership('Older captured', 'EXPIRED', 'REFUNDED', {
        submittedAt,
      }),
    ],
  })

  await ready()

  const targetMonth = new Intl.DateTimeFormat('en-GB', {
    month: 'long',
    year: 'numeric',
    timeZone: 'Asia/Hebron',
  }).format(new Date(submittedAt))

  const previous = apps.getByLabel('Previous month')
  const monthLabel = apps.locator('[aria-live="polite"]').first()

  assert.doesNotMatch(await apps.innerText(), /Older captured/)

  let crossedEmptyMonth = false

  for (let i = 0; i < 12; i++) {
    if ((await monthLabel.innerText()) === targetMonth) break

    assert.equal(await previous.isEnabled(), true)

    await previous.click()

    if ((await monthLabel.innerText()) !== targetMonth) {
      assert.doesNotMatch(await apps.innerText(), /Older captured/)
      crossedEmptyMonth = true
    }
  }

  assert.equal(await monthLabel.innerText(), targetMonth)
  assert.equal(crossedEmptyMonth, true)
  assert.match(await apps.innerText(), /Older captured/)
  assert.match(await apps.innerText(), /Refunded/i)
  assert.equal(await previous.isEnabled(), true)
})


