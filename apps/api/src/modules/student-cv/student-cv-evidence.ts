import {
  ConflictException,
  InternalServerErrorException,
} from '@nestjs/common';

import type {
  StudentCvSourceWarning,
} from './student-cv.types';

export function isStudentCvEvidenceError(
  error: unknown,
): boolean {
  if (
    !(error instanceof ConflictException) &&
    !(error instanceof InternalServerErrorException)
  ) {
    return false;
  }

  const response = error.getResponse();

  if (
    typeof response !== 'object' ||
    response === null ||
    !('code' in response)
  ) {
    return false;
  }

  return (
    response.code === 'EVENT_ACTIVITY_INCONSISTENT' ||
    response.code === 'ATTENDANCE_SNAPSHOT_INVALID' ||
    response.code === 'CERTIFICATE_SNAPSHOT_INVALID'
  );
}

export function addStudentCvEvidenceWarning(
  warnings: StudentCvSourceWarning[],
  kind: StudentCvSourceWarning['kind'],
): void {
  if (
    warnings.some(
      warning =>
        warning.kind === kind &&
        warning.code === 'SOURCE_EVIDENCE_INVALID',
    )
  ) {
    return;
  }

  warnings.push({
    kind,
    code: 'SOURCE_EVIDENCE_INVALID',
    message:
      kind === 'EVENT_ATTENDANCE'
        ? 'Some event attendance experiences could not be verified.'
        : 'Some certificates could not be verified.',
  });
}