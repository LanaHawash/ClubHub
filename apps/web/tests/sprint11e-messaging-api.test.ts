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
          new URL('../src/api/messages.ts', import.meta.url),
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
const student = { side: 'STUDENT' } as const,
  club = { side: 'CLUB', clubId: 'arts' } as const
const cursor = '9007199254740993',
  root = '/api/messages/conversations',
  path = root + '/a%2Fb'
const send = {
  ...student,
  body: 'أهلا 🙂\nこんにちは',
  clientMessageId: crypto.randomUUID(),
}
const read = { ...club, throughSequence: cursor }
const cases: [
  string,
  string,
  unknown,
  (signal: AbortSignal) => Promise<unknown>,
][] = [
  [
    'POST',
    root,
    { clubId: 'arts' },
    (s) => api.createConversation('token', 'arts', s),
  ],
  [
    'GET',
    root + '?side=STUDENT&page=2&limit=20',
    undefined,
    (s) => api.getConversations('token', { ...student, page: 2, limit: 20 }, s),
  ],
  [
    'GET',
    path + '/messages?side=STUDENT&beforeSequence=' + cursor + '&limit=30',
    undefined,
    (s) =>
      api.getConversationMessages(
        'token',
        'a/b',
        { ...student, beforeSequence: cursor, limit: 30 },
        s,
      ),
  ],
  [
    'POST',
    path + '/messages',
    send,
    (s) => api.sendConversationMessage('token', 'a/b', send, s),
  ],
  [
    'PATCH',
    path + '/read',
    read,
    (s) => api.markConversationRead('token', 'a/b', read, s),
  ],
  [
    'GET',
    '/api/messages/unread-count?side=CLUB&clubId=arts',
    undefined,
    (s) => api.getMessagingUnreadCount('token', club, s),
  ],
]
for (const [method, path, body, run] of cases)
  test(method + ' ' + path, async (t) => {
    const { signal } = new AbortController()
    t.mock.method(
      globalThis,
      'fetch',
      async (url: string, init: RequestInit) => {
        assert.equal(url, path)
        assert.equal(init.method, method)
        assert.equal(init.signal, signal)
        assert.equal(init.cache, 'no-store')
        const headers = new Headers(init.headers)
        assert.equal(headers.get('authorization'), 'Bearer token')
        if (body) assert.equal(headers.get('content-type'), 'application/json')
        assert.deepEqual(
          init.body ? JSON.parse(String(init.body)) : undefined,
          body,
        )
        return Response.json({ sequence: cursor })
      },
    )
    assert.deepEqual(await run(signal), { sequence: cursor })
  })
test('HTTP failures preserve the API explanation', async (t) => {
  t.mock.method(globalThis, 'fetch', async () =>
    Response.json({ message: 'access denied' }, { status: 403 }),
  )
  await assert.rejects(
    api.getMessagingUnreadCount('token', student),
    /access denied/,
  )
})
