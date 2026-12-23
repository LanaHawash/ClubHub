/// <reference lib="dom" />
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { setTimeout as delay } from 'node:timers/promises'
import {
  fixture,
  msg,
  gate,
  until,
  history,
} from './sprint11e-messaging-harness.ts'
type F = Awaited<ReturnType<typeof fixture>>
const stream = (size: number, base = 0n) =>
  Array.from({ length: size }, (_, i) => {
    const n = base + BigInt(i + 1)
    const m = msg(n)
    return { ...m, body: 'identity ' + m.id }
  })
// Serve exclusive history windows from a fixed ordered transcript.
function publish(f: F, all: ReturnType<typeof stream>) {
  const page = (end: number) => {
    const start = Math.max(0, end - 30)
    return history(all.slice(start, end), start ? all[start].sequence : null)
  }
  f.state.latest = page(all.length)
  all.forEach((item, i) => f.state.older.set(item.sequence, page(i)))
}
async function burst(f: F, all: ReturnType<typeof stream>) {
  publish(f, all)
  await f.focus()
  await f.lines.getByText(all.at(-1)!.body, { exact: true }).waitFor()
}
async function complete(f: F, all: ReturnType<typeof stream>) {
  const older = f.button('Load older messages')
  for (let i = 0; i < all.length && (await older.count()); i++) {
    const previous = await f.lines.count()
    await older.click()
    await f.p.waitForFunction(
      (n) => document.querySelectorAll('[data-message-sequence]').length > n,
      previous,
    )
  }
  const got = await f.lines.evaluateAll((nodes) =>
    nodes.map((e) => [
      e.getAttribute('data-message-sequence'),
      e.querySelector('p[dir]')?.textContent,
    ]),
  )
  assert.deepEqual(
    got,
    all.map((m) => [m.sequence, m.body]),
  )
}
for (const sizes of [
  [0, 100],
  [0, 100, 180],
  [40, 103, 170, 250],
])
  test(
    'all identities across consecutive bursts ' + sizes.join(' → '),
    async (t) => {
      const f = await fixture(t),
        all = stream(sizes.at(-1)!, sizes.length === 4 ? 9007199254740992n : 0n)
      publish(f, all.slice(0, sizes[0]))
      await f.show()
      await f.box.waitFor()
      for (const n of sizes.slice(1)) await burst(f, all.slice(0, n))
      await complete(f, all)
    },
  )
