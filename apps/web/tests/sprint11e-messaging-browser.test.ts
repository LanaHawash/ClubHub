/// <reference lib="dom" />
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { setTimeout as delay } from 'node:timers/promises'
import { fixture, club, row, msg, range, gate, until, history } from './sprint11e-messaging-harness.ts'

test('guest sign-in, archived exclusion and active contact without membership or email', async (t) => {
  const { p, show, button, state, of } = await fixture(t)
  await show('club', '')
  const contact = button('Contact the club')
  await contact.press('Enter')
  await p.waitForFunction(() => (window as any).signIn)
  assert.equal(of('create').length, 0)
  state.archived = true
  await show('club', 'A', 'science')
  await p
    .getByRole('heading', { name: 'Science', exact: true })
    .first()
    .waitFor()
  assert.equal(await contact.count(), 0)
  state.archived = false
  await show('club')
  await contact.press('Enter')
  await p.getByRole('dialog').waitFor()
  await p.getByRole('textbox').waitFor()
  assert.ok(
    await p.evaluate(() =>
      document.querySelector('dialog:modal')?.contains(document.activeElement),
    ),
  )
  assert.equal(await p.evaluate(() => document.body.style.overflow), 'hidden')
  await p.keyboard.press('Escape')
  await p.getByRole('dialog').waitFor({ state: 'detached' })
  assert.ok(await contact.evaluate((e) => e === document.activeElement))
  assert.equal(await p.evaluate(() => document.body.style.overflow), '')
  await contact.click()
  await p.getByRole('textbox').waitFor()
  assert.ok(of('create').every((c) => c.body.clubId === 'arts'))
  assert.ok(
    of('latest').every((c) => c.url.pathname.endsWith('/arts/messages')),
  )
})
test('dashboard keyboard navigation, independent counts, previews, pagination and notification deep link', async (t) => {
  const { p, show, button, of, state } = await fixture(t)
  state.total = 21
  await show('dashboard')
  await p.locator('[aria-label="7 unread notifications"]').waitFor()
  assert.equal(
    await p.locator('[aria-label="105 unread messages"]').innerText(),
    '99+',
  )
  await button('Show messages').press('Enter')
  await p.getByText('You: preview').waitFor()
  await p.locator('[aria-label="3 unread messages"]').waitFor()
  assert.equal(of('read').length, 0)
  assert.ok(
    await p
      .locator('#dashboard-communication-panel > div')
      .evaluate(
        (e) =>
          getComputedStyle(e).transitionProperty === 'none' ||
          getComputedStyle(e).transitionDuration === '0s',
      ),
  )
  state.rows = [{ ...row, club: { ...club, name: 'Science' } }]
  await button('Next').click()
  await p.getByText('Science', { exact: true }).waitFor()
  assert.equal(of('list').at(-1)?.url.searchParams.get('page'), '2')
  await show('dashboard', 'A', 'arts', 1)
  await button('Show messages').waitFor()
  assert.equal(await p.getByText('Your club conversations').count(), 0)
})
test('real observer, plain text and keyboard send', async (t) => {
  const { show, box, lines, of, button } = await fixture(t)
  await show()
  await box.waitFor()
  await until(() => of('read').some((c) => c.body.throughSequence === '1'))
  await box.fill('delivered')
  await button('Send message').press('Enter')
  await lines.getByText('delivered', { exact: true }).waitFor()
  assert.equal(of('send').length, 1)
  assert.equal(await lines.count(), 2)
})

test('creation failure is announced and retry opens empty history', async (t) => {
  const { p, state, show, button } = await fixture(t)
  state.createStatus = 503
  state.latest = history([])
  await show('club')
  await button('Contact the club').click()
  await p.getByRole('dialog').getByRole('alert').waitFor()
  state.createStatus = 201
  await button('Retry').click()
  await p.getByText(/No messages yet/).waitFor()
})
for (const change of ['close', 'logout', 'account', 'club'])
  test('pending creation cannot reopen after ' + change, async (t) => {
    const { p, state, show, button, of } = await fixture(t)
    const g = gate()
    state.hold.create = g.promise
    await show('club')
    await button('Contact the club').click()
    await until(() => of('create').length > 0)
    if (change === 'close') await button('Close conversation').click()
    else
      await show(
        'club',
        change === 'logout' ? '' : change === 'account' ? 'B' : 'A',
        change === 'club' ? 'science' : 'arts',
      )
    await p.getByRole('dialog').waitFor({ state: 'detached' })
    g.resolve()
    await delay(100)
    assert.equal(of('latest').length, 0)
    assert.equal(await p.locator('dialog').count(), 0)
  })
