import { test } from 'node:test'
import assert from 'node:assert/strict'
import {
  fixture,
  row,
  faculties,
  majors,
  categories,
  iso,
  gate,
  until,
} from './sprint11f-harness.ts'
test('C required, trim, NUL, maximum lengths, rejected links and past expiration', async (t) => {
  const f = await fixture(t)
  await f.btn('New announcement').click()
  const { title, content, link, date, form, save, writes } = f
  await save()
  assert.ok(
    await title.evaluate((e: HTMLInputElement) => e.validity.valueMissing),
  )
  await title.fill('x')
  await save()
  assert.ok(
    await content.evaluate((e: HTMLTextAreaElement) => e.validity.valueMissing),
  )
  for (const [field, max] of [
    [title, 200],
    [content, 10000],
  ] as const) {
    await title.fill('a')
    await content.fill('a')
    await field.fill('x'.repeat(max + 1))
    assert.equal((await field.inputValue()).length, max)
    for (const value of ['   ', 'a\0b', 'a'.repeat(max + 1)]) {
      await field.evaluate((e: any, v) => {
        Object.getOwnPropertyDescriptor(
          Object.getPrototypeOf(e),
          'value',
        )!.set!.call(e, v)
        e.dispatchEvent(new Event('input', { bubbles: true }))
      }, value)
      await save()
      await form.getByRole('alert').waitFor()
      assert.equal(writes().length, 0)
    }
  }
  await title.fill('x')
  await content.fill('y')
  for (const url of [
    'javascript:foo',
    'https://user:pass@example.org',
    'bad',
  ]) {
    await link.fill(url)
    await save()
    assert.equal(writes().length, 0)
  }
  await link.fill('')
  await date.fill('2029-12-01T00:00')
  await save()
  await form.getByText(/must be in the future/).waitFor()
  assert.equal(writes().length, 0)
  await f.btn('Cancel').click()
  assert.equal(await form.count(), 0)
})
for (const [i, category] of categories.entries())
  test('C create only ' + category, async (t) => {
    const f = await fixture(t)
    await f.btn('New announcement').click()
    const title = i === 0 ? 'A'.repeat(200) : 'A',
      content = i === 0 ? 'b'.repeat(10000) : i === 1 ? '中' : 'مرحبا\n🙂',
      priority = i % 2 ? 'IMPORTANT' : 'NORMAL'
    await f.title.fill(title)
    await f.content.fill(content)
    await f.form.locator('select').first().selectOption(category)
    await f.form.locator('select').last().selectOption(priority)
    await f.link.fill('https://EXAMPLE.org')
    await f.date.fill('2031-07-01T09:30')
    await f.save()
    await f.text('Announcement draft created.')
    assert.deepEqual(
      f.writes().map((c) => [c.method, c.path, c.body]),
      [
        [
          'POST',
          '/api/announcements/manage',
          {
            title,
            content,
            category,
            priority,
            linkUrl: 'https://example.org/',
            displayUntil: '2031-07-01T13:30:00.000Z',
            targetAll: true,
            majorIds: [],
            facultyIds: [],
          },
        ],
      ],
    )
  })
for (const which of ['preserve', 'clear', 'expired', 'winter'])
  test('C edit expiration ' + which, async (t) => {
    const f = await fixture(t, 'manage', [
      row('DRAFT', 'a', {
        linkUrl: 'https://example.org/',
        displayUntil:
          which === 'expired' ? iso(-60000) : '2031-07-01T13:30:45.789Z',
      }),
    ])
    await f.edit()
    if (which === 'expired')
      await f.p.getByText(/expired display date/).waitFor()
    else assert.equal(await f.date.inputValue(), '2031-07-01T09:30')
    if (which === 'clear') await f.date.fill('')
    if (which === 'winter') await f.date.fill('2031-01-01T09:30')
    await f.link.fill('')
    await f.save()
    await f.text('Announcement draft updated.')
    const [c] = f.writes()
    assert.equal(c.method, 'PATCH')
    assert.equal(c.body.linkUrl, null)
    if (which === 'clear') assert.equal(c.body.displayUntil, null)
    else if (which === 'winter')
      assert.equal(c.body.displayUntil, '2031-01-01T14:30:00.000Z')
    else assert.ok(!('displayUntil' in c.body))
  })
