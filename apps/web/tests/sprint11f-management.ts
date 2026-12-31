import { test } from 'node:test'
import assert from 'node:assert/strict'
import {
  fixture,
  row,
  gate,
  until,
  faculties,
  majors,
} from './sprint11f-harness.ts'
import { actions } from './sprint11f-dialogs.ts'
for (const code of [401, 403])
  for (const step of [
    'initial',
    'edit',
    'dialog',
    'save',
    ...actions.map((a) => a[0]),
  ])
    test('B denial ' + code + ' ' + step, async (t) => {
      const action = actions.find((a) => a[0] === step)
      const f = await fixture(
        t,
        'manage',
        [row(action?.[1])],
        1280,
        'DEANSHIP',
        step === 'initial' ? code : 200,
      )
      if (step !== 'initial') {
        await f.text('Notice a')
        f.s.mutation = code
        if (step === 'edit' || step === 'save') await f.edit()
        if (step === 'dialog') await f.btn('Publish').click()
        if (step === 'save') await f.save()
        else if (action) {
          await f.btn(step).click()
          await f.p
            .getByRole('dialog')
            .getByRole('button', { name: action[2], exact: true })
            .click()
        } else {
          f.s.status = code
          await f.p.clock.runFor(15000)
        }
      }
      await f.p.getByText(/no longer have permission/).waitFor()
      const n = f.calls.length
      f.s.status = 0
      await f.focus()
      await f.p.clock.runFor(45000)
      await f.settle()
      assert.equal(f.calls.length, n)
      assert.equal(await f.p.locator('article,form,[role=dialog]').count(), 0)
      assert.doesNotMatch(
        await f.p.locator('body').innerText(),
        /Notice a|Private text/,
      )
    })
test('B StaffApp menu and account, token, sign-out, navigation cancellation', async (t) => {
  const f = await fixture(t, 'staff')
  for (const label of [
    'Overview',
    'Approvals',
    'Notifications',
    'Clubs',
    'Supervisors',
    'Announcements',
  ]) {
    await f.btn(label).waitFor()
    assert.equal(await f.btn(label).count(), 1)
  }
  await f.btn('Announcements').click()
  await f.edit()
  for (const [id, token] of [
    ['acct2', 'session'],
    ['acct2', 'rotated'],
  ]) {
    const g = gate()
    f.s.hold = g.wait
    const last = f.lists().at(-1)!
    f.s.rows = [row('DRAFT', id + token)]
    await f.show('staff', token, id)
    await until(() => f.aborted.includes(last.index))
    assert.equal(await f.form.count(), 0)
    assert.equal(await f.p.locator('article').count(), 0)
    g.open()
    await f.edit()
    assert.equal(await f.title.inputValue(), 'Notice ' + id + token)
    assert.equal(f.lists().at(-1)?.auth, 'Bearer ' + token)
  }
  const g = gate()
  f.s.writing = g.wait
  await f.save()
  await until(() => f.writes().length === 1)
  await f.btn('Overview').click()
  await until(() => f.aborted.includes(f.writes()[0].index))
  g.open()
  await f.btn('Announcements').click()
  await f.edit()
  await f.btn('Sign out').first().click()
  await f.p.locator('#home-announcements-heading').waitFor()
  assert.equal(await f.form.count(), 0)
})
test('B old staff response cannot overwrite next session', async (t) => {
  const f = await fixture(t, 'staff')
  const g = gate()
  f.s.hold = g.wait
  await f.btn('Announcements').click()
  await until(() => f.lists().length === 1)
  f.s.hold = null
  f.s.rows = [row('DRAFT', 'new')]
  await f.show('staff', 'b', 'b')
  await f.text('Notice new')
  g.open()
  await f.settle()
  assert.equal(
    await f.p
      .locator('article h3')
      .allTextContents()
      .then((a) => a.join()),
    'Notice new',
  )
})
test('B polling denial aborts an in-flight mutation and rejects late success', async (t) => {
  const f = await fixture(t)
  await f.edit()
  const g = gate()
  f.s.writing = g.wait
  await f.save()
  await until(() => f.writes().length === 1)
  f.s.status = 403
  await f.focus()
  await f.p.getByText(/no longer have permission/).waitFor()
  await until(() => f.aborted.includes(f.writes()[0].index))
  g.open()
  await f.settle()
  assert.doesNotMatch(
    await f.p.locator('body').innerText(),
    /updated|Private text|Notice a/,
  )
})
for (const width of [390, 768, 1366])
  test('I management layout long values ' + width, async (t) => {
    const f = await fixture(
      t,
      'manage',
      [
        row('DRAFT', 'a', {
          title: 'T'.repeat(200),
          content: 'c'.repeat(10000),
          linkUrl: 'https://example.org/' + 'x'.repeat(1900),
          targetAll: false,
          faculties: Array.from({ length: 500 }, (_, i) => ({
            id: String(i),
            name: 'Department ' + i,
          })),
        }),
      ],
      width,
    )
    await f.p.locator('article').waitFor()
    assert.ok(
      await f.p.evaluate(
        () => document.documentElement.scrollWidth <= innerWidth,
      ),
    )
    await f.edit()
    assert.ok(
      await f.p.evaluate(
        () => document.documentElement.scrollWidth <= innerWidth,
      ),
    )
  })
