import { Prisma } from '../../generated/prisma/client';

export const REMINDER_ACTIVATION_KEY =
  'automatic-reminders:v1';

export async function getOrCreateReminderActivation(
  tx: Prisma.TransactionClient,
): Promise<Date> {
  await tx.$executeRaw`
    INSERT INTO "ReminderActivation" ("key")
    VALUES (${REMINDER_ACTIVATION_KEY})
    ON CONFLICT ("key") DO NOTHING
  `;

  const activation =
    await tx.reminderActivation.findUniqueOrThrow({
      where: {
        key: REMINDER_ACTIVATION_KEY,
      },
      select: {
        activatedAt: true,
      },
    });

  return activation.activatedAt;
}