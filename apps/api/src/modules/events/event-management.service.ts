import { notifyEventTransition } from '../../shared/events/event-transition-notifications';

import {
  BadRequestException,
  ConflictException,
  Injectable,
  NotFoundException,
  ForbiddenException,
} from '@nestjs/common';
import {
  EventInvitationQueryDto,
} from './dto/event-invitation-query.dto';
import {
  EventStatus,
  EventCollaborationStatus,
  Prisma,
} from '../../generated/prisma/client';



import {
  lockEventWithClubs,
} from '../../shared/events/event-lock';

import {
  InviteEventClubDto,
} from './dto/event-collaboration.dto';

import { PrismaService } from '../../shared/prisma/prisma.service';

import { ClubAdminAssignmentsService } from '../clubs/club-admin-assignments.service';

import { CreateEventDto } from './dto/create-event.dto';

import { normalizeEventContent } from './event-content';

import {
  EventManagementQueryDto,
} from './dto/event-management-query.dto';

import { SaveEventDto } from './dto/save-event.dto';

import {
  getEventSubmissionErrors,
  assertEventReadyForSubmission,
} from './event-submission-validation';

import {
  resolveRequiredEventReviewers,
  eventReviewersMatch,
} from './event-reviewers';

import {
  createEventProposalSnapshot,
} from './event-proposal-snapshot';
import {
  createEventApprovalRound,
  supersedeEventApprovalRound,
} from './event-approval-round';

import {
  UpdateEventMeetingLinkDto,
} from './dto/update-event-meeting-link.dto';

import {
  hasEventEnded,
} from './event-public-state';

import {
  parseEventInstant,
} from './event-time';

import {
  UpdatePublishedEventMinorDto,
} from './dto/update-published-event-minor.dto';

import {
  getEventTransactionTime,
} from '../../shared/events/event-lock';

import {
  createDefaultCertificateConfiguration,
  normalizeCertificateConfiguration,
  resolveEventCertificateConfiguration,
} from '../../shared/events/event-certificate-configuration';

import {
  isStoredImageFilename,
} from '../../shared/uploads/image-validation';

const managementClubSelect = {
  id: true,

  name: true,

  logoUrl: true,

  classification: true,

  status: true,

  supervisor: {
    select: {
      id: true,

      fullName: true,

      account: {
        select: {
          id: true,

          role: true,

          status: true,
        },
      },
    },
  },
} satisfies Prisma.ClubSelect;

const managementEventInclude = {
club: {
  select: managementClubSelect,
},

  eligibleFaculties: {
    include: {
      faculty: {
        select: {
          id: true,
          name: true,
        },
      },
    },
  },

  eligibleMajors: {
    include: {
      major: {
        select: {
          id: true,
          name: true,
        },
      },
    },
  },

  collaborators: {
    include: {
      club: {
        select: managementClubSelect,
      },
    },
  },

  approvals: {
  orderBy: [
    {
      round: 'desc',
    },

    {
      reviewerKey: 'asc',
    },
  ],

  select: {
    id: true,

    round: true,

    revision: true,

    reviewerKey: true,

    reviewerType: true,

    supervisorId: true,

    reviewerAccountId: true,

    coveredClubIds: true,

    status: true,

    note: true,

    decidedAt: true,

    supersededAt: true,

    supervisor: {
      select: {
        id: true,

        fullName: true,
      },
    },
  },
},

  _count: {
    select: {
      approvals: true,
      registrations: true,
    },
  },
} satisfies Prisma.EventInclude;

type ManagementEventRecord =
  Prisma.EventGetPayload<{
    include: typeof managementEventInclude;
  }>;