test('exactly 30, multiple exclusive pages, failed older request, overlap and chronological precision', async (t) => {
  const { show, state, lines, button, p, of, sequences, focus } =
    await fixture(t)
  const base = 9007199254740992n
  const all = range(1, 62).map((_, i) => msg(base + BigInt(i)))
  const c = all[32].sequence,
    d = all[2].sequence
  state.latest = history(all.slice(32), c)
  state.older.set(c, history(all.slice(2, 32), d))
  state.older.set(d, history(all.slice(0, 2)))
  await show()
  await lines.last().waitFor()
  assert.equal(await lines.count(), 30)
  const older = button('Load older messages')
  state.olderStatus = 503
  await older.click()
  await p.getByRole('alert').waitFor()
  state.olderStatus = 200
  const g = gate()
  state.hold.older = g.promise
  await older.click()
  await until(() => of('older').length === 2)
  const incoming = msg(base + 62n)
  state.latest = history([...all.slice(33), incoming], all[33].sequence)
  await focus()
  await p.getByText(incoming.body, { exact: true }).waitFor()
  g.resolve()
  await p.getByText(all[2].body, { exact: true }).waitFor()
  await older.click()
  await p.getByText(all[0].body, { exact: true }).waitFor()
  assert.deepEqual(
    await sequences(),
    [...all, incoming].map((m) => m.sequence),
  )
  assert.deepEqual(
    of('older').map((c) => c.url.searchParams.get('beforeSequence')),
    [c, c, d],
  )
  assert.equal(await older.count(), 0)
})
for (const initial of [0, 1])
  test(
    'all 31 arrivals remain reachable after polling from ' + initial,
    async (t) => {
      const { show, state, box, focus, p, button, sequences } = await fixture(t)
      state.latest = history(range(1, initial))
      await show()
      await box.waitFor()
      const cursor = String(initial + 2)
      state.latest = history(range(initial + 2, initial + 31), cursor)
      state.older.set(cursor, history(range(1, initial + 1)))
      await focus()
      await p.getByText('line ' + (initial + 31), { exact: true }).waitFor()
      if (await button('Load older messages').count()) {
        await button('Load older messages').click()
        await p.getByText('line ' + (initial + 1), { exact: true }).waitFor()
      }
      assert.deepEqual(
        await sequences(),
        range(1, initial + 31).map((m) => m.sequence),
      )
    },
  )