test('failed gap page, retry overlapping a third burst, previously loaded prefix and visible reads', async (t) => {
  const f = await fixture(t),
    all = stream(235)
  publish(f, all.slice(0, 41))
  await f.show()
  const older = f.button('Load older messages')
  await older.click()
  await f.lines.getByText('identity m1', { exact: true }).waitFor()
  await burst(f, all.slice(0, 110))
  await burst(f, all.slice(0, 180))
  f.state.olderStatus = 503
  await older.click()
  await f.p.getByRole('alert').waitFor()
  const g = gate()
  f.state.olderStatus = 200
  f.state.hold.older = g.promise
  await older.click()
  await until(() => f.of('older').length === 3)
  await burst(f, all)
  assert.equal(
    await f.lines.getByText('identity m1', { exact: true }).count(),
    1,
  )
  g.resolve()
  await f.lines.getByText('identity m150', { exact: true }).waitFor()
  await complete(f, all)
  await f.pane.evaluate((e) => (e.scrollTop = e.scrollHeight))
  await until(() => f.of('read').at(-1)?.body.throughSequence === '235')
})
async function unresolved(f: F, status = 500, body = 'draft A') {
  f.state.sendStatus = status
  await f.submit(body)
  await f.button('Retry message').waitFor()
  return f.of('send').at(-1)!.body
}
async function close(f: F, id = 'A') {
  await f.show('closed', id)
  await f.p.locator('#root > *').first().waitFor({ state: 'detached' })
}
test('same signed-in account retains unresolved key across access-token renewal and reopen', async (t) => {
  const f = await fixture(t)
  await f.show()
  const first = await unresolved(f)
  await close(f)
  await f.show('thread', 'A', 'arts', 0, 'renewed-A')
  await f.box.waitFor()
  f.state.sendStatus = 201
  if (await f.button('Retry message').count())
    await f.button('Retry message').click()
  else await f.submit(first.body)
  await until(() => f.of('send').length === 2)
  assert.equal(f.of('send')[1].auth, 'Bearer renewed-A')
  assert.deepEqual(f.of('send')[1].body, first)
})
test('logout, different account and returning with even the old token cannot restore a pending draft', async (t) => {
  const f = await fixture(t)
  await f.show()
  await unresolved(f)
  await close(f, '')
  for (const id of ['B', 'A']) {
    await f.show('thread', id)
    await f.box.waitFor()
    assert.equal(await f.box.inputValue(), '')
    assert.ok(await f.box.isEditable())
    await close(f, id)
  }
})
test('two simultaneous unresolved conversations remain separate from club context and clear on account switch', async (t) => {
  const f = await fixture(t)
  const attempts = new Map()
  for (const id of ['arts', 'science']) {
    await f.show('thread', 'A', id)
    attempts.set(id, await unresolved(f, 0, 'private ' + id))
    await close(f)
  }
  await f.show('staff')
  assert.equal(await f.box.inputValue(), '')
  await close(f)
  for (const id of ['science', 'arts']) {
    await f.show('thread', 'A', id)
    assert.equal(await f.box.inputValue(), attempts.get(id).body)
    await f.button('Retry message').click()
    await until(() => f.of('send').length === (id === 'science' ? 3 : 4))
    assert.deepEqual(f.of('send').at(-1)?.body, attempts.get(id))
    await close(f)
  }
  await f.show('thread', 'B')
  assert.equal(await f.box.inputValue(), '')
  await close(f, 'B')
  await f.show()
  assert.equal(await f.box.inputValue(), '')
})
test('close while POST in flight, late original success, retry and cleanup on reopen', async (t) => {
  const f = await fixture(t),
    g = gate()
  f.state.hold.send = g.promise
  await f.show()
  await f.submit()
  await until(() => f.of('send').length === 1)
  await close(f)
  await f.show()
  await f.button('Retry message').waitFor()
  g.resolve()
  await delay(100)
  f.state.latest = history([msg(1), f.state.reply])
  await f.button('Retry message').click()
  await f.button('Send message').waitFor()
  assert.deepEqual(f.of('send')[0].body, f.of('send')[1].body)
  await close(f)
  await f.show()
  assert.equal(await f.box.inputValue(), '')
  assert.equal(await f.lines.getByText('delivered').count(), 1)
})
test('400 edits rotate identity, 429 and 500 retries preserve it through success', async (t) => {
  const f = await fixture(t)
  await f.show()
  f.state.sendStatus = 400
  await f.submit('bad')
  await f.p.getByRole('alert').waitFor()
  const edit = await unresolved(f, 429, 'edited')
  assert.notEqual(edit.clientMessageId, f.of('send')[0].body.clientMessageId)
  for (const status of [500, 201]) {
    f.state.sendStatus = status
    const response = f.p.waitForResponse(
      (r) => r.request().method() === 'POST' && r.status() === status,
    )
    await f.button('Retry message').click()
    await response
    assert.deepEqual(f.of('send').at(-1)?.body, edit)
  }
  await f.button('Send message').waitFor()
  assert.equal(await f.box.inputValue(), '')
})
for (const kind of ['older', 'read'])
  test(
    kind +
      ' authorization denial invalidates outstanding POST, history and pending attempt',
    async (t) => {
      const f = await fixture(t),
        g = gate(),
        deny = gate()
      f.state.latest = history([msg(2, 'confidential')], '2')
      f.state.hold.send = g.promise
      f.state.hold[kind] = deny.promise
      if (kind === 'older') f.state.olderStatus = 403
      else f.state.readStatus = 401
      await f.show()
      await f.submit()
      await until(() => f.of('send').length === 1)
      if (kind === 'older') await f.button('Load older messages').click()
      await until(() => f.of(kind).length > 0)
      deny.resolve()
      await f.p.getByText(/Close and reopen/).waitFor()
      g.resolve()
      await delay(100)
      assert.equal(await f.lines.count(), 0)
      assert.equal(await f.box.count(), 0)
      await close(f)
      f.state.readStatus = 200
      f.state.latest = history([])
      await f.show()
      assert.equal(await f.box.inputValue(), '')
    },
  )
