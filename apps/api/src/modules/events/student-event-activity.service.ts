import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Injectable,
} from '@nestjs/common';

import { isDeepStrictEqual } from 'node:util';

import {
  EventCategory,
  EventParticipationType,
  EventRegistrationEndReason,
  EventRegistrationStatus,
  Prisma,
} from '../../generated/prisma/client';

import {
  PrismaService,
} from '../../shared/prisma/prisma.service';

import {
  resolveEventExpenseConclusion,
} from '../../shared/events/event-expense-conclusion';

import {
  isAttendanceEnabled,
  isAttendanceMethodAllowed,
  isAttendanceParticipantEligible,
} from '../../shared/events/event-attendance-eligibility';

import {
  parseAttendanceFinalizationSnapshot,
} from '../../shared/events/event-attendance-snapshot';

import {
  normalizeCertificateConfiguration,
} from '../../shared/events/event-certificate-configuration';

import {
  EVENT_TIME_ZONE,
  parseEventDate,
} from './event-time';

import {
  StudentEventActivityQueryDto,
} from './dto/student-event-activity-query.dto';

import type {
  ActivityAttendanceDto,
  ActivityCertificateDto,
  ActivityHistoricalEventDto,
  ActivityRegistrationDto,
  ActivityTransitionDto,
  ActivityWithdrawalDto,
  StudentEventActivityItemDto,
  StudentEventActivityResponseDto,
} from './dto/student-event-activity-response.dto';
import type {
  StudentCvEventAttendanceSource,
  StudentCvSourceWarning,
} from '../student-cv/student-cv.types';

import {
  isStudentCvEvidenceError,
  addStudentCvEvidenceWarning,
} from '../student-cv/student-cv-evidence';
const activityRegistrationSelect = {
  id: true,
  eventId: true,
  accountId: true,
  generation: true,
  status: true,
  participationType: true,
  registeredRevision: true,
  registeredAt: true,
  confirmedAt: true,
  cancelledAt: true,
  endReason: true,

  event: {
    select: {
     id: true,
      title: true,
      description: true,
      category: true,
      status: true,
      revision: true,
    publishedAt: true,
      startsAt: true,
      endsAt: true,
      startDate: true,
      endDate: true,

      deliveryMode: true,
      issuesCertificate: true,
      registrationOpen: true,
      legacyHistorical: true,
      cancelledAt: true,

      attendanceFinalizedAt: true,
      attendanceFinalizationSnapshot: true,
      certificatesIssuedAt: true,

      club: {
        select: {
          id: true,
          name: true,
        },
      },

      eventRevisions: {
        where: {
          state: 'APPLIED',
        },

        select: {
          baseRevision: true,
          proposedRevision: true,
          snapshot: true,
        },

        orderBy: {
          proposedRevision: 'asc',
        },
      },

            approvals: {
        where: {
          eventRevisionId: null,
        },

        select: {
          round: true,
          revision: true,
          status: true,
          reviewerType: true,
          decidedAt: true,
          supersededAt: true,
          proposalSnapshot: true,
        },

        orderBy: [
          { round: 'desc' },
          { id: 'asc' },
        ],
      },
    },
  },

  history: {
    select: {
      generation: true,
      revision: true,
      kind: true,
      occurredAt: true,
      snapshot: true,
    },

    orderBy: [
      { generation: 'asc' },
      { occurredAt: 'asc' },
      { id: 'asc' },
    ],
  },

  withdrawalRequests: {
    select: {
      generation: true,
      kind: true,
      status: true,
      requestedAt: true,
      decidedAt: true,
      completedAt: true,
    },

    orderBy: [
      { generation: 'asc' },
      { requestedAt: 'asc' },
      { id: 'asc' },
    ],
  },

  attendanceRecords: {
    select: {
      id: true,
      registrationId: true,
      generation: true,
      eventRevision: true,
      participationType: true,
      status: true,
      method: true,
      markedAt: true,
    },
  },

  certificate: {
    select: {
      id: true,
      registrationId: true,
      generation: true,
      attendanceId: true,
      certificateNumber: true,
      issuedAt: true,
      templateVersion: true,
      snapshot: true,
    },
  },
} satisfies Prisma.EventRegistrationSelect;

type ActivityRegistration =
  Prisma.EventRegistrationGetPayload<{
    select: typeof activityRegistrationSelect;
  }>;

type ActivityHistory =
  ActivityRegistration['history'][number];

type ActivityEvent =
  ActivityRegistration['event'];

type JsonObject = Record<string, unknown>;

interface ActivityPage {
  total: number;
  ids: string[];
}

interface HistoricalEventContext extends ActivityHistoricalEventDto {
  description?: string;
}

interface ValidatedCertificate {
  reference: ActivityCertificateDto;
  event: HistoricalEventContext;
}

@Injectable()
export class StudentEventActivityService {
  constructor(
    private readonly prisma: PrismaService,
  ) {}

