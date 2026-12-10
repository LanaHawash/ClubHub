import { randomUUID } from 'node:crypto';
import type { Prisma } from '../../src/generated/prisma/client';

export const notificationTime = new Date('2026-12-10T12:00:00Z');

export const transition = {
  kind: 'PAYMENT_CAPACITY_INVALIDATED',
  transitionId: 'fixture',
  occurredAt: notificationTime,
  title: 'Capacity reached',
  body: 'Review your registration',
} as const;

export function createClub(tx: Prisma.TransactionClient, name: string) {
  return tx.club.create({
    data: {
      name,
      classification: 'GENERAL',
      description: 'Notification fixture',
      contactEmail: `${name}@example.com`,
    },
  });
}

export function eventData(clubId: string, title: string) {
  return {
    id: randomUUID(),
    clubId,
    title,
    description: 'Notification fixture',
    category: 'WORKSHOP',
    status: 'PUBLISHED',
    registrationOpen: true,
    startsAt: new Date('2027-01-01T12:00:00Z'),
    registrationDeadlineAt: new Date('2026-12-30T12:00:00Z'),
  } satisfies Prisma.EventUncheckedCreateInput;
}

export async function createStudents(
  tx: Prisma.TransactionClient,
  count: number,
) {
  const fixtureId = randomUUID();
  const faculty = await tx.faculty.create({
    data: { name: `Faculty ${fixtureId}` },
  });
  const major = await tx.major.create({
    data: { facultyId: faculty.id, name: 'Fixture major' },
  });
  const students = Array.from({ length: count }, (_, i) => ({
    id: randomUUID(),
    email: `${fixtureId}-${i}@example.com`,
    fullName: `Student ${i}`,
    universityId: `${fixtureId.slice(0, 8)}-${i}`,
    majorId: major.id,
  }));
  await tx.universityStudent.createMany({ data: students });
  const accounts = students.map((student) => ({
    id: randomUUID(),
    email: student.email,
    universityStudentId: student.id,
    role: 'STUDENT' as const,
    passwordHash: 'integration-test-only',
  }));
  await tx.account.createMany({ data: accounts });
  return { accounts, faculty };
}
