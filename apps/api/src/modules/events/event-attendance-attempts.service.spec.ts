import { HttpException } from '@nestjs/common';

import {
  EventAttendanceAttemptsService,
} from './event-attendance-attempts.service';

describe('EventAttendanceAttemptsService', () => {
  let service: EventAttendanceAttemptsService;

  beforeEach(() => {
    jest.useFakeTimers();

    jest.setSystemTime(
      new Date('2026-12-15T12:00:00Z'),
    );

    service = new EventAttendanceAttemptsService();
  });

  afterEach(() => {
    jest.useRealTimers();
  });

  const recordFiveFailures = () => {
    for (let i = 0; i < 5; i++) {
      service.recordFailure(
        'event-1',
        'admin-1',
      );
    }
  };

  it('allows administrators with no failures', () => {
    expect(() =>
      service.assertAllowed('event-1', 'admin-1'),
    ).not.toThrow();
  });

  it('allows attempts below the failure limit', () => {
    for (let i = 0; i < 4; i++) {
      service.recordFailure('event-1', 'admin-1');
    }

    expect(() =>
      service.assertAllowed('event-1', 'admin-1'),
    ).not.toThrow();
  });

  it('blocks after five failures', () => {
    recordFiveFailures();

    expect(() =>
      service.assertAllowed('event-1', 'admin-1'),
    ).toThrow(HttpException);
  });

  it('returns HTTP 429 when blocked', () => {
    recordFiveFailures();

    try {
      service.assertAllowed('event-1', 'admin-1');

      throw new Error('Expected rate limit.');
    } catch (error) {
      expect(error).toBeInstanceOf(HttpException);

      expect(
        (error as HttpException).getStatus(),
      ).toBe(429);
    }
  });

  it('does not block another administrator', () => {
    recordFiveFailures();

    expect(() =>
      service.assertAllowed('event-1', 'admin-2'),
    ).not.toThrow();
  });

  it('does not block another event', () => {
    recordFiveFailures();

    expect(() =>
      service.assertAllowed('event-2', 'admin-1'),
    ).not.toThrow();
  });

  it('remains blocked before expiration', () => {
    recordFiveFailures();

    jest.advanceTimersByTime(59_999);

    expect(() =>
      service.assertAllowed('event-1', 'admin-1'),
    ).toThrow(HttpException);
  });

  it('allows attempts at the expiration boundary', () => {
    recordFiveFailures();

    jest.advanceTimersByTime(60_000);

    expect(() =>
      service.assertAllowed('event-1', 'admin-1'),
    ).not.toThrow();
  });

  it('starts a new window after expiration', () => {
    recordFiveFailures();

    jest.advanceTimersByTime(60_000);

    service.recordFailure('event-1', 'admin-1');

    expect(() =>
      service.assertAllowed('event-1', 'admin-1'),
    ).not.toThrow();
  });
});