test('E exact history actions, metadata, audience, predecessor and successor', async (t) => {
  const rows = ['DRAFT', 'PUBLISHED', 'EXPIRED', 'WITHDRAWN', 'WITHDRAWN'].map(
    (st, i) =>
      row(st, String(i), {
        priority: 'IMPORTANT',
        category: 'POLICY',
        targetAll: i === 0,
        faculties: i === 1 || i >= 3 ? faculties : [],
        majors: i >= 2 ? majors : [],
      }),
  )
  rows[4].nextAnnouncement = { id: 'next-id', status: 'DRAFT' }
  rows[0].previousAnnouncementId = 'prior-id'
  const f = await fixture(t, 'manage', rows)
  await f.text('Notice 4')
  for (const [i, buttons] of [
    ['Edit draft', 'Publish', 'Delete draft'],
    ['Withdraw'],
    ['Withdraw'],
    ['Create replacement draft'],
    [],
  ].entries()) {
    const card = f.p.locator('article').nth(i)
    assert.deepEqual(
      (await card.getByRole('button').allTextContents()).map((x) => x.trim()),
      buttons,
    )
    // Account and replacement codes sit behind this so they are not in the way.
    await card.getByText('Record details').click()
    const body = await card.innerText()
    for (const value of [
      'Policy',
      'Important',
      'Student audience',
      ...[
        ['All students'],
        ['Arts', 'Science'],
        ['Painting', 'Physics'],
        ['Arts', 'Science', 'Painting', 'Physics'],
        ['Arts', 'Science', 'Painting', 'Physics'],
      ][i],
      ['Draft', 'Published', 'Expired', 'Withdrawn', 'Withdrawn'][i],
      'creator-id',
      'Created',
      'Published',
      'Display until',
      ...(i ? ['publisher-id'] : ['prior-id']),
      ...(i >= 3 ? ['withdrawer-id'] : []),
      ...(i === 4 ? ['next-id'] : []),
    ])
      assert.ok(body.toLowerCase().includes(value.toLowerCase()), value)
  }
})
test('E full draft through replacement publication with original history preserved', async (t) => {
  const f = await fixture(t, 'manage', [])
  const { btn, title, content, save, text, p } = f
  const act = async (label: string, confirm = label) => {
    const n = f.lists().length
    await btn(label).click()
    await p
      .getByRole('dialog')
      .getByRole('button', { name: confirm, exact: true })
      .click()
    await until(() => f.lists().length > n)
  }
  await btn('New announcement').click()
  await title.fill('One')
  await content.fill('Body')
  await f.form.getByText('Selected faculties and majors').click()
  for (const name of ['Arts', 'Physics'])
    await f.form.getByRole('checkbox', { name, exact: true }).check()
  await save()
  await text('One')
  await f.edit()
  await title.fill('Two')
  await save()
  await text('Two')
  await act('Publish')
  await p.locator('select').first().selectOption('ALL')
  await act('Withdraw', 'Take it down')
  await act('Create replacement draft', 'Make a copy')
  await title.waitFor()
  assert.equal(await title.inputValue(), 'Two')
  assert.equal(await content.inputValue(), 'Body')
  for (const name of ['Arts', 'Physics'])
    assert.ok(
      await f.form.getByRole('checkbox', { name, exact: true }).isChecked(),
    )
  await title.fill('Correction')
  await save()
  await text('Correction')
  await act('Publish')
  await p.locator('select').first().selectOption('ALL')
  await text('Correction')
  await text('Two')
  assert.equal(await btn('Withdraw').count(), 1)
  assert.equal(await btn('Create replacement draft').count(), 0)
  assert.deepEqual(
    f.writes().map((c) => c.method + ' ' + c.path.split('/manage')[1]),
    [
      'POST ',
      'PATCH /new',
      'POST /new/publish',
      'POST /new/withdraw',
      'POST /new/republication',
      'PATCH /copy',
      'POST /copy/publish',
    ],
  )
})
test('E deleting successor enables another correction', async (t) => {
  const f = await fixture(t, 'manage', [
    row('WITHDRAWN', 'a', {
      nextAnnouncement: { id: 'copy', status: 'DRAFT' },
    }),
    row('DRAFT', 'copy', { previousAnnouncementId: 'a' }),
  ])
  await f.btn('Delete draft').click()
  await f.p
    .getByRole('dialog')
    .getByRole('button', { name: 'Delete draft' })
    .click()
  await f.btn('Create replacement draft').waitFor()
  assert.equal(await f.p.locator('article').count(), 1)
})
for (const code of [404, 409, 500])
  test(
    'E failed action ' + code + ' refresh policy and feedback',
    async (t) => {
      const f = await fixture(t)
      await f.btn('Publish').click()
      f.s.mutation = code
      f.s.rows = []
      const dialog = f.p.getByRole('dialog')
      await dialog.getByRole('button', { name: 'Publish' }).click()
      await dialog.getByRole('alert').waitFor()
      if (code !== 500) await f.text('No announcements')
      assert.equal(f.lists().length, code === 500 ? 1 : 2)
      assert.equal(f.writes().length, 1)
      assert.doesNotMatch(
        await f.p.locator('body').innerText(),
        /Announcement published\./,
      )
    },
  )
