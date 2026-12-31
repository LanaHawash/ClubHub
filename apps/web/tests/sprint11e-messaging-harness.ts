/// <reference lib="dom" />
import { before, after, type TestContext } from 'node:test'
import assert from 'node:assert/strict'
import { setTimeout as delay } from 'node:timers/promises'
import { fileURLToPath } from 'node:url'
import { build } from 'vite'
import react from '@vitejs/plugin-react'
import tailwind from '@tailwindcss/vite'
import { chromium, type Browser } from 'playwright'

let browser: Browser, js: string, css: string
before(async () => {
  const root = fileURLToPath(new URL('../', import.meta.url))
  const result = await build({
    root,
    configFile: false,
    envFile: false,
    logLevel: 'error',
    plugins: [react(), tailwind()],
    define: { 'process.env.NODE_ENV': '"development"' },
    build: {
      write: false,
      lib: {
        entry: root + 'tests/sprint11e-messaging-fixture.tsx',
        formats: ['iife'],
        name: 'Messaging',
      },
    },
  })
  const output = Array.isArray(result) ? result[0] : result
  if (!('output' in output)) throw Error('watch mode')
  js = output.output[0].code
  const styles = output.output.find(
    (x) => x.type === 'asset' && x.fileName.endsWith('.css'),
  )
  assert.ok(styles?.type === 'asset')
  css = String(styles.source).replace(/@import[^}]*?["')];/g, '')
  assert.match(css, /45dvh/)
  browser = await chromium.launch({ executablePath: chromium.executablePath() })
})
after(async () => {
  await browser?.close()
})

const createdAt = '2026-12-01T00:00:00Z'
const msg = (n: number | bigint, body = 'line ' + n, side = 'CLUB') => ({
  id: 'm' + n,
  sequence: String(n),
  body,
  side,
  createdAt,
  conversationId: 'arts',
})
const range = (a: number, b: number) =>
  Array.from({ length: b - a + 1 }, (_, i) => msg(i + a))
const club = { id: 'arts', name: 'Fine Arts', status: 'ACTIVE' }
const row = {
  id: 'arts',
  club,
  lastMessage: msg(1, 'preview', 'STUDENT'),
  lastSequence: '1',
  lastReadSequence: '0',
  unreadCount: 3,
  readOnly: false,
  createdAt,
  updatedAt: createdAt,
}
const history = (items = [msg(1)], next: string | null = null) => ({
  conversationId: 'arts',
  club,
  items,
  hasMore: !!next,
  nextBeforeSequence: next,
  readOnly: false,
})
function gate() {
  let resolve!: () => void
  const promise = new Promise<void>((done) => {
    resolve = done
  })
  return { promise, resolve }
}
async function until(predicate: () => boolean) {
  for (let i = 0; i < 100 && !predicate(); i++) await delay(20)
  assert.ok(predicate(), 'Expected browser event did not occur')
}
async function fixture(t: TestContext, width = 1280) {
  const p = await browser.newPage({
    viewport: { width, height: 800 },
    reducedMotion: 'reduce',
  })
  p.setDefaultTimeout(3000)
  const errors: string[] = []
  p.on('pageerror', (e) => errors.push(e.message))
  p.on('console', (m) => {
    if (m.text().includes('test-token-')) errors.push('token in console')
  })
  t.after(async () => {
    await p.close()
    assert.deepEqual(errors, [])
  })
  const state = {
    latest: history(),
    older: new Map<string, ReturnType<typeof history>>(),
    rows: [row] as (typeof row & { studentDisplayName?: string | null })[],
    total: 1,
    listStatus: 200,
    createStatus: 201,
    historyStatus: 200,
    olderStatus: 200,
    sendStatus: 201,
    readStatus: 200,
    countStatus: 200,
    count: 105,
    archived: false,
    notice: false,
    hold: {} as Record<string, Promise<void>>,
    reply: msg(2, 'delivered', 'STUDENT'),
  }
  const calls: { kind: string; url: URL; body: any; auth: string }[] = []
  const of = (kind: string) => calls.filter((c) => c.kind === kind)
  await p.route('**/*', async (route) => {
    const r = route.request(),
      url = new URL(r.url()),
      path = url.pathname
    if (path === '/')
      return route.fulfill({
        contentType: 'text/html',
        body: '<!doctype html><div id="root"></div>',
      })
    if (!path.startsWith('/api/')) return route.abort()
    const respond = (json: unknown, status = 200) =>
      route.fulfill({ json, status }).catch(() => {})
    const body = r.postDataJSON(),
      auth = r.headers().authorization
    const record = async (kind: string) => {
      calls.push({ kind, url, body, auth })
      await state.hold[kind]
    }
    // Expanded messaging endpoints.
// Original Contact Club tests start without
// private conversations or club groups.

if (
  r.method() === 'GET' &&
  path === '/api/staff-messages/unread-count'
) {
  return respond({
    unreadCount: 0,
  })
}

if (
  r.method() === 'GET' &&
  path === '/api/staff-messages/conversations'
) {
  return respond({
    items: [],
    page: Number(
      url.searchParams.get('page') ?? '1',
    ),
    limit: Number(
      url.searchParams.get('limit') ?? '20',
    ),
    hasMore: false,
  })
}

if (
  r.method() === 'GET' &&
  path === '/api/club-group-messages'
) {
  return respond({
    items: [],
    unreadCount: 0,
  })
}

if (
  r.method() === 'GET' &&
  path.startsWith('/api/club-group-messages/') &&
  path.endsWith('/unread-count')
) {
  return respond({
    unreadCount: 0,
  })
}
    if (path.startsWith('/api/messages/')) {
      const cursor = url.searchParams.get('beforeSequence')
      const kind = path.endsWith('/read')
        ? 'read'
        : path.endsWith('unread-count')
          ? 'count'
          : path.endsWith('/conversations')
            ? r.method() === 'POST'
              ? 'create'
              : 'list'
            : r.method() === 'POST'
              ? 'send'
              : cursor
                ? 'older'
                : 'latest'
      const status = {
        create: state.createStatus,
        list: state.listStatus,
        send: state.sendStatus,
        count: state.countStatus,
        latest: state.historyStatus,
        older: state.olderStatus,
        read: state.readStatus,
      }[kind]
      const payload = {
        create: {
          id: 'arts',
          club,
          lastSequence: '0',
          createdAt,
          updatedAt: createdAt,
        },
        list: {
          items: state.rows,
          page: Number(url.searchParams.get('page')),
          limit: 20,
          total: state.total,
          hasMore: state.total > 20,
        },
        send: state.reply,
        count: { unreadCount: state.count },
        latest: state.latest,
        older: state.older.get(cursor!),
        read: {
          conversationId: 'arts',
          lastReadSequence: body?.throughSequence,
        },
      }[kind]
      await record(kind)
      if (!status) return route.abort('failed').catch(() => {})
      return respond(
        status >= 400 ? { message: 'Rejected ' + kind } : payload,
        status,
      )
    }
    if (path.endsWith('/memberships'))
      return respond({
        student: { fullName: 'Student' },
        memberships: [],
        applications: [],
        stats: { pendingApplications: 0 },
      })
    if (path.endsWith('/board-nominations')) return respond({ nominations: [] })
    if (path.endsWith('/leadership'))
      return respond({ board: [], supervisor: null })
    if (path.endsWith('/availability')) return respond({ status: 'CLOSED' })
    if (path.endsWith('/eligibility/me'))
      return respond({
        eligible: false,
        reason: 'CLOSED',
        membership: {
          action: 'NONE',
          pendingBoardNomination: null,
          pendingApplication: null,
          activeMembership: null,
        },
      })
    if (path.endsWith('/event-invitations'))
      return respond({ items: [], total: 0 })
    if (/^\/api\/clubs\/[^/]+$/.test(path))
      return respond({
        ...club,
        id: path.split('/').pop(),
        name: path.endsWith('arts') ? club.name : 'Science',
        status: state.archived ? 'ARCHIVED' : 'ACTIVE',
        memberCount: 0,
        classification: 'GENERAL',
        description: 'Public club',
        labels: [],
        contactEmail: null,
      })
    if (path.includes('notifications')) {
      await record('notifications')
      const eventId = '11111111-1111-4111-8111-111111111111'
      const items = state.notice
        ? [
            {
              id: 'notice',
              eventId,
              kind: 'PAYMENT_CONFIRMED',
              targetReference: 'event-registration:' + eventId,
              title: 'Payment update',
              body: 'Original notice',
              createdAt,
              isRead: false,
            },
          ]
        : []
      return respond({
        items,
        total: items.length,
        unreadCount: 7,
        page: 1,
        limit: 20,
      })
    }
    return respond([])
  })
  await p.goto('https://dashboard.test/')
  await p.addStyleTag({ content: css })
  await p.addScriptTag({ content: js })
  const show = (
    view = 'thread',
    id = 'A',
    club = 'arts',
    nav = 0,
    token?: string,
  ) =>
    p.evaluate(
      (args) => (window as any).show(...args),
      [view, id, club, nav, token],
    )
  const focus = () => p.evaluate(() => window.dispatchEvent(new Event('focus')))
  const button = (name: string) => p.getByRole('button', { name, exact: true })
  const box = p.getByLabel('Message', { exact: true }),
    lines = p.locator('[data-message-sequence]'),
    pane = p.getByLabel('Conversation history')
  const sequences = () =>
    lines.evaluateAll((nodes) =>
      nodes.map((n) => n.getAttribute('data-message-sequence')),
    )
  const open = async () => {
    await button('Show messages').click()
    await p
      .getByRole('button', { name: /Fine Arts/ })
      .first()
      .press('Enter')
    await box.waitFor()
  }
  const submit = async (body = 'delivered') => {
    await box.fill(body)
    await button('Send message').click()
  }
  return {
    p,
    state,
    of,
    show,
    focus,
    button,
    box,
    lines,
    pane,
    sequences,
    open,
    submit,
    calls,
  }
}
export { fixture, club, row, msg, range, gate, until, history }
