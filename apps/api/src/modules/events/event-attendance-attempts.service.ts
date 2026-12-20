import {
  HttpException,
  HttpStatus,
  Injectable,
} from '@nestjs/common';

interface AttemptWindow {
  failures: number;
  expiresAt: number;
}

@Injectable()
export class EventAttendanceAttemptsService {
  private readonly maxFailures = 5;

  private readonly windowMs = 60_000;

  private readonly attempts =
    new Map<string, AttemptWindow>();

  private buildKey(
    eventId: string,
    accountId: string,
  ): string {
    return `${eventId}:${accountId}`;
  }

  private removeExpired(now: number): void {
    for (const [key, value] of this.attempts) {
      if (value.expiresAt <= now) {
        this.attempts.delete(key);
      }
    }
  }

  assertAllowed(
    eventId: string,
    accountId: string,
  ): void {
    const now = Date.now();

    this.removeExpired(now);

    const key =
      this.buildKey(eventId, accountId);

    const window = this.attempts.get(key);

    if (
      window &&
      window.failures >= this.maxFailures
    ) {
      throw new HttpException(
        {
          code: 'ATTENDANCE_ATTEMPTS_EXCEEDED',

          message:
            'Too many invalid attendance attempts. Try again shortly.',

          retryAfterSeconds: Math.ceil(
            (window.expiresAt - now) / 1000,
          ),
        },

        HttpStatus.TOO_MANY_REQUESTS,
      );
    }
  }

  recordFailure(
    eventId: string,
    accountId: string,
  ): void {
    const now = Date.now();

    this.removeExpired(now);

    const key =
      this.buildKey(eventId, accountId);

    const existing = this.attempts.get(key);

    if (existing) {
      existing.failures++;
      return;
    }

    this.attempts.set(key, {
      failures: 1,
      expiresAt: now + this.windowMs,
    });
  }
}