test('preserves the visible anchor when older messages replace the pagination button', async (t) => {
  const { state, show, pane, button, p } = await fixture(t)
  state.latest = history(range(31, 60), '31')
  state.older.set('31', history(range(1, 30)))
  await show()
  await pane.waitFor()
  await pane.evaluate((e) => (e.scrollTop = 0))
  const anchor = p.getByText('line 31', { exact: true })
  const before = (await anchor.boundingBox())!.y
  await button('Load older messages').click()
  await p.getByText('line 1', { exact: true }).waitFor()
  const after = (await anchor.boundingBox())!.y
  assert.ok(
    Math.abs(after - before) < 50,
    'Anchor moved ' + (after - before) + 'px',
  )
})
test('initial bottom, offscreen arrival, rapid scroll and cumulative read cursor', async (t) => {
  const { state, show, pane, of, focus, p } = await fixture(t)
  state.latest = history(range(1, 30))
  await show()
  await pane.waitFor()
  await until(() => of('read').some((c) => c.body.throughSequence === '30'))
  assert.ok(
    await pane.evaluate(
      (e) =>
        e.scrollTop > 0 && e.scrollHeight - e.clientHeight - e.scrollTop < 2,
    ),
  )
  await pane.evaluate((e) => (e.scrollTop = 0))
  state.latest = history(range(2, 31), '2')
  await focus()
  await p.getByText('line 31', { exact: true }).waitFor()
  await delay(120)
  assert.equal(of('read').at(-1)?.body.throughSequence, '30')
  assert.equal(await pane.evaluate((e) => e.scrollTop), 0)
  await pane.evaluate((e) => {
    e.scrollTop = e.scrollHeight
    e.scrollTop = 0
    e.scrollTop = e.scrollHeight
  })
  await until(() => of('read').at(-1)?.body.throughSequence === '31')
  const cursors = of('read').map((c) => BigInt(c.body.throughSequence))
  assert.ok(cursors.every((n, i) => !i || n >= cursors[i - 1]))
})
test('follows arrivals when already at the bottom', async (t) => {
  const { state, show, pane, of, focus, p } = await fixture(t)
  state.latest = history(range(1, 30))
  await show()
  await until(() => of('read').at(-1)?.body.throughSequence === '30')
  state.latest = history(range(2, 31), '2')
  await focus()
  await p.getByText('line 31', { exact: true }).waitFor()
  await delay(100)
  assert.ok(
    await pane.evaluate(
      (e) => e.scrollHeight - e.clientHeight - e.scrollTop < 2,
    ),
    'newest line is below viewport',
  )
})
test('polling is single-flight, every 15s, latest only; closing stops refresh', async (t) => {
  const { p, state, show, box, of, focus, button } = await fixture(t)
  const now = Date.now()
  await p.clock.install({ time: now })
  await p.clock.pauseAt(now + 1000)
  state.latest = history(range(2, 31), '2')
  state.older.set('2', history([msg(1)]))
  await show()
  await box.waitFor()
  await button('Load older messages').evaluate((b: HTMLButtonElement) =>
    b.click(),
  )
  await p.getByText('line 1', { exact: true }).waitFor()
  const start = of('latest').length
  await p.clock.runFor(14999)
  await delay(60)
  assert.equal(of('latest').length, start)
  const g = gate()
  state.hold.latest = g.promise
  await p.clock.runFor(1)
  await until(() => of('latest').length > start)
  await focus()
  await p.clock.runFor(15000)
  await delay(60)
  assert.equal(of('latest').length, start + 1)
  g.resolve()
  await delay(60)
  await p.evaluate(() => document.dispatchEvent(new Event('visibilitychange')))
  await until(() => of('latest').length === start + 2)
  assert.equal(of('older').length, 1)
  await show('closed')
  await box.waitFor({ state: 'detached' })
  await p.clock.runFor(30000)
  await focus()
  await delay(80)
  assert.equal(of('latest').length, start + 2)
})

