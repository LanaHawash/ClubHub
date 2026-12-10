import {
  createCipheriv,
  createDecipheriv,
  createHmac,
  hkdfSync,
  randomBytes,
} from 'node:crypto';
import type { EventInvitationCredentials } from './event-invitation-credentials';

export interface EventInvitationIdentity {
  eventId: string;
  registrationId: string;
  generation: number;
}

interface InvitationKey {
  id: string;
  secret: string;
}

interface ProtectedInvitationPayload {
  opaqueToken: string;
  shortCode: string;
}

const keyIdPattern = /^[A-Za-z0-9_-]{1,32}$/;
const configurationError = () =>
  new Error('Secure event invitation protection is not configured.');
const credentialError = () =>
  new Error('Invalid protected invitation credentials.');

function isObject(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function readKeyring(): { active: InvitationKey; keys: InvitationKey[] } {
  const configured = process.env.EVENT_INVITATION_KEYRING;
  if (configured === undefined) {
    const secret =
      process.env.EVENT_INVITATION_SECRET ?? process.env.JWT_ACCESS_SECRET;
    if (!secret || secret.length < 32) throw configurationError();
    const active = { id: 'default', secret };
    return { active, keys: [active] };
  }

  let value: unknown;
  try {
    value = JSON.parse(configured);
  } catch {
    throw configurationError();
  }
  if (
    !isObject(value) ||
    Object.keys(value).length !== 2 ||
    typeof value.activeKeyId !== 'string' ||
    !Array.isArray(value.keys) ||
    value.keys.length === 0 ||
    value.keys.length > 16
  )
    throw configurationError();

  const keys: InvitationKey[] = [];
  const ids = new Set<string>();
  for (const entry of value.keys as unknown[]) {
    if (
      !isObject(entry) ||
      Object.keys(entry).length !== 2 ||
      typeof entry.id !== 'string' ||
      !keyIdPattern.test(entry.id) ||
      ids.has(entry.id) ||
      typeof entry.secret !== 'string' ||
      entry.secret.length < 32 ||
      !entry.secret.trim()
    )
      throw configurationError();
    keys.push({ id: entry.id, secret: entry.secret });
    ids.add(entry.id);
  }
  const active = keys.find((key) => key.id === value.activeKeyId);
  if (!active) throw configurationError();
  return { active, keys };
}

function deriveInvitationKey(secret: string, purpose: string): Buffer {
  return Buffer.from(
    hkdfSync('sha256', secret, 'clubhub-event-invitations-v1', purpose, 32),
  );
}

function associatedData(
  identity: EventInvitationIdentity,
  keyId?: string,
): Buffer {
  const scope = [
    identity.eventId,
    identity.registrationId,
    identity.generation,
  ];
  return Buffer.from(
    JSON.stringify(
      keyId === undefined
        ? ['clubhub-event-invitation-v1', ...scope]
        : ['clubhub-event-invitation-v2', keyId, ...scope],
    ),
  );
}

function digestShortCode(
  key: InvitationKey,
  eventId: string,
  shortCode: string,
): string {
  return createHmac(
    'sha256',
    deriveInvitationKey(key.secret, 'short-code-lookup'),
  )
    .update(JSON.stringify([eventId, shortCode.trim().toUpperCase()]))
    .digest('hex');
}

export function digestEventInvitationShortCode(
  eventId: string,
  shortCode: string,
): string {
  return digestShortCode(readKeyring().active, eventId, shortCode);
}

// The first digest is used for storage. The remaining digests cover earlier keys
// for lookup and preserve event-scoped short-code uniqueness during rotation.
export function eventInvitationShortCodeDigests(
  eventId: string,
  shortCode: string,
): string[] {
  const { active, keys } = readKeyring();
  return [
    ...new Set(
      [active, ...keys.filter((key) => key !== active)].map((key) =>
        digestShortCode(key, eventId, shortCode),
      ),
    ),
  ];
}

export function protectEventInvitationCredentials(
  credentials: EventInvitationCredentials,
  identity: EventInvitationIdentity,
): string {
  const { active } = readKeyring();
  const iv = randomBytes(12);
  const cipher = createCipheriv(
    'aes-256-gcm',
    deriveInvitationKey(active.secret, 'credential-encryption'),
    iv,
  );
  cipher.setAAD(associatedData(identity, active.id));
  const payload = JSON.stringify({
    opaqueToken: credentials.opaqueToken,
    shortCode: credentials.shortCode,
  });
  const encrypted = Buffer.concat([
    cipher.update(payload, 'utf8'),
    cipher.final(),
  ]);
  return [
    'v2',
    active.id,
    iv.toString('base64url'),
    cipher.getAuthTag().toString('base64url'),
    encrypted.toString('base64url'),
  ].join('.');
}

export function revealEventInvitationCredentials(
  protectedValue: string,
  identity: EventInvitationIdentity,
): ProtectedInvitationPayload & { shortCodeDigest: string } {
  const parts = protectedValue.split('.');
  const legacy = parts[0] === 'v1' && parts.length === 4;
  const versioned =
    parts[0] === 'v2' && parts.length === 5 && keyIdPattern.test(parts[1]);
  if (!legacy && !versioned) throw credentialError();

  const keyId = versioned ? parts[1] : undefined;
  const fields = parts.slice(versioned ? 2 : 1);
  if (fields.some((field) => !/^[A-Za-z0-9_-]+$/.test(field)))
    throw credentialError();
  const [iv, tag, encrypted] = fields.map((field) =>
    Buffer.from(field, 'base64url'),
  );
  if (
    iv.length !== 12 ||
    tag.length !== 16 ||
    fields.some(
      (field, index) =>
        field !== [iv, tag, encrypted][index].toString('base64url'),
    )
  ) {
    throw credentialError();
  }

  const { keys, active } = readKeyring();
  const candidates = legacy
    ? [active, ...keys.filter((key) => key !== active)]
    : keys.filter((key) => key.id === keyId);
  const aad = associatedData(identity, keyId);
  for (const key of candidates) {
    let decrypted: Buffer;
    try {
      const decipher = createDecipheriv(
        'aes-256-gcm',
        deriveInvitationKey(key.secret, 'credential-encryption'),
        iv,
      );
      decipher.setAAD(aad);
      decipher.setAuthTag(tag);
      decrypted = Buffer.concat([decipher.update(encrypted), decipher.final()]);
    } catch {
      continue;
    }

    let payload: unknown;
    try {
      payload = JSON.parse(decrypted.toString('utf8'));
    } catch {
      throw credentialError();
    }
    if (
      !isObject(payload) ||
      typeof payload.opaqueToken !== 'string' ||
      !/^[A-Za-z0-9_-]{43}$/.test(payload.opaqueToken) ||
      typeof payload.shortCode !== 'string' ||
      !/^[ABCDEFGHJKLMNPQRSTUVWXYZ23456789]{8}$/.test(payload.shortCode)
    ) {
      throw credentialError();
    }
    return {
      opaqueToken: payload.opaqueToken,
      shortCode: payload.shortCode,
      shortCodeDigest: digestShortCode(
        key,
        identity.eventId,
        payload.shortCode,
      ),
    };
  }
  throw credentialError();
}
