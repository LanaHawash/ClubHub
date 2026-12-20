import { test } from 'node:test'
import assert from 'node:assert/strict'
import { certificatePresentation, celebrationKey, markCelebrated, shouldCelebrate } from '../src/utils/certificatePresentation.ts'
import { createCertificateDetails } from '../src/utils/certificateDetails.ts'

const issued = {
  participationType: 'ATTENDEE',
  id: 'issued', primaryClub: { name: 'Club' }, recipientName: 'Recipient',
  event: { title: 'Event', startDate: '2026-12-20', startsAt: '2026-12-20T10:00:00Z' },
  certificateConfiguration: {
    version: 1, layout: 'midnight', title: 'Recognition', presentedToLabel: 'For',
    description: 'Message', showEventDate: false,
    preparedBy: null, hostingInstitution: null, presenter: null,
    signOff: { name: 'Signer', professionalTitle: 'President', affiliation: null },
    appearance: { backgroundColor: '#121212', textColor: '#ffffff',
      accentColor: '#fedcba', trimColor: '#abcdef', borderStyle: 'double' },
  },
} as const

test('issued wording, sign-off, visibility and custom colors survive mapping', () => {
  const sheet = certificatePresentation(issued)
  assert.equal(sheet?.style, 'Midnight')
  assert.equal(sheet?.backgroundColor, '#121212')
  assert.equal(sheet?.trimColor, '#abcdef')
  assert.equal(sheet?.label, 'For')
  assert.equal(sheet?.signOff, 'Signer, President')
})

for (const [participationType, wording] of [
  ['ATTENDEE', 'In recognition of your participation in'],
  ['ORGANIZER', 'In recognition of your contribution as an organizer of'],
] as const) {
  for (const description of [null, 'Thank you for your work.']) {
    test(`${participationType} recognition appears once ${description ? 'with' : 'without'} a custom message`, () => {
      const sheet = certificatePresentation({
        ...issued,
        participationType,
        certificateConfiguration: { ...issued.certificateConfiguration, description },
      })
      assert.equal(sheet?.message, description ? `${description}\n${wording}` : wording)
    })
  }
}

test('legacy or incomplete designs stay PDF-only', () => {
  assert.equal(certificatePresentation({ ...issued, certificateConfiguration: undefined }), null)
  assert.equal(certificatePresentation({ ...issued, certificateConfiguration: {
    ...issued.certificateConfiguration!, title: '',
  } }), null)
})

test('reduced motion skips celebration and storage failure still isolates accounts', () => {
  const key = celebrationKey('first', 'issued')
  assert.equal(shouldCelebrate(key, true), false)
  assert.equal(shouldCelebrate(key, false), true)
  markCelebrated(key)
  assert.equal(shouldCelebrate(key, false), false)
  assert.equal(shouldCelebrate(celebrationKey('second', 'issued'), false), true)
  assert.equal(shouldCelebrate(celebrationKey('first', 'another'), false), true)
})

test('persisted first-opening flags survive a fresh session', () => {
  const key = celebrationKey('returning', 'issued')
  const original = Object.getOwnPropertyDescriptor(globalThis, 'localStorage')
  Object.defineProperty(globalThis, 'localStorage', { configurable: true,
    value: { getItem: (k: string) => k === key ? '1' : null } })
  try {
    assert.equal(shouldCelebrate(key, false), false)
  } finally {
    if (original) Object.defineProperty(globalThis, 'localStorage', original)
    else Reflect.deleteProperty(globalThis, 'localStorage')
  }
})

const tick = () => new Promise<void>(resolve => setImmediate(resolve))

test('cards and modal share one request, obsolete work cannot replace new details', async () => {
  const calls: { signal: AbortSignal; finish: (d: typeof issued) => void }[] = []
  const pool = createCertificateDetails<typeof issued>((_, signal) => new Promise(resolve => calls.push({ signal, finish: resolve })))
  const card = pool.subscribe('issued', () => {})
  const modal = pool.subscribe('issued', () => {})
  await tick()
  assert.equal(calls.length, 1)
  card()
  assert.equal(calls[0].signal.aborted, false)
  modal()
  assert.equal(calls[0].signal.aborted, true)
  const next = pool.subscribe('issued', () => {})
  await tick()
  calls[1].finish(issued)
  calls[0].finish({ ...issued })
  await tick()
  assert.equal(pool.snapshot('issued').detail, issued)
  next()
  assert.equal(pool.snapshot('issued').detail, undefined)
})

test('four requests maximum, cancelled queued items never start', async () => {
  const ids: string[] = []
  const pool = createCertificateDetails((id, signal) => new Promise<never>((_, reject) => {
    ids.push(id)
    signal.addEventListener('abort', () => reject(new Error('Cancelled')))
  }))
  const leave = Array.from({ length: 7 }, (_, i) => pool.subscribe(String(i), () => {}))
  await tick()
  assert.equal(ids.length, 4)
  leave.forEach(stop => stop())
  await tick()
  assert.equal(ids.length, 4)
})

test('failed requests are retried only on demand', async () => {
  let calls = 0
  const pool = createCertificateDetails(async () => {
    if (++calls === 1) throw new Error('Offline')
    return issued
  })
  const stop = pool.subscribe('issued', () => {})
  await tick()
  assert.equal(pool.snapshot('issued').error, 'Offline')
  pool.retry('issued')
  await tick()
  assert.equal(pool.snapshot('issued').detail, issued)
  stop()
})