@Injectable()
export class EventManagementService {
  constructor(
    private readonly prisma: PrismaService,

    private readonly clubAdminAssignments:
      ClubAdminAssignmentsService,
  ) {}
private isEditableProposal(
  event: ManagementEventRecord,
): boolean {
  return (
    !event.legacyHistorical &&

    (
      event.status === EventStatus.DRAFT ||

      event.status === EventStatus.REJECTED ||

      event.status === EventStatus.PENDING_APPROVAL ||

      event.status ===
        EventStatus.AWAITING_COLLABORATORS
    )
  );
}

private hasSubmissionIntent(
  event: ManagementEventRecord,
): boolean {
  return (
    event.submittedAt !== null &&

    (
      event.status === EventStatus.PENDING_APPROVAL ||

      event.status ===
        EventStatus.AWAITING_COLLABORATORS
    )
  );
}
private canUpdatePublishedMeetingLink(
  event: ManagementEventRecord,

  now: Date = new Date(),
): boolean {
  return (
    !event.legacyHistorical &&

    event.status ===
      EventStatus.PUBLISHED &&

    event.deliveryMode === 'ONLINE' &&

    event.startsAt !== null &&

    !hasEventEnded(
      event,
      now,
    )
  );
}
private getManagementBlockers(
  event: ManagementEventRecord,

  submissionErrors: string[],
): string[] {
  if (
    event.status === EventStatus.PUBLISHED ||

    event.status === EventStatus.CANCELLED ||

    event.legacyHistorical
  ) {
    return [];
  }

  const blockers = new Set<string>();

  if (submissionErrors.length > 0) {
    blockers.add(
      'EVENT_VALIDATION_FAILED',
    );
  }

  for (const invitation of event.collaborators) {
    if (invitation.status === 'DECLINED') {
      blockers.add(
        `COLLABORATION_DECLINED:${invitation.clubId}`,
      );

      continue;
    }

    if (
      invitation.status !== 'ACCEPTED' ||

      invitation.acceptedRevision !==
        event.revision
    ) {
      blockers.add(
        `COLLABORATION_PENDING:${invitation.clubId}`,
      );
    }
  }

  const clubs = [
    event.club,

    ...event.collaborators.map(
      item => item.club,
    ),
  ];

  for (const club of clubs) {
    if (club.status !== 'ACTIVE') {
      blockers.add(
        `CLUB_ARCHIVED:${club.id}`,
      );
    }

    if (
      !club.supervisor ||

      club.supervisor.account.role !==
        'SUPERVISOR' ||

      club.supervisor.account.status !==
        'ACTIVE'
    ) {
      blockers.add(
        `SUPERVISOR_REQUIRED:${club.id}`,
      );
    }
  }
if (
  event.status ===
    EventStatus.PENDING_APPROVAL &&

  blockers.size === 0
) {
  const grouped = new Map<
    string,
    {
      reviewerKey: string;

      reviewerType: 'SUPERVISOR';

      supervisorId: string;

      reviewerAccountId: string;

      coveredClubIds: string[];
    }
  >();

  for (const club of clubs) {
    const supervisor =
      club.supervisor!;

    const existing =
      grouped.get(supervisor.id);

    if (existing) {
      existing.coveredClubIds.push(
        club.id,
      );
    } else {
      grouped.set(
        supervisor.id,

        {
          reviewerKey:
            `SUPERVISOR:${supervisor.id}`,

          reviewerType:
            'SUPERVISOR',

          supervisorId:
            supervisor.id,

          reviewerAccountId:
            supervisor.account.id,

          coveredClubIds: [
            club.id,
          ],
        },
      );
    }
  }

  const current =
    event.approvals.filter(
      approval =>
        approval.round ===
          event.approvalRound &&

        approval.revision ===
          event.revision &&

        approval.supersededAt === null,
    );

  const matches =
    eventReviewersMatch(
      [
        ...grouped.values(),

        {
          reviewerKey: 'DEANSHIP',

          reviewerType: 'DEANSHIP',

          supervisorId: null,

          reviewerAccountId: null,

          coveredClubIds:
            clubs.map(club => club.id),
        },
      ],

      current,
    );

  if (!matches) {
    blockers.add(
      'REVIEWER_ASSIGNMENTS_CHANGED',
    );
  }
}

  return [...blockers];
}

private formatManagementEvent(
  event: ManagementEventRecord,

  viewingClubId: string = event.clubId,

  staffViewer?: {
    accountId: string;

    role: 'SUPERVISOR' | 'DEANSHIP';
  },
) {
const isStaff =
  staffViewer !== undefined;

const isOrganizer =
  !isStaff &&

  viewingClubId === event.clubId;

const canViewFullReviewInformation =
  isOrganizer || isStaff;

  const ownInvitation =
    event.collaborators.find(
      item => item.clubId === viewingClubId,
    );
const canViewMeetingLink =
  isOrganizer ||

  isStaff ||

  (
    ownInvitation?.status === 'ACCEPTED' &&

    ownInvitation.acceptedRevision ===
      event.revision
  );
const canRespond =
  !isOrganizer &&

!isStaff &&

  !event.legacyHistorical &&

  (
    event.status === EventStatus.DRAFT ||

    event.status === EventStatus.REJECTED ||

    event.status ===
      EventStatus.AWAITING_COLLABORATORS
  ) &&

  ownInvitation?.status ===
    EventCollaborationStatus.PENDING;
const {
  _count,
  eligibleFaculties,
  eligibleMajors,
  collaborators,
  approvals,
  ...content
} = event;

const isEditable =
  this.isEditableProposal(event);

  const canDelete =
    event.status === EventStatus.DRAFT &&
    event.approvalRound === 0 &&
event.submittedAt === null &&
event.publishedAt === null &&
_count.approvals === 0 &&
    _count.registrations === 0 &&
    !event.legacyHistorical;

    const submissionErrors =
  getEventSubmissionErrors({
    ...event,

    eligibleFacultyIds:
      eligibleFaculties.map(
        (item) => item.facultyId,
      ),

    eligibleMajorIds:
      eligibleMajors.map(
        (item) => item.majorId,
      ),
  });

  const blockers =
  this.getManagementBlockers(
    event,

    submissionErrors,
  );

const ownStaffApproval =
  staffViewer
    ? event.approvals.find(
        item =>
          item.round ===
            event.approvalRound &&

          item.revision ===
            event.revision &&

          item.supersededAt === null &&

          item.status === 'PENDING' &&

          (
            staffViewer.role === 'DEANSHIP'
              ? item.reviewerType === 'DEANSHIP'
              : item.reviewerType === 'SUPERVISOR' &&
                item.reviewerAccountId ===
                  staffViewer.accountId
          ),
      )
    : undefined;

const canMakeStaffDecision =
  isStaff &&

  !event.legacyHistorical &&

  event.status ===
    EventStatus.PENDING_APPROVAL &&

  ownStaffApproval !== undefined &&

  blockers.length === 0;

const currentApprovals =
  approvals.filter(
    approval =>
      approval.round ===
        event.approvalRound &&

      approval.revision ===
        event.revision &&

      (
        event.status === EventStatus.REJECTED ||

        approval.supersededAt === null
      ),
  );

const collaborationConsentComplete =
  collaborators.every(
    item =>
      item.status ===
        EventCollaborationStatus.ACCEPTED &&

      item.acceptedRevision ===
        event.revision,
  );

  return {
    ...content,
    meetingLink:
  canViewMeetingLink
    ? event.meetingLink
    : null,

createdByAccountId:
  isOrganizer
    ? event.createdByAccountId
    : null,

legacyReviewNote:
  canViewFullReviewInformation
    ? event.legacyReviewNote
    : null,
    
    club: {
  id: event.club.id,

  name: event.club.name,

  logoUrl: event.club.logoUrl,

  classification:
    event.club.classification,

  status: event.club.status,

  supervisor:
    event.club.supervisor
      ? {
          id:
            event.club.supervisor.id,

          fullName:
            event.club.supervisor.fullName,
        }
      : null,
},

blockers,

    memberFee: event.memberFee.toFixed(2),

    nonMemberFee: event.nonMemberFee.toFixed(2),

    eligibleFacultyIds:
      eligibleFaculties.map(
        (item) => item.facultyId,
      ),

    eligibleMajorIds:
      eligibleMajors.map(
        (item) => item.majorId,
      ),

    eligibleFaculties:
      eligibleFaculties.map(
        (item) => item.faculty,
      ),

    eligibleMajors:
      eligibleMajors.map(
        (item) => item.major,
      ),

collaborators: collaborators.map(
  (item) => ({
    id: item.id,

    clubId: item.clubId,

    club: {
  id: item.club.id,

  name: item.club.name,

  logoUrl: item.club.logoUrl,

  status: item.club.status,

  supervisor:
    item.club.supervisor
      ? {
          id:
            item.club.supervisor.id,

          fullName:
            item.club.supervisor.fullName,
        }
      : null,
},

    status: item.status,

    acceptedRevision: item.acceptedRevision,

invitedByAccountId:
  isOrganizer
    ? item.invitedByAccountId
    : null,

respondedByAccountId:
  isOrganizer ||
  item.clubId === viewingClubId
    ? item.respondedByAccountId
    : null,

respondedAt:
  isOrganizer ||
  item.clubId === viewingClubId
    ? item.respondedAt
    : null,

responseNote:
  isOrganizer ||
  item.clubId === viewingClubId
    ? item.responseNote
    : null,

    consentCurrent:
      item.status ===
        EventCollaborationStatus.ACCEPTED &&

      item.acceptedRevision ===
        event.revision,
  }),
),
submissionErrors,
managementRole:
  staffViewer
    ? staffViewer.role
    : isOrganizer
      ? 'ORGANIZER'
      : 'COLLABORATOR',

invitationStatus:
  isStaff
    ? null
    : ownInvitation?.status ?? null,

  approvalSummary: {
  round: event.approvalRound,

  required:
    currentApprovals.length,

  approved:
    currentApprovals.filter(
      item => item.status === 'APPROVED',
    ).length,

  pending:
    currentApprovals.filter(
      item => item.status === 'PENDING',
    ).length,

  rejected:
    currentApprovals.filter(
      item => item.status === 'REJECTED',
    ).length,
},

currentApprovals:
  currentApprovals.map(
    approval => ({
      ...approval,

      reviewerDisplayName:
        approval.reviewerType === 'DEANSHIP'
          ? 'Deanship of Student Affairs'
          : approval.supervisor?.fullName ??
            'Supervisor',

      note:
        canViewFullReviewInformation
          ? approval.note
          : null,

      reviewerAccountId:
        isOrganizer ||

        (
          staffViewer !== undefined &&

          approval.reviewerAccountId ===
            staffViewer.accountId
        )
          ? approval.reviewerAccountId
          : null,
    }),
  ),

permissions: {
  canEdit:
    isOrganizer && isEditable,

  canDelete:
    isOrganizer && canDelete,

canSubmit:
  isOrganizer &&

  this.isEditableProposal(event) &&

  submissionErrors.length === 0 &&

  collaborationConsentComplete &&

  blockers.every(
    blocker =>
      blocker ===
        'REVIEWER_ASSIGNMENTS_CHANGED',
  ) &&

  (
    event.status !==
      EventStatus.PENDING_APPROVAL ||

    blockers.includes(
      'REVIEWER_ASSIGNMENTS_CHANGED',
    )
  ),

  canRespond,

      canUpdateMeetingLink:
  isOrganizer &&

  this.canUpdatePublishedMeetingLink(
    event,
  ),

canApprove:
  canMakeStaffDecision,

canReject:
  canMakeStaffDecision,
    },
  };
}

