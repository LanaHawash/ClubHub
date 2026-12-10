export type ClubScope = "major" | "faculty" | "general";
export type ClubBadgeStatus = "member" | "pending" | "not-eligible" | null;

export type ClubCardData = {
  id: string;
  name: string;
  description: string;
  scope: string;
  members?: number;
  imageUrl?: string;
  joiningFee?: number | null;
  renewalFee?: number | null;
  membershipPrice?: string | null;
  membershipCurrency?: string | null;
  registrationStatus?: string | null;
  tone?: readonly [string, string];
};
export type Club = {
  id: string;
  name: string;
  description: string;
  scope: ClubScope;
  imageUrl?: string;
  labels: string[];
  eligibleMajors: string[];
  facultyName: string | null;
  members?: number;
  joiningFee?: number | null;
  renewalFee?: number | null;
  membershipPrice: string | null;
  membershipCurrency: string | null;
  registrationStatus: string | null;
  tone: readonly [string, string];
};
export type ApiClub = {
  id: string;
  name: string;
  description: string;
  classification: "GENERAL" | "FACULTY_BASED" | "MAJOR_BASED";
  status: "ACTIVE" | "ARCHIVED";
  logoUrl: string | null;
    memberCount: number;
  faculty: { id: string; name: string } | null;
  eligibleMajors: { major: { id: string; name: string } }[];
  labels: { label: { id: string; name: string } }[];
};
export type PaginatedClubsResponse = {
  data: ApiClub[];
  meta: { page: number; limit: number; total: number; totalPages: number };
};