test('composer rejects blank, NUL and 4001 code points; keyboard submission preserves 4000', async (t) => {
  const { show, box, button, p, of, state } = await fixture(t)
  await show()
  await box.waitFor()
  const send = button('Send message')
  for (const text of ['', ' \n ', '🙂'.repeat(4001)]) {
    await box.fill(text)
    assert.ok(await send.isDisabled())
  }
  await box.fill('a\u0000b')
  await send.click()
  await p.getByRole('alert').waitFor()
  assert.equal(of('send').length, 0)
  const text = 'أ\nA' + '🙂'.repeat(3997)
  state.reply = msg(2, text, 'STUDENT')
  await box.fill(text)
  await box.press('Tab')
  await p.keyboard.press('Enter')
  await until(() => of('send').length === 1)
  assert.equal(of('send')[0].body.body, text)
  assert.match(of('send')[0].body.clientMessageId, /^[\da-f-]{36}$/)
})
test('double submission, transport failure, draft and idempotent retry with overlapping history', async (t) => {
  const { show, box, submit, button, p, of, state, lines } = await fixture(t)
  const g = gate()
  state.hold.send = g.promise
  state.sendStatus = 0
  await show()
  await submit()
  await until(() => of('send').length === 1)
  await p.locator('form').evaluate((f: HTMLFormElement) => {
    f.requestSubmit()
    f.requestSubmit()
  })
  assert.ok(await box.isDisabled())
  assert.ok(await button('Sending…').isDisabled())
  g.resolve()
  await p.getByRole('alert').waitFor()
  assert.equal(await box.inputValue(), 'delivered')
  state.sendStatus = 201
  state.latest = history([msg(1), state.reply])
  await button('Retry message').click()
  await lines.getByText('delivered').waitFor()
  assert.equal(of('send').length, 2)
  assert.deepEqual(of('send')[0].body, of('send')[1].body)
  assert.equal(await lines.count(), 2)
  assert.equal(await box.inputValue(), '')
})
test('permanent validation rejection permits editing the rejected message', async (t) => {
  const { state, show, submit, box, p } = await fixture(t)
  state.sendStatus = 400
  await show()
  await submit()
  await p.getByRole('alert').waitFor()
  assert.equal(await box.inputValue(), 'delivered')
  assert.ok(await box.isEditable(), 'rejected draft is locked')
})
for (const status of [401, 403])
  test(
    'send denial ' + status + ' clears private history and stops sending',
    async (t) => {
      const { state, show, submit, p, lines, button } = await fixture(t)
      state.sendStatus = status
      await show()
      await submit()
      await p.getByRole('alert').waitFor()
      assert.deepEqual(
        [await lines.count(), await button('Retry message').count()],
        [0, 0],
      )
    },
  )
for (const view of ['dashboard', 'club'])
  test('uncertain send keeps its key after leaving ' + view, async (t) => {
    const { state, show, submit, button, of, p, open, box } = await fixture(t)
    await show(view)
    const enter = async () =>
      view === 'dashboard' ? open() : button('Contact the club').click()
    await enter()
    state.sendStatus = 0
    await submit()
    await p.getByText('Retry message').waitFor()
    const first = of('send')[0].body
    await button(
      view === 'dashboard' ? 'Show notifications' : 'Close conversation',
    ).click()
    await box.waitFor({ state: 'detached' })
    // A lost response is indistinguishable from failure before persistence.
    // The latest snapshot may still predate the original commit.
    state.sendStatus = 201
    await enter()
    await box.waitFor()
    if (await button('Retry message').count())
      await button('Retry message').click()
    else await submit(first.body)
    await until(() => of('send').length === 2)
    assert.deepEqual(of('send')[1].body, first)
  })
test('committed send, failed refresh and recovery do not repeat the POST', async (t) => {
  const { state, show, submit, p, of, button, lines } = await fixture(t)
  await show()
  await lines.first().waitFor()
  state.historyStatus = 503
  await submit()
  await p.getByRole('alert').waitFor()
  state.latest = history([msg(1), state.reply])
  state.historyStatus = 200
  await button('Retry').click()
  await lines.getByText('delivered').waitFor()
  assert.equal(await lines.count(), 2)
  assert.equal(of('send').length, 1)
})
test('archive during sending becomes read-only and permits reading', async (t) => {
  const { state, show, submit, p, of, box, focus } = await fixture(t)
  await show()
  await box.waitFor()
  state.sendStatus = 409
  await submit()
  await p.getByRole('alert').waitFor()
  state.latest = {
    ...history(range(1, 2)),
    readOnly: true,
    club: { ...club, status: 'ARCHIVED' },
  }
  await focus()
  await p.getByText('This conversation is read-only.').waitFor()
  assert.equal(await box.count(), 0)
  await until(() => of('read').at(-1)?.body.throughSequence === '2')
})
for (const kind of ['send', 'older', 'latest', 'read'])
  test(
    'switching identity aborts pending ' + kind + ' and logout clears content',
    async (t) => {
      const { state, p, show, of, box, submit, button, lines } =
        await fixture(t)
      const g = gate()
      state.hold[kind] = g.promise
      state.latest = history([msg(2, 'private A')], '2')
      state.older.set('2', history([msg(1, 'secret A')]))
      await show()
      if (kind === 'send') await submit()
      if (kind === 'older') await button('Load older messages').click()
      await until(() => of(kind).length > 0)
      delete state.hold[kind]
      state.latest = history([msg(3, 'private B')])
      await show('thread', 'B', 'science')
      await lines.getByText('private B').waitFor()
      g.resolve()
      await delay(100)
      assert.doesNotMatch(
        await p.locator('body').innerText(),
        /private A|secret A|delivered/,
      )
      assert.ok(
        of('read')
          .filter((c) => c.auth === 'Bearer test-token-B')
          .every(
            (c) =>
              c.body.throughSequence === '3' &&
              c.url.pathname.includes('/science/'),
          ),
      )
      await show('closed')
      await box.waitFor({ state: 'detached' })
      assert.equal(await lines.count(), 0)
    },
  )
