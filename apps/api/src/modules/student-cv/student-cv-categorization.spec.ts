import type {
  EventCategory,
} from '../../generated/prisma/client';

import type {
  StudentCvProfessionalCategory,
  StudentCvEventAchievement,
  StudentCvSources,
} from './student-cv.types';

import {
  categorizeStudentCvEventAchievement,
  categorizeStudentCvAchievements,
} from './student-cv-categorization';

describe('Student CV professional categorization', () => {
  const achievement: StudentCvEventAchievement = {
    registrationId: 'registration-1',
    eventTitle: 'Python Workshop',
    eventCategory: 'WORKSHOP',
    eventDescription: 'Introduction to Python',
    clubName: 'Engineering Club',
    participationType: 'ATTENDEE',
    startDate: '2026-10-10',
    endDate: '2026-10-10',
    attendanceSourceId: 'attendance-1',
    certificate: {
      sourceId: 'certificate-1',
      issuedAt: '2026-10-11T10:00:00.000Z',
    },
  };

  const categories: [
    EventCategory,
    StudentCvProfessionalCategory,
  ][] = [
    ['WORKSHOP', 'PROFESSIONAL_DEVELOPMENT'],
    ['SEMINAR', 'PROFESSIONAL_DEVELOPMENT'],
    ['CONFERENCE', 'PROFESSIONAL_DEVELOPMENT'],
    ['TALK', 'PROFESSIONAL_DEVELOPMENT'],
    ['COMPETITION', 'COMPETITIONS'],
    ['VOLUNTEERING', 'VOLUNTEER_EXPERIENCE'],
    ['CAMPAIGN', 'COMMUNITY_ENGAGEMENT'],
    ['SOCIAL', 'EXTRACURRICULAR_ACTIVITIES'],
    ['PERFORMANCE', 'EXTRACURRICULAR_ACTIVITIES'],
    ['OTHER', 'EXTRACURRICULAR_ACTIVITIES'],
  ];

  describe('event category mapping', () => {
    it.each(categories)(
      'categorizes %s as %s',
      (eventCategory, expected) => {
        expect(
          categorizeStudentCvEventAchievement({
            ...achievement,
            eventCategory,
          }),
        ).toBe(expected);
      },
    );
  });

  describe('organizer role priority', () => {
    it.each(categories)(
      'prioritizes organizer participation for %s',
      (eventCategory) => {
        expect(
          categorizeStudentCvEventAchievement({
            ...achievement,
            eventCategory,
            participationType: 'ORGANIZER',
          }),
        ).toBe('ORGANIZATIONAL_EXPERIENCE');
      },
    );
  });

  const createSources = (): StudentCvSources => ({
    identity: {
      fullName: 'Test Student',
      universityEmail: 'student@example.com',
      majorName: 'Computer Engineering',
      facultyName: 'Engineering',
    },

    memberships: [
      {
        sourceId: 'membership-1',
        kind: 'MEMBERSHIP',
        clubName: 'Engineering Club',
        activatedAt: '2026-01-01T00:00:00.000Z',
        expiresAt: '2027-01-01T00:00:00.000Z',
        status: 'ACTIVE',
      },
    ],

    boardAppointments: [
      {
        sourceId: 'appointment-1',
        kind: 'BOARD_APPOINTMENT',
        clubName: 'Engineering Club',
        position: 'President',
        startDate: '2026-01-01',
        endDate: null,
        ongoing: true,
      },
    ],

    eventAttendances: [
      {
        sourceId: 'attendance-1',
        registrationId: 'registration-1',
        kind: 'EVENT_ATTENDANCE',
        eventTitle: 'Python Workshop',
        eventCategory: 'WORKSHOP',
        eventDescription: 'Introduction to Python',
        clubName: 'Engineering Club',
        participationType: 'ATTENDEE',
        startDate: '2026-10-10',
        endDate: '2026-10-10',
      },
    ],

    certificates: [
      {
        sourceId: 'certificate-1',
        registrationId: 'registration-1',
        kind: 'CERTIFICATE',
        eventTitle: 'Python Workshop',
        eventCategory: 'WORKSHOP',
        clubName: 'Engineering Club',
        participationType: 'ATTENDEE',
        issuedAt: '2026-10-11T10:00:00.000Z',
      },
    ],

    warnings: [],
  });

  describe('complete achievement categorization', () => {
    it('returns no achievements for empty sources', () => {
      const sources = createSources();

      sources.memberships = [];
      sources.boardAppointments = [];
      sources.eventAttendances = [];
      sources.certificates = [];

      expect(
        categorizeStudentCvAchievements(sources),
      ).toEqual([]);
    });

    it('categorizes board appointments as leadership', () => {
      const sources = createSources();

      expect(
        categorizeStudentCvAchievements(sources),
      ).toContainEqual({
        kind: 'BOARD_APPOINTMENT',
        category: 'LEADERSHIP',
        evidence: sources.boardAppointments[0],
      });
    });

    it('categorizes memberships as extracurricular activities', () => {
      const sources = createSources();

      expect(
        categorizeStudentCvAchievements(sources),
      ).toContainEqual({
        kind: 'MEMBERSHIP',
        category: 'EXTRACURRICULAR_ACTIVITIES',
        evidence: sources.memberships[0],
      });
    });

    it('preserves certificate information without duplicate achievements', () => {
      const sources = createSources();

      const result =
        categorizeStudentCvAchievements(sources);

      expect(result).toHaveLength(3);

      const events = result.filter(
        item => item.kind === 'EVENT_ACHIEVEMENT',
      );

      expect(events).toHaveLength(1);

      expect(events[0]).toEqual({
        kind: 'EVENT_ACHIEVEMENT',
        category: 'PROFESSIONAL_DEVELOPMENT',
        evidence: achievement,
      });
    });

    it('does not generate certificate-only achievements', () => {
      const sources = createSources();

      sources.eventAttendances = [];

      const result =
        categorizeStudentCvAchievements(sources);

      expect(result).toHaveLength(2);

      expect(
        result.some(
          item => item.kind === 'EVENT_ACHIEVEMENT',
        ),
      ).toBe(false);
    });

    it('retains attendance without certification', () => {
      const sources = createSources();

      sources.certificates = [];

      expect(
        categorizeStudentCvAchievements(sources),
      ).toContainEqual({
        kind: 'EVENT_ACHIEVEMENT',
        category: 'PROFESSIONAL_DEVELOPMENT',
        evidence: {
          ...achievement,
          certificate: null,
        },
      });
    });

    it('retains activities with context-dependent professional relevance', () => {
      const sources = createSources();

      sources.eventAttendances = [
        ...sources.eventAttendances,
        {
          ...sources.eventAttendances[0],
          sourceId: 'attendance-2',
          registrationId: 'registration-2',
          eventTitle: 'University Social Event',
          eventCategory: 'SOCIAL',
        },
        {
          ...sources.eventAttendances[0],
          sourceId: 'attendance-3',
          registrationId: 'registration-3',
          eventTitle: 'University Performance',
          eventCategory: 'PERFORMANCE',
        },
      ];

      const result =
        categorizeStudentCvAchievements(sources);

      expect(result).toHaveLength(5);

      expect(result).toContainEqual(
        expect.objectContaining({
          kind: 'EVENT_ACHIEVEMENT',
          category: 'EXTRACURRICULAR_ACTIVITIES',
          evidence: expect.objectContaining({
            registrationId: 'registration-2',
          }),
        }),
      );

      expect(result).toContainEqual(
        expect.objectContaining({
          kind: 'EVENT_ACHIEVEMENT',
          category: 'EXTRACURRICULAR_ACTIVITIES',
          evidence: expect.objectContaining({
            registrationId: 'registration-3',
          }),
        }),
      );
    });

    it('does not modify the original verified sources', () => {
      const sources = createSources();

      const original = JSON.parse(
        JSON.stringify(sources),
      );

      categorizeStudentCvAchievements(sources);

      expect(sources).toEqual(original);
    });
  });
});