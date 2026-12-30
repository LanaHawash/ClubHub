import {
  participatingStudentWhere,
} from './staff-messaging-eligibility';

import {
  getLocalBoardDate,
} from '../../shared/membership/board-term';

describe('participatingStudentWhere', () => {
  const clubId = 'club-a';

  const now = new Date(
    '2026-12-30T22:30:00.000Z',
  );

  const today = getLocalBoardDate(now);

  it('restricts eligibility to student accounts', () => {
    const where = participatingStudentWhere(
      clubId,
      now,
    );

    expect(where.role).toBe('STUDENT');
  });

  it('restricts eligibility to active accounts', () => {
    const where = participatingStudentWhere(
      clubId,
      now,
    );

    expect(where.status).toBe('ACTIVE');
  });

  it('supports three independent participation paths', () => {
    const where = participatingStudentWhere(
      clubId,
      now,
    );

    expect(where.OR).toHaveLength(3);
  });

  describe('membership eligibility', () => {
    it('restricts membership to the requested club', () => {
      const where = participatingStudentWhere(
        clubId,
        now,
      );

      expect(where.OR?.[0]).toMatchObject({
        universityStudent: {
          is: {
            memberships: {
              some: {
                clubId,
              },
            },
          },
        },
      });
    });

    it('uses inclusive membership activation', () => {
      const where = participatingStudentWhere(
        clubId,
        now,
      );

      expect(where.OR?.[0]).toMatchObject({
        universityStudent: {
          is: {
            memberships: {
              some: {
                activatedAt: {
                  lte: now,
                },
              },
            },
          },
        },
      });
    });

    it('uses exclusive membership expiration', () => {
      const where = participatingStudentWhere(
        clubId,
        now,
      );

      expect(where.OR?.[0]).toMatchObject({
        universityStudent: {
          is: {
            memberships: {
              some: {
                expiresAt: {
                  gt: now,
                },
              },
            },
          },
        },
      });
    });
  });

  describe('leadership eligibility', () => {
    it('restricts leadership to the requested club', () => {
      const where = participatingStudentWhere(
        clubId,
        now,
      );

      expect(where.OR?.[1]).toMatchObject({
        universityStudent: {
          is: {
            boardAppointments: {
              some: {
                clubId,
              },
            },
          },
        },
      });
    });

    it('excludes terminated board appointments', () => {
      const where = participatingStudentWhere(
        clubId,
        now,
      );

      expect(where.OR?.[1]).toMatchObject({
        universityStudent: {
          is: {
            boardAppointments: {
              some: {
                endedAt: null,
              },
            },
          },
        },
      });
    });

    it('uses the existing local board date helper', () => {
      const where = participatingStudentWhere(
        clubId,
        now,
      );

      expect(where.OR?.[1]).toMatchObject({
        universityStudent: {
          is: {
            boardAppointments: {
              some: {
                startDate: {
                  lte: today,
                },
              },
            },
          },
        },
      });
    });

    it('supports ongoing and current fixed-term appointments', () => {
      const where = participatingStudentWhere(
        clubId,
        now,
      );

      expect(where.OR?.[1]).toMatchObject({
        universityStudent: {
          is: {
            boardAppointments: {
              some: {
                OR: [
                  {
                    endDate: null,
                  },
                  {
                    endDate: {
                      gte: today,
                    },
                  },
                ],
              },
            },
          },
        },
      });
    });
  });

  describe('event participation eligibility', () => {
    it('requires a confirmed event registration', () => {
      const where = participatingStudentWhere(
        clubId,
        now,
      );

      expect(where.OR?.[2]).toMatchObject({
        eventRegistrations: {
          some: {
            status: 'CONFIRMED',
          },
        },
      });
    });

    it('includes the primary organizing club', () => {
      const where = participatingStudentWhere(
        clubId,
        now,
      );

      expect(where.OR?.[2]).toMatchObject({
        eventRegistrations: {
          some: {
            event: {
              OR: expect.arrayContaining([
                {
                  clubId,
                },
              ]),
            },
          },
        },
      });
    });

    it('includes accepted collaborating clubs', () => {
      const where = participatingStudentWhere(
        clubId,
        now,
      );

      expect(where.OR?.[2]).toMatchObject({
        eventRegistrations: {
          some: {
            event: {
              OR: expect.arrayContaining([
                {
                  collaborators: {
                    some: {
                      clubId,
                      status: 'ACCEPTED',
                    },
                  },
                },
              ]),
            },
          },
        },
      });
    });

    it('requires the same club for both event paths', () => {
      const otherClubId = 'club-b';

      const where = participatingStudentWhere(
        otherClubId,
        now,
      );

      expect(where.OR?.[2]).toEqual({
        eventRegistrations: {
          some: {
            status: 'CONFIRMED',

            event: {
              OR: [
                {
                  clubId: otherClubId,
                },
                {
                  collaborators: {
                    some: {
                      clubId: otherClubId,
                      status: 'ACCEPTED',
                    },
                  },
                },
              ],
            },
          },
        },
      });
    });
  });

  it('does not retain conditions from previous calls', () => {
    const first = participatingStudentWhere(
      'club-a',
      now,
    );

    const second = participatingStudentWhere(
      'club-b',
      now,
    );

    expect(JSON.stringify(first))
      .not.toContain('club-b');

    expect(JSON.stringify(second))
      .not.toContain('club-a');
  });

  it('supports calling without an explicit date', () => {
    expect(() =>
      participatingStudentWhere(clubId),
    ).not.toThrow();
  });
});