  private async validateAcademicReferences(
    db: Prisma.TransactionClient,

    facultyIds: string[],

    majorIds: string[],
  ) {
    const facultyCount = await db.faculty.count({
      where: {
        id: {
          in: facultyIds,
        },
      },
    });

    if (facultyCount !== facultyIds.length) {
      throw new BadRequestException(
        'One or more selected faculties are invalid.',
      );
    }

    const majorCount = await db.major.count({
      where: {
        id: {
          in: majorIds,
        },
      },
    });

    if (majorCount !== majorIds.length) {
      throw new BadRequestException(
        'One or more selected majors are invalid.',
      );
    }
  }

private async lockEvent(
  tx: Prisma.TransactionClient,

  eventId: string,

  additionalClubIds: readonly string[] = [],
) {
  await lockEventWithClubs(
    tx,

    eventId,

    additionalClubIds,
  );

  const event = await tx.event.findUnique({
    where: {
      id: eventId,
    },

    include: managementEventInclude,
  });

  if (!event) {
    throw new NotFoundException(
      'Event not found.',
    );
  }

  return event;
}

private async lockManagedEvent(
  tx: Prisma.TransactionClient,

  eventId: string,

  accountId: string,

  additionalClubIds: readonly string[] = [],
) {
  const event = await this.lockEvent(
    tx,

    eventId,

    additionalClubIds,
  );

  await this.clubAdminAssignments.assertCanManageClub(
    event.clubId,

    accountId,

    tx,
  );

  return event;
}
private assertExpectedRevision(
  event: ManagementEventRecord,

  expectedRevision: number,
) {
  if (event.revision !== expectedRevision) {
    throw new ConflictException({
      code: 'STALE_EVENT_REVISION',

      message:
        'This event has changed. Refresh it before continuing.',

      currentRevision: event.revision,
    });
  }
}

private hasContentChanged(
  event: ManagementEventRecord,

  content: ReturnType<typeof normalizeEventContent>,

  facultyIds: string[],

  majorIds: string[],
): boolean {
  const sameValue = (
    previous: unknown,

    next: unknown,
  ): boolean => {
    if (
      previous instanceof Date &&
      next instanceof Date
    ) {
      return (
        previous.getTime() === next.getTime()
      );
    }

    if (
      Prisma.Decimal.isDecimal(previous) &&
      Prisma.Decimal.isDecimal(next)
    ) {
      return previous.equals(next);
    }

    return previous === next;
  };

  const contentChanged = (
    Object.keys(content) as Array<
      keyof typeof content
    >
  ).some((key) =>
    !sameValue(
      event[key],

      content[key],
    ),
  );

  const sameIds = (
    previous: string[],

    next: string[],
  ) => {
    const a = [...previous].sort();
    const b = [...next].sort();

    return (
      a.length === b.length &&

      a.every(
        (id, index) => id === b[index],
      )
    );
  };

  const facultiesChanged = !sameIds(
    event.eligibleFaculties.map(
      (item) => item.facultyId,
    ),

    facultyIds,
  );

  const majorsChanged = !sameIds(
    event.eligibleMajors.map(
      (item) => item.majorId,
    ),

    majorIds,
  );

  return (
    contentChanged ||

    facultiesChanged ||

    majorsChanged
  );
}

private assertCanChangeCollaborators(
  event: ManagementEventRecord,
): void {
  if (!this.isEditableProposal(event)) {
    throw new ConflictException({
      code: 'EVENT_NOT_EDITABLE',

      message:
        'Collaborating clubs cannot be changed in the current event state.',
    });
  }
}

private async invalidateCollaborationConsent(
  tx: Prisma.TransactionClient,

  eventId: string,
): Promise<void> {
  await tx.eventClub.updateMany({
    where: {
      eventId,

      status: EventCollaborationStatus.ACCEPTED,
    },

    data: {
      status: EventCollaborationStatus.PENDING,

      acceptedRevision: null,

      respondedByAccountId: null,

      respondedAt: null,

      responseNote: null,
    },
  });
}

private async reviseAfterCollaborationChange(
  tx: Prisma.TransactionClient,

  event: ManagementEventRecord,
) {
  const retainSubmissionIntent =
    this.hasSubmissionIntent(event);

  if (
    retainSubmissionIntent &&

    event.approvalRound > 0
  ) {
    await supersedeEventApprovalRound(
      tx,

      event.id,

      event.approvalRound,
    );
  }

  await this.invalidateCollaborationConsent(
    tx,

    event.id,
  );

  const updated =
    await tx.event.update({
      where: {
        id: event.id,
      },

      data: {
        revision: {
          increment: 1,
        },

        status:
          retainSubmissionIntent
            ? EventStatus.AWAITING_COLLABORATORS
            : EventStatus.DRAFT,

        submittedAt:
          retainSubmissionIntent
            ? event.submittedAt
            : null,
      },

      include:
        managementEventInclude,
    });

  const resumed =
    await this.resumeSubmittedProposal(
      tx,

      updated,
    );

  return this.formatManagementEvent(
    resumed,
  );
}

private assertCurrentCollaborationConsent(
  event: ManagementEventRecord,
): void {
  const declined =
    event.collaborators.filter(
      item =>
        item.status ===
          EventCollaborationStatus.DECLINED,
    );

  if (declined.length > 0) {
    throw new ConflictException({
      code: 'COLLABORATION_DECLINED',

      message:
        'Declined collaborations must be removed or reinvited before submission.',

      clubIds:
        declined.map(item => item.clubId),
    });
  }

  const missingConsent =
    event.collaborators.filter(
      item =>
        item.status !==
          EventCollaborationStatus.ACCEPTED ||

        item.acceptedRevision !==
          event.revision,
    );

  if (missingConsent.length > 0) {
    throw new ConflictException({
      code: 'COLLABORATION_PENDING',

      message:
        'All collaborating clubs must accept the current proposal before submission.',

      clubIds:
        missingConsent.map(
          item => item.clubId,
        ),
    });
  }
}
private async openApprovalRound(
  tx: Prisma.TransactionClient,

  event: ManagementEventRecord,
) {
  this.assertCurrentCollaborationConsent(
    event,
  );

  const participatingClubIds = [
    event.clubId,

    ...event.collaborators.map(
      item => item.clubId,
    ),
  ];

  const reviewers =
    await resolveRequiredEventReviewers(
      tx,

      participatingClubIds,
    );

  // Validate after acquiring club locks
  // so waiting for a lock cannot bypass
  // the registration deadline.

  const now = new Date();

  assertEventReadyForSubmission(
    {
      ...event,

      eligibleFacultyIds:
        event.eligibleFaculties.map(
          item => item.facultyId,
        ),

      eligibleMajorIds:
        event.eligibleMajors.map(
          item => item.majorId,
        ),
    },

    now,
  );

  const nextRound =
    event.approvalRound + 1;

  const snapshot =
    createEventProposalSnapshot(
      event,
    );

await createEventApprovalRound(
  tx,

  event.id,

  event.revision,

  nextRound,

  reviewers,

  snapshot,
);

  return tx.event.update({
    where: {
      id: event.id,
    },

    data: {
      status:
        EventStatus.PENDING_APPROVAL,

      approvalRound:
        nextRound,

      submittedAt:
        event.submittedAt ?? now,
    },

    include:
      managementEventInclude,
  });
}
private async resumeSubmittedProposal(
  tx: Prisma.TransactionClient,

  event: ManagementEventRecord,
) {
  if (
    event.status !==
      EventStatus.AWAITING_COLLABORATORS ||

    event.submittedAt === null
  ) {
    return event;
  }

  const consentComplete =
    event.collaborators.every(
      item =>
        item.status ===
          EventCollaborationStatus.ACCEPTED &&

        item.acceptedRevision ===
          event.revision,
    );

  if (!consentComplete) {
    return event;
  }

  try {
    return await this.openApprovalRound(
      tx,

      event,
    );
  } catch (error) {
    if (
      error instanceof BadRequestException ||

      error instanceof ConflictException
    ) {
      // Retain submission intent and the
      // successful collaboration responses.
      //
      // The organizer must resolve the blocker
      // before staff approval can resume.

      return event;
    }

    throw error;
  }
}

