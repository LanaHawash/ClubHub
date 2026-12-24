import {
  consolidateStudentCvEventAchievements,
} from './student-cv-achievements';

import type {
  StudentCvEventAttendanceSource,
  StudentCvCertificateSource,
} from './student-cv.types';

describe('consolidateStudentCvEventAchievements', () => {
  const attendance: StudentCvEventAttendanceSource = {
    sourceId: 'attendance-1',
    registrationId: 'registration-1',
    kind: 'EVENT_ATTENDANCE',
    eventTitle: 'Python Workshop',
    eventCategory: 'WORKSHOP',
    eventDescription: 'Introduction to Python programming',
    clubName: 'Computer Engineering Club',
    participationType: 'ATTENDEE',
    startDate: '2026-10-10',
    endDate: '2026-10-10',
  };

  const certificate: StudentCvCertificateSource = {
    sourceId: 'certificate-1',
    registrationId: 'registration-1',
    kind: 'CERTIFICATE',
    eventTitle: 'Python Workshop',
    eventCategory: 'WORKSHOP',
    clubName: 'Computer Engineering Club',
    participationType: 'ATTENDEE',
    issuedAt: '2026-10-11T10:00:00.000Z',
  };

  it('returns no achievements without evidence', () => {
    expect(
      consolidateStudentCvEventAchievements([], []),
    ).toEqual([]);
  });

  it('retains verified attendance without a certificate', () => {
    const result = consolidateStudentCvEventAchievements(
      [attendance],
      [],
    );

    expect(result).toEqual([
      {
        registrationId: attendance.registrationId,
        eventTitle: attendance.eventTitle,
        eventCategory: attendance.eventCategory,
        eventDescription: attendance.eventDescription,
        clubName: attendance.clubName,
        participationType: attendance.participationType,
        startDate: attendance.startDate,
        endDate: attendance.endDate,
        attendanceSourceId: attendance.sourceId,
        certificate: null,
      },
    ]);
  });

  it('combines matching attendance and certificate into one achievement', () => {
    const result = consolidateStudentCvEventAchievements(
      [attendance],
      [certificate],
    );

    expect(result).toHaveLength(1);

    expect(result[0]).toMatchObject({
      registrationId: attendance.registrationId,
      attendanceSourceId: attendance.sourceId,
      certificate: {
        sourceId: certificate.sourceId,
        issuedAt: certificate.issuedAt,
      },
    });
  });

  it('does not generate achievements from certificates alone', () => {
    expect(
      consolidateStudentCvEventAchievements(
        [],
        [certificate],
      ),
    ).toEqual([]);
  });

  it('does not attach a certificate from another registration', () => {
    const result = consolidateStudentCvEventAchievements(
      [attendance],
      [
        {
          ...certificate,
          registrationId: 'another-registration',
        },
      ],
    );

    expect(result).toHaveLength(1);
    expect(result[0].certificate).toBeNull();
  });

  it('keeps distinct registrations with identical event titles separate', () => {
    const secondAttendance = {
      ...attendance,
      sourceId: 'attendance-2',
      registrationId: 'registration-2',
    };

    const secondCertificate = {
      ...certificate,
      sourceId: 'certificate-2',
      registrationId: 'registration-2',
    };

    const result = consolidateStudentCvEventAchievements(
      [attendance, secondAttendance],
      [secondCertificate, certificate],
    );

    expect(result).toHaveLength(2);

    expect(result[0].registrationId).toBe(
      attendance.registrationId,
    );

    expect(result[0].certificate?.sourceId).toBe(
      certificate.sourceId,
    );

    expect(result[1].registrationId).toBe(
      secondAttendance.registrationId,
    );

    expect(result[1].certificate?.sourceId).toBe(
      secondCertificate.sourceId,
    );
  });

  it('preserves verified organizer participation', () => {
    const result = consolidateStudentCvEventAchievements(
      [
        {
          ...attendance,
          participationType: 'ORGANIZER',
        },
      ],
      [
        {
          ...certificate,
          participationType: 'ORGANIZER',
        },
      ],
    );

    expect(result).toHaveLength(1);

    expect(result[0].participationType).toBe(
      'ORGANIZER',
    );

    expect(result[0].certificate).not.toBeNull();
  });

  it('preserves unavailable descriptions and end dates', () => {
    const result = consolidateStudentCvEventAchievements(
      [
        {
          ...attendance,
          eventDescription: null,
          endDate: null,
        },
      ],
      [certificate],
    );

    expect(result[0].eventDescription).toBeNull();
    expect(result[0].endDate).toBeNull();
    expect(result[0].certificate).not.toBeNull();
  });

  it('does not mutate the original evidence', () => {
    const frozenAttendance = Object.freeze({
      ...attendance,
    });

    const frozenCertificate = Object.freeze({
      ...certificate,
    });

    const result = consolidateStudentCvEventAchievements(
      Object.freeze([frozenAttendance]),
      Object.freeze([frozenCertificate]),
    );

    expect(result).toHaveLength(1);
    expect(frozenAttendance).toEqual(attendance);
    expect(frozenCertificate).toEqual(certificate);
  });
});