test('C nonexistent spring-forward local time does not silently change the deadline', async (t) => {
  const f = await fixture(t)
  await f.edit()
  await f.date.fill('2031-03-09T02:30')
  await f.save()
  await f.settle()
  assert.deepEqual(
    f.writes().map((c) => c.body.displayUntil),
    [],
  )
})
test('C incomplete date is blocked by native datetime-local validity', async (t) => {
  const f = await fixture(t)
  await f.edit()
  await f.date.focus()
  await f.p.keyboard.type('12')
  assert.ok(await f.date.evaluate((e: HTMLInputElement) => e.validity.badInput))
  await f.save()
  assert.equal(f.writes().length, 0)
})
test('C recoverable failure preserves edits, blocks duplicate submit and simultaneous action', async (t) => {
  const f = await fixture(t)
  await f.edit()
  await f.title.fill('changed')
  const g = gate()
  f.s.writing = g.wait
  f.s.mutation = 500
  await f.form.evaluate((e: HTMLFormElement) => {
    e.requestSubmit()
    e.requestSubmit()
  })
  await until(() => f.writes().length > 0)
  assert.equal(await f.btn('Publish').count(), 0)
  assert.ok(await f.btn('Cancel').isDisabled())
  g.open()
  await f.form.getByRole('alert').waitFor()
  assert.equal(await f.title.inputValue(), 'changed')
  assert.equal(f.writes().length, 1)
  f.s.mutation = 200
  await f.save()
  await f.text('Announcement draft updated.')
  assert.equal(f.writes().length, 2)
})
const options = ['Arts', 'Science', 'Painting', 'Physics']
for (const selection of [
  [0],
  [1],
  [2],
  [3],
  [0, 1],
  [2, 3],
  [0, 3],
  [0, 1, 2],
  [1, 2, 3],
  [0, 1, 2, 3],
  [],
]) {
  test(
    'D academic audience ' + (selection.join(',') || 'reset to All students'),
    async (t) => {
      const f = await fixture(t)
      await f.btn('New announcement').click()
      await f.title.fill('Academic')
      await f.content.fill('Information')
      const all = f.form.getByRole('radio', { name: 'All students' })
      const specific = f.form.getByRole('radio', {
        name: 'Selected faculties and majors',
      })
      assert.ok(await all.isChecked())
      assert.equal(await f.form.getByRole('checkbox').count(), 0)
      assert.equal(
        f.calls.filter((c) => c.path.includes('/university/')).length,
        0,
      )
      const message = (await f.form.innerText()).replace(/\s+/g, ' ')
      assert.match(
        message,
        /signed-in students.*academic affiliations.*Visitors, supervisors and Deanship can see all active published announcements.*confidential or personal information/i,
      )
      await specific.check()
      await f.save()
      await f.form.getByText(/at least one faculty or major/).waitFor()
      assert.equal(f.writes().length, 0)
      await f.form.getByText('Physics', { exact: true }).waitFor()
      assert.equal(await f.form.getByRole('checkbox').count(), 4)
      assert.deepEqual(
        f.calls
          .filter((c) => c.path.includes('/university/'))
          .map((c) => c.path)
          .sort(),
        ['/api/university/faculties', '/api/university/majors'],
      )
      for (const i of selection.length ? selection : [0, 3]) {
        const box = f.form.getByRole('checkbox', {
          name: options[i],
          exact: true,
        })
        await box.check()
        await box.uncheck()
        await box.check()
      }
      const facultyIds = selection.filter((i) => i < 2).map((i) => 'f' + i),
        majorIds = selection.filter((i) => i >= 2).map((i) => 'm' + (i - 2))
      if (!selection.length) {
        await all.check()
        await specific.check()
        await f.form.getByText('Physics', { exact: true }).waitFor()
        assert.equal(
          await f.form.locator('input[type=checkbox]:checked').count(),
          0,
        )
      }
      await f.form
        .getByText(
          new RegExp(
            facultyIds.length +
              ' faculties . ' +
              majorIds.length +
              ' majors selected',
          ),
        )
        .waitFor()
      if (!selection.length) await all.check()
      await f.save()
      await f.text('Announcement draft created.')
      assert.deepEqual(f.writes()[0].body, {
        title: 'Academic',
        content: 'Information',
        category: 'GENERAL',
        priority: 'NORMAL',
        displayUntil: null,
        linkUrl: null,
        targetAll: !selection.length,
        facultyIds,
        majorIds,
      })
    },
  )
}
test('D academic failure, retry, persisted selection and no interval polling of options', async (t) => {
  const f = await fixture(t, 'manage', [
    row('DRAFT', 'a', { targetAll: false, faculties, majors }),
  ])
  const g = gate()
  f.s.academicHold = g.wait
  f.s.academic = 500
  await f.edit()
  await f.form.getByText(/Loading faculties/).waitFor()
  g.open()
  await f.btn('Retry academic options').waitFor()
  f.s.academic = 200
  await f.btn('Retry academic options').click()
  await f.form.getByText('Painting', { exact: true }).waitFor()
  assert.equal(await f.form.locator(':checked[type=checkbox]').count(), 4)
  await f.p.clock.runFor(30000)
  assert.equal(f.calls.filter((c) => c.path.includes('university')).length, 4)
  await f.title.fill('After retry')
  await f.save()
  await f.text('Announcement draft updated.')
  assert.deepEqual(f.writes()[0].body, { title: 'After retry' })
  assert.deepEqual(f.s.rows[0].majors, majors)
})
for (const kind of ['faculties', 'majors'])
  test('D max 500 ' + kind, async (t) => {
    const entries = Array.from({ length: 501 }, (_, i) => ({
      id: String(i),
      name: 'Option ' + i,
      facultyId: 'f0',
    }))
    const f = await fixture(
      t,
      'manage',
      [row('DRAFT', 'a', { targetAll: false, [kind]: entries.slice(0, 500) })],
      390,
    )
    f.s[kind as 'majors' | 'faculties'] = entries
    await f.edit()
    await f.form
      .getByRole('checkbox', { name: 'Option 500', exact: true })
      .check()
    await f.save()
    await f.form.getByText(/up to 500/).waitFor()
    assert.equal(f.writes().length, 0)
    await f.form
      .getByRole('checkbox', { name: 'Option 0', exact: true })
      .uncheck()
    await f.save()
    await f.text('Announcement draft updated.')
    assert.equal(
      f.writes()[0].body[kind === 'majors' ? 'majorIds' : 'facultyIds'].length,
      500,
    )
  })

