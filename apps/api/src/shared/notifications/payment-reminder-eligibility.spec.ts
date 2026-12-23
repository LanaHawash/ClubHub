import {
  isMembershipPaymentReminderEligible,
  isEventPaymentReminderEligible,
  resolveEventPaymentReminderDeadline,

  type MembershipPaymentReminderEligibility,
  type EventPaymentReminderEligibility,
} from './payment-reminder-eligibility';

describe('Membership payment reminder eligibility', () => {
  function input(
    overrides: Partial<MembershipPaymentReminderEligibility> = {},
  ): MembershipPaymentReminderEligibility {
    return {
      status: 'PENDING_PAYMENT',
      clubActive: true,
      accountActive: true,
      paymentStatuses: [],
      ...overrides,
    };
  }

  it('allows an unpaid application', () => {
    expect(
      isMembershipPaymentReminderEligible(
        input(),
      ),
    ).toBe(true);
  });

  it('allows awaiting cash payment', () => {
    expect(
      isMembershipPaymentReminderEligible(
        input({
          paymentStatuses: [
            'AWAITING_CASH',
          ],
        }),
      ),
    ).toBe(true);
  });

  it('allows retryable failed payment', () => {
    expect(
      isMembershipPaymentReminderEligible(
        input({
          paymentStatuses: ['FAILED'],
        }),
      ),
    ).toBe(true);
  });

  it.each([
    'PAYMENT_PROCESSING',
    'PAID',
    'EXPIRED',
    'CANCELED',
  ] as const)(
    'suppresses application status %s',
    status => {
      expect(
        isMembershipPaymentReminderEligible(
          input({ status }),
        ),
      ).toBe(false);
    },
  );

  it.each([
    'PROCESSING',
    'CONFIRMED',
    'REFUND_REQUIRED',
    'REFUNDED',
  ] as const)(
    'suppresses blocking payment status %s',
    status => {
      expect(
        isMembershipPaymentReminderEligible(
          input({
            paymentStatuses: [status],
          }),
        ),
      ).toBe(false);
    },
  );

  it('suppresses an archived club', () => {
    expect(
      isMembershipPaymentReminderEligible(
        input({
          clubActive: false,
        }),
      ),
    ).toBe(false);
  });

  it('suppresses an inactive account', () => {
    expect(
      isMembershipPaymentReminderEligible(
        input({
          accountActive: false,
        }),
      ),
    ).toBe(false);
  });

  it('suppresses processing despite an earlier failed payment', () => {
    expect(
      isMembershipPaymentReminderEligible(
        input({
          paymentStatuses: [
            'FAILED',
            'PROCESSING',
          ],
        }),
      ),
    ).toBe(false);
  });
});