test('failed read is retried and arrivals during an in-flight read are acknowledged on refresh', async (t) => {
  const { state, show, of, focus, lines } = await fixture(t)
  state.readStatus = 503
  await show()
  await until(() => of('read').length === 1)
  await delay(100)
  const g = gate()
  state.hold.read = g.promise
  state.readStatus = 200
  await focus()
  await until(() => of('read').length === 2)
  state.latest = history(range(1, 2))
  await focus()
  await lines.getByText('line 2').waitFor()
  g.resolve()
  await delay(100)
  await focus()
  await until(() => of('read').at(-1)?.body.throughSequence === '2')
  assert.deepEqual(
    of('read').map((c) => c.body.throughSequence),
    ['1', '1', '2'],
  )
})
for (const mode of ['hidden', 'unfocused'])
  test(
    'suppresses reads while ' + mode + ' and resumes after return',
    async (t) => {
      const { show, of, p, lines } = await fixture(t)
      await p.evaluate((mode) => {
        if (mode === 'hidden')
          Object.defineProperty(document, 'visibilityState', {
            configurable: true,
            value: 'hidden',
          })
        else
          Object.defineProperty(document, 'hasFocus', {
            configurable: true,
            value: () => false,
          })
      }, mode)
      await show()
      await lines.first().waitFor()
      await delay(150)
      assert.equal(of('read').length, 0)
      await p.evaluate(() => {
        Reflect.deleteProperty(document, 'hasFocus')
        Reflect.deleteProperty(document, 'visibilityState')
        document.dispatchEvent(new Event('visibilitychange'))
        window.dispatchEvent(new Event('focus'))
      })
      await until(() => of('read').length > 0)
    },
  )
test('history authorization loss hides messages and recoverable polling resumes', async (t) => {
  const { state, p, show, focus, lines } = await fixture(t)
  await show()
  await lines.first().waitFor()
  for (const code of [401, 403, 503]) {
    state.historyStatus = code
    await focus()
    await p.getByRole('alert').waitFor()
    assert.equal(await lines.count(), 0)
    state.historyStatus = 200
    await focus()
    await lines.first().waitFor()
  }
})
test('switching student to club scope isolates the history and cursor', async (t) => {
  const { state, show, lines, of } = await fixture(t)
  await show()
  await lines.first().waitFor()
  state.latest = history([msg(5, 'club context', 'STUDENT')])
  await show('staff')
  await lines.getByText('club context').waitFor()
  await until(() => of('read').some((c) => c.body.side === 'CLUB'))
  assert.equal(of('latest').at(-1)?.url.searchParams.get('clubId'), 'arts')
  assert.equal(of('read').at(-1)?.body.clubId, 'arts')
  assert.equal(await lines.count(), 1)
})