for (const field of [
  'title',
  'content',
  'category',
  'priority',
  'linkUrl',
  'displayUntil',
  'order',
  'specific',
  'all',
]) {
  test('C changed-only PATCH ' + field, async (t) => {
    const f = await fixture(t, 'manage', [
      row('DRAFT', 'a', {
        targetAll: false,
        faculties,
        majors,
        displayUntil: '2031-06-02T12:30:21.456Z',
      }),
    ])
    await f.edit()
    const arts = f.form.getByRole('checkbox', { name: 'Arts', exact: true })
    await arts.waitFor()
    let expected: object
    switch (field) {
      case 'title':
        await f.title.fill('New title')
        expected = { title: 'New title' }
        break
      case 'content':
        await f.content.fill('New body')
        expected = { content: 'New body' }
        break
      case 'priority':
        await f.form.locator('select').last().selectOption('IMPORTANT')
        expected = { priority: 'IMPORTANT' }
        break
      case 'category':
        await f.form.locator('select').first().selectOption('POLICY')
        expected = { category: 'POLICY' }
        break
      case 'linkUrl':
        await f.link.fill('https://example.org')
        expected = { linkUrl: 'https://example.org/' }
        break
      case 'displayUntil':
        await f.date.fill('')
        expected = { displayUntil: null }
        break
      case 'order':
        await arts.uncheck()
        await arts.check()
        await f.title.fill('New')
        expected = { title: 'New' }
        break
      case 'all':
        await f.form.getByText('All students', { exact: true }).click()
        expected = { targetAll: true, facultyIds: [], majorIds: [] }
        break
      default:
        await arts.uncheck()
        expected = {
          targetAll: false,
          facultyIds: ['f1'],
          majorIds: ['m0', 'm1'],
        }
    }
    await f.save()
    await f.text('Announcement draft updated.')
    assert.deepEqual(
      f.writes().map((c) => [c.method, c.body]),
      [['PATCH', expected]],
    )
  })
}
test('C cancel discards local changes without changing stored draft', async (t) => {
  const f = await fixture(t)
  await f.edit()
  await f.title.fill('cancelled')
  await f.btn('Cancel').click()
  await f.edit()
  assert.equal(await f.title.inputValue(), 'Notice a')
  assert.equal(f.writes().length, 0)
})
test('C normalized unchanged title cannot overwrite another editor during content PATCH', async (t) => {
  const f = await fixture(t)
  await f.edit()
  await f.title.fill(' Notice a ')
  await f.content.fill('New body')
  f.s.rows = [row('DRAFT', 'a', { title: 'Remote' })]
  await f.focus()
  await until(() => f.lists().length === 2)
  await f.save()
  await f.text('Announcement draft updated.')
  assert.deepEqual(
    { patch: f.writes()[0].body, stored: f.s.rows[0].title },
    { patch: { content: 'New body' }, stored: 'Remote' },
  )
})
for (const field of ['content', 'linkUrl', 'displayUntil'] as const) {
  test('C equivalent ' + field + ' must be omitted from title PATCH', async (t) => {
    const f = await fixture(t, 'manage', [
      row('DRAFT', 'a', {
        linkUrl: 'https://example.org/',
        displayUntil: '2031-06-02T12:30:00.000Z',
      }),
    ])
    await f.edit()
    await f.title.fill('Changed')
    if (field === 'content') await f.content.fill(' Private text a ')
    if (field === 'linkUrl') await f.link.fill('https://EXAMPLE.org')
    if (field === 'displayUntil') {
      const initial = await f.date.inputValue()
      await f.date.fill('')
      await f.date.fill(initial)
    }
    await f.save()
    await f.text('Announcement draft updated.')
    assert.deepEqual(f.writes()[0].body, { title: 'Changed' })
  })
}
