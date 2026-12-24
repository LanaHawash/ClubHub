export const STUDENT_CV_SCHEMA_VERSION = 1;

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
  verifiedSelectionsPerSection: 100,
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

// Editable draft content

export interface StudentCvPersonalDetails {
  contactEmail?: string;
  phone?: string;
  linkedInUrl?: string;
  portfolioUrl?: string;
  githubUrl?: string;
  summary?: string;
}

export interface StudentCvVerifiedSelection {
  sourceId: string;
  description?: string;
}

export interface StudentCvVerifiedSelections {
  memberships: StudentCvVerifiedSelection[];
  boardAppointments: StudentCvVerifiedSelection[];
  eventAttendances: StudentCvVerifiedSelection[];
  certificates: StudentCvVerifiedSelection[];
}

export interface StudentCvManualExperience {
  id: string;
  title: string;
  organization?: string;
  location?: string;
  startDate?: string;
  endDate?: string;
  ongoing: boolean;
  description?: string;
}

export interface StudentCvManualEducation {
  id: string;
  institution: string;
  qualification: string;
  fieldOfStudy?: string;
  startDate?: string;
  endDate?: string;
  ongoing: boolean;
  description?: string;
}

export interface StudentCvManualCertification {
  id: string;
  title: string;
  issuer?: string;
  issuedDate?: string;
  credentialUrl?: string;
  description?: string;
}

export interface StudentCvLanguage {
  name: string;
  proficiency?: string;
}

export interface StudentCvManualSections {
  education: StudentCvManualEducation[];
  workExperience: StudentCvManualExperience[];
  projects: StudentCvManualExperience[];
  leadership: StudentCvManualExperience[];
  extracurricular: StudentCvManualExperience[];
  activities: StudentCvManualExperience[];
  certifications: StudentCvManualCertification[];
  skills: string[];
  languages: StudentCvLanguage[];
}

export interface StudentCvContent {
  schemaVersion: typeof STUDENT_CV_SCHEMA_VERSION;
  personalDetails: StudentCvPersonalDetails;
  verifiedSelections: StudentCvVerifiedSelections;
  manualSections: StudentCvManualSections;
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
  kind: 'EVENT_ATTENDANCE';
  eventTitle: string;
  clubName: string;
  participationType: StudentCvParticipationType;
  startDate: string;
  endDate: string | null;
}

export interface StudentCvCertificateSource {
  sourceId: string;
  kind: 'CERTIFICATE';
  eventTitle: string;
  clubName: string;
  participationType: StudentCvParticipationType;
  issuedAt: string;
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

// Empty draft factory

export function createEmptyStudentCvContent(): StudentCvContent {
  return {
    schemaVersion: STUDENT_CV_SCHEMA_VERSION,

    personalDetails: {},

    verifiedSelections: {
      memberships: [],
      boardAppointments: [],
      eventAttendances: [],
      certificates: [],
    },

    manualSections: {
      education: [],
      workExperience: [],
      projects: [],
      leadership: [],
      extracurricular: [],
      activities: [],
      certifications: [],
      skills: [],
      languages: [],
    },
  };
}