test('latest poll denial purges private retained history and unresolved draft before recovery', async (t) => {
  const f = await fixture(t)
  f.state.latest = history([msg(1, 'old private line')])
  await f.show()
  await unresolved(f)
  f.state.historyStatus = 403
  await f.focus()
  await f.p.getByText('Rejected latest').waitFor()
  assert.equal(await f.lines.count(), 0)
  f.state.latest = history([])
  f.state.historyStatus = 200
  await f.focus()
  await delay(250)
  if (await f.box.count())
    assert.deepEqual([await f.lines.count(), await f.box.inputValue()], [0, ''])
  await close(f)
  await f.show()
  assert.equal(await f.box.inputValue(), '')
})
test('late successful older page cannot restore private rows after latest 401', async (t) => {
  const f = await fixture(t),
    g = gate()
  publish(f, stream(31))
  f.state.hold.older = g.promise
  await f.show()
  await f.button('Load older messages').click()
  await until(() => f.of('older').length === 1)
  f.state.historyStatus = 401
  await f.focus()
  await f.p.getByText('Rejected latest').waitFor()
  g.resolve()
  await delay(100)
  f.state.historyStatus = 200
  f.state.latest = history([])
  await f.focus()
  await delay(250)
  assert.equal(await f.lines.count(), 0)
})
test('list denial removes previews and allows a fresh authorized list', async (t) => {
  const f = await fixture(t)
  await f.show('dashboard')
  await f.button('Show messages').click()
  await f.p.getByText('You: preview').waitFor()
  f.state.listStatus = 403
  await f.focus()
  await f.p.getByText('Rejected list').waitFor()
  assert.equal(await f.p.getByText('You: preview').count(), 0)
  f.state.listStatus = 200
  f.state.rows = []
  f.state.total = 0
  await f.focus()
  await f.p.getByText('No conversations yet').waitFor()
})
test('unread 401 hides private conversation even while the independent latest request is pending', async (t) => {
  const f = await fixture(t),
    g = gate()
  f.state.readStatus = 503
  await f.show('dashboard')
  await f.open()
  await f.p.locator('[aria-label="105 unread messages"]').waitFor()
  f.state.hold.latest = g.promise
  f.state.countStatus = 401
  const denied = f.p.waitForResponse(
    (r) => r.url().includes('unread-count') && r.status() === 401,
  )
  await f.focus()
  await denied
  await f.p
    .locator('[aria-label="105 unread messages"]')
    .waitFor({ state: 'detached' })
  const visible = await f.lines.count()
  g.resolve()
  await delay(100)
  assert.deepEqual([visible, await f.lines.count()], [0, 0])
})
test('late read rejection for account A cannot invalidate the active account B', async (t) => {
  const f = await fixture(t),
    g = gate()
  f.state.hold.read = g.promise
  f.state.readStatus = 403
  await f.show()
  await until(() => f.of('read').length === 1)
  delete f.state.hold.read
  f.state.readStatus = 200
  f.state.latest = history([msg(3, 'only B')])
  await f.show('thread', 'B')
  await f.lines.getByText('only B').waitFor()
  await until(() => f.of('read').at(-1)?.auth === 'Bearer test-token-B')
  g.resolve()
  await delay(150)
  assert.equal(
    await f.lines.innerText().then((s) => s.includes('only B')),
    true,
  )
  assert.ok(await f.box.isEditable())
})

