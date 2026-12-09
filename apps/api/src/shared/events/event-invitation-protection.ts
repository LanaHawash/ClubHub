import {
  createCipheriv,
  createDecipheriv,
  createHmac,
  hkdfSync,
  randomBytes,
} from 'node:crypto';

import type {
  EventInvitationCredentials,
} from './event-invitation-credentials';

export interface EventInvitationIdentity {
  eventId: string;

  registrationId: string;

  generation: number;
}

interface ProtectedInvitationPayload {
  opaqueToken: string;

  shortCode: string;
}

function getInvitationMasterSecret():
  string {
  const secret =
    process.env.EVENT_INVITATION_SECRET ??
    process.env.JWT_ACCESS_SECRET;

  if (!secret || secret.length < 32) {
    throw new Error(
      'Secure event invitation protection is not configured.',
    );
  }

  return secret;
}

/**
 * Separate invitation encryption and lookup keys
 * using explicit cryptographic domain separation.
 */
function deriveInvitationKey(
  purpose: string,
): Buffer {
  return Buffer.from(
    hkdfSync(
      'sha256',

      Buffer.from(
        getInvitationMasterSecret(),
        'utf8',
      ),

      Buffer.from(
        'clubhub-event-invitations-v1',
        'utf8',
      ),

      Buffer.from(
        purpose,
        'utf8',
      ),

      32,
    ),
  );
}

function buildAssociatedData(
  identity: EventInvitationIdentity,
): Buffer {
  return Buffer.from(
    JSON.stringify([
      'clubhub-event-invitation-v1',

      identity.eventId,

      identity.registrationId,

      identity.generation,
    ]),

    'utf8',
  );
}

/**
 * Protect the short code while preserving
 * event-scoped uniqueness and future lookup.
 */
export function digestEventInvitationShortCode(
  eventId: string,

  shortCode: string,
): string {
  return createHmac(
    'sha256',

    deriveInvitationKey(
      'short-code-lookup',
    ),
  )
    .update(
      JSON.stringify([
        eventId,

        shortCode.trim().toUpperCase(),
      ]),
    )
    .digest('hex');
}

/**
 * Encrypt retrievable invitation credentials.
 *
 * Associated data prevents copying credentials
 * between registrations or generations.
 */
export function protectEventInvitationCredentials(
  credentials: EventInvitationCredentials,

  identity: EventInvitationIdentity,
): string {
  const key =
    deriveInvitationKey(
      'credential-encryption',
    );

  const iv =
    randomBytes(12);

  const cipher =
    createCipheriv(
      'aes-256-gcm',

      key,

      iv,
    );

  cipher.setAAD(
    buildAssociatedData(
      identity,
    ),
  );

  const payload =
    JSON.stringify({
      opaqueToken:
        credentials.opaqueToken,

      shortCode:
        credentials.shortCode,
    });

  const encrypted =
    Buffer.concat([
      cipher.update(
        payload,
        'utf8',
      ),

      cipher.final(),
    ]);

  const tag =
    cipher.getAuthTag();

  return [
    'v1',

    iv.toString('base64url'),

    tag.toString('base64url'),

    encrypted.toString('base64url'),
  ].join('.');
}

export function revealEventInvitationCredentials(
  protectedValue: string,

  identity: EventInvitationIdentity,
): ProtectedInvitationPayload {
  const parts =
    protectedValue.split('.');

  if (
    parts.length !== 4 ||

    parts[0] !== 'v1'
  ) {
    throw new Error(
      'Invalid protected invitation credentials.',
    );
  }

  const key =
    deriveInvitationKey(
      'credential-encryption',
    );

  const iv =
    Buffer.from(
      parts[1],
      'base64url',
    );

  const tag =
    Buffer.from(
      parts[2],
      'base64url',
    );

  const encrypted =
    Buffer.from(
      parts[3],
      'base64url',
    );

  const decipher =
    createDecipheriv(
      'aes-256-gcm',

      key,

      iv,
    );

  decipher.setAAD(
    buildAssociatedData(
      identity,
    ),
  );

  decipher.setAuthTag(
    tag,
  );

  const decrypted =
    Buffer.concat([
      decipher.update(
        encrypted,
      ),

      decipher.final(),
    ]).toString('utf8');

  const payload: unknown =
    JSON.parse(
      decrypted,
    );

  if (
    !payload ||

    typeof payload !== 'object' ||

    !('opaqueToken' in payload) ||

    !('shortCode' in payload) ||

    typeof payload.opaqueToken !== 'string' ||

    typeof payload.shortCode !== 'string' ||

    !/^[A-Za-z0-9_-]{43}$/.test(
      payload.opaqueToken,
    ) ||

    !/^[ABCDEFGHJKLMNPQRSTUVWXYZ23456789]{8}$/.test(
      payload.shortCode,
    )
  ) {
    throw new Error(
      'Invalid invitation credential payload.',
    );
  }

  return {
    opaqueToken:
      payload.opaqueToken,

    shortCode:
      payload.shortCode,
  };
}