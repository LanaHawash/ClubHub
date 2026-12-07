import {
  EventCollaborationStatus,
} from '../../generated/prisma/client';

import {
  getParticipatingEventClubIds,
} from './event-organizer-participation.service';

describe('getParticipatingEventClubIds', () => {
  const primaryClubId =
    '90000000-0000-4000-8000-000000000001';

  const collaboratorId =
    '90000000-0000-4000-8000-000000000002';

  const secondCollaboratorId =
    '90000000-0000-4000-8000-000000000003';

  it('includes the primary organizer', () => {
    expect(
      getParticipatingEventClubIds({
        clubId: primaryClubId,

        revision: 1,

        collaborators: [],
      }),
    ).toEqual([
      primaryClubId,
    ]);
  });

  it('includes accepted current-revision collaborators', () => {
    expect(
      getParticipatingEventClubIds({
        clubId: primaryClubId,

        revision: 2,

        collaborators: [
          {
            clubId: collaboratorId,

            status:
              EventCollaborationStatus.ACCEPTED,

            acceptedRevision: 2,
          },
        ],
      }),
    ).toEqual([
      primaryClubId,

      collaboratorId,
    ]);
  });

  it('excludes pending collaborators', () => {
    expect(
      getParticipatingEventClubIds({
        clubId: primaryClubId,

        revision: 1,

        collaborators: [
          {
            clubId: collaboratorId,

            status:
              EventCollaborationStatus.PENDING,

            acceptedRevision: null,
          },
        ],
      }),
    ).toEqual([
      primaryClubId,
    ]);
  });

  it('excludes declined collaborators', () => {
    expect(
      getParticipatingEventClubIds({
        clubId: primaryClubId,

        revision: 1,

        collaborators: [
          {
            clubId: collaboratorId,

            status:
              EventCollaborationStatus.DECLINED,

            acceptedRevision: null,
          },
        ],
      }),
    ).toEqual([
      primaryClubId,
    ]);
  });

  it('excludes acceptance from an older revision', () => {
    expect(
      getParticipatingEventClubIds({
        clubId: primaryClubId,

        revision: 3,

        collaborators: [
          {
            clubId: collaboratorId,

            status:
              EventCollaborationStatus.ACCEPTED,

            acceptedRevision: 2,
          },
        ],
      }),
    ).toEqual([
      primaryClubId,
    ]);
  });

  it('excludes acceptance without a revision', () => {
    expect(
      getParticipatingEventClubIds({
        clubId: primaryClubId,

        revision: 1,

        collaborators: [
          {
            clubId: collaboratorId,

            status:
              EventCollaborationStatus.ACCEPTED,

            acceptedRevision: null,
          },
        ],
      }),
    ).toEqual([
      primaryClubId,
    ]);
  });

  it('deduplicates participating clubs', () => {
    expect(
      getParticipatingEventClubIds({
        clubId: primaryClubId,

        revision: 1,

        collaborators: [
          {
            clubId: primaryClubId,

            status:
              EventCollaborationStatus.ACCEPTED,

            acceptedRevision: 1,
          },

          {
            clubId: collaboratorId,

            status:
              EventCollaborationStatus.ACCEPTED,

            acceptedRevision: 1,
          },

          {
            clubId: collaboratorId,

            status:
              EventCollaborationStatus.ACCEPTED,

            acceptedRevision: 1,
          },
        ],
      }),
    ).toEqual([
      primaryClubId,

      collaboratorId,
    ]);
  });

  it('returns club IDs in deterministic order', () => {
    expect(
      getParticipatingEventClubIds({
        clubId: secondCollaboratorId,

        revision: 1,

        collaborators: [
          {
            clubId: collaboratorId,

            status:
              EventCollaborationStatus.ACCEPTED,

            acceptedRevision: 1,
          },

          {
            clubId: primaryClubId,

            status:
              EventCollaborationStatus.ACCEPTED,

            acceptedRevision: 1,
          },
        ],
      }),
    ).toEqual([
      primaryClubId,

      collaboratorId,

      secondCollaboratorId,
    ]);
  });
});