test('preview and history render HTML literally; no author IDs or browser persistence', async (t) => {
  const { p, state, show, lines, calls } = await fixture(t)
  const text =
    '<script>window.ran=true</script><img src=x onerror="window.ran=true">'
  const payload = { ...msg(1, text), senderAccountId: 'internal-admin-uuid' }
  state.rows = [{ ...row, lastMessage: payload }]
  state.latest = history([payload])
  await show('dashboard')
  await p.getByRole('button', { name: 'Show messages' }).click()
  await p.getByText(text, { exact: true }).waitFor()
  assert.equal(await p.locator('#dashboard-communication-panel img').count(), 0)
  await p.getByRole('button', { name: /Fine Arts/ }).click()
  await lines.getByText(text, { exact: true }).waitFor()
  assert.equal(await lines.locator('script,img').count(), 0)
  assert.doesNotMatch(
    await p.locator('body').innerText(),
    /internal-admin-uuid|test-token-/,
  )
  assert.equal(await p.evaluate(() => (window as any).ran), undefined)
  assert.equal(
    await p.evaluate(() => localStorage.length + sessionStorage.length),
    0,
  )
  assert.ok(calls.every((c) => !c.url.href.includes('test-token-')))
})
test('notification filters, read and detail navigation survive panel switches', async (t) => {
  const { show, state, button, p, of } = await fixture(t)
  state.notice = true
  await show('dashboard')
  await button('Show messages').click()
  await button('Show notifications').click()
  await button('Unread').click()
  await until(() =>
    of('notifications').some(
      (c) => c.url.searchParams.get('state') === 'UNREAD',
    ),
  )
  await button('Mark "Payment update" as read').click()
  await until(() =>
    of('notifications').some((c) => c.url.pathname.endsWith('/notice/read')),
  )
  await button('Payment update').click()
  await p.getByRole('region', { name: 'Notification details' }).waitFor()
  await button('Back to notifications').click()
  await button('Show messages').waitFor()
  assert.equal(of('read').length, 0)
})
test('failed, zero and refreshed badge counts remain independent; empty inbox', async (t) => {
  const { p, state, of, show, button, focus } = await fixture(t)
  state.countStatus = 503
  state.rows = []
  state.total = 0
  await show('dashboard')
  await button('Show messages').click()
  await p.getByText('No conversations yet').waitFor()
  assert.equal(await p.locator('[aria-label$="unread messages"]').count(), 0)
  state.countStatus = 200
  state.count = 0
  const n = of('count').length
  await focus()
  await until(() => of('count').length > n)
  await delay(100)
  assert.equal(await p.locator('[aria-label$="unread messages"]').count(), 0)
  state.count = 11
  await focus()
  await p.locator('[aria-label="11 unread messages"]').waitFor()
  await p.locator('[aria-label="7 unread notifications"]').waitFor()
})
test('dashboard read refreshes the badge, back refreshes previews and archived status', async (t) => {
  const { p, state, show, of, open, button } = await fixture(t)
  const g = gate()
  state.hold.read = g.promise
  await show('dashboard')
  await open()
  await until(() => of('read').length > 0)
  state.count = 4
  g.resolve()
  await p.locator('[aria-label="4 unread messages"]').waitFor()
  state.rows = [
    { ...row, readOnly: true, lastMessage: msg(2, 'updated preview') },
  ]
  await button('Back to messages').click()
  await p.getByText('updated preview').waitFor()
  await p.getByText('Read-only', { exact: true }).waitFor()
})
test('leaving the messaging panel stops requests, including a pending read callback', async (t) => {
  const { p, state, show, open, button, of, focus } = await fixture(t)
  const g = gate()
  state.hold.read = g.promise
  await show('dashboard')
  await open()
  await until(() => of('read').length > 0)
  await button('Show notifications').click()
  await button('Show messages').waitFor()
  const before = of('count').length,
    reads = of('read').length
  g.resolve()
  await delay(120)
  assert.equal(of('count').length, before)
  for (let i = 0; i < 3; i++) {
    await button('Show messages').click()
    await button('Show notifications').click()
  }
  const n = of('latest').length
  await focus()
  await delay(120)
  assert.equal(of('latest').length, n)
  assert.equal(of('read').length, reads)
  assert.equal(await p.locator('textarea').count(), 0)
})
test('outgoing notification face stays painted during first half of normal flip', async (t) => {
  const { p, state, show, button } = await fixture(t)
  await p.emulateMedia({ reducedMotion: 'no-preference' })
  state.notice = true
  await show('dashboard')
  await p.getByText('Payment update').waitFor()
  const flip = p.locator('#dashboard-communication-panel > div')
  await flip.evaluate((e) => getComputedStyle(e).transform)
  await button('Show messages').evaluate((e: HTMLButtonElement) => e.click())
  const during = await flip.evaluate(async (e) => {
    await new Promise(requestAnimationFrame)
    return { active: e.getAnimations().length, text: e.children[0].textContent }
  })
  assert.ok(during.active > 0)
  assert.match(during.text ?? '', /Payment update/)
})
for (const width of [360, 768, 1280])
  test(
    'long bilingual content, narrow dashboard and keyboard focus at ' + width,
    async (t) => {
      const { p, state, show, open, pane, box, lines } = await fixture(t, width)
      state.rows = [
        { ...row, club: { ...club, name: 'Fine Arts ' + 'Long'.repeat(24) } },
      ]
      state.latest = history([
        ...range(1, 29),
        msg(30, 'مرحبا ' + 'A'.repeat(2000)),
      ])
      await show('dashboard')
      await open()
      await box.fill('keyboard')
      await box.press('Tab')
      assert.ok(
        await p.evaluate(() =>
          document.activeElement?.matches('button:focus-visible'),
        ),
      )
      assert.equal(await lines.count(), 30)
      assert.ok(await pane.evaluate((e) => e.scrollWidth <= e.clientWidth + 1))
      assert.ok(
        await p.evaluate(
          () => document.documentElement.scrollWidth <= innerWidth + 1,
        ),
      )
    },
  )
