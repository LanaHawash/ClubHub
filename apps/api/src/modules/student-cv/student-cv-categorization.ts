import type {
  EventCategory,
} from '../../generated/prisma/client';

import type {
  StudentCvProfessionalCategory,
  StudentCvCategorizedAchievement,
  StudentCvEventAchievement,
  StudentCvSources,
} from './student-cv.types';

import {
  consolidateStudentCvEventAchievements,
} from './student-cv-achievements';

const EVENT_CATEGORY_MAPPING = {
  WORKSHOP: 'PROFESSIONAL_DEVELOPMENT',
  SEMINAR: 'PROFESSIONAL_DEVELOPMENT',
  CONFERENCE: 'PROFESSIONAL_DEVELOPMENT',
  TALK: 'PROFESSIONAL_DEVELOPMENT',

  COMPETITION: 'COMPETITIONS',

  VOLUNTEERING: 'VOLUNTEER_EXPERIENCE',

  CAMPAIGN: 'COMMUNITY_ENGAGEMENT',

  SOCIAL: 'EXTRACURRICULAR_ACTIVITIES',
  PERFORMANCE: 'EXTRACURRICULAR_ACTIVITIES',
  OTHER: 'EXTRACURRICULAR_ACTIVITIES',
} as const satisfies Record<
  EventCategory,
  StudentCvProfessionalCategory
>;

export function categorizeStudentCvEventAchievement(
  achievement: StudentCvEventAchievement,
): StudentCvProfessionalCategory {
  if (
    achievement.participationType === 'ORGANIZER'
  ) {
    return 'ORGANIZATIONAL_EXPERIENCE';
  }

  return EVENT_CATEGORY_MAPPING[
    achievement.eventCategory
  ];
}

export function categorizeStudentCvAchievements(
  sources: StudentCvSources,
): StudentCvCategorizedAchievement[] {
  const achievements:
    StudentCvCategorizedAchievement[] = [];

  for (const appointment of sources.boardAppointments) {
    achievements.push({
      kind: 'BOARD_APPOINTMENT',
      category: 'LEADERSHIP',
      evidence: appointment,
    });
  }

  const eventAchievements =
    consolidateStudentCvEventAchievements(
      sources.eventAttendances,
      sources.certificates,
    );

  for (const achievement of eventAchievements) {
    achievements.push({
      kind: 'EVENT_ACHIEVEMENT',

      category:
        categorizeStudentCvEventAchievement(
          achievement,
        ),

      evidence: achievement,
    });
  }

  for (const membership of sources.memberships) {
    achievements.push({
      kind: 'MEMBERSHIP',
      category: 'EXTRACURRICULAR_ACTIVITIES',
      evidence: membership,
    });
  }

  return achievements;
}