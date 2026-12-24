import type { EventCategory } from '../../generated/prisma/client';
export const STUDENT_CV_SCHEMA_VERSION = 2;

export const STUDENT_CV_LIMITS = {
  contactEmail: 255,
  phone: 40,
  url: 2048,
  summary: 2000,
  title: 150,
  organization: 200,
  location: 150,
  description: 2000,
  skill: 100,
  language: 100,
  proficiency: 100,
  manualEntriesPerSection: 50,
  skills: 50,
  languages: 20,
  maxDraftVersion: 2_147_483_647,
} as const;

export type StudentCvSourceKind =
  | 'MEMBERSHIP'
  | 'BOARD_APPOINTMENT'
  | 'EVENT_ATTENDANCE'
  | 'CERTIFICATE';

export type StudentCvExperienceOrigin =
  | 'CLUBHUB_VERIFIED'
  | 'SELF_REPORTED';

export type StudentCvParticipationType =
  | 'ATTENDEE'
  | 'ORGANIZER';
// Reusable student information

export interface StudentCvPersonalDetails {
  contactEmail?: string;
  phone?: string;
  linkedInUrl?: string;
  portfolioUrl?: string;
  githubUrl?: string;
  summary?: string;
}

export interface StudentCvEducationDetails {
  gpa?: number;
  gpaScale?: number;
  graduationDate?: string;
  graduationStatus?: 'EXPECTED' | 'GRADUATED';
}

export interface StudentCvAcademicProject {
  id: string;
  title: string;
  startDate?: string;
  endDate?: string;
  ongoing: boolean;
  description?: string;
  projectUrl?: string;
}

export interface StudentCvLanguage {
  name: string;
  proficiency?: string;
}

export interface StudentCvContent {
  schemaVersion: typeof STUDENT_CV_SCHEMA_VERSION;
  personalDetails: StudentCvPersonalDetails;
  education: StudentCvEducationDetails;
  projects: StudentCvAcademicProject[];
  skills: string[];
  languages: StudentCvLanguage[];
}
// Draft persistence contracts

export interface StudentCvSaveRequest {
  version: number;
  content: StudentCvContent;
}

export interface StudentCvDraftResponse {
  exists: boolean;
  version: number;
  content: StudentCvContent;
  createdAt: string | null;
  updatedAt: string | null;
}

// Authoritative university identity

export interface StudentCvUniversityIdentity {
  fullName: string;
  universityEmail: string;
  majorName: string;
  facultyName: string;
}

// Authoritative ClubHub sources

export interface StudentCvMembershipSource {
  sourceId: string;
  kind: 'MEMBERSHIP';
  clubName: string;
  activatedAt: string;
  expiresAt: string;
  status: 'ACTIVE' | 'EXPIRED';
}

export interface StudentCvBoardAppointmentSource {
  sourceId: string;
  kind: 'BOARD_APPOINTMENT';
  clubName: string;
  position: string;
  startDate: string;
  endDate: string | null;
  ongoing: boolean;
}

export interface StudentCvEventAttendanceSource {
  sourceId: string;
  registrationId: string;
  kind: 'EVENT_ATTENDANCE';
  eventTitle: string;
  eventCategory: EventCategory;
  eventDescription: string | null;
  clubName: string;
  participationType: StudentCvParticipationType;
  startDate: string;
  endDate: string | null;
}

export interface StudentCvCertificateSource {
  sourceId: string;
  registrationId: string;
  kind: 'CERTIFICATE';
  eventTitle: string;
  eventCategory: EventCategory;
  clubName: string;
  participationType: StudentCvParticipationType;
  issuedAt: string;
}
// Consolidated verified event achievements

export interface StudentCvEventAchievement {
  registrationId: string;
  eventTitle: string;
  eventCategory: EventCategory;
  eventDescription: string | null;
  clubName: string;
  participationType: StudentCvParticipationType;
  startDate: string;
  endDate: string | null;

  attendanceSourceId: string;

