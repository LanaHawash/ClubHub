import { test } from 'node:test'
import assert from 'node:assert/strict'
import { requestPdfPreview } from '../src/utils/requestPdfPreview.ts'

const pdf = new Blob(['%PDF-1.7'], { type: 'application/pdf' })

test('an explicit request immediately returns the original validated PDF', async () => {
  const { signal } = new AbortController()
  let calls = 0
  const result = requestPdfPreview(async received => {
    assert.equal(received, signal)
    calls++
    return pdf
  }, signal)
  assert.equal(calls, 1)
  assert.equal(await result, pdf)
})

test('preview rejects wrong content types and invalid PDF signatures', async () => {
  for (const blob of [new Blob(['%PDF-'], { type: 'text/plain' }), new Blob(['error'], { type: 'application/pdf' })]) {
    await assert.rejects(requestPdfPreview(async () => blob, new AbortController().signal), /invalid certificate preview/)
  }
})

test('a cancelled preview cannot publish a late PDF', async () => {
  const controller = new AbortController()
  const result = requestPdfPreview(async () => pdf, controller.signal)
  controller.abort()
  await assert.rejects(result, { name: 'AbortError' })
})