  private invalidActivity(): never {
    throw new ConflictException({
      code: 'EVENT_ACTIVITY_INCONSISTENT',

      message:
        'The event activity information is inconsistent.',
    });
  }

  private invalidQuery(): never {
    throw new BadRequestException({
      code: 'INVALID_EVENT_ACTIVITY_QUERY',

      message:
        'The activity query is invalid.',
    });
  }

  private object(
    value: unknown,
  ): JsonObject | null {
    if (
      value === null ||
      typeof value !== 'object' ||
      Array.isArray(value)
    ) {
      return null;
    }

    return value as JsonObject;
  }

  private positiveInteger(
    value: unknown,
  ): number | null {
    return (
      typeof value === 'number' &&
      Number.isSafeInteger(value) &&
      value > 0
    )
      ? value
      : null;
  }

  private enumValue<T extends string>(
    values: Record<string, T>,
    value: unknown,
  ): T | null {
    if (
      typeof value !== 'string' ||
      !Object.values(values).includes(value as T)
    ) {
      return null;
    }

    return value as T;
  }

  private instant(
    value: unknown,
  ): string | null {
    if (typeof value !== 'string') {
      return null;
    }

    const parsed = new Date(value);

    if (
      !Number.isFinite(parsed.getTime()) ||
      parsed.toISOString() !== value
    ) {
      return null;
    }

    return value;
  }

  private calendarDate(
    value: unknown,
  ): string | null {
    if (
      typeof value !== 'string' ||
      !/^\d{4}-\d{2}-\d{2}$/.test(value)
    ) {
      return null;
    }

    const date = new Date(
      `${value}T00:00:00.000Z`,
    );

    if (
      !Number.isFinite(date.getTime()) ||
      date.toISOString().slice(0, 10) !== value
    ) {
      return null;
    }

    return value;
  }

  private validateQuery(
    query: StudentEventActivityQueryDto,
  ) {
    const page = query.page ?? 1;
    const limit = query.limit ?? 20;

    if (
      !Number.isSafeInteger(page) ||
      page < 1 ||
      page > 1_000_000 ||
      !Number.isSafeInteger(limit) ||
      limit < 1 ||
      limit > 100
    ) {
      this.invalidQuery();
    }

    if (
      query.category !== undefined &&
      !this.enumValue(
        EventCategory,
        query.category,
      )
    ) {
      this.invalidQuery();
    }

    for (const field of ['from', 'to'] as const) {
      const value = query[field];

      if (value === undefined) {
        continue;
      }

      if (
        typeof value !== 'string' ||
        value.startsWith('0000-')
      ) {
        this.invalidQuery();
      }

      parseEventDate(value, field);
    }

    if (
      query.from !== undefined &&
      query.to !== undefined &&
      query.from > query.to
    ) {
      this.invalidQuery();
    }

    return {
      page,
      limit,
      skip: (page - 1) * limit,
    };
  }

  private async requireStudent(
    tx: Prisma.TransactionClient,
    accountId: string,
  ): Promise<string> {
    const account = await tx.account.findUnique({
      where: {
        id: accountId,
      },

      select: {
        role: true,
        status: true,
        universityStudentId: true,
      },
    });

    if (
      !account ||
      account.role !== 'STUDENT' ||
      account.status !== 'ACTIVE' ||
      !account.universityStudentId
    ) {
      throw new ForbiddenException(
        'An active student account is required.',
      );
    }

    return account.universityStudentId;
  }

