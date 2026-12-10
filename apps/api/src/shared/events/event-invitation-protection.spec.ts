import { createCipheriv, hkdfSync } from 'node:crypto';
import {
  digestEventInvitationShortCode,
  eventInvitationShortCodeDigests,
  protectEventInvitationCredentials,
  revealEventInvitationCredentials,
} from './event-invitation-protection';
import { generateEventInvitationCredentials } from './event-invitation-credentials';

const identity = {
  eventId: 'event',
  registrationId: 'registration',
  generation: 1,
};
const old = { id: 'old', secret: 'a'.repeat(32) };
const next = { id: 'next', secret: 'b'.repeat(32) };
const credentials = generateEventInvitationCredentials();

function configure(activeKeyId: string, keys: (typeof old)[]) {
  process.env.EVENT_INVITATION_KEYRING = JSON.stringify({ activeKeyId, keys });
}

function legacyCredential() {
  const key = Buffer.from(
    hkdfSync(
      'sha256',
      old.secret,
      'clubhub-event-invitations-v1',
      'credential-encryption',
      32,
    ),
  );
  const iv = Buffer.alloc(12, 1);
  const cipher = createCipheriv('aes-256-gcm', key, iv);
  cipher.setAAD(
    Buffer.from(
      JSON.stringify([
        'clubhub-event-invitation-v1',
        identity.eventId,
        identity.registrationId,
        identity.generation,
      ]),
    ),
  );
  const ciphertext = Buffer.concat([
    cipher.update(
      JSON.stringify({
        opaqueToken: credentials.opaqueToken,
        shortCode: credentials.shortCode,
      }),
    ),
    cipher.final(),
  ]);
  return ['v1', iv, cipher.getAuthTag(), ciphertext]
    .map((part) =>
      typeof part === 'string' ? part : part.toString('base64url'),
    )
    .join('.');
}

const originalEnv = process.env;
beforeEach(() => {
  process.env = { ...originalEnv };
  delete process.env.EVENT_INVITATION_KEYRING;
  delete process.env.EVENT_INVITATION_SECRET;
  process.env.JWT_ACCESS_SECRET = old.secret;
});
afterEach(() => {
  process.env = originalEnv;
});

it('reads legacy v1 with the existing fallback and with a retained key after rotation', () => {
  const value = legacyCredential();
  const digest = digestEventInvitationShortCode(
    identity.eventId,
    credentials.shortCode,
  );
  const expected = {
    opaqueToken: credentials.opaqueToken,
    shortCode: credentials.shortCode,
    shortCodeDigest: digest,
  };
  expect(revealEventInvitationCredentials(value, identity)).toEqual(expected);
  configure(next.id, [next, old]);
  expect(revealEventInvitationCredentials(value, identity)).toEqual(expected);
  expect(
    eventInvitationShortCodeDigests(
      identity.eventId,
      credentials.shortCode.toLowerCase(),
    ),
  ).toContain(digest);
});

it('keeps earlier v2 generations and supports JWT rotation with a dedicated keyring', () => {
  const first = protectEventInvitationCredentials(credentials, identity);
  expect(first.startsWith('v2.default.')).toBe(true);
  configure(next.id, [{ ...old, id: 'default' }, next]);
  process.env.JWT_ACCESS_SECRET = 'c'.repeat(32);
  const nextIdentity = { ...identity, generation: 2 };
  const second = protectEventInvitationCredentials(credentials, nextIdentity);
  expect(second.startsWith('v2.next.')).toBe(true);
  expect(revealEventInvitationCredentials(first, identity)).toMatchObject({
    opaqueToken: credentials.opaqueToken,
  });
  expect(revealEventInvitationCredentials(second, nextIdentity)).toMatchObject({
    shortCode: credentials.shortCode,
  });
  expect(() => revealEventInvitationCredentials(second, identity)).toThrow(
    'Invalid protected invitation credentials',
  );
  expect(() =>
    revealEventInvitationCredentials(second, {
      ...nextIdentity,
      registrationId: 'other',
    }),
  ).toThrow();
});

it('rejects unknown, retired, wrong and tampered protection evidence', () => {
  configure(old.id, [old]);
  const value = protectEventInvitationCredentials(credentials, identity);
  const expected = 'Invalid protected invitation credentials';
  expect(() =>
    revealEventInvitationCredentials(
      value.replace('.old.', '.unknown.'),
      identity,
    ),
  ).toThrow(expected);
  const parts = value.split('.');
  parts[4] = (parts[4][0] === 'A' ? 'B' : 'A') + parts[4].slice(1);
  expect(() =>
    revealEventInvitationCredentials(parts.join('.'), identity),
  ).toThrow(expected);
  configure(old.id, [{ ...old, secret: next.secret }]);
  expect(() => revealEventInvitationCredentials(value, identity)).toThrow(
    expected,
  );
  configure(next.id, [next]);
  expect(() => revealEventInvitationCredentials(value, identity)).toThrow(
    expected,
  );
  expect(() =>
    revealEventInvitationCredentials(legacyCredential(), identity),
  ).toThrow(expected);
});

it.each([
  '',
  'invalid JSON',
  'null',
  JSON.stringify({ activeKeyId: 'unknown', keys: [old] }),
  JSON.stringify({ activeKeyId: old.id, keys: [old, old] }),
  JSON.stringify({ activeKeyId: 'bad.id', keys: [{ ...old, id: 'bad.id' }] }),
  JSON.stringify({ activeKeyId: old.id, keys: [{ ...old, secret: 'short' }] }),
])('rejects malformed keyring configuration (case %#)', (configured) => {
  process.env.EVENT_INVITATION_KEYRING = configured;
  expect(() =>
    protectEventInvitationCredentials(credentials, identity),
  ).toThrow('Secure event invitation protection is not configured');
});
