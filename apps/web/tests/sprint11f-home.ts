import { test } from 'node:test'
import assert from 'node:assert/strict'
import {
  fixture,
  row,
  iso,
  gate,
  until,
  categories,
} from './sprint11f-harness.ts'
const item = (id = 'a', extra = {}) => row('PUBLISHED', id, extra)
for (const role of ['', 'STUDENT', 'SUPERVISOR', 'DEANSHIP'])
  test(
    'I App restoration, real Home listings and navigation ' +
      (role || 'visitor'),
    async (t) => {
      const f = await fixture(t, 'app', [item()], 1280, role)
      if (role === 'DEANSHIP' || role === 'SUPERVISOR') {
        await until(() => f.calls.some((c) => c.path.endsWith('/auth/me')))
        await f.settle()
        await f.p.clock.runFor(1000)
        await f.btn('Student site').first().waitFor()
        assert.equal(
          await f.btn('Announcements').count(),
          role === 'DEANSHIP' ? 1 : 0,
        )
        if (role === 'SUPERVISOR') await f.btn('My clubs').waitFor()
        await f.btn('Student site').first().click()
      }
      await f.text('Notice a')
      await f.text('Campus exhibit')
      await f.text('Arts Society')
      assert.equal(await f.btn('Manage Club').count(), 0)
      assert.equal(f.lists().at(-1)?.auth, role ? 'Bearer session' : null)
      assert.equal(
        f.calls.some((c) => c.path.includes('eligibility/me')),
        role === 'STUDENT',
      )
      assert.equal(
        f.calls.filter((c) => c.path.includes('announcements/manage')).length,
        0,
      )
      assert.equal(await f.btn('Announcements').count(), 0)
    },
  )
for (const position of ['PRESIDENT', 'SECOND_ADMIN'] as const)
  test(
    'I student administrator homepage and sign-out ' + position,
    async (t) => {
      const f = await fixture(
        t,
        'app',
        [item('personal')],
        1280,
        'STUDENT',
        200,
        position,
      )
      await f.btn('Manage Club').waitFor()
      await f.text('Notice personal')
      assert.equal(f.lists().at(-1)?.auth, 'Bearer session')
      assert.equal(await f.btn('Announcements').count(), 0)
      f.s.rows = [item('visitor')]
      await f.btn('Sign out').click()
      await f.text('Notice visitor')
      assert.equal(await f.btn('Manage Club').count(), 0)
      assert.equal(f.lists().at(-1)?.auth, null)
      assert.equal(
        f.calls.filter((c) => c.path.includes('announcements/manage')).length,
        0,
      )
    },
  )
test('G clock behind publication and ahead of expiration can hide a server-active row', async (t) => {
  // A server clock 30 seconds ahead would consider the first item active.
  const f = await fixture(t, 'feed', [
    item('skew', { publishedAt: iso(30000), displayUntil: iso(60000) }),
  ])
  await f.text('No active announcements at the moment.')
  await f.p.clock.fastForward(31000)
  await f.text('Notice skew')
  await f.p.clock.fastForward(31000)
  await f.text('No active announcements at the moment.')
})
test('G login, switched identity and sign-out discard previous pending and rendered results', async (t) => {
  const f = await fixture(t, 'feed', [item('visitor')], 1280, '')
  await f.text('Notice visitor')
  const g = gate()
  f.s.hold = g.wait
  f.s.rows = [item('first')]
  await f.show('feed', 'one')
  await until(() => f.lists().length === 2)
  await f.p.getByRole('status').waitFor()
  assert.equal(await f.p.locator('article').count(), 0)
  f.s.hold = null
  f.s.rows = [item('second')]
  await f.show('feed', 'two')
  await f.text('Notice second')
  g.open()
  await f.settle()
  assert.deepEqual(await f.p.locator('article h3').allTextContents(), [
    'Notice second',
  ])
  f.s.rows = [item('visitor')]
  await f.show('feed', '')
  await f.text('Notice visitor')
  assert.deepEqual(
    f.calls.map((c) => c.auth),
    [null, 'Bearer one', 'Bearer two', null],
  )
  assert.ok(f.calls.every((c) => c.path === '/api/announcements'))
})
for (const status of [401, 403, 500, 0])
  test('G error ' + status + ' explicit retry with same token', async (t) => {
    const f = await fixture(t, 'feed', [item()], 1280, 'STUDENT', status)
    await f.p.getByRole('alert').waitFor()
    assert.doesNotMatch(
      await f.p.locator('body').innerText(),
      /Sample announcement|New members welcome|Notice a/,
    )
    f.s.status = 200
    await f.btn('Retry').click()
    await f.text('Notice a')
    assert.deepEqual(
      f.calls.map((c) => c.auth),
      ['Bearer session', 'Bearer session'],
    )
  })