    private async getPage(
    tx: Prisma.TransactionClient,
    accountId: string,
    query: StudentEventActivityQueryDto,
    skip: number,
    limit: number,
  ): Promise<ActivityPage> {
    const category = query.category
      ? Prisma.sql`
          AND e."category" =
            ${query.category}::"EventCategory"
        `
      : Prisma.empty;

    const lower = query.from
      ? Prisma.sql`
          (
            ${query.from}::date::timestamp
            AT TIME ZONE ${EVENT_TIME_ZONE}
          )
        `
      : Prisma.sql`NULL::timestamptz`;

    const upper = query.to
      ? Prisma.sql`
          (
            (${query.to}::date + 1)::timestamp
            AT TIME ZONE ${EVENT_TIME_ZONE}
          )
        `
      : Prisma.sql`NULL::timestamptz`;

    const hasRange =
      query.from !== undefined ||
      query.to !== undefined;

    const range = hasRange
      ? Prisma.sql`
          WHERE s."beginAt" IS NOT NULL
            AND s."finishAt" IS NOT NULL
            AND s."finishAt" >= s."beginAt"

            AND (
              b."upperAt" IS NULL
              OR s."beginAt" < b."upperAt"
            )

            AND (
              b."lowerAt" IS NULL
              OR s."finishAt" > b."lowerAt"

              OR (
                s."finishAt" = s."beginAt"
                AND s."beginAt" >= b."lowerAt"
              )
            )
        `
      : Prisma.empty;

    const rows = await tx.$queryRaw<
      Array<{
        total: bigint;
        ids: string[];
      }>
    >(Prisma.sql`
      WITH bounds AS (
        SELECT
          ${lower} AS "lowerAt",
          ${upper} AS "upperAt"
      ),

      owned_events AS (
        SELECT
          r."id" AS "registrationId",
          e."id" AS "eventId",

      e."startsAt" AS "exactStart",
e."endsAt" AS "exactEnd",

          e."startDate",
          e."endDate"

        FROM "EventRegistration" r

        INNER JOIN "Event" e
          ON e."id" = r."eventId"

        WHERE r."accountId" = ${accountId}::uuid

          AND e."status" IN (
            'PUBLISHED',
            'CANCELLED'
          )

          ${category}
      ),

      schedules AS (
        SELECT
          o."registrationId",
          o."eventId",

          COALESCE(
            o."exactStart",

            o."startDate"::date::timestamp
              AT TIME ZONE ${EVENT_TIME_ZONE}
          ) AS "beginAt",

          CASE
            WHEN o."exactEnd" IS NOT NULL
              THEN o."exactEnd"

            WHEN o."endDate" IS NOT NULL
              THEN (
                (o."endDate"::date + 1)::timestamp
                AT TIME ZONE ${EVENT_TIME_ZONE}
              )

            WHEN o."exactStart" IS NOT NULL
              THEN o."exactStart"

            WHEN o."startDate" IS NOT NULL
              THEN (
                (o."startDate"::date + 1)::timestamp
                AT TIME ZONE ${EVENT_TIME_ZONE}
              )

            ELSE NULL
          END AS "finishAt"

        FROM owned_events o
      ),

      matching AS (
        SELECT
          s."registrationId",
          s."eventId",
          s."beginAt"

        FROM schedules s

        CROSS JOIN bounds b

        ${range}
      ),

      selected AS (
        SELECT
          "registrationId",
          "eventId",
          "beginAt"

        FROM matching

        ORDER BY
          "beginAt" DESC NULLS LAST,
          "eventId" ASC

        LIMIT ${limit}

        OFFSET ${skip}
      )

      SELECT
        (
          SELECT COUNT(*)
          FROM matching
        ) AS "total",

        ARRAY(
          SELECT "registrationId"::text
          FROM selected

          ORDER BY
            "beginAt" DESC NULLS LAST,
            "eventId" ASC
        ) AS "ids"
    `);

    const result = rows[0];

    if (!result) {
      this.invalidActivity();
    }

    const total = Number(result.total);

    if (
      !Number.isSafeInteger(total) ||
      total < 0 ||
      !Array.isArray(result.ids)
    ) {
      this.invalidActivity();
    }

    return {
      total,
      ids: result.ids,
    };
  }

    private async conclusion(
    tx: Prisma.TransactionClient,
    event: ActivityEvent,
    dateCache: Map<string, Date | null>,
  ): Promise<Date | null> {
    const dateOnly =
      event.endsAt === null
        ? event.endDate ??
          (
            event.startsAt === null
              ? event.startDate
              : null
          )
        : null;

    if (!dateOnly) {
      return resolveEventExpenseConclusion(
        tx,
        event,
      );
    }

    const key = dateOnly
      .toISOString()
      .slice(0, 10);

    if (dateCache.has(key)) {
      return dateCache.get(key) ?? null;
    }

    const value =
      await resolveEventExpenseConclusion(
        tx,
        event,
      );

    dateCache.set(key, value);

    return value;
  }

    private transition(
    registration: ActivityRegistration,
    history: ActivityHistory,
  ): ActivityTransitionDto {
    const snapshot = this.object(
      history.snapshot,
    );

    if (snapshot) {
      if (
        (
          snapshot.accountId !== undefined &&
          snapshot.accountId !==
            registration.accountId
        ) ||
        (
          snapshot.eventId !== undefined &&
          snapshot.eventId !==
            registration.eventId
        ) ||
        (
          snapshot.generation !== undefined &&
          snapshot.generation !==
            history.generation
        )
      ) {
        this.invalidActivity();
      }
    }

    return {
      generation: history.generation,

      revision: history.revision,

      kind: history.kind,

      occurredAt:
        history.occurredAt.toISOString(),

      participationType: this.enumValue(
        EventParticipationType,
        snapshot?.participationType,
      ),

      status: this.enumValue(
        EventRegistrationStatus,
        snapshot?.status,
      ),

      registeredRevision:
        this.positiveInteger(
          snapshot?.registeredRevision,
        ),

      registeredAt: this.instant(
        snapshot?.registeredAt,
      ),

      confirmedAt: this.instant(
        snapshot?.confirmedAt,
      ),

      cancelledAt: this.instant(
        snapshot?.cancelledAt,
      ),

      endReason: this.enumValue(
        EventRegistrationEndReason,
        snapshot?.endReason,
      ),
    };
  }


