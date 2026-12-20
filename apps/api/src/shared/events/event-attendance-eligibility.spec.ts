import {
  AttendanceMethod,
  EventDeliveryMode,
  EventRegistrationStatus,
  EventStatus,
} from '../../generated/prisma/client';

import {
  isAttendanceEnabled,
  isAttendanceRecordingOpen,
  isAttendanceMethodAllowed,
  isAttendanceParticipantEligible,
  type AttendanceEligibilityEvent,
} from './event-attendance-eligibility';

describe('Event attendance eligibility', () => {
  const start = new Date('2026-12-15T10:00:00Z');

  const event: AttendanceEligibilityEvent = {
    status: EventStatus.PUBLISHED,
    deliveryMode: EventDeliveryMode.IN_PERSON,
    registrationOpen: true,
    legacyHistorical: false,
    issuesCertificate: true,
    cancelledAt: null,
    startsAt: start,
    attendanceFinalizedAt: null,
    certificatesIssuedAt: null,
  };

  it('enables attendance for certificate events', () => {
    expect(isAttendanceEnabled(event)).toBe(true);
  });

  it('rejects events without certificates', () => {
    expect(
      isAttendanceEnabled({
        ...event,
        issuesCertificate: false,
      }),
    ).toBe(false);
  });

  it('rejects legacy historical events', () => {
    expect(
      isAttendanceEnabled({
        ...event,
        legacyHistorical: true,
      }),
    ).toBe(false);
  });

  it('rejects cancelled events', () => {
    expect(
      isAttendanceEnabled({
        ...event,
        cancelledAt: start,
      }),
    ).toBe(false);
  });

  it('rejects unpublished events', () => {
    expect(
      isAttendanceEnabled({
        ...event,
        status: EventStatus.DRAFT,
      }),
    ).toBe(false);
  });

  it('rejects events without registration', () => {
    expect(
      isAttendanceEnabled({
        ...event,
        registrationOpen: false,
      }),
    ).toBe(false);
  });

  it('rejects attendance before the exact start', () => {
    expect(
      isAttendanceRecordingOpen(
        event,
        new Date(start.getTime() - 1),
      ),
    ).toBe(false);
  });

  it('opens attendance at the exact start', () => {
    expect(
      isAttendanceRecordingOpen(event, start),
    ).toBe(true);
  });

  it('allows delayed attendance before finalization', () => {
    expect(
      isAttendanceRecordingOpen(
        event,
        new Date('2026-12-20T10:00:00Z'),
      ),
    ).toBe(true);
  });

  it('rejects events without a reliable starting time', () => {
    expect(
      isAttendanceRecordingOpen(
        { ...event, startsAt: null },
        start,
      ),
    ).toBe(false);
  });

  it('rejects recording after finalization', () => {
    expect(
      isAttendanceRecordingOpen(
        { ...event, attendanceFinalizedAt: start },
        start,
      ),
    ).toBe(false);
  });

  it('rejects recording after certificate issuance', () => {
    expect(
      isAttendanceRecordingOpen(
        { ...event, certificatesIssuedAt: start },
        start,
      ),
    ).toBe(false);
  });

  it('allows QR attendance for in-person events', () => {
    expect(
      isAttendanceMethodAllowed(event, AttendanceMethod.QR),
    ).toBe(true);
  });

  it('allows short codes for in-person events', () => {
    expect(
      isAttendanceMethodAllowed(
        event,
        AttendanceMethod.SHORT_CODE,
      ),
    ).toBe(true);
  });

  it('rejects manual attendance for in-person events', () => {
    expect(
      isAttendanceMethodAllowed(
        event,
        AttendanceMethod.MANUAL,
      ),
    ).toBe(false);
  });

  it('allows manual attendance for online events', () => {
    expect(
      isAttendanceMethodAllowed(
        {
          ...event,
          deliveryMode: EventDeliveryMode.ONLINE,
        },
        AttendanceMethod.MANUAL,
      ),
    ).toBe(true);
  });

  it.each([
    AttendanceMethod.QR,
    AttendanceMethod.SHORT_CODE,
  ])('rejects %s for online events', (method) => {
    expect(
      isAttendanceMethodAllowed(
        {
          ...event,
          deliveryMode: EventDeliveryMode.ONLINE,
        },
        method,
      ),
    ).toBe(false);
  });

  it('accepts confirmed participants', () => {
    expect(
      isAttendanceParticipantEligible(event, {
        status: EventRegistrationStatus.CONFIRMED,
      }),
    ).toBe(true);
  });

  it.each([
    EventRegistrationStatus.CANCELLED,
    EventRegistrationStatus.EXPIRED,
  ])('rejects %s registrations', (status) => {
    expect(
      isAttendanceParticipantEligible(event, { status }),
    ).toBe(false);
  });
});