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
        entry: root + 'tests/sprint11f-fixture.tsx',
        formats: ['iife'],
        name: 'Announcements',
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
  assert.ok(css.length)
  browser = await chromium.launch({ executablePath: chromium.executablePath() })
})
after(async () => {
  await browser?.close()
})

export const epoch = Date.parse('2030-01-01T12:00:00Z')
export const iso = (offset = 0) => new Date(epoch + offset).toISOString()
export const categories = [
  'ACADEMIC_CALENDAR',
  'POLICY',
  'REGISTRATION',
  'OPPORTUNITIES',
  'OPERATIONS',
  'STAFF_INSTRUCTIONS',
  'GENERAL',
]
export const faculties = ['Arts', 'Science'].map((name, i) => ({
  name,
  id: 'f' + i,
}))
export const majors = ['Painting', 'Physics'].map((name, i) => ({
  name,
  id: 'm' + i,
  facultyId: 'f' + i,
}))
export function row(
  status = 'DRAFT',
  id = 'a',
  extra: Record<string, unknown> = {},
): any {
  return {
    id,
    title: 'Notice ' + id,
    content: 'Private text ' + id,
    category: 'GENERAL',
    priority: 'NORMAL',
    linkUrl: null,
    displayUntil: status === 'EXPIRED' ? iso(-1000) : null,
    status: status === 'EXPIRED' ? 'PUBLISHED' : status,
    effectiveStatus: status,
    createdByAccountId: 'creator-id',
    publishedByAccountId: status === 'DRAFT' ? null : 'publisher-id',
    withdrawnByAccountId: status === 'WITHDRAWN' ? 'withdrawer-id' : null,
    createdAt: iso(-90000),
    updatedAt: iso(-5000),
    publishedAt: status === 'DRAFT' ? null : iso(-60000),
    withdrawnAt: status === 'WITHDRAWN' ? iso(-10000) : null,
    targetAll: true,
    faculties: [],
    majors: [],
    previousAnnouncementId: null,
    nextAnnouncement: null,
    ...extra,
  }
}
export function gate() {
  let open!: () => void
  const wait = new Promise<void>((r) => {
    open = r
  })
  return { wait, open }
}
export async function until(fn: () => boolean) {
  for (let i = 0; i < 150 && !fn(); i++) await delay(20)
  assert.ok(fn(), 'Expected request absent')
}
type Call = {
  path: string
  method: string
  auth: string | null
  body: any
  query: Record<string, string>
  index: number
}
export async function fixture(
  t: TestContext,
  view = 'manage',
  rows = [row()],
  width = 1280,
  role = 'DEANSHIP',
  initial = 200,
  position: 'PRESIDENT' | 'SECOND_ADMIN' | null = null,
) {
  const p = await browser.newPage({
    viewport: { width, height: 830 },
    timezoneId: 'America/New_York',
    reducedMotion: 'reduce',
  })
  p.setDefaultTimeout(4000)
  const errors: string[] = []
  p.on('pageerror', (e) => errors.push(e.message))
  p.on('dialog', (d) => {
    errors.push(d.type())
    void d.dismiss()
  })
  t.after(async () => {
    await p.close()
    assert.deepEqual(errors, [])
  })
  const calls: Call[] = [],
    aborted: number[] = []
  const s = {
    rows,
    role,
    status: initial,
    mutation: 200,
    academic: 200,
    faculties,
    majors,
    hold: null as Promise<void> | null,
    writing: null as Promise<void> | null,
    academicHold: null as Promise<void> | null,
  }
  const lists = () =>
    calls.filter(
      (c) => c.path.startsWith('/api/announcements') && c.method === 'GET',
    )
  const writes = () =>
    calls.filter(
      (c) => c.path.startsWith('/api/announcements') && c.method !== 'GET',
    )
  await p.exposeFunction('aborted', (n: number) => aborted.push(n))
  await p.exposeFunction('reply', async (c: Call) => {
    calls.push(c)
    const { path, method, query: q, body } = c
    const reply = (data: any, status = 200) => ({
      data: status >= 400 ? { message: 'Request failed ' + status } : data,
      status,
    })
    if (path.endsWith('/refresh-token'))
      return reply(
        { accessToken: 'session', expiresIn: 3600 },
        s.role ? 200 : 401,
      )
    if (path.endsWith('/auth/me'))
      return reply({
        id: 'acct',
        role: s.role,
        email: 'a@example.test',
        fullName: 'Student',
        status: 'ACTIVE',
      })
    if (path.includes('/university/')) {
      await s.academicHold
      return reply(path.endsWith('majors') ? s.majors : s.faculties, s.academic)
    }
    if (path === '/api/clubs/my-admin-assignments')
      return reply(
        position ? [{ clubId: 'art', clubName: 'Arts Society', position }] : [],
      )
    if (path === '/api/clubs')
      return reply({
        data: [
          {
            id: 'art',
            name: 'Arts Society',
            description: 'Art club',
            memberCount: 10,
            status: 'ACTIVE',
            classification: 'MAJOR_BASED',
          },
        ],
        meta: { totalPages: 1 },
      })
    if (path === '/api/events')
      return reply([
        {
          id: 'event',
          title: 'Campus exhibit',
          category: 'OTHER',
          startDate: iso(86400000),
          startTime: '10:00',
          club: { id: 'art', name: 'Arts Society' },
          description: 'Show',
          registrationOpen: false,
          location: 'Hall',
          collaborators: [],
        },
      ])
    if (!path.startsWith('/api/announcements')) return reply(null, 503)
    if (method === 'GET') {
      const page = Number(q.page),
        limit = Number(q.limit),
        status = s.status
      const all = s.rows.filter(
        (r) =>
          (!q.status || q.status === 'ALL' || q.status === r.effectiveStatus) &&
          (!q.category || q.category === r.category),
      )
      const items = all
        .slice((page - 1) * limit, page * limit)
        .map((r) =>
          path.endsWith('/manage')
            ? r
            : Object.fromEntries(
                [
                  'id',
                  'title',
                  'content',
                  'category',
                  'priority',
                  'linkUrl',
                  'publishedAt',
                  'displayUntil',
                ].map((k) => [k, r[k]]),
              ),
        )
      await s.hold
      return reply(
        {
          page,
          limit,
          items,
          total: all.length,
          hasMore: page * limit < all.length,
        },
        status,
      )
    }
    await s.writing
    if (s.mutation !== 200) return reply(null, s.mutation)
    const [, id, action] = path.split('/manage')[1].split('/')
    const old = s.rows.find((r) => r.id === id)
    const applyInput = (r: any) => {
      const { facultyIds, majorIds, ...fields } = body
      Object.assign(r, fields)
      if (facultyIds)
        r.faculties = s.faculties.filter((x) => facultyIds.includes(x.id))
      if (majorIds) r.majors = s.majors.filter((x) => majorIds.includes(x.id))
      return r
    }
    if (!id) {
      const r = applyInput(row('DRAFT', 'new'))
      s.rows.unshift(r)
      return reply(r, 201)
    }
    if (!old) return reply(null, 404)
    if (method === 'DELETE') {
      s.rows = s.rows.filter((r) => r !== old)
      for (const r of s.rows)
        if (r.nextAnnouncement?.id === id) r.nextAnnouncement = null
      return reply(null, 204)
    }
    if (action === 'republication') {
      const copy = row('DRAFT', 'copy', {
        title: old.title,
        content: old.content,
        targetAll: old.targetAll,
        faculties: old.faculties,
        majors: old.majors,
        previousAnnouncementId: id,
      })
      old.nextAnnouncement = { id: 'copy', status: 'DRAFT' }
      s.rows.unshift(copy)
      return reply(copy, 201)
    }
    if (method === 'PATCH') applyInput(old)
    else {
      const state = action === 'publish' ? 'PUBLISHED' : 'WITHDRAWN'
      Object.assign(old, {
        status: state,
        effectiveStatus: state,
        publishedAt: iso(-500),
        publishedByAccountId: 'publisher-id',
      })
    }
    return reply(old)
  })
  await p.route('**/*', (r) =>
    r.fulfill({
      contentType: 'text/html',
      body: '<!doctype html><div id="root"></div>',
    }),
  )
  await p.goto('https://ann.test/')
  await p.clock.install({ time: epoch - 10000 })
  await p.clock.pauseAt(epoch)
  await p.evaluate(() => {
    let index = 0
    const timeout = window.setTimeout.bind(window),
      clear = window.clearTimeout.bind(window)
    const timers = new Map<number, number>()
    const start = window.setInterval.bind(window),
      stop = window.clearInterval.bind(window)
    Object.assign(window, {
      timers,
      setTimeout: (fn: TimerHandler, ms: number, ...args: unknown[]) => {
        if (typeof fn !== 'function' || ms !== 1000)
          return timeout(fn, ms, ...args)
        const id = timeout(() => {
          timers.delete(id)
          fn(...args)
        }, ms)
        timers.set(id, ms)
        return id
      },
      clearTimeout: (id: number) => {
        timers.delete(id)
        clear(id)
      },
      setInterval: (fn: TimerHandler, ms: number, ...args: unknown[]) => {
        const id = start(fn, ms, ...args)
        timers.set(id, ms)
        return id
      },
      clearInterval: (id: number) => {
        timers.delete(id)
        stop(id)
      },
    })
    window.fetch = async (input, init = {}) => {
      const u = new URL(String(input), location.href),
        n = index++
      init.signal?.addEventListener(
        'abort',
        () => void (window as any).aborted(n),
      )
      const { data, status } = await (window as any).reply({
        path: u.pathname,
        query: Object.fromEntries(u.searchParams),
        method: init.method || 'GET',
        auth: new Headers(init.headers).get('authorization'),
        body: init.body ? JSON.parse(String(init.body)) : null,
        index: n,
      })
      if (!status) throw TypeError('Network failed')
      return new Response(status === 204 ? null : JSON.stringify(data), {
        status,
        headers: { 'Content-Type': 'application/json' },
      })
    }
  })
  await p.addStyleTag({ content: css })
  await p.addScriptTag({ content: js })
  const show = (v: string, token = 'session', id = 'acct', r = role) =>
    p.evaluate((args) => (window as any).show(args), [v, token, id, r])
  await show(view, role ? 'session' : '')
  const btn = (name: string) => p.getByRole('button', { name, exact: true })
  const text = (value: string) =>
    p.getByText(value, { exact: true }).first().waitFor()
  const focus = () => p.evaluate(() => window.dispatchEvent(new Event('focus')))
  const visible = (value: boolean) =>
    p.evaluate((v) => {
      Object.defineProperty(document, 'visibilityState', {
        configurable: true,
        value: v ? 'visible' : 'hidden',
      })
      document.dispatchEvent(new Event('visibilitychange'))
    }, value)
  const settle = async () => {
    await p.evaluate(() => Promise.resolve())
    await delay(50)
  }
  const form = p.locator('form'),
    title = form.locator('input[maxlength="200"]'),
    content = form.locator('textarea'),
    date = form.locator('[type=datetime-local]'),
    link = form.locator('[type=url]')
  const edit = async () => {
    await btn('Edit draft').click()
    await title.waitFor()
  }
  const save = () => btn('Save draft').click()
  return {
    p,
    s,
    calls,
    lists,
    writes,
    show,
    btn,
    text,
    focus,
    visible,
    settle,
    form,
    title,
    content,
    date,
    link,
    edit,
    save,
    aborted,
  }
}
