import { test, before } from 'node:test'
import assert from 'node:assert/strict'
import { build } from 'vite'
import { fileURLToPath } from 'node:url'

// The Node test project uses NodeNext. Load the browser module via Vite,
// which resolves the same extensionless imports as the application.
let api: Record<string, (...args: unknown[]) => Promise<unknown>>
before(async () => {
  const result = await build({
    configFile: false,
    envFile: false,
    logLevel: 'error',
    build: {
      write: false,
      lib: {
        entry: fileURLToPath(
          new URL('../src/api/announcements.ts', import.meta.url),
        ),
        formats: ['es'],
      },
    },
  })
  const output = Array.isArray(result) ? result[0] : result
  if (!('output' in output)) throw Error('watch mode')
  api = await import(
    'data:text/javascript;base64,' +
      Buffer.from(output.output[0].code).toString('base64')
  )
})

const base = '/api/announcements',
  manage = base + '/manage',
  id = 'a/b ?#',
  detail = manage + '/a%2Fb%20%3F%23'
const draft = {
  title: 'News',
  content: 'Hello',
  targetAll: true,
  category: 'GENERAL',
}
const cases: [string, string, string, unknown[], object?][] = [
  ['listPublicAnnouncements', 'GET', base, [null, {}]],
  [
    'listPublicAnnouncements',
    'GET',
    base + '?page=2&limit=20',
    ['key', { page: 2, limit: 20 }],
  ],
  [
    'listManagedAnnouncements',
    'GET',
    manage + '?page=1&limit=20&status=EXPIRED&category=GENERAL',
    ['key', { page: 1, limit: 20, status: 'EXPIRED', category: 'GENERAL' }],
  ],
  ['getManagedAnnouncement', 'GET', detail, ['key', id]],
  ['createAnnouncementDraft', 'POST', manage, ['key', draft], draft],
  [
    'updateAnnouncementDraft',
    'PATCH',
    detail,
    ['key', id, { linkUrl: null }],
    { linkUrl: null },
  ],
  ['deleteAnnouncementDraft', 'DELETE', detail, ['key', id]],
  ['publishAnnouncement', 'POST', detail + '/publish', ['key', id]],
  ['withdrawAnnouncement', 'POST', detail + '/withdraw', ['key', id]],
  [
    'createAnnouncementRepublication',
    'POST',
    detail + '/republication',
    ['key', id],
  ],
]
for (const [fn, method, path, args, body] of cases)
  test('A ' + method + ' ' + path, async (t) => {
    const controller = new AbortController()
    const mock = t.mock.method(
      globalThis,
      'fetch',
      async (url: string, init: RequestInit) => {
        assert.equal(url, path)
        assert.equal(init.method, method)
        assert.equal(init.signal, controller.signal)
        assert.equal(init.cache, 'no-store')
        const headers = new Headers(init.headers)
        assert.equal(
          headers.get('authorization'),
          args[0] ? 'Bearer key' : null,
        )
        assert.equal(
          headers.get('content-type'),
          body ? 'application/json' : null,
        )
        assert.equal(init.body, JSON.stringify(body))
        return method === 'DELETE'
          ? new Response(null, { status: 204 })
          : Response.json({ id })
      },
    )
    assert.deepEqual(
      await api[fn](...args, controller.signal),
      method === 'DELETE' ? undefined : { id },
    )
    assert.equal(mock.mock.callCount(), 1)
  })
for (const status of [400, 401, 403, 404, 409, 500, 0, 200, 201])
  test('A no retries or fallback on ' + status, async (t) => {
    const mock = t.mock.method(
      globalThis,
      'fetch',
      async (_url: string, init: RequestInit) => {
        assert.equal(
          new Headers(init.headers).get('authorization'),
          'Bearer invalid',
        )
        if (!status) throw TypeError('offline')
        return status < 300
          ? new Response(status === 200 ? '' : '{', { status })
          : Response.json({ message: 'Denied' }, { status })
      },
    )
    for (const request of [
      () => api.listPublicAnnouncements('invalid'),
      () => api.publishAnnouncement('invalid', id),
    ]) {
      await assert.rejects(
        request,
        status >= 400 ? { status } : status ? SyntaxError : TypeError,
      )
    }
    assert.equal(mock.mock.callCount(), 2)
  })
test('A safe links and canonical length', () => {
  for (const value of [
    'https://example.org',
    ' http://EXAMPLE.org/a?x=2#f ',
    'https://例子.测试/路',
  ])
    assert.equal(api.safeAnnouncementLink(value), new URL(value).href)
  for (const value of [
    '',
    null,
    undefined,
    '  ',
    'javascript:alert(1)',
    'data:text/html,test',
    'file:///x',
    'ftp://example.org',
    '//example.org',
    '/relative',
    'https://u:p@example.org',
    'https://u@example.org',
    'https://',
    'https://[bad',
    'https://example.org/' + 'x'.repeat(2048),
    ...['\0', '\n', '\t', '\x7f', '\x85'].map(
      (c) => 'https://example.org/a' + c + 'b',
    ),
  ])
    assert.equal(api.safeAnnouncementLink(value), null)
})
