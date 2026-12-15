import {
  BadRequestException,
} from '@nestjs/common';

import {
  digestEventInvitationToken,
} from './event-invitation-credentials';

import {
  eventInvitationShortCodeDigests,
} from './event-invitation-protection';

const QR_PREFIX = 'clubhub:invitation:v1:';

const QR_TOKEN_PATTERN =
  /^[A-Za-z0-9_-]{43}$/;

const SHORT_CODE_PATTERN =
  /^[ABCDEFGHJKLMNPQRSTUVWXYZ23456789]{8}$/;

function invalidCredential(): BadRequestException {
  return new BadRequestException({
    code: 'INVALID_ATTENDANCE_CREDENTIAL',
    message: 'Invalid attendance credential.',
  });
}

export function parseAttendanceQrToken(
  payload: string,
): string {
  if (
    typeof payload !== 'string' ||
    !payload.startsWith(QR_PREFIX)
  ) {
    throw invalidCredential();
  }

  const token = payload.slice(QR_PREFIX.length);

  if (!QR_TOKEN_PATTERN.test(token)) {
    throw invalidCredential();
  }

  const decoded = Buffer.from(
    token,
    'base64url',
  );

  if (
    decoded.length !== 32 ||
    decoded.toString('base64url') !== token
  ) {
    throw invalidCredential();
  }

  return token;
}

export function resolveAttendanceQrDigest(
  payload: string,
): string {
  return digestEventInvitationToken(
    parseAttendanceQrToken(payload),
  );
}

export function normalizeAttendanceShortCode(
  value: string,
): string {
  if (typeof value !== 'string') {
    throw invalidCredential();
  }

  const code = value.trim().toUpperCase();

  if (!SHORT_CODE_PATTERN.test(code)) {
    throw invalidCredential();
  }

  return code;
}

export function resolveAttendanceShortCodeDigests(
  eventId: string,
  value: string,
): string[] {
  return eventInvitationShortCodeDigests(
    eventId,
    normalizeAttendanceShortCode(value),
  );
}