  certificate: {
    sourceId: string;
    issuedAt: string;
  } | null;
}
export type StudentCvVerifiedSource =
  | StudentCvMembershipSource
  | StudentCvBoardAppointmentSource
  | StudentCvEventAttendanceSource
  | StudentCvCertificateSource;

  export interface StudentCvSourceWarning {
  kind: 'EVENT_ATTENDANCE' | 'CERTIFICATE';
  code: 'SOURCE_EVIDENCE_INVALID';
  message: string;
}

export interface StudentCvSources {
  identity: StudentCvUniversityIdentity;
  memberships: StudentCvMembershipSource[];
  boardAppointments: StudentCvBoardAppointmentSource[];
  eventAttendances: StudentCvEventAttendanceSource[];
  certificates: StudentCvCertificateSource[];
  warnings: StudentCvSourceWarning[];
}
// Professional achievement categorization

export type StudentCvProfessionalCategory =
  | 'LEADERSHIP'
  | 'ORGANIZATIONAL_EXPERIENCE'
  | 'PROFESSIONAL_DEVELOPMENT'
  | 'COMPETITIONS'
  | 'VOLUNTEER_EXPERIENCE'
  | 'COMMUNITY_ENGAGEMENT'
  | 'EXTRACURRICULAR_ACTIVITIES';

export type StudentCvCategorizedAchievement =
  | {
      kind: 'BOARD_APPOINTMENT';
      category: 'LEADERSHIP';
      evidence: StudentCvBoardAppointmentSource;
    }
  | {
      kind: 'MEMBERSHIP';
      category: 'EXTRACURRICULAR_ACTIVITIES';
      evidence: StudentCvMembershipSource;
    }
  | {
      kind: 'EVENT_ACHIEVEMENT';
      category: StudentCvProfessionalCategory;
      evidence: StudentCvEventAchievement;
    };
// Resolved document contracts

export interface StudentCvResolvedPersonalDetails {
  fullName: string;
  contactEmail?: string;
  phone?: string;
  linkedInUrl?: string;
  portfolioUrl?: string;
  githubUrl?: string;
  summary?: string;
}

export interface StudentCvResolvedEducation {
  origin: StudentCvExperienceOrigin;
  institution?: string;
  qualification?: string;
  fieldOfStudy?: string;
  facultyName?: string;
  startDate?: string;
  endDate?: string;
  ongoing?: boolean;
  description?: string;
}

export interface StudentCvResolvedExperience {
  origin: StudentCvExperienceOrigin;
  title: string;
  organization?: string;
  location?: string;
  startDate?: string;
  endDate?: string;
  ongoing?: boolean;
  description?: string;
}

export interface StudentCvResolvedCertification {
  origin: StudentCvExperienceOrigin;
  title: string;
  issuer?: string;
  issuedDate?: string;
  credentialUrl?: string;
  description?: string;
}

export interface ResolvedStudentCv {
  personalDetails: StudentCvResolvedPersonalDetails;
  education: StudentCvResolvedEducation[];
  workExperience: StudentCvResolvedExperience[];
  projects: StudentCvResolvedExperience[];
  leadership: StudentCvResolvedExperience[];
  extracurricular: StudentCvResolvedExperience[];
  activities: StudentCvResolvedExperience[];
  certifications: StudentCvResolvedCertification[];
  skills: string[];
  languages: StudentCvLanguage[];
}

// Invalid or unavailable verified selections

export interface StudentCvUnavailableSelection {
  kind: StudentCvSourceKind;
  sourceId: string;
  reason: 'SOURCE_UNAVAILABLE';
}

export interface StudentCvPreviewResponse {
  document: ResolvedStudentCv;
  unavailableSelections: StudentCvUnavailableSelection[];
  canExport: boolean;
}
// Empty reusable information factory

export function createEmptyStudentCvContent(): StudentCvContent {
  return {
    schemaVersion: STUDENT_CV_SCHEMA_VERSION,

    personalDetails: {},

    education: {},

    projects: [],

    skills: [],

    languages: [],
  };
}