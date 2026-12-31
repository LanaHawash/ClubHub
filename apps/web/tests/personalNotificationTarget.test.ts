import { test } from 'node:test';
import assert from 'node:assert/strict';

import {
  resolvePersonalNotificationTarget,
} from '../src/utils/personalNotificationTarget.ts';

import type {
  EventNotification,
} from '../src/api/eventParticipation.types.ts';

const sourceId =
  '11111111-1111-4111-8111-111111111111';

function notification(
  overrides: Partial<EventNotification> = {},
): EventNotification {
  return {
    id: '22222222-2222-4222-8222-222222222222',
    eventId: null,
    kind: 'BOARD_NOMINATION_CREATED',
    title: 'Test notification',
    body: 'Test notification body',
    targetReference: `board-nomination:${sourceId}`,
    createdAt: '2026-12-31T10:00:00.000Z',
    readAt: null,
    isRead: false,
    ...overrides,
  } as EventNotification;
}

test('opens board nominations', () => {
  assert.deepEqual(
    resolvePersonalNotificationTarget(
      notification(),
    ),
    { kind: 'nominations' },
  );
});

test('opens applications and payments', () => {
  assert.deepEqual(
    resolvePersonalNotificationTarget(
      notification({
        targetReference:
          `membership-application:${sourceId}`,
      }),
    ),
    { kind: 'payments' },
  );
});

test('opens student profile for board appointments', () => {
  assert.deepEqual(
    resolvePersonalNotificationTarget(
      notification({
        targetReference:
          `board-appointment:${sourceId}`,
      }),
    ),
    { kind: 'profile' },
  );
});

test('opens the correct club', () => {
  assert.deepEqual(
    resolvePersonalNotificationTarget(
      notification({
        targetReference: `club:${sourceId}`,
      }),
    ),
    {
      kind: 'club',
      clubId: sourceId,
    },
  );
});

test('preserves existing event notification navigation', () => {
  assert.equal(
    resolvePersonalNotificationTarget(
      notification({
        eventId: sourceId,
      }),
    ),
    null,
  );
});

test('rejects missing target references', () => {
  assert.equal(
    resolvePersonalNotificationTarget(
      notification({
        targetReference: null,
      }),
    ),
    null,
  );
});

test('rejects empty target references', () => {
  assert.equal(
    resolvePersonalNotificationTarget(
      notification({
        targetReference: '',
      }),
    ),
    null,
  );
});

test('rejects unsupported target types', () => {
  assert.equal(
    resolvePersonalNotificationTarget(
      notification({
        targetReference: `unknown:${sourceId}`,
      }),
    ),
    null,
  );
});

test('rejects invalid UUIDs for every supported target', () => {
  const targets = [
    'board-nomination',
    'membership-application',
    'board-appointment',
    'club',
  ];

  for (const target of targets) {
    assert.equal(
      resolvePersonalNotificationTarget(
        notification({
          targetReference: `${target}:invalid-id`,
        }),
      ),
      null,
    );
  }
});

test('rejects target references without an identifier', () => {
  assert.equal(
    resolvePersonalNotificationTarget(
      notification({
        targetReference: 'board-nomination',
      }),
    ),
    null,
  );
});

test('rejects target references with extra segments', () => {
  assert.equal(
    resolvePersonalNotificationTarget(
      notification({
        targetReference:
          `club:${sourceId}:unexpected`,
      }),
    ),
    null,
  );
});

test('rejects external URLs as notification targets', () => {
  assert.equal(
    resolvePersonalNotificationTarget(
      notification({
        targetReference: 'https://example.com',
      }),
    ),
    null,
  );
});