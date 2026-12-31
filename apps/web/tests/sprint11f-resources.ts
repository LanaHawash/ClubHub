import { test } from 'node:test'
import assert from 'node:assert/strict'
import { fixture, row, categories, gate, until } from './sprint11f-harness.ts'
const data = (n: number) =>
  Array.from({ length: n }, (_, i) => row('PUBLISHED', String(i)))
for (const view of ['feed', 'manage']) {
  for (const n of [0, 1, 19, 20, 21, 40, 41])
    test('H ' + view + ' stable traversal ' + n, async (t) => {
      const f = await fixture(t, view, data(n)),
        pages = Math.max(1, Math.ceil(n / 20)),
        seen: string[] = []
      for (let page = 1; page <= pages; page++) {
        if (n) await f.text('Notice ' + (page - 1) * 20)
        else
          await f.text(
            view === 'feed'
              ? 'No active announcements at the moment.'
              : 'No announcements',
          )
        const q = f.lists().at(-1)!.query
        assert.equal(q.limit, '20')
        assert.equal(q.page, String(page))
        seen.push(...(await f.p.locator('article h3').allTextContents()))
        if (pages === 1) {
          assert.equal(
            (await f.btn('Next').count()) + (await f.btn('Previous').count()),
            0,
          )
          break
        }
        assert.equal(await f.btn('Previous').isDisabled(), page === 1)
        assert.equal(await f.btn('Next').isDisabled(), page === pages)
        if (page < pages) await f.btn('Next').click()
      }
      assert.deepEqual(
        seen,
        f.s.rows.map((r) => r.title),
      )
      if (pages > 1) {
        await f.btn('Previous').click()
        await f.text('Notice ' + (pages - 2) * 20)
      }
    })
  test(
    'H ' + view + ' focus, visibility, 15s non-overlap, abort and cleanup',
    async (t) => {
      const f = await fixture(t, view, data(1))
      await f.text('Notice 0')
      if (view === 'feed')
        assert.deepEqual(
          await f.p.evaluate(() =>
            Array.from((window as any).timers.values()).sort(),
          ),
          [1000, 15000],
        )
      await f.p.clock.runFor(14999)
      assert.equal(f.calls.length, 1)
      const g = gate()
      f.s.hold = g.wait
      await f.p.clock.runFor(1)
      await until(() => f.calls.length === 2)
      await f.p.clock.runFor(30000)
      await f.focus()
      await f.settle()
      assert.equal(f.calls.length, 2)
      g.open()
      await f.settle()
      await f.visible(false)
      await f.p.clock.runFor(30000)
      await f.focus()
      await f.settle()
      assert.equal(f.calls.length, 2)
      await f.visible(true)
      await until(() => f.calls.length === 3)
      await f.settle()
      await f.focus()
      await until(() => f.calls.length === 4)
      await f.show('none')
      await until(() => f.aborted.length >= 1)
      await f.p.clock.runFor(60000)
      await f.focus()
      await f.visible(true)
      await f.settle()
      if (view === 'feed')
        assert.equal(await f.p.evaluate(() => (window as any).timers.size), 0)
      assert.equal(f.calls.length, 4)
      assert.equal(f.writes().length, 0)
    },
  )
  test(
    'H ' + view + ' empty last page after server removal recovers',
    async (t) => {
      const f = await fixture(t, view, data(21))
      await f.btn('Next').click()
      await f.text('Notice 20')
      f.s.rows.pop()
      await f.focus()
      await f.text('Notice 0')
      assert.deepEqual(
        f.lists().map((c) => c.query.page),
        ['1', '2', '2', '1'],
      )
      assert.equal(await f.btn('Next').count(), 0)
    },
  )
  test(
    'H ' + view + ' old page poll cannot win against next page',
    async (t) => {
      const f = await fixture(t, view, data(21))
      await f.text('Notice 0')
      const g = gate()
      f.s.hold = g.wait
      await f.focus()
      await until(() => f.lists().length === 2)
      f.s.hold = null
      await f.btn('Next').click()
      await f.text('Notice 20')
      g.open()
      await f.settle()
      assert.deepEqual(await f.p.locator('article h3').allTextContents(), [
        'Notice 20',
      ])
    },
  )
}
test('H all filter combinations, reset page, obsolete request cancellation', async (t) => {
  const f = await fixture(t, 'manage', data(21))
  await f.btn('Next').click()
  await f.text('Notice 20')
  const status = f.p.locator('select').first(),
    category = f.p.locator('select').last()
  const g = gate()
  f.s.hold = g.wait
  await status.selectOption('PUBLISHED')
  await until(() => f.lists().length === 3)
  f.s.hold = null
  for (const st of ['EXPIRED', 'WITHDRAWN', 'DRAFT', 'ALL', 'PUBLISHED']) {
    await status.selectOption(st)
    for (const cat of [...categories, '']) {
      await category.selectOption(cat)
      await until(() => {
        const q = f.lists().at(-1)!.query
        return q.status === st && (q.category ?? '') === cat && q.page === '1'
      })
    }
  }
  g.open()
  await f.text('Notice 0')
  assert.ok(f.aborted.includes(f.lists()[2].index))
})
for (const action of ['Withdraw', 'Delete draft'])
  test('H last-page mutation resets history ' + action, async (t) => {
    const f = await fixture(
      t,
      'manage',
      Array.from({ length: 21 }, (_, i) =>
        row(action === 'Withdraw' ? 'PUBLISHED' : 'DRAFT', String(i)),
      ),
    )
    if (action === 'Withdraw') {
      await f.text('Notice 0')
      await f.p.locator('select').first().selectOption('PUBLISHED')
    }
    await f.btn('Next').click()
    await f.text('Notice 20')
    await f.btn(action).click()
    await f.p
      .getByRole('dialog')
      .getByRole('button', { name: action === 'Withdraw' ? 'Take it down' : action, exact: true })
      .click()
    await f.text('Notice 0')
    assert.equal(await f.btn('Next').count(), 0)
    assert.equal(f.lists().at(-1)?.query.page, '1')
  })
