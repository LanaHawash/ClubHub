import assert from 'node:assert/strict'
import { describe, it } from 'node:test'

import {
  parseEventNotificationTarget,
} from '../src/utils/eventNotificationTarget.js'

const ID =
  '12345678-1234-4234-8234-123456789abc'

describe('Event notification target validation', () => {
  const allowedKinds = [
    'event',
    'event-registration',
    'event-withdrawal',
    'event-refund',
    'event-revision',
    'event-cancellation',
  ] as const

  for (const kind of allowedKinds) {
    it(`accepts the ${kind} target`, () => {
      assert.deepEqual(
        parseEventNotificationTarget(`${kind}:${ID}`),
        {
          kind,
          id: ID,
        },
      )
    })
  }

  it('rejects null references', () => {
    assert.equal(
      parseEventNotificationTarget(null),
      null,
    )
  })

  it('rejects empty references', () => {
    assert.equal(
      parseEventNotificationTarget(''),
      null,
    )
  })

  it('rejects unsupported target kinds', () => {
    assert.equal(
      parseEventNotificationTarget(`account:${ID}`),
      null,
    )
  })

  it('rejects invalid identifiers', () => {
    assert.equal(
      parseEventNotificationTarget('event:invalid'),
      null,
    )
  })

  it('rejects external URLs', () => {
    assert.equal(
      parseEventNotificationTarget(
        'https://example.com',
      ),
      null,
    )
  })

  it('rejects JavaScript URLs', () => {
    assert.equal(
      parseEventNotificationTarget(
        'javascript:alert(1)',
      ),
      null,
    )
  })

  it('rejects path traversal', () => {
    assert.equal(
      parseEventNotificationTarget(
        'event:../../accounts',
      ),
      null,
    )
  })

  it('rejects additional separators', () => {
    assert.equal(
      parseEventNotificationTarget(
        `event:${ID}:unexpected`,
      ),
      null,
    )
  })

  it('rejects query string injection', () => {
    assert.equal(
      parseEventNotificationTarget(
        `event:${ID}?admin=true`,
      ),
      null,
    )
  })

  it('rejects surrounding whitespace', () => {
    assert.equal(
      parseEventNotificationTarget(
        ` event:${ID} `,
      ),
      null,
    )
  })
})