import { describe, it } from 'node:test'
import assert from 'node:assert/strict'

import {
  eventCapacityLabel,
  formatEventFee,
} from '../src/utils/eventPresentation.js'

import {
  eventEligibilityReasonLabel,
  eventRegistrationStateLabel,
  ownRegistrationLabel,
  hasActiveEventRegistration,
} from '../src/utils/eventRegistrationPresentation.js'

import type {
  OwnRegistrationSummary,
} from '../src/api/eventRegistrations.types.js'

import type {
  PublicEvent,
} from '../src/api/events.types.js'

type CapacityInput = Parameters<
  typeof eventCapacityLabel
>[0]

function capacity(
  overrides: Partial<CapacityInput> = {},
): CapacityInput {
  return {
    registrationOpen: true,
    registrationState: 'OPEN',
    capacity: 20,
    remainingSeats: 15,
    frozen: false,
    ...overrides,
  }
}

function registration(
  overrides: Partial<OwnRegistrationSummary> = {},
): OwnRegistrationSummary {
  return {
    id: 'registration-test',
    generation: 1,
    participationType: 'ATTENDEE',
    status: 'CONFIRMED',
    paymentStatus: 'NOT_REQUIRED',
    amountDue: '0.00',
    currency: 'ILS',
    registeredRevision: 1,
    registeredAt: '2026-12-01T10:00:00Z',
    confirmedAt: '2026-12-01T10:00:00Z',
    cancelledAt: null,
    paymentDeadlineAt: null,
    endReason: null,
    quotedTier: 'NON_MEMBER',
    organizerClubIds: null,
    ...overrides,
  }
}

describe('Event capacity presentation', () => {
  it('displays remaining seats', () => {
    assert.equal(
      eventCapacityLabel(capacity()),
      '15 of 20 seats left',
    )
  })

  it('displays an empty event capacity', () => {
    assert.equal(
      eventCapacityLabel(
        capacity({ remainingSeats: 20 }),
      ),
      '20 of 20 seats left',
    )
  })

  it('handles the last remaining seat', () => {
    assert.equal(
      eventCapacityLabel(
        capacity({ remainingSeats: 1 }),
      ),
      '1 of 20 seats left',
    )
  })

  it('handles unlimited capacity', () => {
    assert.equal(
      eventCapacityLabel(
        capacity({
          capacity: null,
          remainingSeats: null,
        }),
      ),
      'Unlimited seats',
    )
  })

  it('handles fully booked events', () => {
    assert.equal(
      eventCapacityLabel(
        capacity({
          registrationState: 'FULL',
          remainingSeats: 0,
        }),
      ),
      'Fully booked',
    )
  })

  it('handles zero remaining seats', () => {
    assert.equal(
      eventCapacityLabel(
        capacity({ remainingSeats: 0 }),
      ),
      'Fully booked',
    )
  })

  it('handles frozen registration', () => {
    assert.equal(
      eventCapacityLabel(
        capacity({
          registrationState: 'FROZEN',
          frozen: true,
        }),
      ),
      'Registration temporarily paused',
    )
  })

  it('handles the frozen flag independently', () => {
    assert.equal(
      eventCapacityLabel(
        capacity({ frozen: true }),
      ),
      'Registration temporarily paused',
    )
  })

  it('handles closed registration', () => {
    assert.equal(
      eventCapacityLabel(
        capacity({
          registrationState: 'CLOSED',
        }),
      ),
      'Registration closed',
    )
  })

  it('handles unavailable registration', () => {
    assert.equal(
      eventCapacityLabel(
        capacity({
          registrationState: 'UNAVAILABLE',
        }),
      ),
      'Registration unavailable',
    )
  })

  it('handles events without registration', () => {
    assert.equal(
      eventCapacityLabel(
        capacity({
          registrationOpen: false,
          registrationState: 'NOT_REQUIRED',
        }),
      ),
      'No registration required',
    )
  })

  it('does not invent missing seat counts', () => {
    assert.equal(
      eventCapacityLabel(
        capacity({ remainingSeats: null }),
      ),
      'Seat availability unavailable',
    )
  })
})

describe('Event fee presentation', () => {
  it('formats zero as free', () => {
    assert.equal(formatEventFee('0.00'), 'Free')
  })

  it('formats member fees', () => {
    assert.equal(formatEventFee('20.00'), '₪20')
  })

  it('formats non-member fees', () => {
    assert.equal(formatEventFee('40.00'), '₪40')
  })

  it('preserves decimal pricing', () => {
    assert.equal(formatEventFee('20.50'), '₪20.5')
  })

  it('rejects negative amounts', () => {
    assert.equal(formatEventFee('-10'), '—')
  })

  it('rejects invalid amounts', () => {
    assert.equal(formatEventFee('invalid'), '—')
  })
})