test('partial 5% intersection waits for 10% threshold on scroll, then resize reveals second message', async (t) => {
  const f = await fixture(t)
  await f.p.addStyleTag({ content: '#root {padding-top:1000px}' })
  await f.show()
  await f.lines.first().waitFor()
  await delay(120)
  assert.equal(f.of('read').length, 0)
  const rect = (await f.lines.first().boundingBox())!
  const position = async (ratio: number) =>
    f.p.evaluate(
      (y) => window.scrollTo(0, y),
      rect.y + rect.height * ratio - 800,
    )
  await position(0.05)
  await delay(150)
  const partial = (await f.lines.first().boundingBox())!
  assert.ok(partial.y < 800 && partial.y + partial.height * 0.1 > 800)
  assert.equal(f.of('read').length, 0)
  await position(0.3)
  await until(() => f.of('read').length === 1)
  f.state.latest = history(stream(2))
  await f.focus()
  await f.lines.getByText('identity m2').waitFor()
  await delay(100)
  assert.equal(f.of('read').length, 1)
  await f.p.setViewportSize({ width: 1280, height: 1050 })
  await until(() => f.of('read').at(-1)?.body.throughSequence === '2')
})
test('failed acknowledgment followed by a higher visible cursor and focus without scrolling', async (t) => {
  const f = await fixture(t)
  f.state.readStatus = 500
  await f.show()
  await until(() => f.of('read').length === 1)
  await delay(100)
  f.state.readStatus = 200
  await burst(f, stream(2))
  await delay(120)
  await f.focus()
  await until(() => f.of('read').at(-1)?.body.throughSequence === '2')
  assert.equal(await f.pane.evaluate((e) => e.scrollTop), 0)
})
test('a visible arrival hidden while the previous read was in flight does not advance on a hidden panel', async (t) => {
  const f = await fixture(t),
    g = gate()
  f.state.hold.read = g.promise
  await f.show('dashboard')
  await f.open()
  await f.pane.scrollIntoViewIfNeeded()
  await until(() => f.of('read').length === 1)
  await burst(f, stream(2))
  await delay(100)
  await f.p.emulateMedia({ reducedMotion: 'no-preference' })
  await f.button('Show notifications').click()
  g.resolve()
  await f.focus()
  await delay(150)
  assert.equal(f.of('read').length, 1)
})
const copies =
  '#dashboard-communication-panel div[inert][aria-hidden="true"].pointer-events-none > *'
async function flipPrivate(f: F) {
  f.state.latest = history([
    msg(1, 'private A <img src=x onerror="window.ran=1">'),
  ])
  await f.show('dashboard')
  await f.open()
  await f.box.fill('unsent secret')
  await f.p.emulateMedia({ reducedMotion: 'no-preference' })
  await f
    .button('Show notifications')
    .evaluate((b: HTMLButtonElement) => b.click())
  await f.p.locator(copies).waitFor({ state: 'attached' })
}
for (const mode of ['logout', 'account', 'renewal'])
  test('private outgoing snapshot is removed on ' + mode, async (t) => {
    const f = await fixture(t)
    await flipPrivate(f)
    if (mode === 'logout') await close(f, '')
    else {
      await f.show(
        'dashboard',
        mode === 'account' ? 'B' : 'A',
        'arts',
        0,
        mode === 'renewal' ? 'renewed-A' : undefined,
      )
      await until(() =>
        f
          .of('count')
          .some(
            (c) =>
              c.auth ===
              (mode === 'account' ? 'Bearer test-token-B' : 'Bearer renewed-A'),
          ),
      )
    }
    assert.equal(await f.p.locator(copies).count(), 0)
    assert.doesNotMatch(
      await f.p.locator('#root').evaluate((e) => e.outerHTML),
      /private A|unsent secret/,
    )
  })