test('sending does not acknowledge unseen newer arrivals while reading the top', async (t) => {
  const { state, show, pane, of, focus, lines, submit } = await fixture(t)
  state.latest = history(range(1, 30))
  await show()
  await until(() => of('read').at(-1)?.body.throughSequence === '30')
  await pane.evaluate((e) => (e.scrollTop = 0))
  state.latest = history(range(2, 31), '2')
  await focus()
  await lines.getByText('line 31', { exact: true }).waitFor()
  state.reply = msg(32, 'delivered', 'STUDENT')
  state.latest = history([...range(3, 31), state.reply], '3')
  await submit()
  await lines.getByText('delivered').waitFor()
  await delay(150)
  assert.equal(of('read').at(-1)?.body.throughSequence, '30')
})

test('a history pane below the browser viewport cannot acknowledge unseen messages', async (t) => {
  const { p, show, of, lines, pane } = await fixture(t)
  await p.addStyleTag({ content: '#root {padding-top:1500px}' })
  await show()
  await lines.first().waitFor()
  assert.ok((await pane.boundingBox())!.y > 800)
  await delay(250)
  assert.equal(of('read').length, 0)
  await pane.scrollIntoViewIfNeeded()
  await until(() => of('read').length === 1)
})
test('lost response after persistence reconciles the same message ID on retry', async (t) => {
  const { state, show, submit, p, button, of, lines, focus } = await fixture(t)
  state.sendStatus = 0
  await show()
  await submit()
  await button('Retry message').waitFor()
  state.latest = history([msg(1), state.reply])
  await focus()
  await lines.getByText('delivered').waitFor()
  state.sendStatus = 201
  await button('Retry message').click()
  await button('Send message').waitFor()
  assert.deepEqual(
    of('send').map((c) => c.body.clientMessageId),
    Array(2).fill(of('send')[0].body.clientMessageId),
  )
  assert.equal(await p.getByText('delivered', { exact: true }).count(), 1)
})
test('StrictMode contact completes once per opening and loading is announced', async (t) => {
  const { p, state, show, button, box, of } = await fixture(t)
  const completed: string[] = []
  p.on('response', (r) => {
    if (r.request().method() === 'POST' && r.url().endsWith('/conversations'))
      completed.push(r.url())
  })
  const g = gate()
  state.hold.latest = g.promise
  await show('club')
  await button('Contact the club').click()
  await p
    .getByRole('dialog')
    .getByRole('status')
    .getByText(/Loading conversation/)
    .or(p.getByText(/Loading conversation/))
    .first()
    .waitFor()
  assert.equal(
    await p.getByText(/Loading conversation/).getAttribute('role'),
    'status',
  )
  g.resolve()
  await box.waitFor()
  assert.equal(completed.length, 1)
  assert.ok(of('create').length <= 2)
})