describe('Event payment reminder eligibility', () => {
  function input(
    overrides: Partial<EventPaymentReminderEligibility> = {},
  ): EventPaymentReminderEligibility {
    return {
      status: 'PENDING_PAYMENT',

      paymentStatus: 'PENDING',

      eventAvailable: true,

      accountActive: true,

      attendee: true,

      amountDue: 30,

      paymentStatuses: [],

      ...overrides,
    };
  }

  it('allows an unpaid attendee registration', () => {
    expect(
      isEventPaymentReminderEligible(
        input(),
      ),
    ).toBe(true);
  });

  it('allows awaiting cash payment', () => {
    expect(
      isEventPaymentReminderEligible(
        input({
          paymentStatuses: [
            'AWAITING_CASH',
          ],
        }),
      ),
    ).toBe(true);
  });

  it('allows retryable failed payment', () => {
    expect(
      isEventPaymentReminderEligible(
        input({
          paymentStatuses: ['FAILED'],
        }),
      ),
    ).toBe(true);
  });

  it.each([
    'CONFIRMED',
    'CANCELLED',
    'EXPIRED',
  ] as const)(
    'suppresses registration status %s',
    status => {
      expect(
        isEventPaymentReminderEligible(
          input({ status }),
        ),
      ).toBe(false);
    },
  );

 it.each([
  'NOT_REQUIRED',
  'PAID',
  'REFUNDED',
] as const)(
    'suppresses registration payment status %s',
    paymentStatus => {
      expect(
        isEventPaymentReminderEligible(
          input({ paymentStatus }),
        ),
      ).toBe(false);
    },
  );

  it.each([
    'PROCESSING',
    'CONFIRMED',
    'REFUND_REQUIRED',
    'REFUNDED',
  ] as const)(
    'suppresses blocking payment status %s',
    status => {
      expect(
        isEventPaymentReminderEligible(
          input({
            paymentStatuses: [status],
          }),
        ),
      ).toBe(false);
    },
  );

  it('suppresses a cancelled or unavailable event', () => {
    expect(
      isEventPaymentReminderEligible(
        input({
          eventAvailable: false,
        }),
      ),
    ).toBe(false);
  });

  it('suppresses an inactive account', () => {
    expect(
      isEventPaymentReminderEligible(
        input({
          accountActive: false,
        }),
      ),
    ).toBe(false);
  });

  it('suppresses organizer participation', () => {
    expect(
      isEventPaymentReminderEligible(
        input({
          attendee: false,
        }),
      ),
    ).toBe(false);
  });

  it.each([
    0,
    -1,
    NaN,
    Infinity,
  ])(
    'suppresses invalid payable amount %s',
    amountDue => {
      expect(
        isEventPaymentReminderEligible(
          input({ amountDue }),
        ),
      ).toBe(false);
    },
  );


  it('allows a failed event payment when registration remains payable', () => {
  expect(
    isEventPaymentReminderEligible(
      input({
        paymentStatus: 'FAILED',
        paymentStatuses: ['FAILED'],
      }),
    ),
  ).toBe(true);
});

it('suppresses a failed payment after registration expiration', () => {
  expect(
    isEventPaymentReminderEligible(
      input({
        status: 'EXPIRED',
        paymentStatus: 'FAILED',
        paymentStatuses: ['FAILED'],
      }),
    ),
  ).toBe(false);
});

it('suppresses a failed payment after registration cancellation', () => {
  expect(
    isEventPaymentReminderEligible(
      input({
        status: 'CANCELLED',
        paymentStatus: 'FAILED',
        paymentStatuses: ['FAILED'],
      }),
    ),
  ).toBe(false);
});

it('suppresses an earlier failed payment when a retry is processing', () => {
  expect(
    isEventPaymentReminderEligible(
      input({
        paymentStatus: 'PENDING',
        paymentStatuses: [
          'FAILED',
          'PROCESSING',
        ],
      }),
    ),
  ).toBe(false);
});

it('suppresses failed payment when a captured payment requires refund', () => {
  expect(
    isEventPaymentReminderEligible(
      input({
        paymentStatus: 'FAILED',
        paymentStatuses: [
          'FAILED',
          'REFUND_REQUIRED',
        ],
      }),
    ),
  ).toBe(false);
});

it('allows a failed payment followed by cash selection', () => {
  expect(
    isEventPaymentReminderEligible(
      input({
        paymentStatus: 'PENDING',
        paymentStatuses: [
          'FAILED',
          'AWAITING_CASH',
        ],
      }),
    ),
  ).toBe(true);
});
});

describe('Effective event payment reminder deadline', () => {
  const first = new Date(
    '2030-06-10T12:00:00Z',
  );

  const second = new Date(
    '2030-06-11T12:00:00Z',
  );

  const third = new Date(
    '2030-06-12T12:00:00Z',
  );

  it('uses the payment deadline when earliest', () => {
    expect(
      resolveEventPaymentReminderDeadline(
        first,
        second,
        third,
      ),
    ).toEqual(first);
  });

  it('uses the registration deadline when earliest', () => {
    expect(
      resolveEventPaymentReminderDeadline(
        third,
        first,
        second,
      ),
    ).toEqual(first);
  });

  it('uses the event start when earliest', () => {
    expect(
      resolveEventPaymentReminderDeadline(
        third,
        second,
        first,
      ),
    ).toEqual(first);
  });

  it('handles equal deadlines', () => {
    expect(
      resolveEventPaymentReminderDeadline(
        first,
        first,
        first,
      ),
    ).toEqual(first);
  });

  it('rejects missing payment deadline', () => {
    expect(
      resolveEventPaymentReminderDeadline(
        null,
        second,
        third,
      ),
    ).toBeNull();
  });

  it('rejects missing registration deadline', () => {
    expect(
      resolveEventPaymentReminderDeadline(
        first,
        null,
        third,
      ),
    ).toBeNull();
  });

  it('rejects missing event start', () => {
    expect(
      resolveEventPaymentReminderDeadline(
        first,
        second,
        null,
      ),
    ).toBeNull();
  });

  it('rejects invalid timestamps', () => {
    expect(
      resolveEventPaymentReminderDeadline(
        new Date(NaN),
        second,
        third,
      ),
    ).toBeNull();
  });
});