    private registrationSummary(
    registration: ActivityRegistration,
  ): ActivityRegistrationDto {
    return {
      id: registration.id,

      generation: registration.generation,

      status: registration.status,

      participationType:
        registration.participationType,

      registeredRevision:
        registration.registeredRevision,

      registeredAt:
        registration.registeredAt.toISOString(),

      confirmedAt:
        registration.confirmedAt
          ?.toISOString() ?? null,

      cancelledAt:
        registration.cancelledAt
          ?.toISOString() ?? null,

      endReason:
        registration.endReason,
    };
  }

  private withdrawals(
    registration: ActivityRegistration,
  ): ActivityWithdrawalDto[] {
    return registration.withdrawalRequests.map(
      withdrawal => ({
        generation:
          withdrawal.generation,

        kind:
          withdrawal.kind,

        status:
          withdrawal.status,

        requestedAt:
          withdrawal.requestedAt.toISOString(),

        decidedAt:
          withdrawal.decidedAt
            ?.toISOString() ?? null,

        completedAt:
          withdrawal.completedAt
            ?.toISOString() ?? null,
      }),
    );
  }

    private registrationHistory(
    registration: ActivityRegistration,
  ): ActivityTransitionDto[] {
    return registration.history.map(
      history =>
        this.transition(
          registration,
          history,
        ),
    );
  }

 private attendance(
  registration: ActivityRegistration,
  allowHistoricalRevision = false,
): ActivityAttendanceDto {
    const event = registration.event;

    const empty = (
      state: 'NOT_APPLICABLE' | 'INELIGIBLE',
    ): ActivityAttendanceDto => ({
      state,

      finalized:
        event.attendanceFinalizedAt !== null,

      generation: null,

      eventRevision: null,

      participationType: null,

      markedAt: null,
    });

    /*
     * Finalized attendance must use the frozen
     * participant identity, not the current
     * registration generation.
     */
    if (event.attendanceFinalizedAt) {
      if (!isAttendanceEnabled(event)) {
        this.invalidActivity();
      }

     let expectedRevision = event.revision;

if (allowHistoricalRevision) {
  const rawSnapshot = this.object(
    event.attendanceFinalizationSnapshot,
  );

  const frozenRevision = this.positiveInteger(
    rawSnapshot?.eventRevision,
  );

  if (
    frozenRevision === null ||
    frozenRevision > event.revision
  ) {
    this.invalidActivity();
  }

  expectedRevision = frozenRevision;
}

const snapshot =
  parseAttendanceFinalizationSnapshot(
    event.attendanceFinalizationSnapshot,
    expectedRevision,
    event.attendanceFinalizedAt,
  );

      const participant =
        snapshot.participants.find(
          item =>
            item.registrationId === registration.id,
        );

      if (!participant) {
        return empty('INELIGIBLE');
      }

      const record =
        registration.attendanceRecords.find(
          item =>
            item.generation ===
            participant.generation,
        );

      if (participant.attendanceId === null) {
        if (
          participant.status !== 'ABSENT' ||
          record
        ) {
          this.invalidActivity();
        }

        return {
          state: 'ABSENT',

          finalized: true,

          generation: participant.generation,

          eventRevision: participant.eventRevision,

          participationType:
            participant.participationType,

          markedAt: null,
        };
      }

      const expectedStatus =
        participant.status === 'PRESENT'
          ? 'PRESENT'
          : 'NOT_RECORDED';

      if (
        !record ||
        record.id !== participant.attendanceId ||
        record.registrationId !== registration.id ||
        record.generation !== participant.generation ||
        record.eventRevision !== participant.eventRevision ||
        record.participationType !==
          participant.participationType ||
        record.status !== expectedStatus ||
        record.markedAt > event.attendanceFinalizedAt ||
        !isAttendanceMethodAllowed(
          event,
          record.method,
        )
      ) {
        this.invalidActivity();
      }

      return {
        state: participant.status,

        finalized: true,

        generation: participant.generation,

        eventRevision: participant.eventRevision,

        participationType:
          participant.participationType,

        markedAt:
          participant.status === 'PRESENT'
            ? record.markedAt.toISOString()
            : null,
      };
    }

    /*
     * A finalization snapshot must not exist
     * without its corresponding lifecycle marker.
     */
    if (
      event.attendanceFinalizationSnapshot !== null ||
      event.certificatesIssuedAt !== null
    ) {
      this.invalidActivity();
    }

    if (!event.issuesCertificate) {
      return empty('NOT_APPLICABLE');
    }

    if (
      !isAttendanceParticipantEligible(
        event,
        registration,
      )
    ) {
      return empty('INELIGIBLE');
    }

    /*
     * Before finalization, attendance belongs only
     * to the matching current participation identity.
     */
    const record =
      registration.attendanceRecords.find(
        item =>
          item.generation === registration.generation &&
          item.eventRevision === event.revision &&
          item.participationType ===
            registration.participationType,
      );

    if (
      record &&
      (
        record.registrationId !== registration.id ||
        !isAttendanceMethodAllowed(
          event,
          record.method,
        )
      )
    ) {
      this.invalidActivity();
    }

    const present =
      record?.status === 'PRESENT';

    return {
      state: present
        ? 'PRESENT'
        : 'NOT_RECORDED',

      finalized: false,

      generation: registration.generation,

      eventRevision: event.revision,

      participationType:
        registration.participationType,

      markedAt:
        present && record
          ? record.markedAt.toISOString()
          : null,
    };
  }