test('G backend order, categories, priority, literal HTML, multiline and safe links', async (t) => {
  const content =
    '<script>window.ran=1</script>\n<img src=x onerror=alert(1)> مرحبا'
  const rows = categories.map((category, i) =>
    item(String(i), {
      category,
      content,
      priority: i < 2 ? 'IMPORTANT' : 'NORMAL',
      linkUrl:
        [
          'https://example.org',
          'javascript:foo',
          'data:text/html,x',
          '//a.b',
          'https://x:y@example.org',
        ][i] ?? null,
    }),
  )
  const { p, text } = await fixture(t, 'feed', [
    ...rows,
    row('EXPIRED'),
    item('ahead', { publishedAt: iso(5000) }),
    item('invalid', { displayUntil: 'invalid' }),
  ])
  await text('Notice 0')
  assert.deepEqual(
    await p.locator('article h3').allTextContents(),
    rows.map((r) => r.title),
  )
  for (const label of [
    'Academic calendar',
    'Policy',
    'Registration',
    'Opportunities',
    'Operations',
    'Staff instructions',
    'General',
  ])
    await text(label)
  assert.equal(await p.getByText('Important', { exact: true }).count(), 2)
  assert.equal(await p.locator('article script, article img').count(), 0)
  assert.equal(await p.locator('article p').first().textContent(), content)
  assert.equal(
    await p
      .locator('article p')
      .first()
      .evaluate((e) => getComputedStyle(e).whiteSpace),
    'pre-wrap',
  )
  const a = p.locator('article a')
  assert.equal(await a.count(), 1)
  assert.equal(await a.getAttribute('target'), '_blank')
  assert.equal(await a.getAttribute('rel'), 'noopener noreferrer')
  assert.equal(await a.getAttribute('href'), 'https://example.org/')
})
test('G malformed public row with null publication timestamp is not displayed', async (t) => {
  const f = await fixture(t, 'feed', [item('valid'), row('DRAFT', 'draft')])
  await f.text('Notice valid')
  assert.deepEqual(await f.p.locator('article h3').allTextContents(), [
    'Notice valid',
  ])
})
test('G expiration at aligned boundaries through final item', async (t) => {
  const f = await fixture(t, 'feed', [
    item('a', { displayUntil: iso(1000) }),
    item('b', { displayUntil: iso(3000) }),
  ])
  await f.text('Notice a')
  await f.p.clock.runFor(999)
  assert.equal(await f.p.locator('article').count(), 2)
  await f.p.clock.runFor(1)
  await f.settle()
  assert.deepEqual(await f.p.locator('article h3').allTextContents(), [
    'Notice b',
  ])
  await f.p.clock.runFor(2001)
  await f.text('No active announcements at the moment.')
})
test('G expiration between interval ticks hides at exact boundary', async (t) => {
  const f = await fixture(t, 'feed', [item('a', { displayUntil: iso(1500) })])
  await f.text('Notice a')
  await f.p.clock.runFor(1499)
  assert.equal(await f.p.locator('article').count(), 1)
  await f.p.clock.runFor(1)
  await f.settle()
  assert.equal(await f.p.locator('article').count(), 0)
})
for (const event of ['focus', 'visibility'])
  test(
    'G ' + event + ' recomputes expiration before pending response',
    async (t) => {
      const f = await fixture(t, 'feed', [
        item('a', { displayUntil: iso(500) }),
      ])
      await f.text('Notice a')
      if (event === 'visibility') await f.visible(false)
      const g = gate()
      f.s.hold = g.wait
      await f.p.clock.runFor(600)
      if (event === 'visibility') await f.visible(true)
      else await f.focus()
      await f.text('No active announcements at the moment.')
      g.open()
      await f.settle()
      assert.equal(await f.p.locator('article').count(), 0)
    },
  )
test('G in-flight response cannot restore expired cards', async (t) => {
  const f = await fixture(t, 'feed', [item('a', { displayUntil: iso(500) })])
  await f.text('Notice a')
  const g = gate()
  f.s.hold = g.wait
  await f.focus()
  await until(() => f.lists().length === 2)
  await f.p.clock.runFor(2000)
  g.open()
  await f.settle()
  assert.equal(await f.p.locator('article').count(), 0)
})
for (const width of [390, 768, 1366])
  test(
    'I long content and keyboard horizontal scrolling ' + width,
    async (t) => {
      const { p } = await fixture(
        t,
        'feed',
        Array.from({ length: 6 }, (_, i) =>
          item(String(i), {
            title: 'T'.repeat(200),
            content: 'X'.repeat(10000),
            linkUrl: 'https://example.org/' + 'x'.repeat(2000),
          }),
        ),
        width,
      )
      const strip = p.locator('[aria-label="University announcements"]')
      await strip.waitFor()
      assert.ok(await strip.evaluate((e) => e.scrollWidth > e.clientWidth))
      await strip.focus()
      await p.keyboard.press('ArrowRight')
      await p.clock.runFor(500)
      await p.waitForFunction(
        () =>
          document.querySelector('[aria-label="University announcements"]')!
            .scrollLeft > 0,
        null,
        { polling: 50 },
      )
      assert.ok(
        await p.evaluate(
          () => document.documentElement.scrollWidth <= innerWidth,
        ),
      )
      assert.ok(
        await p
          .locator('article')
          .first()
          .evaluate((e) => e.scrollWidth <= e.clientWidth),
      )
    },
  )