test('snapshot strips draft and controls from interaction, does not execute markup or poll', async (t) => {
  const f = await fixture(t)
  await flipPrivate(f)
  const copy = f.p.locator(copies)
  const result = await copy.evaluate((e) => {
    const b = e.querySelector('button')!
    b.focus()
    return {
      text: e.textContent,
      editable: e.querySelectorAll(
        'input,textarea,select,img,script,[id],[name]',
      ).length,
      focused: b === document.activeElement,
      pointer: getComputedStyle(b).pointerEvents,
      inert: !!b.closest('[inert]'),
    }
  })
  assert.match(result.text ?? '', /private A/)
  assert.doesNotMatch(result.text ?? '', /unsent secret/)
  assert.deepEqual(
    [result.editable, result.focused, result.pointer, result.inert],
    [0, false, 'none', true],
  )
  assert.equal(await f.button('Back to messages').count(), 0)
  const n = f.of('latest').length,
    r = f.of('read').length
  await f.focus()
  await delay(650)
  assert.equal(await copy.count(), 0)
  assert.deepEqual([f.of('latest').length, f.of('read').length], [n, r])
  assert.equal(await f.p.evaluate(() => (window as any).ran), undefined)
})
test('rapid reversals keep one snapshot and clear on completion, reduced motion skips cloning', async (t) => {
  const f = await fixture(t)
  const now = Date.now()
  await f.p.clock.install({ time: now })
  await f.p.clock.pauseAt(now + 1000)
  f.state.notice = true
  await f.show('dashboard')
  await f.p.getByText('Payment update').waitFor()
  await f.p.emulateMedia({ reducedMotion: 'no-preference' })
  for (let i = 0; i < 8; i++) {
    await f
      .button(i % 2 ? 'Show notifications' : 'Show messages')
      .evaluate((b: HTMLButtonElement) => b.click())
    await f.button(i % 2 ? 'Show messages' : 'Show notifications').waitFor()
    assert.equal(await f.p.locator(copies).count(), 1)
  }
  await f.p.clock.runFor(499)
  assert.equal(await f.p.locator(copies).count(), 1)
  await f.p.clock.runFor(1)
  assert.equal(await f.p.locator(copies).count(), 0)
  await f.p.emulateMedia({ reducedMotion: 'reduce' })
  await f.button('Show messages').evaluate((b: HTMLButtonElement) => b.click())
  await f.button('Show notifications').waitFor()
  assert.equal(await f.p.locator(copies).count(), 0)
})
test('notification destination opened mid-transition cannot restore an old snapshot', async (t) => {
  const f = await fixture(t)
  f.state.notice = true
  await flipPrivate(f)
  await f.button('Payment update').evaluate((b: HTMLButtonElement) => b.click())
  await f.button('Back to notifications').waitFor()
  assert.equal(await f.p.locator(copies).count(), 0)
  await f.button('Back to notifications').click()
  await delay(600)
  assert.doesNotMatch(
    await f.p.locator('#root').innerHTML(),
    /private A|unsent secret/,
  )
})
test('20 polling cycles retain 430 identities once, with one observer and timer, both released on close', async (t) => {
  const f = await fixture(t),
    now = Date.now()
  await f.p.clock.install({ time: now })
  await f.p.clock.pauseAt(now + 1000)
  await f.p.evaluate(() => {
    const active = new Set<IntersectionObserver>(),
      timers = new Set<number>()
    const observe = IntersectionObserver.prototype.observe,
      disconnect = IntersectionObserver.prototype.disconnect
    IntersectionObserver.prototype.observe = function (e) {
      active.add(this)
      return observe.call(this, e)
    }
    IntersectionObserver.prototype.disconnect = function () {
      active.delete(this)
      return disconnect.call(this)
    }
    const start = window.setInterval.bind(window),
      stop = window.clearInterval.bind(window)
    window.setInterval = ((
      handler: TimerHandler,
      ms?: number,
      ...args: unknown[]
    ) => {
      const id = start(handler, ms, ...args)
      if (ms === 15000) timers.add(id)
      return id
    }) as typeof window.setInterval
    window.clearInterval = ((id?: number) => {
      if (id !== undefined) timers.delete(id)
      stop(id)
    }) as typeof window.clearInterval
    Object.assign(window, { resources: () => [active.size, timers.size] })
  })
  const resources = () => f.p.evaluate(() => (window as any).resources())
  const all = stream(430)
  publish(f, all.slice(0, 30))
  await f.show()
  await f.box.waitFor()
  const n = f.of('latest').length
  await f.pane.evaluate((e) => (e.scrollTop = 0))
  await f.p.clock.runFor(50)
  for (let i = 1; i <= 20; i++) {
    const size = 30 + 20 * i
    publish(f, all.slice(0, size))
    await f.p.clock.fastForward(15000)
    await f.lines.getByText(all[size - 1].body, { exact: true }).waitFor()
    assert.equal(f.of('latest').length, n + i)
    assert.deepEqual(await resources(), [1, 1])
  }
  assert.equal(await f.pane.evaluate((e) => e.scrollTop), 0)
  await complete(f, all)
  for (let i = 0; i < 3; i++) {
    await close(f)
    await delay(60)
    assert.deepEqual(await resources(), [0, 0])
    await f.show()
    await f.box.waitFor()
    await delay(60)
    assert.deepEqual(await resources(), [1, 1])
  }
  await close(f)
  await delay(80)
  const requests = f.of('latest').length
  await f.p.clock.fastForward(60000)
  await delay(100)
  assert.deepEqual(await resources(), [0, 0])
  assert.equal(f.of('latest').length, requests)
  t.diagnostic(
    '20 polls, 430 rows, 3 reopenings; active observers/intervals 1/1 mounted, 0/0 closed',
  )
})
