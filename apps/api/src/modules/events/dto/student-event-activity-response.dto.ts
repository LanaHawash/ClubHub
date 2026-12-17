import type {
  EventCategory,
  EventDeliveryMode,
  EventParticipationType,
  EventRegistrationEndReason,
  EventRegistrationHistoryKind,
  EventRegistrationStatus,
  EventStatus,
  EventWithdrawalKind,
  EventWithdrawalStatus,
} from '../../../generated/prisma/client';

export type ActivityAttendanceState =
  | 'NOT_APPLICABLE'
  | 'INELIGIBLE'
  | 'NOT_RECORDED'
  | 'PRESENT'
  | 'ABSENT';

export interface ActivityScheduleDto {
  startsAt: string | null;
  endsAt: string | null;
  startDate: string | null;
  endDate: string | null;
}

export interface ActivityEventDto
  extends ActivityScheduleDto {
  id: string;
  title: string;
  category: EventCategory;
  status: EventStatus;
  revision: number;
  deliveryMode: EventDeliveryMode | null;
  issuesCertificate: boolean;
  cancelledAt: string | null;
  effectiveEndAt: string | null;

  primaryClub: {
    id: string;
    name: string;
  };
}

export interface ActivityRegistrationDto {
  id: string;
  generation: number;
  status: EventRegistrationStatus;
  participationType: EventParticipationType;
  registeredRevision: number | null;
  registeredAt: string;
  confirmedAt: string | null;
  cancelledAt: string | null;
  endReason: EventRegistrationEndReason | null;
}

export interface ActivityAttendanceDto {
  state: ActivityAttendanceState;
  finalized: boolean;
  generation: number | null;
  eventRevision: number | null;
  participationType: EventParticipationType | null;
  markedAt: string | null;
}

export interface ActivityCertificateDto {
  id: string;
  certificateNumber: string;
  issuedAt: string;
  generation: number;
  participationType: EventParticipationType;
  eventRevision: number;
}

export interface ActivityTransitionDto {
  generation: number;
  revision: number;
  kind: EventRegistrationHistoryKind;
  occurredAt: string;

  participationType: EventParticipationType | null;
  status: EventRegistrationStatus | null;
  registeredRevision: number | null;

  registeredAt: string | null;
  confirmedAt: string | null;
  cancelledAt: string | null;

  endReason: EventRegistrationEndReason | null;
}

export interface ActivityWithdrawalDto {
  generation: number;
  kind: EventWithdrawalKind;
  status: EventWithdrawalStatus;
  requestedAt: string;
  decidedAt: string | null;
  completedAt: string | null;
}

export interface ActivityHistoricalEventDto
  extends ActivityScheduleDto {
  revision: number;
  title: string;
  category: EventCategory;

  source:
    | 'APPLIED_REVISION'
    | 'APPROVED_PUBLICATION'
    | 'CERTIFICATE';
}

export interface StudentEventActivityItemDto {
  event: ActivityEventDto;

  registration: ActivityRegistrationDto;

  attendance: ActivityAttendanceDto;

  certificate: ActivityCertificateDto | null;

  history: ActivityTransitionDto[];

  withdrawals: ActivityWithdrawalDto[];

  historicalEvents: ActivityHistoricalEventDto[];
}

export interface StudentEventActivityResponseDto {
  items: StudentEventActivityItemDto[];

  pagination: {
    page: number;
    limit: number;
    total: number;
    totalPages: number;
  };
}