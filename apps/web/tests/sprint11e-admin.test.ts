/// <reference lib="dom" />
import { test, type TestContext } from 'node:test'
import assert from 'node:assert/strict'
import { setTimeout as delay } from 'node:timers/promises'
import {
  fixture,
  gate,
  history,
  msg,
  row,
  until,
} from './sprint11e-messaging-harness.ts'

const date = '2026-12-01T10:00:00Z'
const student = 'Private Student'
const thread = (name: string | null = student, id = 'thread-one') => ({
  ...row,
  id,
  studentDisplayName: name,
  studentAccountId: 'owner-' + id,
  lastMessage: { ...msg(1, 'Private preview', 'STUDENT'), conversationId: id },
})
const transcript = (name = student, body = 'Private history') => ({
  ...history([msg(1, body, 'STUDENT')]),
  conversationId: 'thread-one',
  studentDisplayName: name,
})
async function admin(t: TestContext, width = 1280) {
  const f = await fixture(t, width),
    { p, state, show } = f
  state.rows = [thread()]
  state.latest = transcript()
  state.reply = msg(2, 'Reply', 'CLUB')
  const extra = {
    overview: 200,
    notices: 7,
    notificationStatus: 200,
    total: 0,
    invite: false,
    revision: false,
  }
  const requests: { url: URL; method: string; body: any }[] = []
  const event = {
    id: 'joint',
    title: 'Joint meeting',
    category: 'WORKSHOP',
    revision: 3,
    club: { id: 'host', name: 'Host' },
    permissions: { canRespond: true },
    collaborators: [],
    eligibleFaculties: [],
    eligibleMajors: [],
    startsAt: date,
    endsAt: date,
    isFree: true,
    deliveryMode: 'ONLINE',
  }
  await p.route('**/api/**', async (route) => {
    const r = route.request(),
      url = new URL(r.url()),
      path = url.pathname
    requests.push({ url, method: r.method(), body: r.postDataJSON() })
    const send = (json: unknown, status = 200) =>
      route.fulfill({ json, status }).catch(() => {})
    const clubId = path.split('/')[3]
    const page = Number(url.searchParams.get('page') ?? 1),
      limit = Number(url.searchParams.get('limit') ?? 20)
    const list = (items: unknown[]) => ({
      items,
      total: items.length,
      page,
      limit,
    })
    if (path.endsWith('/admin/overview'))
      return send(
        {
          club: { id: clubId, name: 'Club ' + clubId, status: 'ACTIVE' },
          administrator: { assignmentId: 'assignment', position: 'PRESIDENT' },
        },
        extra.overview,
      )
    if (path.endsWith('/admin/payments/cash')) return send({ payments: [] })
    if (path.endsWith('/admin/members'))
      return send({
        clubId,
        checkedAt: date,
        members: [],
        stats: {
          totalMembers: 0,
          activeMembers: 0,
          expiredMembers: 0,
          upcomingMembers: 0,
        },
      })
    if (path.endsWith('/finances/memberships')) {
      const zero = { count: 0, amount: '0' }
      return send({
        clubId,
        checkedAt: date,
        reportingPeriod: { year: 2026, currentYear: 2026 },
        currency: 'ILS',
        income: {
          membership: '0',
          confirmedPayments: 0,
          confirmedToday: zero,
          cashByAuthority: { clubAdministrator: '0', deanship: '0', other: '0' },
        },
        balance: { amount: '0', amountAfterEventLiabilities: '0' },
        treasury: { amount: '0', earlierYears: '0', currentYear: '0', currency: 'ILS' },
        current: {
          activeMembers: 0,
          pendingApplicationCount: 0,
          refundRequiredCount: 0,
          pendingCash: { ...zero, ordinary: zero, boardNomination: zero },
        },
        history: [],
        events: {
          eventCount: 0,
          items: [],
          currency: 'ILS',
          outstandingAmountsCheckedAt: date,
        },
      })
    }
    if (path.endsWith('/events/manage')) return send(list([]))
    if (path.endsWith('/pending-decisions'))
      return send(
        list(
          extra.revision
            ? [
                {
                  kind: 'COLLABORATION',
                  clubId: 'arts',
                  revisionId: 'r',
                  eventTitle: 'Review revision',
                  baseRevision: 2,
                  proposedRevision: 3,
                  submittedAt: date,
                },
              ]
            : [],
        ),
      )
    if (path.startsWith('/api/clubs/') && path.endsWith('/event-invitations'))
      return send(
        list(
          extra.invite ? [{ id: 'inv', clubId, status: 'PENDING', event }] : [],
        ),
      )
    if (path.endsWith('/accept') || path.endsWith('/decline'))
      return send({ ...event, permissions: { canRespond: false } })
    if (path.includes('/event-notifications/')) {
      if (r.method() === 'PATCH') {
        extra.notices = 0
        return send({ id: 'notice', isRead: true })
      }
      const items = extra.total
        ? [
            {
              id: 'notice',
              title: 'Notice ' + page,
              kind: 'PAYMENT_CONFIRMED',
              body: 'notice body',
              createdAt: date,
              isRead: extra.notices === 0,
            },
          ]
        : []
      return send(
        { ...list(items), total: extra.total, unreadCount: extra.notices },
        extra.notificationStatus,
      )
    }
    return route.fallback()
  })
  const nav = p.getByRole('navigation', { name: 'Admin' })
  // On a phone the letter sits in the bar at the top of the page.
  const tab = (name: string) =>
    width < 1024 && name === 'Messages'
      ? p.getByRole('banner').getByRole('button', { name: /^Messages/ })
      : nav.getByRole('button', { name: new RegExp('^' + name) })
  const mount = async (id = 'A', clubId = 'arts', token?: string) => {
    await show('admin', id, clubId, 0, token)
    await p
      .getByText('Club ' + clubId, { exact: true })
      .filter({ visible: true })
      .first()
      .waitFor()
  }
const inbox = async () => {
  await tab('Messages').click()

  await p.getByRole('region', {
    name: 'Conversation',
    exact: true,
    includeHidden: true,
  }).waitFor({ state: 'attached' })
}
  const inboxTab = (name: string) =>
    p
      .getByRole('group', { name: 'Inbox sections' })
      .getByRole('button', { name: new RegExp('^' + name) })
      .click()
  const card = (name = student) =>
    p.getByRole('button', { name: new RegExp(name) })
  const select = async () => {
    await card().click()
    await f.pane.waitFor()
  }
  const back = card('Back to messages')
  const start = async () => {
    await mount()
    await inbox()
  }
  const count = (path: string) =>
    requests.filter((x) => x.url.pathname.endsWith(path)).length
  return {
    ...f,
    requests,
    count,
    extra,
    nav,
    tab,
    mount,
    inbox,
    inboxTab,
    start,
    select,
    card,
    back,
  }
}
test('one six-entry admin navigation, distinct accessible simultaneous badges and no eager reads', async (t) => {
  const a = await admin(t)
  a.extra.notices = 104
  await a.start()
  await a.card().waitFor()
  assert.equal(await a.nav.getByRole('button').count(), 6)
  for (const name of [
    'Overview',
    'Events',
    'Messages',
    'Members',
    'Money',
    'Club profile',
  ])
    assert.equal(await a.tab(name).count(), 1)
  assert.match(
    await a.tab('Messages').ariaSnapshot(),
    /105 unread messages/,
  )
  assert.match(
    await a.tab('Messages').ariaSnapshot(),
    /104 unread notifications/,
  )
  assert.equal(await a.tab('Messages').getByText('99+').count(), 2)
  assert.equal(a.of('read').length, 0)
  assert.equal(a.of('create').length, 0)
})
test('reply, read, labels, actual CLUB request scope, refreshed preview and counts', async (t) => {
  const a = await admin(t)
  await a.start()
  await a.select()
  await a.pane.scrollIntoViewIfNeeded()
  await until(() => a.of('read').length > 0)
  await a.lines.getByText(student).waitFor()
  const before = a.of('count').length
  a.state.latest = {
    ...transcript(),
    items: [msg(1, 'Private history', 'STUDENT'), a.state.reply],
  }
  await a.submit('Reply')
  await a.lines.getByText('Club:', { exact: true }).waitFor()
  await until(() => a.of('count').length > before)
  a.state.rows = [{ ...thread(), lastMessage: a.state.reply, unreadCount: 0 }]
  await a.back.click()
  await a.p.getByText('Club: Reply').waitFor()
  assert.equal(
    await a.card().locator('[aria-label$="unread messages"]').count(),
    0,
  )
  for (const kind of ['list', 'latest', 'count', 'send', 'read']) {
    assert.ok(a.of(kind).length)
    for (const c of a.of(kind)) {
      const data = c.body ?? Object.fromEntries(c.url.searchParams)
      assert.equal(data.side, 'CLUB')
      assert.equal(data.clubId, 'arts')
      assert.equal(c.auth, 'Bearer test-token-A')
      if (['send', 'read', 'latest'].includes(kind))
        assert.match(c.url.pathname, /thread-one\//)
    }
  }
  assert.equal(a.of('read')[0].body.throughSequence, '1')
  assert.equal(a.count('/notice/read'), 0)
})

test('loading, error, retry and empty list are accessible without a create action', async (t) => {
  const a = await admin(t),
    g = gate()
  a.state.hold.list = g.promise
  a.state.listStatus = 503
  await a.start()
  await a.p
    .getByRole('status')
    .filter({ hasText: 'Loading conversations' })
    .waitFor()
  g.resolve()
  await a.p.getByRole('alert').filter({ hasText: 'Rejected list' }).waitFor()
  a.state.listStatus = 200
  a.state.rows = []
  a.state.total = 0
  await a.button('Retry').click()
  await a.p.getByText('No conversations yet', { exact: true }).waitFor()
  assert.equal(await a.p.locator('textarea').count(), 0)
  assert.equal(await a.card('New conversation|Start conversation').count(), 0)
  assert.equal(a.of('create').length, 0)
})
test('plain text, multilingual names, absent and null identity, 99+ and refreshed order', async (t) => {
  const a = await admin(t),
    name = 'سارة 🌸 <&>',
    unsafe =
      '<img src=x onerror="window.executed=1"><script>window.executed=1</script>'
  const rows = [
    {
      ...thread(name),
      unreadCount: 110,
      lastMessage: msg(2, unsafe, 'STUDENT'),
    },
    thread(null, 'b'),
    { ...row, id: 'c' },
  ]
  a.state.rows = rows
  a.state.total = 3
  await a.start()
  await a.p.getByText(name, { exact: true }).waitFor()
 const list = a.p.getByRole('region', {
  name: 'Conversation list',
})
  assert.equal(await list.getByText('Student', { exact: true }).count(), 2)
  assert.equal(await list.locator('img,script').count(), 0)
  assert.equal(
    await list.locator('[aria-label="110 unread messages"]').innerText(),
    '99+',
  )
  assert.equal(await a.p.evaluate(() => (window as any).executed), undefined)
  a.state.rows = [
    { ...thread(null, 'b'), lastMessage: msg(3, 'New first', 'STUDENT') },
    rows[0],
    rows[2],
  ]
  await a.focus()
  await list.getByText('New first').waitFor()
 assert.match(await list.getByRole('button').first().innerText(), /New first/)

const unnamedHistory = {
  ...transcript(),
  conversationId: 'b',
  studentDisplayName: null,
}

a.state.latest = unnamedHistory

await list.getByRole('button').first().click()
await a.p.getByRole('heading', { name: 'Student', exact: true }).waitFor()
})
test('20 rows per page and exclusive Previous/Next boundaries', async (t) => {
  const a = await admin(t),
    rows = Array.from({ length: 21 }, (_, i) => thread('Person ' + i, 'id' + i))
  a.state.rows = rows.slice(0, 20)
  a.state.total = 21
  await a.start()
  await a.p.getByText('Page 1 of 2').waitFor()
  assert.equal(await a.card('Person ').count(), 20)
  const pager = a.p.getByText(/Page [12] of 2/).locator('..')
  assert.ok(await pager.getByText('Previous').isDisabled())
  a.state.rows = rows.slice(20)
  await pager.getByText('Next').click()
  await a.card('Person 20').waitFor()
  assert.ok(await pager.getByText('Next').isDisabled())
  assert.equal(a.of('list').at(-1)?.url.searchParams.get('page'), '2')
  a.state.rows = rows.slice(0, 20)
  await pager.getByText('Previous').click()
  await a.p.getByText('Page 1 of 2').waitFor()
  assert.ok(a.of('list').every((c) => c.url.searchParams.get('limit') === '20'))
})
test('archived history paginates once in CLUB scope with exact BigInt identities', async (t) => {
  const a = await admin(t),
    items = Array.from({ length: 32 }, (_, i) =>
      msg(9007199254740992n + BigInt(i), 'row ' + i, 'STUDENT'),
    )
  a.state.rows = [{ ...thread(), readOnly: true }]
  a.state.latest = {
    ...history(items.slice(2), items[2].sequence),
    readOnly: true,
  }
  a.state.older.set(items[2].sequence, {
    ...history(items.slice(0, 2)),
    readOnly: true,
  })
  await a.start()
  await a.card().getByText('Read-only').waitFor()
  await a.select()
  await a.button('Load older messages').click()
  await a.lines.getByText('row 0', { exact: true }).waitFor()
  assert.deepEqual(
    await a.sequences(),
    items.map((m) => m.sequence),
  )
  assert.equal(await a.box.count(), 0)
  assert.deepEqual(Object.fromEntries(a.of('older')[0].url.searchParams), {
    side: 'CLUB',
    clubId: 'arts',
    beforeSequence: items[2].sequence,
    limit: '30',
  })
})
test('validation and simultaneous submissions send one exact 4000-codepoint reply', async (t) => {
  const a = await admin(t),
    g = gate()
  await a.start()
  await a.select()
  const send = a.button('Send message')
  for (const body of ['', '  \n ', '🙂'.repeat(4001)]) {
    await a.box.fill(body)
    assert.ok(await send.isDisabled())
  }
  const text = '🙂'.repeat(4000)
  a.state.hold.send = g.promise
  await a.box.fill(text)
  await send.evaluate((b: HTMLButtonElement) => {
    b.click()
    b.click()
    b.form!.requestSubmit()
  })
  await until(() => a.of('send').length > 0)
  await delay(100)
  assert.equal(a.of('send').length, 1)
  assert.equal(a.of('send')[0].body.body, text)
  g.resolve()
  await send.waitFor()
})
async function pending(a: Awaited<ReturnType<typeof admin>>) {
  a.state.sendStatus = 0
  await a.submit('unresolved private')
  await a.button('Retry message').waitFor()
  return a.of('send')[0].body
}
test('uncertain reply survives back, reopen and same-account rotation with original key', async (t) => {
  const a = await admin(t)
  await a.start()
  await a.select()
  const original = await pending(a)
  await a.back.click()
  await a.select()
  assert.equal(await a.box.inputValue(), original.body)
  await a.mount('A', 'arts', 'rotated-A')
  await a.inbox()
  await a.select()
  a.state.sendStatus = 201
  await a.button('Retry message').click()
  await a.button('Send message').waitFor()
  assert.deepEqual(a.of('send')[1].body, original)
  assert.equal(a.of('send')[1].auth, 'Bearer rotated-A')
})
test('new account cannot recover pending reply and logout removes history', async (t) => {
  const a = await admin(t)
  await a.start()
  await a.select()
  await pending(a)
  a.state.latest = transcript(student, 'For B')
  await a.mount('B')
  await a.inbox()
  await a.select()
  assert.equal(await a.box.inputValue(), '')
  assert.equal(await a.p.getByText('Private history').count(), 0)
  await a.button('Sign out').click()
  await a.p.locator('#root > *').waitFor({ state: 'detached' })
  assert.equal(await a.p.locator('#root').innerText(), '')
})
test('club changes discard selection and old loading history, including late responses', async (t) => {
  const a = await admin(t),
    g = gate()
  a.state.hold.latest = g.promise
  await a.start()
  await a.card().click()
  await until(() => a.of('latest').length > 0)
  await a.mount('A', 'science')
  delete a.state.hold.latest
  a.state.rows = [thread('Science Student', 'sci')]
  a.state.latest = transcript('Science Student', 'Other club')
  await a.inbox()
  await a.card('Science Student').click()
  await a.lines.getByText('Other club').waitFor()
  g.resolve()
  await delay(100)
  assert.doesNotMatch(
    await a.p.locator('body').innerText(),
    /Private history|Private Student/,
  )
  assert.equal(a.of('latest').at(-1)?.url.searchParams.get('clubId'), 'science')
  await a.box.fill('secret science draft')
  // The overview lists messages too, so the arts club answers with its own.
  a.state.rows = []
  await a.mount('A', 'arts')
  await a.pane.waitFor({ state: 'detached' })
  assert.doesNotMatch(
    await a.p.locator('body').innerText(),
    /Other club|Science Student/,
  )
})
test('overview denial prevents revoked administrator from mounting messaging', async (t) => {
  const a = await admin(t)
  a.extra.overview = 403
  await a.show('admin')
  await a.p.getByText(/assignment is no longer active/).waitFor()
  await a.tab('Messages').click()
  await delay(120)
  assert.equal(a.of('count').length + a.of('list').length, 0)
})
for (const kind of ['latest', 'send', 'read'])
  test(
    kind +
      ' denial removes the selected student heading as well as history and composer',
    async (t) => {
      const a = await admin(t)
      const g = gate()
      if (kind === 'read') {
        a.state.readStatus = 403
        a.state.hold.read = g.promise
      }
      await a.start()
      await a.select()
      if (kind === 'latest') {
        await a.box.fill('private draft')
        a.state.historyStatus = 401
        await a.focus()
      }
      if (kind === 'send') {
        a.state.sendStatus = 403
        await a.submit('denied')
      }
      if (kind === 'read') {
        await a.pane.scrollIntoViewIfNeeded()
        g.resolve()
      }
      await a.p
        .getByRole('alert')
        .filter({ hasText: 'Rejected ' + kind })
        .waitFor()
      assert.equal(await a.box.count(), 0)
      assert.equal(await a.lines.count(), 0)
      assert.equal(await a.p.getByRole('heading', { name: student }).count(), 0)
    },
  )
test('history denial clears pending and retained messages before fresh authorization', async (t) => {
  const a = await admin(t)
  await a.start()
  await a.select()
  await pending(a)
  a.state.historyStatus = 403
  await a.focus()
  await a.p.getByText('Rejected latest').waitFor()
  a.state.latest = history([])
  a.state.historyStatus = 200
  await a.focus()
  await a.box.waitFor()
  assert.equal(await a.box.inputValue(), '')
  assert.equal(await a.lines.count(), 0)
})
for (const status of [401, 403])
  test(
    'list ' + status + ' clears previews and denied club pending attempts',
    async (t) => {
      const a = await admin(t)
      await a.start()
      await a.select()
      await pending(a)
      await a.back.click()
      await a.card().waitFor()
      a.state.listStatus = status
      await a.focus()
      await a.p.getByText('Rejected list').waitFor()
      assert.equal(await a.card().count(), 0)
      a.state.listStatus = 200
      await a.focus()
      await a.select()
      assert.equal(await a.box.inputValue(), '')
    },
  )
for (const status of [401, 403])
  test(
    'unread ' +
      status +
      ' removes private scope and ignores a late history response',
    async (t) => {
      const a = await admin(t),
        g = gate()
      await a.start()
      await a.select()
      await pending(a)
      a.state.hold.latest = g.promise
      a.state.countStatus = status
      await a.focus()
      await a.p.getByText(/no longer have access to this club/).waitFor()
      g.resolve()
      await delay(120)
      assert.doesNotMatch(
        await a.p.locator('body').innerText(),
        /Private Student|Private history/,
      )
      a.state.countStatus = 200
      a.state.latest = history([])
      await a.focus()
      await a.select()
      assert.equal(await a.box.inputValue(), '')
      assert.equal(await a.lines.count(), 0)
    },
  )
test('pending refresh and subsequent 503 cannot reopen a previously denied inbox', async (t) => {
  const a = await admin(t)
  await a.start()
  await a.card().waitFor()
  a.state.countStatus = 403
  await a.focus()
  await a.p.getByText(/no longer have access to this club/).waitFor()
  const n = a.of('list').length,
    g = gate(),
    before = a.of('count').length
  a.state.hold.count = g.promise
  a.state.countStatus = 503
  await a.focus()
  await until(() => a.of('count').length > before)
  assert.equal(await a.card().count(), 0)
  g.resolve()
  await delay(300)
  assert.deepEqual([a.of('list').length - n, await a.card().count()], [0, 0])
})

test('zero, failed and restored counters remain independent while viewing club profile', async (t) => {
  const a = await admin(t)
  await a.mount()
  await a.tab('Club profile').click()
  const msgBadge = a.nav.locator('[aria-label$="unread messages"]'),
    noticeBadge = a.nav.locator('[aria-label$="notifications"]')
  await msgBadge.waitFor()
  await noticeBadge.waitFor()
  const listed = a.of('list').length
  a.state.count = 0
  await a.focus()
  await msgBadge.waitFor({ state: 'detached' })
  assert.equal(await noticeBadge.innerText(), '7')
  a.extra.notices = 0
  a.state.count = 6
  await a.focus()
  await noticeBadge.waitFor({ state: 'detached' })
  assert.equal(await msgBadge.innerText(), '6')
  a.state.countStatus = 503
  a.extra.notificationStatus = 503
  await a.focus()
  await msgBadge.waitFor({ state: 'detached' })
  assert.doesNotMatch(await a.tab('Messages').innerText(), /\d/)
  a.extra.notificationStatus = 200
  a.extra.notices = 8
  a.state.countStatus = 200
  await a.focus()
  await noticeBadge.waitFor()
  await msgBadge.waitFor()
  assert.equal(a.of('list').length, listed)
})
test('notification filtering, pagination and mark-read do not touch student reads', async (t) => {
  const a = await admin(t)
  a.extra.total = 11
  await a.start()
  await a.inboxTab('Notifications')
  await a.button('Unread').click()
  await until(() =>
    a.requests.some((r) => r.url.searchParams.get('state') === 'UNREAD'),
  )
  const pager = a.p.getByText(/Page [12] of 2/).locator('..')
  await pager.getByText('Next').click()
  await a.p.getByText('Notice 2').waitFor()
  await pager.getByText('Previous').click()
  await a.p.getByText('Notice 1').waitFor()
  await a.button('Mark as read').click()
  await until(() => a.count('/notice/read') === 1)
  await a.nav
    .locator('[aria-label$="notifications"]')
    .waitFor({ state: 'detached' })
  assert.equal(
    await a.nav.locator('[aria-label$="unread messages"]').innerText(),
    '99+',
  )
  assert.equal(a.of('read').length, 0)
 assert.equal(
  await a.p.getByRole('button', {
    name: 'Delete notification: Notice 1',
    exact: true,
  }).count(),
  1,
)
})
for (const action of ['accept', 'decline'])
  test('revision and collaboration inbox: ' + action, async (t) => {
    const a = await admin(t)
    a.extra.revision = true
    a.extra.invite = true
    await a.start()
    await a.inboxTab('Event changes')
    await a.p.getByText('Review revision', { exact: true }).waitFor()
    await a.inboxTab('Invitations')
    await a.p
      .getByRole('listitem')
      .filter({ hasText: 'Joint meeting' })
      .getByRole('button', { name: 'Review proposal' })
      .click()
   if (action === 'accept') {
  await a.button('Accept').click()

  const confirmation = a.p.getByRole('dialog')

  await confirmation.waitFor()

  await confirmation.getByRole('button', {
    name: 'Accept',
    exact: true,
  }).click()
} else {
      await a.button('Decline').click()
      await a.p.getByLabel(/Reason for declining/).fill('Schedule conflict')
      await a.button('Confirm decline').click()
    }
    await a.p
      .getByText(action === 'accept' ? 'Accepted' : 'Declined', { exact: true })
      .first()
      .waitFor()
    const r = a.requests.find((x) =>
      x.url.pathname.endsWith('/joint/clubs/arts/' + action),
    )
    assert.equal(r?.method, 'PATCH')
    assert.deepEqual(
      r?.body,
      action === 'accept'
        ? { expectedRevision: 3 }
        : { expectedRevision: 3, note: 'Schedule conflict' },
    )
    assert.equal(a.of('send').length, 0)
  })
test('overview and existing section navigation, inbox exit and student-site callback', async (t) => {
  const a = await admin(t)
  await a.mount()
  await a.button('Open inbox').click()
  await a.select()
  await a.box.fill('admin draft')
  for (const [tab, title] of [
    ['Events', 'Everything your club hosts'],
    ['Members', 'Your members'],
    ['Money', "Your club's money"],
    ['Club profile', 'How students see you'],
  ]) {
    await a.tab(tab).click()
    await a.p
      .getByRole('heading', { name: title, exact: true })
      .first()
      .waitFor()
    assert.equal(await a.pane.count(), 0)
  }
  await a.tab('Overview').click()
  await a.button('Open inbox').waitFor()
  await a.inbox()
  await a.select()
  await a.button('Student site').click()
  await a.button('Show messages').waitFor()
  assert.doesNotMatch(
    await a.p.locator('body').innerText(),
    /Private history|Private Student/,
  )
  assert.equal(await a.box.count(), 0)
})
test('single polling resource per active view, hidden suspension and no accumulation', async (t) => {
  const a = await admin(t),
    now = Date.now()
  await a.p.clock.install({ time: now })
  await a.p.clock.pauseAt(now + 1000)
  await a.start()
  await a.card().waitFor()
  const counts = () =>
    ['count', 'list', 'latest']
      .map((k) => a.of(k).length)
      .concat(a.count('/event-notifications/me'))
  async function tick(expected: number[]) {
    await delay(120)
    const before = counts()
    await a.p.clock.fastForward(15000)
    await delay(230)
    assert.deepEqual(
      counts().map((n, i) => n - before[i]),
      expected,
    )
  }
  await tick([1, 1, 0, 1])
  await a.p.evaluate(
    () =>
      Object.defineProperty(document, 'visibilityState', {
        configurable: true,
        value: 'hidden',
      }) && true,
  )
  await tick([0, 0, 0, 0])
  const before = counts()
  await a.p.evaluate(() => {
    Reflect.deleteProperty(document, 'visibilityState')
    document.dispatchEvent(new Event('visibilitychange'))
  })
  await delay(200)
  assert.deepEqual(
    counts().map((n, i) => n - before[i]),
    [1, 1, 0, 1],
  )
  for (let i = 0; i < 3; i++) {
    await a.select()
    await a.back.click()
    await a.card().waitFor()
  }
  await tick([1, 1, 0, 1])
  await a.select()
  // The conversation list stays beside the open conversation.
  await tick([1, 1, 1, 1])
  await a.tab('Club profile').click()
  await tick([1, 0, 0, 1])
  const last = counts()
  await a.focus()
  await delay(200)
  assert.deepEqual(
    counts().map((n, i) => n - last[i]),
    [1, 0, 0, 1],
  )
})
test('aborted selection cannot replace a second thread and a closed view stops reads', async (t) => {
  const a = await admin(t),
    g = gate()
  a.state.rows = [thread(), thread('Next Person', 'two')]
  a.state.total = 2
  a.state.hold.latest = g.promise
  await a.start()
  await a.card().click()
  await until(() => a.of('latest').length > 0)
  const abort = a.p.waitForEvent('requestfailed', (r) =>
    r.url().includes('/thread-one/messages'),
  )
  await a.back.click()
  await abort
  delete a.state.hold.latest
  a.state.latest = transcript('Next Person', 'Second thread')
  await a.card('Next Person').click()
  await a.lines.getByText('Second thread').waitFor()
  g.resolve()
  await delay(150)
  assert.equal(await a.p.getByText('Private history').count(), 0)
  assert.ok(a.of('read').every((r) => r.url.pathname.endsWith('/two/read')))
})
for (const width of [390, 1366])
  test(
    'badge containment, row keyboard focus and long heading at ' + width,
    async (t) => {
      const a = await admin(t, width),
        name = 'A'.repeat(120)
      a.state.rows = [thread(name)]
      a.state.latest = transcript(name, 'Z'.repeat(1500))
      await a.start()
      const tab = a.tab('Messages')
      await tab.scrollIntoViewIfNeeded()
      const fit = await tab.evaluate((e) =>
        Array.from(e.querySelectorAll('span')).every((s) => {
          const b = s.getBoundingClientRect(),
            n = e.closest('nav, header')!.getBoundingClientRect()
          return (
            b.left >= n.left - 1 &&
            b.right <= n.right + 1 &&
            b.bottom <= n.bottom + 1 &&
            s.scrollWidth <= s.clientWidth + 1
          )
        }),
      )
      assert.ok(fit, 'navigation badges clipped')
      const card = a.card(name)
      await card.focus()
      await card.press('Shift+Tab')
      await a.p.keyboard.press('Tab')
      assert.ok(
        await card.evaluate(
          (e) =>
            e.matches(':focus-visible') &&
            getComputedStyle(e).outlineStyle !== 'none',
        ),
      )
      await card.press('Enter')
      await a.pane.waitFor()
      const paneWidths = await a.pane.evaluate((e) => [
        e.scrollWidth,
        e.clientWidth,
      ])
      const metrics = await a.p
        .getByRole('heading', { name })
        .evaluate((e) => [
          e.scrollWidth,
          e.clientWidth,
          document.documentElement.scrollWidth,
          innerWidth,
        ])
      await a.back.press('Enter')
      await card.waitFor()
      assert.ok(
        metrics[0] <= metrics[1] + 1 &&
          metrics[2] <= metrics[3] + 1 &&
          paneWidths[0] <= paneWidths[1] + 1,
        'heading and page widths ' + metrics + ' pane ' + paneWidths,
      )
    },
  )

test('another administrator reply must not be attributed to the viewer', async (t) => {
  const a = await admin(t)
  const other = { ...msg(4, 'Colleague reply', 'CLUB'), senderAccountId: 'B' }
  a.state.rows = [{ ...thread(), lastMessage: other }]
  await a.start()
  await a.card().waitFor()
  assert.doesNotMatch(await a.card().innerText(), /You: Colleague reply/)
})
test('temporary count and list failures preserve pending attempt', async (t) => {
  const a = await admin(t)
  await a.start()
  await a.select()
  const first = await pending(a)
  a.state.countStatus = 503
  await a.focus()
  await a.nav
    .locator('[aria-label$="unread messages"]')
    .waitFor({ state: 'detached' })
  assert.equal(await a.box.inputValue(), first.body)
  a.state.listStatus = 503
  await a.back.click()
  await a.p.getByText('Rejected list').waitFor()
  a.state.countStatus = 200
  a.state.listStatus = 200
  await a.focus()
  await a.select()
  a.state.sendStatus = 201
  await a.button('Retry message').click()
  await a.button('Send message').waitFor()
  assert.deepEqual(a.of('send')[1].body, first)
})
test('offscreen arrivals wait for observation; read refreshes only the message badge', async (t) => {
  const a = await admin(t),
    g = gate()
  const batch = (n: number) =>
    Array.from({ length: 30 }, (_, i) =>
      msg(i + n, 'incoming ' + (i + n), 'STUDENT'),
    )
  a.state.latest = history(batch(1))
  a.state.hold.read = g.promise
  await a.start()
  await a.select()
  await a.pane.scrollIntoViewIfNeeded()
  await until(() => a.of('read').length > 0)
  a.state.count = 2
  g.resolve()
  await a.nav.locator('[aria-label="2 unread messages"]').waitFor()
  await a.nav.locator('[aria-label="7 unread notifications"]').waitFor()
  await a.pane.evaluate((e) => (e.scrollTop = 0))
  await delay(100)
  a.state.latest = history(batch(2), '2')
  await a.focus()
  await a.lines.getByText('incoming 31').waitFor()
  await delay(150)
  assert.ok(!a.of('read').some((c) => c.body.throughSequence === '31'))
  await a.pane.evaluate((e) => (e.scrollTop = e.scrollHeight))
  await until(() => a.of('read').some((c) => c.body.throughSequence === '31'))
})
test('long message alone wraps on mobile with a short student name', async (t) => {
  const a = await admin(t, 390)
  a.state.latest = transcript(student, 'Z'.repeat(4000))
  await a.start()
  await a.select()
  assert.ok(await a.pane.evaluate((e) => e.scrollWidth <= e.clientWidth + 1))
})
test('denial stops a delayed list and authorized recovery uses fresh previews', async (t) => {
  const a = await admin(t),
    g = gate()
  a.state.hold.list = g.promise
  await a.start()
  await until(() => a.of('list').length > 0)
  a.state.countStatus = 403
  await a.focus()
  await a.p.getByText(/no longer have access to this club/).waitFor()
  g.resolve()
  await delay(150)
  assert.equal(await a.card().count(), 0)
  a.state.countStatus = 200
  a.state.rows = [thread('New student', 'new')]
  await a.focus()
  await a.card('New student').waitFor()
  assert.equal(await a.card().count(), 0)
})