test('E stale edit after another publisher is rejected and history refreshed', async (t) => {
  const f = await fixture(t)
  await f.edit()
  await f.title.fill('local')
  f.s.rows = [row('PUBLISHED', 'a', { title: 'Other dean' })]
  await f.focus()
  await until(() => f.lists().length === 2)
  await f.settle()
  assert.equal(await f.title.inputValue(), 'local')
  f.s.mutation = 409
  await f.save()
  await f.form.getByRole('alert').waitFor()
  await until(() => f.lists().length >= 3)
  assert.equal(f.writes().length, 1)
  await f.btn('Cancel').click()
  await f.text('Other dean')
  assert.equal(await f.btn('Publish').count(), 0)
})
test('E title-only PATCH preserves concurrent content and academic audience changes', async (t) => {
  const f = await fixture(t)
  await f.edit()
  await f.title.fill('local')
  f.s.rows = [
    row('DRAFT', 'a', {
      content: 'remote edit',
      targetAll: false,
      faculties,
      majors,
    }),
  ]
  await f.focus()
  await until(() => f.lists().length === 2)
  await f.settle()
  await f.save()
  await f.text('Announcement draft updated.')
  assert.deepEqual(f.writes()[0].body, { title: 'local' })
  assert.equal(f.s.rows[0].content, 'remote edit')
  assert.deepEqual(f.s.rows[0].faculties, faculties)
  assert.deepEqual(f.s.rows[0].majors, majors)
  assert.equal(f.s.rows[0].targetAll, false)
})
