export type ClubMemberStatus =
  | 'ACTIVE'
  | 'UPCOMING'
  | 'EXPIRED'

export type ClubMemberMembership = {
  id: string

  membershipNumber: string

  activatedAt: string

  expiresAt: string

  confirmedPaymentAt: string | null

  status: ClubMemberStatus
}

export type ClubMember = {
  studentId: string

  universityId: string

  fullName: string

  email: string

  profilePhotoUrl: string | null

  major: {
    id: string

    name: string

    faculty: {
      id: string

      name: string
    }
  }

  status: ClubMemberStatus

  firstMembershipAt: string

  membership: ClubMemberMembership

  membershipHistory: ClubMemberMembership[]
}

export type ClubMembersStats = {
  totalMembers: number

  activeMembers: number

  upcomingMembers: number

  expiredMembers: number
}

export type ClubMembersResponse = {
  clubId: string

  checkedAt: string

  stats: ClubMembersStats

  members: ClubMember[]
}