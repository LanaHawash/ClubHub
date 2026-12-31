import { test } from 'node:test'
import assert from 'node:assert/strict'
import { fixture, row, gate, until } from './sprint11f-harness.ts'
export const actions = [
  ['Publish', 'DRAFT', 'Publish', 'Not yet'],
  ['Withdraw', 'PUBLISHED', 'Take it down', 'Leave it up'],
  ['Delete draft', 'DRAFT', 'Delete draft', 'Keep draft'],
  ['Create replacement draft', 'WITHDRAWN', 'Make a copy', 'Not now'],
]
for (const [label, status, confirm, cancel] of actions) {
  test(
    'F ' +
      label +
      ' keyboard, backdrop, cancellation, busy controls and single confirmation',
    async (t) => {
      const { p, s, btn, writes } = await fixture(t, 'manage', [row(status)])
      const trigger = btn(label),
        dialog = p.getByRole('dialog')
      await trigger.focus()
      await p.keyboard.press('Enter')
      await dialog.waitFor()
      assert.ok(
        await dialog.evaluate((el) =>
          ['aria-labelledby', 'aria-describedby'].every((a) =>
            document.getElementById(el.getAttribute(a)!)?.textContent?.trim(),
          ),
        ),
      )
      assert.ok(
        await btn(cancel).evaluate((e) => e === document.activeElement),
      )
      for (const key of [
        'Tab',
        'Tab',
        'Tab',
        'Shift+Tab',
        'Shift+Tab',
        'Shift+Tab',
      ]) {
        await p.keyboard.press(key)
        assert.ok(
          await dialog.evaluate((e) => e.contains(document.activeElement)),
        )
      }
      await p.keyboard.press('Escape')
      await dialog.waitFor({ state: 'hidden' })
      assert.ok(await trigger.evaluate((e) => e === document.activeElement))
      await trigger.click()
      await btn(cancel).click()
      await trigger.click()
      await p.mouse.click(5, 5)
      await dialog.waitFor({ state: 'hidden' })
      assert.equal(writes().length, 0)
      const g = gate()
      s.writing = g.wait
      await trigger.click()
      await dialog
        .getByRole('button', { name: confirm, exact: true })
        .evaluate((e: HTMLButtonElement) => {
          e.click()
          e.click()
        })
      await until(() => writes().length > 0)
      await p.keyboard.press('Escape')
      await p.mouse.click(4, 4)
      assert.equal(await dialog.locator('button:disabled').count(), 3)
      assert.equal(writes().length, 1)
      g.open()
      await dialog.waitFor({ state: 'hidden' })
      assert.equal(writes().length, 1)
    },
  )
}
test('F programmatic focus stays inside an open dialog', async (t) => {
  const { p, btn } = await fixture(t)
  await btn('Publish').click()
  const d = p.getByRole('dialog')
  await d.waitFor()
  await btn('New announcement').focus()
  assert.ok(await d.evaluate((el) => el.contains(document.activeElement)))
})
test('F deletion moves focus to a usable target when trigger disappears', async (t) => {
  const { p, btn, text } = await fixture(t)
  await btn('Delete draft').click()
  await p.getByRole('dialog').getByText('Delete draft', { exact: true }).click()
  await text('No announcements')
  assert.ok(
    await p.evaluate(
      () =>
        document.activeElement !== document.body &&
        !!document.activeElement?.isConnected,
    ),
  )
})
test('F shared payment modal still dismisses with Escape and restores scrolling', async (t) => {
  const { p } = await fixture(t, 'payment')
  await p.getByRole('dialog').waitFor()
  await p.keyboard.press('Escape')
  await p.getByRole('dialog').waitFor({ state: 'hidden' })
  assert.equal(await p.evaluate(() => document.body.style.overflow), '')
})
