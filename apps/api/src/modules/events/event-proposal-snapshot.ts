import type {
  Prisma,
} from '../../generated/prisma/client';

type SnapshotEvent =
  Prisma.EventGetPayload<{
    include: {
      collaborators: true;

      eligibleFaculties: true;

      eligibleMajors: true;
    };
  }>;

export function createEventProposalSnapshot(
  event: SnapshotEvent,
): Prisma.InputJsonObject {
  return {
    eventId: event.id,

    revision: event.revision,

    organizerClubId:
      event.clubId,

    title: event.title,

    description:
      event.description,

    category: event.category,

    startsAt:
      event.startsAt?.toISOString() ??
      null,

    endsAt:
      event.endsAt?.toISOString() ??
      null,

    startDate:
      event.startDate
        ?.toISOString()
        .slice(0, 10) ??
      null,

    endDate:
      event.endDate
        ?.toISOString()
        .slice(0, 10) ??
      null,

    deliveryMode:
      event.deliveryMode,

    location:
      event.location,

    imageUrl:
      event.imageUrl,

    registrationOpen:
      event.registrationOpen,

    registrationDeadlineAt:
      event.registrationDeadlineAt
        ?.toISOString() ??
      null,

    capacity:
      event.capacity,

    eligibility:
      event.eligibility,

    eligibleFacultyIds:
      event.eligibleFaculties
        .map(item => item.facultyId)
        .sort(),

    eligibleMajorIds:
      event.eligibleMajors
        .map(item => item.majorId)
        .sort(),

    isFree:
      event.isFree,

    memberFee:
      event.memberFee.toFixed(2),

    nonMemberFee:
      event.nonMemberFee.toFixed(2),

    currency:
      event.currency,

    issuesCertificate:
      event.issuesCertificate,

    collaboratingClubIds:
      event.collaborators
        .filter(
          item =>
            item.status === 'ACCEPTED' &&

            item.acceptedRevision ===
              event.revision,
        )
        .map(item => item.clubId)
        .sort(),
  };
}