  async createDraft(
    accountId: string,

    dto: CreateEventDto,
  ) {
    return this.prisma.$transaction(async (tx) => {
      await this.clubAdminAssignments.assertCanManageClub(
        dto.organizerClubId,
        accountId,
        tx,
      );

      const content = normalizeEventContent(dto);
if (
  !content.issuesCertificate &&
  dto.certificateConfiguration != null
) {
  throw new BadRequestException({
    code: 'CERTIFICATE_CONFIGURATION_NOT_APPLICABLE',

    message:
      'Certificate configuration requires a certificate-enabled event.',
  });
}

const certificateConfiguration =
  content.issuesCertificate
    ? normalizeCertificateConfiguration(
        dto.certificateConfiguration ??
          createDefaultCertificateConfiguration(),
      )
    : null;
      await this.validateAcademicReferences(
        tx,
        dto.eligibleFacultyIds,
        dto.eligibleMajorIds,
      );

     const event = await tx.event.create({
  data: {
    ...content,

    certificateConfiguration:
      certificateConfiguration === null
        ? Prisma.DbNull
        : {
            ...certificateConfiguration,
          },

    clubId: dto.organizerClubId,

          createdByAccountId: accountId,

          status: EventStatus.DRAFT,

          currency: 'ILS',

          revision: 1,

          approvalRound: 0,

          legacyHistorical: false,

          eligibleFaculties: {
            create: dto.eligibleFacultyIds.map(
              (facultyId) => ({
                facultyId,
              }),
            ),
          },

          eligibleMajors: {
            create: dto.eligibleMajorIds.map(
              (majorId) => ({
                majorId,
              }),
            ),
          },
        },

        include: managementEventInclude,
      });

      return this.formatManagementEvent(event);
    });
  }
  async findManagedEvents(
  clubId: string,

  accountId: string,

  query: EventManagementQueryDto,
) {
  return this.prisma.$transaction(async (tx) => {
   const account = await tx.account.findUnique({
  where: {
    id: accountId,
  },
  select: {
    id: true,
    role: true,
    status: true,
  },
});

if (!account || account.status !== 'ACTIVE') {
  throw new ForbiddenException(
    'An active account is required.',
  );
}

const isStaff =
  account.role === 'SUPERVISOR' ||
  account.role === 'DEANSHIP';

if (account.role === 'STUDENT') {
  await this.clubAdminAssignments.assertCanManageClub(
    clubId,
    accountId,
    tx,
  );
} else if (account.role === 'SUPERVISOR') {
  const supervisedClub = await tx.club.findFirst({
    where: {
      id: clubId,
      status: 'ACTIVE',
      supervisor: {
        accountId,
      },
    },
    select: {
      id: true,
    },
  });

  if (!supervisedClub) {
    throw new ForbiddenException(
      'You do not supervise this active club.',
    );
  }
} else if (account.role === 'DEANSHIP') {
  const club = await tx.club.findUnique({
    where: {
      id: clubId,
    },
    select: {
      id: true,
    },
  });

  if (!club) {
    throw new NotFoundException(
      'Club not found.',
    );
  }
} else {
  throw new ForbiddenException(
    'You are not authorized to view these events.',
  );
}

    const page = query.page ?? 1;
    const limit = query.limit ?? 20;

const where: Prisma.EventWhereInput = {
  OR: [
    {
      clubId,
    },
    {
      collaborators: {
        some: {
          clubId,

          ...(isStaff
            ? {
                status: 'ACCEPTED' as const,
              }
            : {}),
        },
      },
    },
  ],

  ...(isStaff
    ? {
        status: {
          in: [
            EventStatus.PUBLISHED,
            EventStatus.CANCELLED,
          ],
        },
      }
    : {}),

  ...(query.status
    ? {
        AND: [
          {
            status: query.status,
          },
        ],
      }
    : {}),
};

if (isStaff) {
  const acceptedCollaborations = await tx.eventClub.findMany({
    where: {
      clubId,
      status: 'ACCEPTED',
      acceptedRevision: {
        not: null,
      },
      event: {
        status: {
          in: [
            EventStatus.PUBLISHED,
            EventStatus.CANCELLED,
          ],
        },
      },
    },

    select: {
      eventId: true,
      acceptedRevision: true,

      event: {
        select: {
          revision: true,
        },
      },
    },
  });

  const acceptedEventIds = acceptedCollaborations
    .filter(
      collaboration =>
        collaboration.acceptedRevision ===
        collaboration.event.revision,
    )
    .map(collaboration => collaboration.eventId);

  where.AND = [
    ...(query.status
      ? [{ status: query.status }]
      : []),

    {
      OR: [
        {
          clubId,
        },
        {
          id: {
            in: acceptedEventIds,
          },
        },
      ],
    },
  ];
}
    const total = await tx.event.count({
      where,
    });

    const events = await tx.event.findMany({
      where,

      include: managementEventInclude,

      orderBy: [
        {
          updatedAt: 'desc',
        },
        {
          id: 'asc',
        },
      ],

      skip: (page - 1) * limit,

      take: limit,
    });

   const publishedEvents = events.filter(
  event =>
    event.status === EventStatus.PUBLISHED ||
    event.status === EventStatus.CANCELLED,
);

const registrationCounts =
  publishedEvents.length > 0
    ? await tx.eventRegistration.groupBy({
        by: ['eventId'],

        where: {
          eventId: {
            in: publishedEvents.map(
              event => event.id,
            ),
          },

          participationType: 'ATTENDEE',

          status: 'CONFIRMED',
        },

        _count: {
          _all: true,
        },
      })
    : [];

const confirmedCounts = new Map(
  registrationCounts.map(row => [
    row.eventId,
    row._count._all,
  ]),
);

return {
  items: events.map(event => ({
   ...this.formatManagementEvent(
  event,
  isStaff ? event.clubId : clubId,

  account.role === 'DEANSHIP'
    ? {
        accountId: account.id,
        role: 'DEANSHIP',
      }
    : account.role === 'SUPERVISOR'
      ? {
          accountId: account.id,
          role: 'SUPERVISOR',
        }
      : undefined,
),

    confirmedAttendeeCount:
      event.status === EventStatus.PUBLISHED ||
      event.status === EventStatus.CANCELLED
        ? confirmedCounts.get(event.id) ?? 0
        : null,
  })),

  total,
  page,
  limit,
};
  }, {
  isolationLevel:
    Prisma.TransactionIsolationLevel.RepeatableRead,
});

}

async findManagedEvent(
  eventId: string,

  accountId: string,
) {
  return this.prisma.$transaction(async (tx) => {
    const event =
      await tx.event.findUnique({
        where: {
          id: eventId,
        },

        include:
          managementEventInclude,
      });

    if (!event) {
      throw new NotFoundException(
        'Event not found.',
      );
    }
const account =
  await tx.account.findUnique({
    where: {
      id: accountId,
    },

    select: {
      id: true,

      role: true,

      status: true,
    },
  });

if (
  !account ||

  account.status !== 'ACTIVE'
) {
  throw new ForbiddenException(
    'An active account is required.',
  );
}

if (account.role === 'DEANSHIP') {
  return this.formatManagementEvent(
    event,

    event.clubId,

    {
      accountId: account.id,

      role: 'DEANSHIP',
    },
  );
}

if (account.role === 'SUPERVISOR') {
  const supervisesOrganizer =
    event.club.status === 'ACTIVE' &&

    event.club.supervisor?.account.id ===
      account.id;

  const supervisesCollaborator =
    event.collaborators.some(
      invitation =>
        invitation.status === 'ACCEPTED' &&

        invitation.acceptedRevision ===
          event.revision &&

        invitation.club.status === 'ACTIVE' &&

        invitation.club.supervisor?.account.id ===
          account.id,
    );

  if (
    !supervisesOrganizer &&

    !supervisesCollaborator
  ) {
    throw new ForbiddenException(
      'You do not supervise a participating club in this event.',
    );
  }

  return this.formatManagementEvent(
    event,

    event.clubId,

    {
      accountId: account.id,

      role: 'SUPERVISOR',
    },
  );
}

if (account.role !== 'STUDENT') {
  throw new ForbiddenException(
    'Event management access is forbidden.',
  );
}
    const allowedClubIds = [
      event.clubId,

      ...event.collaborators.map(
        item => item.clubId,
      ),
    ];

    for (const clubId of allowedClubIds) {
      try {
        await this.clubAdminAssignments.assertCanManageClub(
          clubId,

          accountId,

          tx,
        );

        return this.formatManagementEvent(
          event,

          clubId,
        );
      } catch (error) {
        if (
          !(error instanceof ForbiddenException)
        ) {
          throw error;
        }
      }
    }

    throw new ForbiddenException(
      'You do not have management access to this event.',
    );
  });
}

async saveEvent(
  eventId: string,

  accountId: string,

  dto: SaveEventDto,
) {
  return this.prisma.$transaction(async (tx) => {
    const event = await this.lockManagedEvent(
      tx,
      eventId,
      accountId,
    );

    this.assertExpectedRevision(
      event,
      dto.expectedRevision,
    );

if (!this.isEditableProposal(event)) {
      throw new ConflictException({
        code: 'EVENT_NOT_EDITABLE',

        message:
          'This event cannot currently be edited.',
      });
    }

    const content =
      normalizeEventContent(dto);

     if (
  event.certificatesIssuedAt !== null &&
  event.issuesCertificate !==
    content.issuesCertificate
) {
  throw new ConflictException({
    code: 'CERTIFICATE_CONFIGURATION_LOCKED',

    message:
      'The certificate setting cannot be changed after certificate issuance.',
  });
}

const certificateConfiguration =
  event.certificatesIssuedAt === null
    ? resolveEventCertificateConfiguration(
        content.issuesCertificate,

        event.certificateConfiguration,
      )
    : undefined;

    await this.validateAcademicReferences(
      tx,
      dto.eligibleFacultyIds,
      dto.eligibleMajorIds,
    );

    const changed = this.hasContentChanged(
      event,

      content,

      dto.eligibleFacultyIds,

      dto.eligibleMajorIds,
    );

if (!changed) {
  return this.formatManagementEvent(
    event,
  );
}

const retainSubmissionIntent =
  this.hasSubmissionIntent(event);

if (
  retainSubmissionIntent &&

  event.approvalRound > 0
) {
  await supersedeEventApprovalRound(
    tx,

    eventId,

    event.approvalRound,
  );
}

await this.invalidateCollaborationConsent(
  tx,

  eventId,
);

const updated = await tx.event.update({
      where: {
        id: eventId,
      },

      data: {
        ...content,

       ...(certificateConfiguration === undefined
  ? {}
  : {
      certificateConfiguration:
        certificateConfiguration === null
          ? Prisma.DbNull
          : {
              ...certificateConfiguration,
            },
    }),

        revision: {
          increment: 1,
        },

 status:
  retainSubmissionIntent
    ? EventStatus.AWAITING_COLLABORATORS
    : EventStatus.DRAFT,

submittedAt:
  retainSubmissionIntent
    ? event.submittedAt
    : null,

        eligibleFaculties: {
          deleteMany: {},

          create:
            dto.eligibleFacultyIds.map(
              (facultyId) => ({
                facultyId,
              }),
            ),
        },

        eligibleMajors: {
          deleteMany: {},

          create:
            dto.eligibleMajorIds.map(
              (majorId) => ({
                majorId,
              }),
            ),
        },
      },

      include: managementEventInclude,
    });

const resumed =
  await this.resumeSubmittedProposal(
    tx,

    updated,
  );

return this.formatManagementEvent(
  resumed,
);
  });
}
async deleteDraft(
  eventId: string,

  accountId: string,

  expectedRevision: number,
): Promise<void> {
  await this.prisma.$transaction(async (tx) => {
    const event = await this.lockManagedEvent(
      tx,
      eventId,
      accountId,
    );

    this.assertExpectedRevision(
      event,
      expectedRevision,
    );

    const canDelete =
      event.status === EventStatus.DRAFT &&

      event.approvalRound === 0 &&

      event.submittedAt === null &&

      event.publishedAt === null &&

      event._count.approvals === 0 &&

      event._count.registrations === 0 &&

      !event.legacyHistorical;

    if (!canDelete) {
      throw new ConflictException({
        code: 'EVENT_NOT_DELETABLE',

        message:
          'Only never-submitted drafts without registration or approval history can be deleted.',
      });
    }

    await tx.eventEligibleFaculty.deleteMany({
      where: {
        eventId,
      },
    });

    await tx.eventEligibleMajor.deleteMany({
      where: {
        eventId,
      },
    });

    await tx.eventClub.deleteMany({
      where: {
        eventId,
      },
    });

    await tx.event.delete({
      where: {
        id: eventId,
      },
    });
  });
}

async inviteClub(
  eventId: string,

  accountId: string,

  dto: InviteEventClubDto,
) {
  return this.prisma.$transaction(async (tx) => {
   const event = await this.lockManagedEvent(
  tx,

  eventId,

  accountId,

  [dto.clubId],
);

    this.assertExpectedRevision(
      event,

      dto.expectedRevision,
    );

    this.assertCanChangeCollaborators(
      event,
    );

    if (dto.clubId === event.clubId) {
      throw new BadRequestException(
        'The organizer cannot invite itself as a collaborating club.',
      );
    }

    const targetClub = await tx.club.findUnique({
      where: {
        id: dto.clubId,
      },

      select: {
        id: true,

        status: true,
      },
    });

    if (!targetClub) {
      throw new NotFoundException(
        'Collaborating club not found.',
      );
    }

    if (targetClub.status !== 'ACTIVE') {
      throw new BadRequestException(
        'Only active clubs can be invited to collaborate.',
      );
    }

    const existing = await tx.eventClub.findUnique({
      where: {
        eventId_clubId: {
          eventId,

          clubId: dto.clubId,
        },
      },
    });

    if (existing) {
      if (
        existing.status !==
        EventCollaborationStatus.DECLINED
      ) {
        throw new ConflictException({
          code: 'COLLABORATION_ALREADY_EXISTS',

          message:
            'This club already has a collaboration invitation.',
        });
      }

      // Explicitly reinvite a previously declined club.
      await tx.eventClub.update({
        where: {
          id: existing.id,
        },

        data: {
          status:
            EventCollaborationStatus.PENDING,

          invitedByAccountId: accountId,

          respondedByAccountId: null,

          respondedAt: null,

          acceptedRevision: null,

          responseNote: null,
        },
      });
    } else {
      await tx.eventClub.create({
        data: {
          eventId,

          clubId: dto.clubId,

          invitedByAccountId: accountId,

          status:
            EventCollaborationStatus.PENDING,
        },
      });
    }

return this.reviseAfterCollaborationChange(
  tx,

  event,
);
  });
}
async removeCollaboratingClub(
  eventId: string,

  clubId: string,

  accountId: string,

  expectedRevision: number,
) {
  return this.prisma.$transaction(async (tx) => {
    const event = await this.lockManagedEvent(
      tx,

      eventId,

      accountId,
    );

    this.assertExpectedRevision(
      event,

      expectedRevision,
    );

    this.assertCanChangeCollaborators(
      event,
    );

    if (clubId === event.clubId) {
      throw new BadRequestException(
        'The primary organizer cannot be removed.',
      );
    }

    const invitation =
      await tx.eventClub.findUnique({
        where: {
          eventId_clubId: {
            eventId,

            clubId,
          },
        },
      });

    if (!invitation) {
      throw new NotFoundException(
        'Collaboration invitation not found.',
      );
    }

    await tx.eventClub.delete({
      where: {
        id: invitation.id,
      },
    });

    return this.reviseAfterCollaborationChange(
      tx,

      event,
    );
  });
}
async respondToInvitation(
  eventId: string,

  clubId: string,

  accountId: string,

  expectedRevision: number,

  decision: 'ACCEPTED' | 'DECLINED',

  note?: string | null,
) {
  return this.prisma.$transaction(async (tx) => {
    const event = await this.lockEvent(
      tx,

      eventId,
    );

    await this.clubAdminAssignments.assertCanManageClub(
      clubId,

      accountId,

      tx,
    );

    const invitation =
      await tx.eventClub.findUnique({
        where: {
          eventId_clubId: {
            eventId,

            clubId,
          },
        },
      });

    if (!invitation) {
      throw new NotFoundException(
        'Collaboration invitation not found.',
      );
    }

    this.assertExpectedRevision(
      event,

      expectedRevision,
    );



    const normalizedNote =
      decision === 'DECLINED'
        ? note?.trim() || null
        : null;

    // Repeating the same decision must not
    // overwrite the original actor or timestamp.

    if (
      invitation.status === decision &&

      (
        decision === 'DECLINED' ||

        invitation.acceptedRevision ===
          event.revision
      )
    ) {
      return this.formatManagementEvent(
        event,

        clubId,
      );
    }
    if (
  event.legacyHistorical ||

  (
    event.status !== EventStatus.DRAFT &&

    event.status !== EventStatus.REJECTED &&

    event.status !==
      EventStatus.AWAITING_COLLABORATORS
  )
) {
  throw new ConflictException({
    code: 'INVITATION_NOT_RESPONDABLE',

    message:
      'This collaboration invitation cannot currently be answered.',
  });
}

    if (
      invitation.status !==
      EventCollaborationStatus.PENDING
    ) {
      throw new ConflictException({
        code: 'ALREADY_DECIDED',

        message:
          'This invitation has already been answered.',
      });
    }

    await tx.eventClub.update({
      where: {
        id: invitation.id,
      },

      data: {
        status: decision,

        respondedByAccountId:
          accountId,

        respondedAt: new Date(),

        acceptedRevision:
          decision === 'ACCEPTED'
            ? event.revision
            : null,

        responseNote:
          normalizedNote,
      },
    });

    const updated =
      await tx.event.findUniqueOrThrow({
        where: {
          id: eventId,
        },

        include:
          managementEventInclude,
      });

const resumed =
  await this.resumeSubmittedProposal(
    tx,

    updated,
  );

return this.formatManagementEvent(
  resumed,

  clubId,
);
  });
}
async findClubInvitations(
  clubId: string,

  accountId: string,

  query: EventInvitationQueryDto,
) {
  return this.prisma.$transaction(async (tx) => {
    await this.clubAdminAssignments.assertCanManageClub(
      clubId,

      accountId,

      tx,
    );

    const page = query.page ?? 1;

    const limit = query.limit ?? 20;

    const where: Prisma.EventClubWhereInput = {
      clubId,

      ...(query.status
        ? {
            status: query.status,
          }
        : {}),
    };

    const total =
      await tx.eventClub.count({
        where,
      });

    const invitations =
      await tx.eventClub.findMany({
        where,

        include: {
          event: {
            include:
              managementEventInclude,
          },
        },

        orderBy: [
          {
            updatedAt: 'desc',
          },

          {
            id: 'asc',
          },
        ],

        skip:
          (page - 1) * limit,

        take: limit,
      });

    return {
      items: invitations.map(
        invitation => ({
          id: invitation.id,

          clubId:
            invitation.clubId,

          status:
            invitation.status,

          acceptedRevision:
            invitation.acceptedRevision,

          respondedAt:
            invitation.respondedAt,

          responseNote:
            invitation.responseNote,

          createdAt:
            invitation.createdAt,

          updatedAt:
            invitation.updatedAt,

          event:
            this.formatManagementEvent(
              invitation.event,

              clubId,
            ),
        }),
      ),

      total,

      page,

      limit,
    };
  });
}

private async refreshPendingApprovalRound(
  tx: Prisma.TransactionClient,

  event: ManagementEventRecord,
) {
  try {
    this.assertCurrentCollaborationConsent(
      event,
    );

    const reviewers =
      await resolveRequiredEventReviewers(
        tx,

        [
          event.clubId,

          ...event.collaborators.map(
            item => item.clubId,
          ),
        ],
      );

    const current =
      event.approvals.filter(
        item =>
          item.round ===
            event.approvalRound &&

          item.revision ===
            event.revision &&

          item.supersededAt === null,
      );

    if (
      eventReviewersMatch(
        reviewers,

        current,
      )
    ) {
      return this.formatManagementEvent(
        event,
      );
    }

    await supersedeEventApprovalRound(
      tx,

      event.id,

      event.approvalRound,
    );

    const updated =
      await tx.event.update({
        where: {
          id: event.id,
        },

        data: {
          status:
            EventStatus.AWAITING_COLLABORATORS,
        },

        include:
          managementEventInclude,
      });

    const resumed =
      await this.resumeSubmittedProposal(
        tx,

        updated,
      );

    return this.formatManagementEvent(
      resumed,
    );
  } catch (error) {
    if (
      !(error instanceof ConflictException) &&

      !(error instanceof BadRequestException)
    ) {
      throw error;
    }

    await supersedeEventApprovalRound(
      tx,

      event.id,

      event.approvalRound,
    );

    const blocked =
      await tx.event.update({
        where: {
          id: event.id,
        },

        data: {
          status:
            EventStatus.AWAITING_COLLABORATORS,
        },

        include:
          managementEventInclude,
      });

    return this.formatManagementEvent(
      blocked,
    );
  }
}

async submitEvent(
  eventId: string,

  accountId: string,

  expectedRevision: number,
) {
  return this.prisma.$transaction(async (tx) => {
    const event =
      await this.lockManagedEvent(
        tx,

        eventId,

        accountId,
      );

    this.assertExpectedRevision(
      event,

      expectedRevision,
    );

    if (
  !event.legacyHistorical &&

  event.status ===
    EventStatus.PENDING_APPROVAL
) {
  return this.refreshPendingApprovalRound(
    tx,

    event,
  );
}

    if (
      event.legacyHistorical ||

      (
event.status !== EventStatus.DRAFT &&

event.status !== EventStatus.REJECTED &&

event.status !==
  EventStatus.AWAITING_COLLABORATORS
      )
    ) {
      throw new ConflictException({
        code: 'EVENT_NOT_SUBMITTABLE',

        message:
          'This event cannot be submitted in its current state.',
      });
    }

    const updated =
      await this.openApprovalRound(
        tx,

        event,
      );

    return this.formatManagementEvent(
      updated,
    );
  });
}


async updatePublishedMinorFields(
  eventId: string,

  accountId: string,

  dto: UpdatePublishedEventMinorDto,
) {
  const allowedKeys = [
    'expectedRevision',
    'expectedUpdatedAt',
    'title',
    'description',
    'imageUrl',
  ];

  if (
    !dto ||
    typeof dto !== 'object' ||
    Array.isArray(dto) ||
    Object.keys(dto).some(
      key => !allowedKeys.includes(key),
    )
  ) {
    throw new BadRequestException(
      'Only minor published-event fields may be edited.',
    );
  }

  return this.prisma.$transaction(
    async tx => {
      const event =
        await this.lockManagedEvent(
          tx,

          eventId,

          accountId,
        );

      this.assertExpectedRevision(
        event,

        dto.expectedRevision,
      );

      const expectedUpdatedAt =
        parseEventInstant(
          dto.expectedUpdatedAt,

          'expectedUpdatedAt',
        );

      if (
        !expectedUpdatedAt ||

        expectedUpdatedAt.getTime() !==
          event.updatedAt.getTime()
      ) {
        throw new ConflictException({
          code: 'STALE_EVENT_UPDATE',

          message:
            'The event has changed. Refresh before editing it.',

          currentUpdatedAt:
            event.updatedAt,
        });
      }

      const now =
        await getEventTransactionTime(
          tx,
        );

      if (
        event.status !==
          EventStatus.PUBLISHED ||

        event.legacyHistorical ||

        event.cancelledAt ||

        !event.startsAt ||

        hasEventEnded(
          event,
          now,
        )
      ) {
        throw new ConflictException({
          code: 'EVENT_NOT_EDITABLE',

          message:
            'Only active published events may receive minor corrections.',
        });
      }

      /*
       * Minor changes are blocked while
       * a submitted candidate is under review.
       *
       * This prevents a reviewed snapshot
       * from overwriting newer public content.
       */
      if (event.registrationFrozenAt) {
        throw new ConflictException({
          code: 'EVENT_REVISION_PENDING',

          message:
            'Minor edits are temporarily unavailable while a material revision is under review.',
        });
      }

      const data:
        Prisma.EventUpdateInput = {};

      if (dto.title !== undefined) {
        if (
          typeof dto.title !== 'string' ||

          dto.title.trim().length < 3 ||

          dto.title.trim().length > 70
        ) {
          throw new BadRequestException(
          'Event title must contain between 3 and 70 characters.'          );
        }

        const title =
          dto.title.trim();

        if (title !== event.title) {
          data.title = title;
        }
      }

      if (dto.description !== undefined) {
        if (
          typeof dto.description !== 'string' ||

          dto.description.trim().length < 20 ||

          dto.description.length > 10000
        ) {
          throw new BadRequestException(
            'Event description must contain between 20 and 10000 characters.',
          );
        }

        const description =
          dto.description.trim();

        if (
          description !==
            event.description
        ) {
          data.description =
            description;
        }
      }

      if (dto.imageUrl !== undefined) {
        if (
          dto.imageUrl !== null &&

          (
            typeof dto.imageUrl !==
              'string' ||

            dto.imageUrl.length > 2048
          )
        ) {
          throw new BadRequestException(
            'Invalid event image URL.',
          );
        }

        const imageUrl =
          dto.imageUrl?.trim() ||
          null;

        if (imageUrl) {
          if (imageUrl.startsWith('/')) {
            const match =
              imageUrl.match(
                /^\/api\/events\/images\/([^/]+)$/,
              );

            if (
              !match ||

              !isStoredImageFilename(
                match[1],
              )
            ) {
              throw new BadRequestException(
                'Invalid uploaded event image URL.',
              );
            }
          } else {
            let url: URL;

            try {
              url = new URL(imageUrl);
            } catch {
              throw new BadRequestException(
                'Invalid event image URL.',
              );
            }

            if (
              url.protocol !== 'https:' ||

              url.username ||

              url.password ||

              !url.hostname
            ) {
              throw new BadRequestException(
                'Event images must use valid HTTPS URLs without embedded credentials.',
              );
            }
          }
        }

        if (
          imageUrl !== event.imageUrl
        ) {
          data.imageUrl =
            imageUrl;
        }
      }

      /*
       * Preserve revision, approval round,
       * collaborator consent and registrations.
       */
      if (
        Object.keys(data).length === 0
      ) {
        return this.formatManagementEvent(
          event,
        );
      }

      data.updatedAt =
        new Date(
          Math.max(
            now.getTime(),

            event.updatedAt.getTime() + 1,
          ),
        );

      const updated =
        await tx.event.update({
          where: {
            id: eventId,
          },

          data,

          include:
            managementEventInclude,
        });

      return this.formatManagementEvent(
        updated,
      );
    },
  );
}


async updateMeetingLink(
  eventId: string,

  accountId: string,

  dto: UpdateEventMeetingLinkDto,
) {
  return this.prisma.$transaction(async tx => {
    const event =
      await this.lockManagedEvent(
        tx,

        eventId,

        accountId,
      );

    this.assertExpectedRevision(
      event,

      dto.expectedRevision,
    );

    const expectedUpdatedAt =
      parseEventInstant(
        dto.expectedUpdatedAt,

        'expectedUpdatedAt',
      );

    if (
      !expectedUpdatedAt ||

      expectedUpdatedAt.getTime() !==
        event.updatedAt.getTime()
    ) {
      throw new ConflictException({
        code: 'STALE_EVENT_UPDATE',

        message:
          'This event has changed. Refresh it before updating the meeting link.',

        currentUpdatedAt:
          event.updatedAt,
      });
    }

    if (
      !this.canUpdatePublishedMeetingLink(
        event,
      )
    ) {
      throw new ConflictException({
        code: 'MEETING_LINK_NOT_EDITABLE',

        message:
          'Meeting links can only be updated for published online events before they end.',
      });
    }

    if (
      dto.meetingLink !== null &&

      typeof dto.meetingLink !== 'string'
    ) {
      throw new BadRequestException(
        'A meeting link or null is required.',
      );
    }

    const meetingLink =
      dto.meetingLink?.trim() || null;

    if (meetingLink !== null) {
      if (meetingLink.length > 2048) {
        throw new BadRequestException(
          'The meeting link is too long.',
        );
      }

      let parsedUrl: URL;

      try {
        parsedUrl =
          new URL(meetingLink);
      } catch {
        throw new BadRequestException(
          'The meeting link must be a valid HTTPS URL.',
        );
      }

      if (
        parsedUrl.protocol !== 'https:' ||

        parsedUrl.username ||

        parsedUrl.password ||

        !parsedUrl.hostname
      ) {
        throw new BadRequestException(
          'The meeting link must be a valid HTTPS URL without embedded credentials.',
        );
      }
    }

    // Preserve the existing timestamp
    // if nothing has actually changed.

    if (
      meetingLink === event.meetingLink
    ) {
      return this.formatManagementEvent(
        event,
      );
    }

    const updated =
      await tx.event.update({
        where: {
          id: eventId,
        },

        data: {
          meetingLink,

          updatedAt: new Date(
            Math.max(
              Date.now(),

              event.updatedAt.getTime() + 1,
            ),
          ),
        },

        include:
          managementEventInclude,
      });

    const notificationTime = await getEventTransactionTime(tx);

const firstAccessAvailable =
  !event.meetingLink &&
  Boolean(updated.meetingLink);

    if (
      updated.status === 'PUBLISHED' &&
      updated.deliveryMode === 'ONLINE' &&
      updated.registrationOpen &&
      !updated.legacyHistorical &&
      !updated.cancelledAt
    ) {
      await notifyEventTransition(tx, {
        eventId: updated.id,
        kind: firstAccessAvailable
  ? 'MEETING_LINK_AVAILABLE'
  : 'MEETING_LINK_UPDATED',
        transitionId: `${updated.id}:${updated.updatedAt.toISOString()}`,
        occurredAt: notificationTime,
       title: firstAccessAvailable
  ? 'Online event access available'
  : updated.meetingLink
    ? 'Online event access updated'
    : 'Online event access temporarily unavailable',
       body: firstAccessAvailable
  ? 'The meeting link for your online event is now available. Open your private event invitation to retrieve the current access information.'
  : updated.meetingLink
    ? 'The online event meeting link has been updated. Open your private event invitation to retrieve the current access information.'
    : 'The online event meeting link has been removed. Check your private invitation for updated access information when it becomes available.',
        includeConfirmedParticipants: true,
      });
    }

    return this.formatManagementEvent(
      updated,
    );
  });
}
}
