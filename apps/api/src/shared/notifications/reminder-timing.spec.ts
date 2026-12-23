import {
  REMINDER_HOUR_MS,
  REMINDER_DAY_MS,
  getReminderScheduledTime,
  isUpcomingReminderDue,
  isEffectiveReminderDue,
  buildReminderOccurrenceId,
} from './reminder-timing';

describe('Reminder timing', () => {
  const activationWatermark = new Date(
    '2026-12-01T00:00:00.000Z',
  );

  const deadline = new Date(
    '2026-12-30T10:00:00.000Z',
  );

  describe('getReminderScheduledTime', () => {
    it('calculates the 24-hour reminder', () => {
      expect(
        getReminderScheduledTime(
          deadline,
          REMINDER_DAY_MS,
        ).toISOString(),
      ).toBe('2026-12-29T10:00:00.000Z');
    });

    it('calculates the seven-day reminder', () => {
      expect(
        getReminderScheduledTime(
          deadline,
          7 * REMINDER_DAY_MS,
        ).toISOString(),
      ).toBe('2026-12-23T10:00:00.000Z');
    });

    it('supports a zero lead time', () => {
      expect(
        getReminderScheduledTime(deadline, 0),
      ).toEqual(deadline);
    });

    it.each([
      -1,
      0.5,
      NaN,
      Infinity,
    ])('rejects invalid lead time %s', leadTime => {
      expect(() =>
        getReminderScheduledTime(
          deadline,
          leadTime,
        ),
      ).toThrow('Invalid reminder lead time.');
    });

    it('rejects an invalid deadline', () => {
      expect(() =>
        getReminderScheduledTime(
          new Date('invalid'),
          REMINDER_DAY_MS,
        ),
      ).toThrow('Invalid reminder date: deadline');
    });
  });

  describe('isUpcomingReminderDue', () => {
    const base = {
      activationWatermark,
      deadline,
      leadTimeMs: REMINDER_DAY_MS,
    };

    it.each([
      ['2026-12-29T09:59:59.999Z', false],
      ['2026-12-29T10:00:00.000Z', true],
      ['2026-12-29T11:00:00.000Z', true],
      ['2026-12-30T09:59:59.999Z', true],
      ['2026-12-30T10:00:00.000Z', false],
      ['2026-12-30T10:00:00.001Z', false],
    ])(
      'returns the correct eligibility at %s',
      (now, expected) => {
        expect(
          isUpcomingReminderDue({
            ...base,
            now: new Date(now),
          }),
        ).toBe(expected);
      },
    );

    it('suppresses occurrences before activation', () => {
      expect(
        isUpcomingReminderDue({
          ...base,
          activationWatermark: new Date(
            '2026-12-29T10:00:00.001Z',
          ),
          now: new Date(
            '2026-12-29T11:00:00.000Z',
          ),
        }),
      ).toBe(false);
    });

    it('allows an occurrence exactly at activation', () => {
      const scheduledFor =
        getReminderScheduledTime(
          deadline,
          REMINDER_DAY_MS,
        );

      expect(
        isUpcomingReminderDue({
          ...base,
          activationWatermark: scheduledFor,
          now: scheduledFor,
        }),
      ).toBe(true);
    });

    it('recalculates eligibility after a deadline change', () => {
      expect(
        isUpcomingReminderDue({
          ...base,
          deadline: new Date(
            '2027-01-02T10:00:00.000Z',
          ),
          now: new Date(
            '2026-12-29T11:00:00.000Z',
          ),
        }),
      ).toBe(false);
    });

    it('supports a seven-day reminder', () => {
      expect(
        isUpcomingReminderDue({
          ...base,
          leadTimeMs: 7 * REMINDER_DAY_MS,
          now: new Date(
            '2026-12-23T10:00:00.000Z',
          ),
        }),
      ).toBe(true);
    });
  });

  describe('isEffectiveReminderDue', () => {
    it.each([
      ['2026-12-30T09:59:59.999Z', false],
      ['2026-12-30T10:00:00.000Z', true],
      ['2026-12-30T10:00:00.001Z', true],
    ])(
      'returns the correct eligibility at %s',
      (now, expected) => {
        expect(
          isEffectiveReminderDue({
            activationWatermark,
            effectiveAt: deadline,
            now: new Date(now),
          }),
        ).toBe(expected);
      },
    );

    it('suppresses historical effective occurrences', () => {
      expect(
        isEffectiveReminderDue({
          activationWatermark,
          effectiveAt: new Date(
            '2026-11-30T23:59:59.999Z',
          ),
          now: deadline,
        }),
      ).toBe(false);
    });

    it('allows an effective occurrence at activation', () => {
      expect(
        isEffectiveReminderDue({
          activationWatermark,
          effectiveAt: activationWatermark,
          now: activationWatermark,
        }),
      ).toBe(true);
    });
  });

  describe('buildReminderOccurrenceId', () => {
    const occurrence = {
      sourceType: 'MEMBERSHIP',
      sourceId: 'membership-1',
      milestone: 'EXPIRY_24H',
      scheduledFor: new Date(
        '2026-12-29T10:00:00.000Z',
      ),
    };

    it('generates a stable occurrence identity', () => {
      expect(
        buildReminderOccurrenceId(occurrence),
      ).toBe(
        buildReminderOccurrenceId({
          ...occurrence,
          scheduledFor: new Date(
            occurrence.scheduledFor.getTime(),
          ),
        }),
      );
    });

    it('distinguishes different source types', () => {
      expect(
        buildReminderOccurrenceId(occurrence),
      ).not.toBe(
        buildReminderOccurrenceId({
          ...occurrence,
          sourceType: 'EVENT',
        }),
      );
    });

    it('distinguishes different source records', () => {
      expect(
        buildReminderOccurrenceId(occurrence),
      ).not.toBe(
        buildReminderOccurrenceId({
          ...occurrence,
          sourceId: 'membership-2',
        }),
      );
    });

    it('distinguishes different reminder milestones', () => {
      expect(
        buildReminderOccurrenceId(occurrence),
      ).not.toBe(
        buildReminderOccurrenceId({
          ...occurrence,
          milestone: 'EXPIRY_7D',
        }),
      );
    });

    it('distinguishes changed scheduled times', () => {
      expect(
        buildReminderOccurrenceId(occurrence),
      ).not.toBe(
        buildReminderOccurrenceId({
          ...occurrence,
          scheduledFor: new Date(
            occurrence.scheduledFor.getTime() +
              REMINDER_HOUR_MS,
          ),
        }),
      );
    });

    it.each([
      'sourceType',
      'sourceId',
      'milestone',
    ] as const)(
      'rejects an empty %s',
      field => {
        expect(() =>
          buildReminderOccurrenceId({
            ...occurrence,
            [field]: ' ',
          }),
        ).toThrow(
          'Reminder occurrence identity is incomplete.',
        );
      },
    );

    it('rejects an invalid scheduled time', () => {
      expect(() =>
        buildReminderOccurrenceId({
          ...occurrence,
          scheduledFor: new Date('invalid'),
        }),
      ).toThrow(
        'Invalid reminder date: scheduledFor',
      );
    });
  });
});