describe('Event eligibility presentation', () => {
  it('explains academic restrictions', () => {
    assert.match(
      eventEligibilityReasonLabel(
        'ACADEMIC_RESTRICTION',
      ) ?? '',
      /faculties or majors/,
    )
  })

  it('explains membership restrictions', () => {
    assert.match(
      eventEligibilityReasonLabel(
        'MEMBERSHIP_REQUIRED',
      ) ?? '',
      /active membership/,
    )
  })

  it('explains revision freeze', () => {
    assert.match(
      eventEligibilityReasonLabel(
        'EVENT_REVISION_PENDING',
      ) ?? '',
      /temporarily paused/,
    )
  })

  it('explains capacity restrictions', () => {
    assert.match(
      eventEligibilityReasonLabel(
        'EVENT_FULL',
      ) ?? '',
      /seats have been filled/,
    )
  })

  it('explains elapsed deadlines', () => {
    assert.match(
      eventEligibilityReasonLabel(
        'REGISTRATION_DEADLINE_PASSED',
      ) ?? '',
      /deadline has passed/,
    )
  })

  it('explains cancelled events', () => {
    assert.match(
      eventEligibilityReasonLabel(
        'EVENT_CANCELLED',
      ) ?? '',
      /cancelled/,
    )
  })

  it('does not describe organizers as ineligible', () => {
    assert.equal(
      eventEligibilityReasonLabel(
        'ORGANIZER_PARTICIPATION',
      ),
      null,
    )
  })

  it('explains inactive accounts', () => {
    assert.match(
      eventEligibilityReasonLabel(
        'INACTIVE_ACCOUNT',
      ) ?? '',
      /active student account/,
    )
  })

  it('explains unavailable registration', () => {
    assert.match(
      eventEligibilityReasonLabel(
        'EVENT_NOT_OPEN',
      ) ?? '',
      /not currently available/,
    )
  })
})

describe('Registration state labels', () => {
  const cases: [
    PublicEvent['registrationState'],
    string,
  ][] = [
    ['OPEN', 'Registration open'],
    ['CLOSED', 'Registration closed'],
    ['FULL', 'Fully booked'],
    ['FROZEN', 'Registration temporarily paused'],
    ['UNAVAILABLE', 'Registration unavailable'],
    ['NOT_REQUIRED', 'No registration required'],
  ]

  for (const [state, label] of cases) {
    it(`formats ${state}`, () => {
      assert.equal(
        eventRegistrationStateLabel(state),
        label,
      )
    })
  }
})

describe('Existing event registrations', () => {
  it('recognizes confirmed attendees', () => {
    assert.equal(
      ownRegistrationLabel(registration()),
      'Registration confirmed',
    )
  })

  it('recognizes pending payments', () => {
    assert.equal(
      ownRegistrationLabel(
        registration({
          status: 'PENDING_PAYMENT',
          paymentStatus: 'PENDING',
          amountDue: '40.00',
        }),
      ),
      'Registration pending payment',
    )
  })

  it('recognizes confirmed organizers', () => {
    assert.equal(
      ownRegistrationLabel(
        registration({
          participationType: 'ORGANIZER',
          quotedTier: 'ORGANIZER',
        }),
      ),
      'Registered as an organizer',
    )
  })

  it('recognizes cancelled registrations', () => {
    assert.equal(
      ownRegistrationLabel(
        registration({
          status: 'CANCELLED',
        }),
      ),
      'Registration cancelled',
    )
  })

  it('recognizes expired registrations', () => {
    assert.equal(
      ownRegistrationLabel(
        registration({
          status: 'EXPIRED',
        }),
      ),
      'Registration expired',
    )
  })

  it('treats confirmed registrations as active', () => {
    assert.equal(
      hasActiveEventRegistration(registration()),
      true,
    )
  })

  it('treats pending registrations as active', () => {
    assert.equal(
      hasActiveEventRegistration(
        registration({ status: 'PENDING_PAYMENT' }),
      ),
      true,
    )
  })

  it('does not treat expired registrations as active', () => {
    assert.equal(
      hasActiveEventRegistration(
        registration({ status: 'EXPIRED' }),
      ),
      false,
    )
  })

  it('does not treat cancelled registrations as active', () => {
    assert.equal(
      hasActiveEventRegistration(
        registration({ status: 'CANCELLED' }),
      ),
      false,
    )
  })

  it('handles students without registration', () => {
    assert.equal(
      hasActiveEventRegistration(null),
      false,
    )
  })
})