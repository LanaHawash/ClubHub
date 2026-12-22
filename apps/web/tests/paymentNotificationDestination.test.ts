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
for (const kind of [
  'CASH_PAYMENT_DEADLINE_CHANGED',
  'ONLINE_PAYMENT_TIMEOUT',
  'PAYMENT_DEADLINE_EXPIRED',
  'PAYMENT_PROCESSING_EXPIRED',
  'ONLINE_PAYMENT_CONFIRMED',
  'REGISTRATION_CONFIRMED',
]) {
  test('student registration destination for ' + kind, async () => {
    const registration = { id, eventId };
    const result = await runInNewContext(
      js + "\nresolveDestination('access',notice,{mode:'student'},signal)",
      {
        notice: { kind, eventId, targetReference: 'event-registration:' + id },
        signal: new AbortController().signal,
        isNotificationUuid,
        parseEventNotificationTarget,
        getOwnEventRegistration: async (token: string, target: string) => {
          assert.equal(token, 'access');
          assert.equal(target, id);
          return registration;
        },
      },
    );
    assert.equal(result.kind, 'registration');
    assert.equal(result.registration, registration);
    assert.equal(result.paymentOpen, kind !== 'REGISTRATION_CONFIRMED');
  });
}