    private historicalEvent(
    value: unknown,
    eventId: string,
    revision: number,
    source: ActivityHistoricalEventDto['source'],
  ): HistoricalEventContext | null {
  const snapshot = this.object(value);

    if (
      !snapshot ||
      (
        source === 'CERTIFICATE'
          ? snapshot.id !== eventId
          : snapshot.eventId !== eventId
      ) ||
      snapshot.revision !== revision ||
      typeof snapshot.title !== 'string' ||
      snapshot.title.trim().length === 0
    ) {
      return null;
    }

    const category = this.enumValue(
      EventCategory,
      snapshot.category,
    );

    if (!category) {
      return null;
    }

    const startsAt = this.instant(
      snapshot.startsAt,
    );

    const endsAt = this.instant(
      snapshot.endsAt,
    );

    const startDate = this.calendarDate(
      snapshot.startDate,
    );

    const endDate = this.calendarDate(
      snapshot.endDate,
    );

    if (
      (
        snapshot.startsAt != null &&
        startsAt === null
      ) ||
      (
        snapshot.endsAt != null &&
        endsAt === null
      ) ||
      (
        snapshot.startDate != null &&
        startDate === null
      ) ||
      (
        snapshot.endDate != null &&
        endDate === null
      )
    ) {
      return null;
    }

    return {
      revision,

           title: snapshot.title,

      ...(source !== 'CERTIFICATE' &&
      typeof snapshot.description === 'string' &&
      snapshot.description.trim().length > 0
        ? { description: snapshot.description }
        : {}),

      category,

      startsAt,

      endsAt,

      startDate,

      endDate,

      source,
    };
  }

    private certificate(
    registration: ActivityRegistration,
    studentId: string,
    attendance: ActivityAttendanceDto,
  ): ValidatedCertificate | null {
    const certificate =
      registration.certificate;

    if (!certificate) {
      /*
       * A completed batch must include every
       * frozen eligible present participant.
       */
      if (
        registration.event.certificatesIssuedAt &&
        attendance.finalized &&
        attendance.state === 'PRESENT'
      ) {
        this.invalidActivity();
      }

      return null;
    }

    const snapshot = this.object(
      certificate.snapshot,
    );

    const recipient = this.object(
      snapshot?.recipient,
    );

    const event = this.object(
      snapshot?.event,
    );

    const participation = this.object(
      snapshot?.participation,
    );

    const attendanceSnapshot = this.object(
      snapshot?.attendance,
    );

    const role = this.enumValue(
      EventParticipationType,
      participation?.type,
    );

    const revision = this.positiveInteger(
      event?.revision,
    );

    const record =
      registration.attendanceRecords.find(
        item =>
          item.id === certificate.attendanceId,
      );

    if (
      !snapshot ||
      !recipient ||
      !event ||
      !participation ||
      !attendanceSnapshot ||
      !role ||
      revision === null ||
      !record ||
      (
        snapshot.version !== 1 &&
        snapshot.version !== 2
      ) ||
      snapshot.certificateNumber !==
        certificate.certificateNumber ||
      snapshot.templateVersion !==
        certificate.templateVersion ||
      snapshot.issuedAt !==
        certificate.issuedAt.toISOString() ||
      certificate.registrationId !==
        registration.id ||
      recipient.accountId !==
        registration.accountId ||
      recipient.studentId !== studentId ||
      event.id !== registration.eventId ||
      participation.registrationId !==
        registration.id ||
      participation.generation !==
        certificate.generation ||
      attendanceSnapshot.id !==
        certificate.attendanceId ||
      attendanceSnapshot.markedAt !==
        record.markedAt.toISOString() ||
      record.registrationId !== registration.id ||
      record.generation !== certificate.generation ||
      record.eventRevision !== revision ||
      record.participationType !== role ||
      record.status !== 'PRESENT' ||
      !attendance.finalized ||
      attendance.state !== 'PRESENT' ||
      attendance.generation !==
        certificate.generation ||
      attendance.eventRevision !== revision ||
      attendance.participationType !== role ||
      registration.event.certificatesIssuedAt === null ||
      registration.event.certificatesIssuedAt.getTime() !==
        certificate.issuedAt.getTime()
    ) {
      this.invalidActivity();
    }

    /*
     * Preserve both historical v1 and
     * customizable v2 certificate support.
     */
    if (snapshot.version === 2) {
      try {
        normalizeCertificateConfiguration(
          snapshot.certificateConfiguration,
        );
      } catch {
        this.invalidActivity();
      }
    }

    const historical = this.historicalEvent(
      event,
      registration.eventId,
      revision,
      'CERTIFICATE',
    );

    if (!historical) {
      this.invalidActivity();
    }

    return {
      reference: {
        id: certificate.id,

        certificateNumber:
          certificate.certificateNumber,

        issuedAt:
          certificate.issuedAt.toISOString(),

        generation: certificate.generation,

        participationType: role,

        eventRevision: revision,
      },

      event: historical,
    };
  }

