import type {
  EventContent,
  ManagementEvent,
} from '../api/events.types.ts'

import {
  fromEventLocalInput,
  futureEventLocalInput,
  toEventLocalInput,
} from './eventEditorTime.ts'

export const EVENT_CATEGORIES = [
  ['WORKSHOP', 'Workshop'],
  ['COMPETITION', 'Competition'],
  ['TALK', 'Talk'],
  ['SOCIAL', 'Social'],
  ['PERFORMANCE', 'Performance'],
  ['SEMINAR', 'Seminar'],
  ['CAMPAIGN', 'Campaign'],
  ['CONFERENCE', 'Conference'],
  ['VOLUNTEERING', 'Volunteering'],
  ['OTHER', 'Other'],
] as const

export type EditorEventCategory =
  typeof EVENT_CATEGORIES[number][0]

export type EventEditorForm = {
  title: string
  blurb: string
  type: EditorEventCategory

  date: string
  end: string
  endDate: string

  online: boolean
  location: string
  meetingLink: string
  image: string

  registrationRequired: boolean
  deadline: string
  capacity: number

  paid: boolean
  memberFee: string
  nonMemberFee: string

  certificate: boolean

  eligibility: {
    faculties: string[]
    majors: string[]
    membersOnly: boolean
  }
}

export function createEditorForm(
  existing?: ManagementEvent,
): EventEditorForm {
  if (existing) {
    const category =
      EVENT_CATEGORIES.find(
        ([value]) =>
          value === existing.category,
      )?.[0] ?? 'OTHER'

    return {
      title: existing.title,
      blurb: existing.description,
      type: category,

      date: toEventLocalInput(
        existing.startsAt,
      ),

      end: toEventLocalInput(
        existing.endsAt,
      ),

      endDate:
        existing.endDate?.slice(0, 10) ?? '',

      online:
        existing.deliveryMode === 'ONLINE',

      location:
        existing.location ?? '',

      meetingLink:
        existing.meetingLink ?? '',

      image:
        existing.imageUrl ?? '',

      registrationRequired:
        existing.registrationOpen,

      deadline: toEventLocalInput(
        existing.registrationDeadlineAt,
      ),

      capacity:
        existing.capacity ?? 0,

      paid:
        !existing.isFree,

      memberFee:
        existing.memberFee,

      nonMemberFee:
        existing.nonMemberFee,

      certificate:
        existing.issuesCertificate,

      eligibility: {
        faculties: [
          ...existing.eligibleFacultyIds,
        ],

        majors: [
          ...existing.eligibleMajorIds,
        ],

        membersOnly:
          existing.eligibility ===
          'CLUB_MEMBERS',
      },
    }
  }

  return {
    title: '',
    blurb: '',
    type: 'WORKSHOP',

    date: futureEventLocalInput(
      14, 17, 0,
    ),

    end: '',
    endDate: '',

    online: false,
    location: '',
    meetingLink: '',
    image: '',

    registrationRequired: true,

    deadline: futureEventLocalInput(
      12, 23, 59,
    ),

    capacity: 50,

    paid: false,
    memberFee: '0',
    nonMemberFee: '0',

    certificate: false,

    eligibility: {
      faculties: [],
      majors: [],
      membersOnly: false,
    },
  }
}

export function toEventContent(
  f: EventEditorForm,
): EventContent {
  const registrationRequired =
    f.registrationRequired

  const paid =
    registrationRequired && f.paid

  const membersOnly =
    registrationRequired &&
    f.eligibility.membersOnly

  return {
    title: f.title.trim(),

    description:
      f.blurb.trim(),

    category:
      f.type,

    startsAt:
      fromEventLocalInput(f.date),

    endsAt:
      fromEventLocalInput(f.end),

    endDate:
      f.end
        ? f.end.slice(0, 10)
        : f.endDate || null,

    deliveryMode:
      f.online ? 'ONLINE' : 'IN_PERSON',

    location:
      f.location.trim() || null,

    meetingLink:
      f.online
        ? f.meetingLink.trim() || null
        : null,

    imageUrl:
      f.image || null,

    registrationOpen:
      registrationRequired,

    registrationDeadlineAt:
      registrationRequired
        ? fromEventLocalInput(f.deadline)
        : null,

    capacity:
      registrationRequired &&
      f.capacity !== 0
        ? f.capacity
        : null,

    eligibility:
      membersOnly
        ? 'CLUB_MEMBERS'
        : 'ALL_STUDENTS',

    eligibleFacultyIds:
      registrationRequired
        ? [...f.eligibility.faculties]
        : [],

    eligibleMajorIds:
      registrationRequired
        ? [...f.eligibility.majors]
        : [],

    isFree: !paid,

    memberFee:
      paid ? f.memberFee : '0',

    nonMemberFee:
      paid && !membersOnly
        ? f.nonMemberFee
        : '0',

    issuesCertificate:
      registrationRequired &&
      f.certificate,
  }
}