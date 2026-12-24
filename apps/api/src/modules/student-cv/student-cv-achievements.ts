import type {
  StudentCvEventAttendanceSource,
  StudentCvCertificateSource,
  StudentCvEventAchievement,
} from './student-cv.types';

export function consolidateStudentCvEventAchievements(
  attendances: readonly StudentCvEventAttendanceSource[],
  certificates: readonly StudentCvCertificateSource[],
): StudentCvEventAchievement[] {
  const certificatesByRegistration = new Map(
    certificates.map(
      (certificate) =>
        [certificate.registrationId, certificate] as const,
    ),
  );

  return attendances.map((attendance) => {
    const certificate = certificatesByRegistration.get(
      attendance.registrationId,
    );

    return {
      registrationId: attendance.registrationId,

      eventTitle: attendance.eventTitle,
      eventCategory: attendance.eventCategory,
      eventDescription: attendance.eventDescription,

      clubName: attendance.clubName,
      participationType: attendance.participationType,

      startDate: attendance.startDate,
      endDate: attendance.endDate,

      attendanceSourceId: attendance.sourceId,

      certificate: certificate
        ? {
            sourceId: certificate.sourceId,
            issuedAt: certificate.issuedAt,
          }
        : null,
    };
  });
}