    private initialPublication(
    registration: ActivityRegistration,
    revision: number,
  ): HistoricalEventContext | null {
    const event = registration.event;

    if (
      !event.publishedAt ||
      revision <= 0 ||
      revision >= event.revision
    ) {
      return null;
    }

    const approvals = event.approvals.filter(
      approval =>
        approval.revision === revision,
    );

    if (approvals.length === 0) {
      return null;
    }

    const rounds = [
      ...new Set(
        approvals.map(
          approval => approval.round,
        ),
      ),
    ].sort((left, right) => right - left);

   const candidates:
  HistoricalEventContext[] = [];

    const publicationTime =
      event.publishedAt.getTime();

    for (const round of rounds) {
      const decisions = approvals.filter(
        approval => approval.round === round,
      );

      /*
       * Require every stored reviewer decision
       * in this round to be completed and approved.
       */
      if (
        decisions.length === 0 ||
        decisions.some(
          decision =>
            decision.status !== 'APPROVED' ||
            decision.decidedAt === null ||
            decision.decidedAt.getTime() >
              publicationTime ||
            (
              decision.supersededAt !== null &&
              decision.supersededAt.getTime() <
                publicationTime
            ),
        )
      ) {
        continue;
      }

      /*
       * Initial publication requires the relevant
       * supervisor and Deanship approval process.
       */
      if (
        !decisions.some(
          decision =>
            decision.reviewerType === 'DEANSHIP',
        ) ||
        !decisions.some(
          decision =>
            decision.reviewerType === 'SUPERVISOR',
        )
      ) {
        continue;
      }

      const first = decisions[0];

      /*
       * All reviewers in a valid publication round
       * must have received the same proposal.
       */
      if (
        !decisions.every(
          decision =>
            isDeepStrictEqual(
              decision.proposalSnapshot,
              first.proposalSnapshot,
            ),
        )
      ) {
        continue;
      }

      const historical = this.historicalEvent(
        first.proposalSnapshot,
        event.id,
        revision,
        'APPROVED_PUBLICATION',
      );

      if (historical) {
        candidates.push(historical);
      }
    }

    /*
     * If there is insufficient evidence, or conflicting
     * historical proposals, do not invent a schedule.
     */
    if (candidates.length === 0) {
      return null;
    }

   const {
  description: firstDescription,
  ...firstEvidence
} = candidates[0];

if (
  !candidates.every(candidate => {
    const {
      description,
      ...evidence
    } = candidate;

    return isDeepStrictEqual(
      evidence,
      firstEvidence,
    );
  })
) {
  return null;
}

const descriptionConsistent =
  firstDescription !== undefined &&
  candidates.every(
    candidate =>
      candidate.description === firstDescription,
  );

return {
  ...firstEvidence,

  ...(descriptionConsistent
    ? { description: firstDescription }
    : {}),
};
  }
    private historicalEvents(
    registration: ActivityRegistration,
    history: ActivityTransitionDto[],
    certificate: ValidatedCertificate | null,
    additionalRevision?: number,
  ): HistoricalEventContext[] {
    const event = registration.event;

    const referenced = new Set<number>();

    if (registration.registeredRevision !== null) {
      referenced.add(
        registration.registeredRevision,
      );
    }

    for (const transition of history) {
      referenced.add(transition.revision);

      if (transition.registeredRevision !== null) {
        referenced.add(
          transition.registeredRevision,
        );
      }
    }
if (additionalRevision !== undefined) {
  referenced.add(additionalRevision);
}
   const result =
  new Map<number, HistoricalEventContext>();

    /*
     * Follow applied revisions backwards from the
     * current authoritative event revision.
     */
    const appliedByRevision = new Map(
      event.eventRevisions.map(item => [
        item.proposedRevision,
        item,
      ]),
    );

    const visited = new Set<number>();

    let current = event.revision;

    while (appliedByRevision.has(current)) {
      if (visited.has(current)) {
        this.invalidActivity();
      }

      visited.add(current);

      const applied =
        appliedByRevision.get(current)!;

      if (
        applied.baseRevision <= 0 ||
        applied.baseRevision >= current
      ) {
        this.invalidActivity();
      }

      if (
        referenced.has(current) &&
        current !== event.revision
      ) {
        const historical = this.historicalEvent(
          applied.snapshot,
          event.id,
          current,
          'APPLIED_REVISION',
        );

        if (historical) {
          result.set(current, historical);
        }
      }

      current = applied.baseRevision;
    }

        /*
     * Recover the original publication only when
     * the applied revision chain establishes that
     * this revision was previously authoritative,
     * and the student's recorded participation
     * references that revision.
     */
    if (
      visited.size > 0 &&
      current !== event.revision &&
      referenced.has(current)
    ) {
      const publication = this.initialPublication(
        registration,
        current,
      );

      if (publication) {
        result.set(
          current,
          publication,
        );
      }
    }


       if (certificate) {
  const historical = result.get(
    certificate.event.revision,
  );

  result.set(
    certificate.event.revision,
    {
      ...certificate.event,
      ...(historical?.description !== undefined &&
      historical.title === certificate.event.title &&
      historical.category === certificate.event.category
        ? { description: historical.description }
        : {}),
    },
  );
}

    return [...result.values()].sort(
      (left, right) =>
        left.revision - right.revision,
    );
  }

