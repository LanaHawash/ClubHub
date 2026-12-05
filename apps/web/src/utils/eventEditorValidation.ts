import type {
  EventEditorForm,
} from './eventEditorForm'

import {
  fromEventLocalInput,
} from './eventEditorTime'

export function validateEventEditor(
  f: EventEditorForm,
  full: boolean,
): Record<string, string> {
  const errors: Record<string, string> = {}

  if (
    f.title.trim().length < 3 ||
    f.title.trim().length > 70
  ) {
    errors.title =
      'Enter a title between 3 and 70 characters.'
  }

  if (f.blurb.length > 10000) {
    errors.blurb =
      'The description is too long.'
  }

  function parseTime(
    key: 'date' | 'end' | 'deadline',
    value: string,
  ): number | null {
    try {
      const instant =
        fromEventLocalInput(value)

      return instant
        ? new Date(instant).getTime()
        : null
    } catch (cause) {
      errors[key] =
        cause instanceof Error
          ? cause.message
          : 'Invalid date or time.'

      return null
    }
  }

  const start =
    parseTime('date', f.date)

  const end =
    parseTime('end', f.end)

  const deadline =
    f.registrationRequired
      ? parseTime('deadline', f.deadline)
      : null

  if (
    start !== null &&
    end !== null &&
    end <= start
  ) {
    errors.end =
      'The event must end after it starts.'
  }

  if (
    f.endDate &&
    f.date &&
    !f.end &&
    f.endDate < f.date.slice(0, 10)
  ) {
    errors.endDate =
      'The end date cannot precede the start date.'
  }

  if (
    f.registrationRequired &&
    (
      !Number.isInteger(f.capacity) ||
      f.capacity < 0 ||
      f.capacity > 2147483647
    )
  ) {
    errors.capacity =
      'Enter a valid seat limit or choose Unlimited.'
  }

  if (f.online && f.meetingLink.trim()) {
    try {
      const url =
        new URL(f.meetingLink.trim())

      if (
        url.protocol !== 'https:' ||
        url.username ||
        url.password
      ) {
        throw new Error()
      }
    } catch {
      errors.meetingLink =
        'Enter a valid HTTPS meeting link.'
    }
  }

  if (
    f.registrationRequired &&
    f.paid
  ) {
    const validAmount =
      /^\d{1,8}(\.\d{1,2})?$/

    if (!validAmount.test(f.memberFee)) {
      errors.memberFee =
        'Enter a valid ILS amount.'
    }

    if (
      !f.eligibility.membersOnly &&
      !validAmount.test(f.nonMemberFee)
    ) {
      errors.nonMemberFee =
        'Enter a valid ILS amount.'
    }
  }

  if (!full) {
    return errors
  }

  if (f.blurb.trim().length < 20) {
    errors.blurb =
      'Describe the event in at least 20 characters.'
  }

  if (!f.location.trim()) {
    errors.location =
      f.online
        ? 'Add a platform name, e.g. Zoom.'
        : 'Where is it happening?'
  }

  if (
    start === null ||
    start <= Date.now()
  ) {
    errors.date =
      errors.date ||
      'Pick a date in the future.'
  }

  if (
    f.online &&
    !f.registrationRequired
  ) {
    errors.registrationRequired =
      'Online events require registration.'
  }

  if (f.registrationRequired) {
    if (
      deadline === null ||
      deadline <= Date.now() ||
      (
        start !== null &&
        deadline >= start
      )
    ) {
      errors.deadline =
        errors.deadline ||
        'Registration must close in the future and before the event starts.'
    }
  }

  if (
    f.registrationRequired &&
    f.paid &&
    !errors.memberFee &&
    !errors.nonMemberFee
  ) {
    const member =
      Number(f.memberFee)

    const nonMember =
      Number(f.nonMemberFee)

    if (f.eligibility.membersOnly) {
      if (member <= 0) {
        errors.memberFee =
          'Enter a positive membership price or choose Free.'
      }
    } else {
      if (
        member === 0 &&
        nonMember === 0
      ) {
        errors.nonMemberFee =
          'Enter a positive fee or choose Free.'
      }

      if (member > nonMember) {
        errors.memberFee =
          'Members cannot pay more than nonmembers.'
      }
    }
  }

  return errors
}