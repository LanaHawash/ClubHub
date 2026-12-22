import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { runInNewContext } from 'node:vm';
import ts from 'typescript';
import {
  isNotificationUuid,
  parseEventNotificationTarget,
} from '../src/utils/eventNotificationTarget.ts';

// Exercise the component's private resolver without mounting React or replacing
// production exports. Keep the actual kind set and target parser in the test.
const source = readFileSync(
  new URL(
    '../src/components/EventNotificationDestination.tsx',
    import.meta.url,
  ),
  'utf8',
);
const file = ts.createSourceFile(
  'destination.tsx',
  source,
  ts.ScriptTarget.Latest,
  true,
  ts.ScriptKind.TSX,
);
const declarations = file.statements.filter(
  (node) =>
    (ts.isFunctionDeclaration(node) &&
      node.name?.text === 'resolveDestination') ||
    (ts.isVariableStatement(node) &&
      node.declarationList.declarations.some(
        (d) => d.name.getText(file) === 'financialKinds',
      )),
);
assert.equal(declarations.length, 2);
const js = ts.transpileModule(
  declarations.map((d) => d.getText(file)).join('\n'),
  { compilerOptions: { target: ts.ScriptTarget.ES2022 } },
).outputText;
const eventId = '10000000-0000-4000-8000-000000000001';
const id = '20000000-0000-4000-8000-000000000002';

const refundId = '30000000-0000-4000-8000-000000000003';
const registration = { id, eventId };
const registrationTarget = 'event-registration:' + id;
const refundTarget = 'event-refund:' + refundId;
const accessKinds = ['MEETING_LINK_AVAILABLE', 'MEETING_LINK_UPDATED'];
function resolve(
  kind: string,
  targetReference: string,
  overrides: Record<string, unknown> = {},
) {
  return runInNewContext(
    js + "\nresolveDestination('access',notice,{mode:'student'},signal)",
    {
      notice: { eventId, kind, targetReference },
      signal: new AbortController().signal,
      isNotificationUuid,
      parseEventNotificationTarget,
      getOwnEventRegistration: async (token: string, key: string) => {
        assert.equal(token, 'access');
        assert.equal(key, id);
        return registration;
      },
      getMyEventRegistrations: async () => [registration],
      getEventPaymentHistory: async (token: string, key: string) => {
        assert.equal(token, 'access');
        assert.equal(key, id);
        return { registrationId: id, payments: [{ refund: { id: refundId } }] };
      },
      ...overrides,
    },
  );
}
for (const kind of [
  'WITHDRAWAL_COMPLETED',
  'INVITATION_ISSUED',
  'INVITATION_REVOKED',
  ...accessKinds,
  'CASH_REFUND_COMPLETED',
  'ONLINE_REFUND_COMPLETED',
]) {
  test(
    kind + ' resolves to the owned registration with appropriate panel state',
    async () => {
      const financial = kind.endsWith('REFUND_COMPLETED');
      const result = await resolve(
        kind,
        financial
          ? refundTarget
          : accessKinds.includes(kind)
            ? 'event:' + eventId
            : registrationTarget,
      );
      assert.equal(result.registration, registration);
      assert.equal(result.kind, 'registration');
      assert.equal(result.paymentOpen, financial);
    },
  );
}
test('a historical invitation cannot bypass inaccessible, mismatched or reassigned registration checks', async () => {
  for (const record of [
    { id: refundId, eventId },
    { id, eventId: refundId },
  ]) {
    await assert.rejects(
      resolve('INVITATION_REVOKED', registrationTarget, {
        getOwnEventRegistration: async () => record,
      }),
      /does not match/,
    );
  }
  await assert.rejects(
    resolve('INVITATION_ISSUED', registrationTarget, {
      getOwnEventRegistration: async () => {
        throw new Error('Forbidden');
      },
    }),
    /Forbidden/,
  );
});
test('meeting link cannot resolve to another event or guess among ambiguous registrations', async () => {
  await assert.rejects(
    resolve('MEETING_LINK_AVAILABLE', 'event:' + id),
    /does not match/,
  );
  for (const candidates of [
    [],
    [{ id, eventId: id }],
    [registration, { id: refundId, eventId }],
  ]) {
    await assert.rejects(
      resolve('MEETING_LINK_UPDATED', 'event:' + eventId, {
        getMyEventRegistrations: async () => candidates,
      }),
      /accessible registration|identified uniquely/,
    );
  }
});
test('refund completion requires matching registration and refund history', async () => {
  for (const history of [
    { registrationId: id, payments: [] },
    { registrationId: id, payments: [{ refund: { id } }] },
    { registrationId: refundId, payments: [{ refund: { id: refundId } }] },
  ]) {
    await assert.rejects(
      resolve('ONLINE_REFUND_COMPLETED', refundTarget, {
        getEventPaymentHistory: async () => history,
      }),
      /refund is unavailable/,
    );
  }
});
test('malformed, external and unsupported references do not trigger registration lookup', async () => {
  let calls = 0;
  for (const target of [
    '',
    'https://example.test/private',
    'event-registration:abc',
    'event-registration:' + id + ':extra',
    'invitation:' + id,
  ]) {
    await assert.rejects(
      resolve('INVITATION_ISSUED', target, {
        getOwnEventRegistration: async () => {
          calls++;
          return registration;
        },
      }),
      /supported destination/,
    );
  }
  assert.equal(calls, 0);
});
