import {
  BadRequestException,
} from '@nestjs/common';

import {
  generateEventInvitationToken,
  buildEventInvitationQrPayload,
  digestEventInvitationToken,
} from './event-invitation-credentials';

import {
  parseAttendanceQrToken,
  resolveAttendanceQrDigest,
  normalizeAttendanceShortCode,
} from './event-attendance-credentials';

describe('Attendance credentials', () => {
  it('accepts a valid Sprint 9 invitation QR', () => {
    const token = generateEventInvitationToken();

    const payload =
      buildEventInvitationQrPayload(token);

    expect(
      parseAttendanceQrToken(payload),
    ).toBe(token);
  });

  it('uses the existing SHA256 digest format', () => {
    const token = generateEventInvitationToken();

    expect(
      resolveAttendanceQrDigest(
        buildEventInvitationQrPayload(token),
      ),
    ).toBe(
      digestEventInvitationToken(token),
    );
  });

  it.each([
    '',
    'invalid',
    'https://example.com',
    'clubhub:invitation:v2:invalid',
    'clubhub:invitation:v1:',
    'clubhub:invitation:v1:abc',
    'clubhub:invitation:v1:' + 'A'.repeat(44),
    'clubhub:invitation:v1:' + '!'.repeat(43),
  ])('rejects malformed QR payload: %s', payload => {
    expect(() =>
      parseAttendanceQrToken(payload),
    ).toThrow(BadRequestException);
  });

  it('normalizes lowercase short codes', () => {
    expect(
      normalizeAttendanceShortCode('abcd2345'),
    ).toBe('ABCD2345');
  });

  it('removes surrounding whitespace', () => {
    expect(
      normalizeAttendanceShortCode(' ABCD2345 '),
    ).toBe('ABCD2345');
  });

  it.each([
    '',
    'ABC',
    'ABCD23456',
    'ABCD 2345',
    'ABCD1234',
    'ABCD0234',
    'ABCDI234',
    'ABCDO234',
    'ABCD-234',
  ])('rejects invalid short code: %s', code => {
    expect(() =>
      normalizeAttendanceShortCode(code),
    ).toThrow(BadRequestException);
  });
});