    private async item(
    tx: Prisma.TransactionClient,
    registration: ActivityRegistration,
    studentId: string,
    dateCache: Map<string, Date | null>,
  ): Promise<StudentEventActivityItemDto> {
    const event = registration.event;

    const history =
      this.registrationHistory(registration);

    const attendance =
      this.attendance(registration);

    const certificate = this.certificate(
      registration,
      studentId,
      attendance,
    );

    const effectiveEnd = await this.conclusion(
      tx,
      event,
      dateCache,
    );

    return {
      event: {
        id: event.id,

        title: event.title,

        category: event.category,

        status: event.status,

        revision: event.revision,

        deliveryMode:
          event.deliveryMode,

        issuesCertificate:
          event.issuesCertificate,

        cancelledAt:
          event.cancelledAt
            ?.toISOString() ?? null,

        primaryClub: {
          id: event.club.id,

          name: event.club.name,
        },

        startsAt:
          event.startsAt
            ?.toISOString() ?? null,

        endsAt:
          event.endsAt
            ?.toISOString() ?? null,

        startDate:
          event.startDate
            ?.toISOString()
            .slice(0, 10) ?? null,

        endDate:
          event.endDate
            ?.toISOString()
            .slice(0, 10) ?? null,

        effectiveEndAt:
          effectiveEnd
            ?.toISOString() ?? null,
      },

      registration:
        this.registrationSummary(registration),

      attendance,

      certificate:
        certificate?.reference ?? null,

      history,

      withdrawals:
        this.withdrawals(registration),

     historicalEvents: this.historicalEvents(
  registration,
  history,
  certificate,
).map((historical) => {
  const { description, ...activity } = historical;
  return activity;
}),
    };
  }

