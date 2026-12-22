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
async function resolve(
  kind: string,
  target = 'event-refund:' + refundId,
  historyId = id,
  owned = true,
) {
  return runInNewContext(
    js + "\nresolveDestination('access',notice,{mode:'student'},signal)",
    {
      notice: { kind, eventId, targetReference: target },
      signal: new AbortController().signal,
      isNotificationUuid,
      parseEventNotificationTarget,
      getMyEventRegistrations: async () => [registration],
      getOwnEventRegistration: async () => registration,
      getEventPaymentHistory: async (token: string, candidate: string) => {
        assert.equal(token, 'access');
        assert.equal(candidate, id);
        return {
          registrationId: historyId,
          payments: [{ refund: { id: owned ? refundId : 'unrelated' } }],
        };
      },
    },
  );
}
for (const kind of [
  'REFUND_RECONCILIATION_REQUIRED',
  'CANCELLATION_REFUND_REQUIRED',
  'CASH_REFUND_DUE',
  'ONLINE_REFUND_COMPLETED',
  'PAYMENT_REFUND_REQUIRED',
]) {
  test(
    kind + ' opens the owned refund and remains a financial registration kind',
    async () => {
      for (const target of [
        'event-refund:' + refundId,
        'event-registration:' + id,
      ]) {
        const result = await resolve(kind, target);
        assert.equal(result.kind, 'registration');
        assert.equal(result.registration, registration);
        assert.equal(result.paymentOpen, true);
      }
    },
  );
  test(
    kind + ' rejects an unrelated refund or mismatched payment history',
    async () => {
      await assert.rejects(
        resolve(kind, undefined, id, false),
        /refund is unavailable/,
      );
      await assert.rejects(
        resolve(kind, undefined, 'another'),
        /refund is unavailable/,
      );
    },
  );
}
test('payment confirmation still opens only the specified owned registration', async () => {
  assert.equal(
    (await resolve('ONLINE_PAYMENT_CONFIRMED', 'event-registration:' + id))
      .paymentOpen,
    true,
  );
  await assert.rejects(
    resolve('ONLINE_PAYMENT_CONFIRMED', 'event-registration:' + refundId),
    /does not match/,
  );
});
