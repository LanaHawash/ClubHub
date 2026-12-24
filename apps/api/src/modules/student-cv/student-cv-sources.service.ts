import {
  ForbiddenException,
  Injectable,
} from '@nestjs/common';

import {
  AccountRole,
  AccountStatus,
} from '../../generated/prisma/client';

import {
  PrismaService,
} from '../../shared/prisma/prisma.service';

import {
  getLocalBoardDate,
} from '../../shared/membership/board-term';

import {
  StudentEventActivityService,
} from '../events/student-event-activity.service';

import {
  StudentCertificatesService,
} from '../events/student-certificates.service';

import type {
  StudentCvUniversityIdentity,
  StudentCvMembershipSource,
  StudentCvBoardAppointmentSource,
  StudentCvEventAttendanceSource,
  StudentCvCertificateSource,
  StudentCvSources,
  StudentCvSourceWarning
} from './student-cv.types';

@Injectable()
export class StudentCvSourcesService {
  constructor(
    private readonly prisma: PrismaService,

    private readonly eventActivity:
      StudentEventActivityService,

    private readonly studentCertificates:
      StudentCertificatesService,
  ) {}

  private async resolveStudent(accountId: string) {
    const student =
      await this.prisma.universityStudent.findFirst({
        where: {
          account: {
            is: {
              id: accountId,
              role: AccountRole.STUDENT,
              status: AccountStatus.ACTIVE,
            },
          },
        },

        select: {
          id: true,
          fullName: true,
          email: true,

          major: {
            select: {
              name: true,

              faculty: {
                select: {
                  name: true,
                },
              },
            },
          },
        },
      });

    if (!student) {
      throw new ForbiddenException(
        'An active student account is required.',
      );
    }

    const identity: StudentCvUniversityIdentity = {
      fullName: student.fullName,
      universityEmail: student.email,
      majorName: student.major.name,
      facultyName: student.major.faculty.name,
    };

    return {
      studentId: student.id,
      identity,
    };
  }
  async getStudentId(accountId: string): Promise<string> {
  const student = await this.resolveStudent(accountId);

  return student.studentId;
}

  async getUniversityIdentity(
    accountId: string,
  ): Promise<StudentCvUniversityIdentity> {
    const student = await this.resolveStudent(accountId);

    return student.identity;
  }

  private async loadMemberships(
    studentId: string,
    now: Date,
  ): Promise<StudentCvMembershipSource[]> {
    const memberships =
      await this.prisma.membership.findMany({
        where: {
          studentId,

          activatedAt: {
            lte: now,
          },
        },

        select: {
          id: true,
          activatedAt: true,
          expiresAt: true,

          club: {
            select: {
              name: true,
            },
          },
        },

        orderBy: [
          { activatedAt: 'desc' },
          { expiresAt: 'desc' },
          { id: 'asc' },
        ],
      });

    return memberships.map(
      (membership): StudentCvMembershipSource => ({
        sourceId: membership.id,
        kind: 'MEMBERSHIP',
        clubName: membership.club.name,
        activatedAt: membership.activatedAt.toISOString(),
        expiresAt: membership.expiresAt.toISOString(),

        status:
          membership.expiresAt <= now
            ? 'EXPIRED'
            : 'ACTIVE',
      }),
    );
  }

  async getMemberships(
    accountId: string,
  ): Promise<StudentCvMembershipSource[]> {
    const { studentId } =
      await this.resolveStudent(accountId);

    return this.loadMemberships(studentId, new Date());
  }

  private async loadBoardAppointments(
    studentId: string,
    now: Date,
  ): Promise<StudentCvBoardAppointmentSource[]> {
    const today = getLocalBoardDate(now);

    const appointments =
      await this.prisma.boardAppointment.findMany({
        where: {
          studentId,

          startDate: {
            lte: today,
          },
        },

        select: {
          id: true,
          position: true,
          startDate: true,
          endDate: true,
          endedAt: true,

          club: {
            select: {
              name: true,
            },
          },
        },

        orderBy: [
          { startDate: 'desc' },
          { id: 'asc' },
        ],
      });

    return appointments.map(
      (appointment): StudentCvBoardAppointmentSource => {
        const actualEndDate = appointment.endedAt
          ? getLocalBoardDate(appointment.endedAt)
          : null;

        const effectiveEndDate =
          actualEndDate &&
          (
            !appointment.endDate ||
            actualEndDate < appointment.endDate
          )
            ? actualEndDate
            : appointment.endDate;

        const ongoing =
          appointment.endedAt === null &&
          (
            appointment.endDate === null ||
            appointment.endDate >= today
          );

        return {
          sourceId: appointment.id,
          kind: 'BOARD_APPOINTMENT',
          clubName: appointment.club.name,
          position: appointment.position,

          startDate:
            appointment.startDate.toISOString().slice(0, 10),

          endDate:
            ongoing
              ? null
              : effectiveEndDate?.toISOString().slice(0, 10) ??
                null,

          ongoing,
        };
      },
    );
  }

  async getBoardAppointments(
    accountId: string,
  ): Promise<StudentCvBoardAppointmentSource[]> {
    const { studentId } =
      await this.resolveStudent(accountId);

    return this.loadBoardAppointments(
      studentId,
      new Date(),
    );
  }

async getEventAttendances(
  accountId: string,
  warnings: StudentCvSourceWarning[] = [],
): Promise<StudentCvEventAttendanceSource[]> {
  return this.eventActivity
    .getOwnVerifiedAttendanceSources(
      accountId,
      warnings,
    );
}

async getCertificates(
  accountId: string,
  warnings: StudentCvSourceWarning[] = [],
): Promise<StudentCvCertificateSource[]> {
  return this.studentCertificates
    .getOwnVerifiedCertificateSources(
      accountId,
      warnings,
    );
}

async getSources(
  accountId: string,
): Promise<StudentCvSources> {
  const { studentId, identity } =
    await this.resolveStudent(accountId);

  const now = new Date();

  const warnings: StudentCvSourceWarning[] = [];

  const [
    memberships,
    boardAppointments,
    eventAttendances,
    certificates,
  ] = await Promise.all([
    this.loadMemberships(studentId, now),

    this.loadBoardAppointments(studentId, now),

    this.getEventAttendances(accountId, warnings),

    this.getCertificates(accountId, warnings),
  ]);

  return {
    identity,
    memberships,
    boardAppointments,
    eventAttendances,
    certificates,

    warnings: warnings.sort(
      (left, right) =>
        left.kind.localeCompare(right.kind),
    ),
  };
}
}