  async validateOwnCvCertificateEvidence(
  tx: Prisma.TransactionClient,
  accountId: string,
  studentId: string,
  registrationId: string,
  certificateId: string,
): Promise<void> {
  const registration =
    await tx.eventRegistration.findFirst({
      where: {
        id: registrationId,
        accountId,

        event: {
          status: {
            in: ['PUBLISHED', 'CANCELLED'],
          },
        },
      },

      select: activityRegistrationSelect,
    });

  if (
    !registration ||
    registration.certificate?.id !== certificateId
  ) {
    this.invalidActivity();
  }

  const attendance = this.attendance(
    registration,
    true,
  );

  const certificate = this.certificate(
    registration,
    studentId,
    attendance,
  );

  if (
    !certificate ||
    certificate.reference.id !== certificateId
  ) {
    this.invalidActivity();
  }
}
async getOwnVerifiedAttendanceSources(
  accountId: string,
  warnings: StudentCvSourceWarning[] = [],
  transaction?: Prisma.TransactionClient,
): Promise<StudentCvEventAttendanceSource[]> {
  const load = async (
    tx: Prisma.TransactionClient,
  ): Promise<StudentCvEventAttendanceSource[]> => {
      const studentId =
        await this.requireStudent(tx, accountId);

      const registrations =
        await tx.eventRegistration.findMany({
          where: {
            accountId,

            event: {
              status: {
                in: ['PUBLISHED', 'CANCELLED'],
              },

              attendanceFinalizedAt: {
                not: null,
              },
            },
          },

          select: activityRegistrationSelect,

          orderBy: {
            id: 'asc',
          },
        });

      const sources: StudentCvEventAttendanceSource[] = [];

      for (const registration of registrations) {
        try {
          const attendance = this.attendance(
            registration,
            true,
          );

          if (
            !attendance.finalized ||
            attendance.state !== 'PRESENT' ||
            attendance.generation === null ||
            attendance.eventRevision === null ||
            attendance.participationType === null
          ) {
            continue;
          }

          const record =
            registration.attendanceRecords.find(
              item =>
                item.generation === attendance.generation &&
                item.eventRevision === attendance.eventRevision &&
                item.participationType ===
                  attendance.participationType,
            );

          if (!record) {
            this.invalidActivity();
          }

          const event = registration.event;

          let certificate: ValidatedCertificate | null =
            null;

          if (
            attendance.eventRevision !== event.revision &&
            registration.certificate
          ) {
            try {
              certificate = this.certificate(
                registration,
                studentId,
                attendance,
              );
            } catch (error) {
              if (!isStudentCvEvidenceError(error)) {
                throw error;
              }

              addStudentCvEvidenceWarning(
                warnings,
                'CERTIFICATE',
              );
            }
          }

          const historicalEvents =
            this.historicalEvents(
              registration,
              this.registrationHistory(registration),
              certificate,
              attendance.eventRevision,
            );

          const historical =
            attendance.eventRevision === event.revision
              ? null
              : historicalEvents.find(
                  item =>
                    item.revision ===
                    attendance.eventRevision,
                );

          if (
            attendance.eventRevision !== event.revision &&
            !historical
          ) {
            throw new ConflictException({
              code: 'ATTENDANCE_SNAPSHOT_INVALID',
              message:
                'The finalized attendance snapshot is missing or inconsistent.',
            });
          }

          const title = historical
            ? historical.title
            : event.title;

          const startDate = historical
            ? historical.startDate ?? historical.startsAt
            : event.startDate?.toISOString().slice(0, 10) ??
              event.startsAt?.toISOString() ??
              null;

          const endDate = historical
            ? historical.endDate ?? historical.endsAt
            : event.endDate?.toISOString().slice(0, 10) ??
              event.endsAt?.toISOString() ??
              null;

          if (!startDate) {
            this.invalidActivity();
          }

                   sources.push({
            sourceId: record.id,
            registrationId: registration.id,
            kind: 'EVENT_ATTENDANCE',
            eventTitle: title,
            eventCategory: historical
              ? historical.category
              : event.category,
           eventDescription: historical
            ? historical.description ?? null
            : event.description,
            clubName: event.club.name,
            participationType:
              attendance.participationType,
            startDate,
            endDate,
          });
        } catch (error) {
          if (!isStudentCvEvidenceError(error)) {
            throw error;
          }

          addStudentCvEvidenceWarning(
            warnings,
            'EVENT_ATTENDANCE',
          );
        }
      }

      return sources.sort(
        (left, right) =>
          right.startDate.localeCompare(left.startDate) ||
          left.sourceId.localeCompare(right.sourceId),
      );
     };

  if (transaction) {
    return load(transaction);
  }

  return this.prisma.$transaction(
    load,
    {
      isolationLevel:
        Prisma.TransactionIsolationLevel.RepeatableRead,
    },
  );
}
    async getOwnActivity(
    accountId: string,
    query: StudentEventActivityQueryDto,
  ): Promise<StudentEventActivityResponseDto> {
    const { page, limit, skip } =
      this.validateQuery(query);

    return this.prisma.$transaction(
      async tx => {
        const studentId =
          await this.requireStudent(
            tx,
            accountId,
          );

        const selection = await this.getPage(
          tx,
          accountId,
          query,
          skip,
          limit,
        );

        const pagination = {
          page,

          limit,

          total: selection.total,

          totalPages: Math.ceil(
            selection.total / limit,
          ),
        };

        if (selection.ids.length === 0) {
          return {
            items: [],

            pagination,
          };
        }

        /*
         * Repeat ownership restrictions when loading
         * the selected registration records.
         */
        const registrations =
          await tx.eventRegistration.findMany({
            where: {
              accountId,

              id: {
                in: selection.ids,
              },

              event: {
                status: {
                  in: [
                    'PUBLISHED',
                    'CANCELLED',
                  ],
                },
              },
            },

            select: activityRegistrationSelect,
          });

        const byId = new Map(
          registrations.map(registration => [
            registration.id,
            registration,
          ]),
        );

        if (
          byId.size !== selection.ids.length
        ) {
          this.invalidActivity();
        }

        const items:
          StudentEventActivityItemDto[] = [];

        const dateCache =
          new Map<string, Date | null>();

        for (const id of selection.ids) {
          const registration = byId.get(id);

          if (
            !registration ||
            registration.accountId !== accountId
          ) {
            this.invalidActivity();
          }

          items.push(
            await this.item(
              tx,
              registration,
              studentId,
              dateCache,
            ),
          );
        }

        return {
          items,

          pagination,
        };
      },

      {
        isolationLevel:
          Prisma.TransactionIsolationLevel
            .RepeatableRead,
      },
    );
  }

}