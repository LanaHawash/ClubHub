import {
  createHash,
  randomBytes,
  randomInt,
} from 'node:crypto';

const SHORT_CODE_ALPHABET =
  'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';

const SHORT_CODE_LENGTH = 8;

const QR_TOKEN_BYTES = 32;

export interface EventInvitationCredentials {
  opaqueToken: string;

  tokenDigest: string;

  shortCode: string;
}

export function digestEventInvitationToken(
  token: string,
): string {
  return createHash('sha256')
    .update(token, 'utf8')
    .digest('hex');
}

export function generateEventInvitationToken():
  string {
  return randomBytes(
    QR_TOKEN_BYTES,
  ).toString('base64url');
}

export function generateEventInvitationShortCode():
  string {
  let code = '';

  for (
    let index = 0;
    index < SHORT_CODE_LENGTH;
    index++
  ) {
    const position =
      randomInt(
        SHORT_CODE_ALPHABET.length,
      );

    code +=
      SHORT_CODE_ALPHABET[position];
  }

  return code;
}

export function generateEventInvitationCredentials():
  EventInvitationCredentials {
  const opaqueToken =
    generateEventInvitationToken();

  return {
    opaqueToken,

    tokenDigest:
      digestEventInvitationToken(
        opaqueToken,
      ),

    shortCode:
      generateEventInvitationShortCode(),
  };
}

/**
 * QR payload contains only an opaque credential.
 *
 * It contains no account ID, registration ID,
 * university ID or participant name.
 */
export function buildEventInvitationQrPayload(
  opaqueToken: string,
): string {
  return `clubhub:invitation:v1:${opaqueToken}`;
}