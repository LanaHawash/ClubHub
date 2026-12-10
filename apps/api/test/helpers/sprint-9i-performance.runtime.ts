import { performance } from 'node:perf_hooks';
import { PrismaPg } from '@prisma/adapter-pg';
import { Client } from 'pg';
import { PrismaClient, type Prisma } from '../../src/generated/prisma/client';
import { aggregateClubEventFinances } from '../../src/shared/events/club-event-financial-aggregation';
import { notifyPendingCapacityReached } from '../../src/shared/events/event-capacity-notifications';
import { persistEventNotifications } from '../../src/shared/events/event-notification-persistence';
import { referenceClubEventFinances } from './event-financial-reference';
import { notifyPendingCapacityReached as referenceCapacity } from './notification-reference-capacity';
import { persistEventNotifications as referencePersistence } from './notification-reference-persistence';
import {
  createClub,
  createStudents,
  eventData,
  notificationTime,
  transition,
} from './notification-fixtures';
import {
  assertTestDatabaseIdentity,
  beginTestDatabaseIsolation,
} from './test-database-isolation';
import { assertSafeTestDatabaseUrl } from './test-database-safety';

const financeSizes = [1, 10, 50, 100, 500];
const capacitySizes = [1, 10, 100, 500, 1000];
const sharedSizes = [100, 1000, 5000];

async function seed(prisma: PrismaClient) {
  const { accounts } = await createStudents(prisma, 5000);
  const finance = new Map<number, string>();
  const capacity = new Map<number, string>();
  const financeEventIds: string[] = [];
  for (const size of financeSizes) {
    const club = await createClub(prisma, `finance-bench-${size}`);
    finance.set(size, club.id);
    const data = Array.from({ length: size }, (_, index) =>
      eventData(club.id, `Finance ${index}`),
    );
    await prisma.event.createMany({ data });
    financeEventIds.push(...data.map((event) => event.id));
    const registrations = await prisma.eventRegistration.createManyAndReturn({
      data: data.flatMap((event) => [
        {
          eventId: event.id,
          accountId: accounts[0].id,
          status: 'CONFIRMED',
          paymentStatus: 'PAID',
          amountDue: '20',
        },
        {
          eventId: event.id,
          accountId: accounts[1].id,
          status: 'PENDING_PAYMENT',
          paymentStatus: 'PENDING',
          amountDue: '25',
          paymentDeadlineAt: event.registrationDeadlineAt,
        },
      ]),
    });
    const payments = await prisma.payment.createManyAndReturn({
      data: registrations.map((row) => ({
        eventRegistrationId: row.id,
        eventRegistrationGeneration: 1,
        amount: row.amountDue,
        method: 'ONLINE',
        provider: 'SIMULATED',
        status: row.status === 'CONFIRMED' ? 'CONFIRMED' : 'PROCESSING',
        confirmedAt: row.status === 'CONFIRMED' ? notificationTime : null,
      })),
    });
    await prisma.paymentAttempt.createMany({
      data: payments.map((row) => ({
        paymentId: row.id,
        provider: 'SIMULATED',
        status: row.status === 'CONFIRMED' ? 'SUCCEEDED' : 'PROCESSING',
        idempotencyKey: row.id,
        initiatedAt: new Date('2026-12-10T11:50Z'),
        nominalDeadlineAt: new Date('2026-12-10T12:05Z'),
        processingGraceEndsAt: new Date('2026-12-10T12:35Z'),
        providerEventAt: row.confirmedAt,
      })),
    });
    await prisma.eventRefund.createMany({
      data: payments
        .filter((row) => row.status === 'CONFIRMED')
        .filter((_, index) => index % 5 === 0)
        .map((row) => ({
          paymentId: row.id,
          registrationId: row.eventRegistrationId!,
          generation: 1,
          reason: 'VOLUNTARY',
          method: 'ONLINE',
          amount: row.amount,
          idempotencyKey: row.id,
        })),
    });
    await prisma.eventExpense.createMany({
      data: data.map((event) => ({
        eventId: event.id,
        label: 'Venue',
        amount: '3.15',
        createdAt: notificationTime,
        createdById: accounts[0].id,
      })),
    });
  }
  const club = await createClub(prisma, 'capacity-bench');
  for (const size of capacitySizes) {
    const event = await prisma.event.create({
      data: eventData(club.id, `Capacity ${size}`),
    });
    capacity.set(size, event.id);
    await prisma.eventRegistration.createMany({
      data: accounts.slice(0, size).map((account) => ({
        eventId: event.id,
        accountId: account.id,
        status: 'PENDING_PAYMENT',
        paymentStatus: 'PENDING',
        amountDue: '15',
        paymentDeadlineAt: event.registrationDeadlineAt,
      })),
    });
  }
  return { accounts, finance, capacity, financeEventIds };
}

async function evaluatePlans(
  client: Client,
  fixture: Awaited<ReturnType<typeof seed>>,
) {
  const { accounts, capacity, financeEventIds } = fixture;
  const eventId = capacity.get(1000)!;
  const tables = [
    'Account',
    'EventNotification',
    'Payment',
    'EventRegistration',
    'PaymentAttempt',
    'EventExpense',
    'EventRefund',
  ];
  const existing = await client.query(
    'SELECT indexname,indexdef FROM pg_indexes WHERE schemaname=$1 AND tablename=ANY($2) ORDER BY tablename,indexname',
    ['public', tables],
  );
  console.log('Indexes', JSON.stringify(existing.rows));
  for (let i = 0; i < 10; i++) {
    await client.query(
      `
      INSERT INTO "Account" ("id","email","passwordHash","role","status","updatedAt")
      VALUES (gen_random_uuid(), $1, 'fixture', 'DEANSHIP', 'ACTIVE', now())
    `,
      [`bench-deanship-${i}@example.com`],
    );
  }
  const recipients = [
    accounts[0].id,
    ...accounts.slice(1, 1001).map((account) => account.id),
  ];
  await client.query(
    `
    INSERT INTO "EventNotification" ("id","recipientAccountId","eventId","kind","title","body","targetReference","dedupKey","createdAt","readAt")
    SELECT gen_random_uuid(), recipient, $1::uuid, 'PAYMENT_CAPACITY_INVALIDATED','Capacity reached',
      'Review your registration','event:' || $1::uuid::text, recipient::text || ':' || seq,
      now() - seq * interval '1 second', CASE WHEN seq % 4 <> 0 THEN now() END
    FROM unnest($2::uuid[]) AS recipient
    CROSS JOIN LATERAL generate_series(1, CASE WHEN recipient = $3::uuid THEN 3000 ELSE 30 END) AS seq
  `,
    [eventId, recipients, accounts[0].id],
  );
  await client.query(
    `ANALYZE ${tables.map((table) => `"${table}"`).join(', ')}`,
  );

  const queries: {
    name: string;
    sql: string;
    args: unknown[];
    candidate?: boolean;
  }[] = [
    {
      name: 'active Deanship',
      sql: `SELECT id FROM "Account" WHERE role='DEANSHIP' AND status='ACTIVE'`,
      args: [],
      candidate: true,
    },
    {
      name: 'explicit and Deanship',
      sql: `SELECT id FROM "Account" WHERE status='ACTIVE' AND (id=ANY($1::uuid[]) OR role='DEANSHIP')`,
      args: [recipients.slice(0, 20)],
      candidate: true,
    },
    ...[
      ['ALL', ''],
      ['READ', 'AND "readAt" IS NOT NULL'],
      ['UNREAD', 'AND "readAt" IS NULL'],
    ].flatMap(([state, clause]) =>
      [accounts[0], accounts[1]].map((account, index) => ({
        name: `inbox ${state} ${index === 0 ? '3000' : '30'} notices`,
        sql: `SELECT "id", "eventId", "kind", "title", "body", "targetReference", "createdAt", "readAt"
          FROM "EventNotification" WHERE "recipientAccountId"=$1 ${clause}
          ORDER BY "createdAt" DESC,id ASC LIMIT 20`,
        args: [account.id],
        candidate: true,
      })),
    ),
    ...[
      ['ALL', ''],
      ['READ', 'AND "readAt" IS NOT NULL'],
      ['UNREAD', 'AND "readAt" IS NULL'],
    ].map(([state, clause]) => ({
      name: `inbox count ${state}`,
      sql: `SELECT count(*) FROM "EventNotification" WHERE "recipientAccountId"=$1 ${clause}`,
      args: [accounts[0].id],
      candidate: true,
    })),
    {
      name: 'financial payments',
      sql: `SELECT p.id,p.amount,p.method,p."confirmedAt" FROM "Payment" p JOIN "EventRegistration" r ON r.id=p."eventRegistrationId"
        WHERE r."eventId"=ANY($1::uuid[]) AND p."membershipApplicationId" IS NULL AND p.currency='ILS' AND p.status IN ('CONFIRMED','REFUND_REQUIRED','REFUNDED')`,
      args: [financeEventIds.slice(-50)],
    },
    {
      name: 'financial refunds',
      sql: `SELECT f.amount,f.status,f."completedAt" FROM "EventRefund" f JOIN "EventRegistration" r ON r.id=f."registrationId"
        WHERE r."eventId"=ANY($1::uuid[]) AND f.currency='ILS'`,
      args: [financeEventIds.slice(-50)],
    },
    {
      name: 'grouped financial expenses',
      sql: `SELECT "eventId", sum(amount) FROM "EventExpense" WHERE "eventId"=ANY($1::uuid[]) AND currency='ILS'
        AND "removedAt" IS NULL AND "createdAt"<=$2 GROUP BY "eventId"`,
      args: [financeEventIds.slice(-50), notificationTime],
    },
    {
      name: 'pending quotes',
      sql: `SELECT r.id,r."eventId",r.generation,r."amountDue",r."paymentDeadlineAt",e."startsAt",e."registrationDeadlineAt"
        FROM "EventRegistration" r JOIN "Event" e ON e.id=r."eventId"
        WHERE r."eventId"=ANY($1::uuid[]) AND r.status='PENDING_PAYMENT' AND r."participationType"='ATTENDEE'
          AND r."amountDue">0 AND r.currency='ILS' AND e.status='PUBLISHED' AND e."cancelledAt" IS NULL
          AND NOT e."legacyHistorical" AND e."registrationOpen" AND e."startsAt">$2`,
      args: [financeEventIds.slice(-50), notificationTime],
    },
    {
      name: 'processing attempts',
      sql: `SELECT a.id,p."eventRegistrationId" FROM "PaymentAttempt" a JOIN "Payment" p ON p.id=a."paymentId"
        JOIN "EventRegistration" r ON r.id=p."eventRegistrationId" WHERE r."eventId"=ANY($1::uuid[])
          AND p.status='PROCESSING' AND p.currency='ILS' AND a."eventInvalidatedAt" IS NULL AND a.status IN ('INITIATED','PROCESSING','UNKNOWN')`,
      args: [financeEventIds.slice(-50)],
    },
  ];

  type Plan = Record<string, string | number> & { Plans?: Plan[] };
  function summarize(plan: Plan): unknown {
    return {
      node: plan['Node Type'],
      relation: plan['Relation Name'],
      index: plan['Index Name'],
      rows: plan['Actual Rows'],
      loops: plan['Actual Loops'],
      filtered: plan['Rows Removed by Filter'],
      hits: plan['Shared Hit Blocks'],
      reads: plan['Shared Read Blocks'],
      children: plan.Plans?.map(summarize),
    };
  }
  for (const phase of ['existing', 'candidate']) {
    if (phase === 'candidate') {
      await client.query(
        'CREATE INDEX sprint_9i_account_candidate ON "Account" (role, status)',
      );
      await client.query(
        'CREATE INDEX sprint_9i_inbox_candidate ON "EventNotification" ("recipientAccountId", "createdAt" DESC, id ASC)',
      );
    }
    for (const { name, sql, args, candidate } of queries) {
      if (phase === 'candidate' && !candidate) continue;
      const explain = `EXPLAIN (ANALYZE, BUFFERS, FORMAT JSON) ${sql}`;
      await client.query(explain, args);
      const { rows } = await client.query(explain, args);
      const execution = rows[0]['QUERY PLAN'][0];
      console.log(
        'Plan',
        JSON.stringify({
          phase,
          name,
          ms: execution['Execution Time'],
          plan: summarize(execution.Plan),
        }),
      );
    }
  }
}

async function main() {
  const target = assertSafeTestDatabaseUrl();
  const isolation = await beginTestDatabaseIsolation();
  const prisma = new PrismaClient({
    adapter: new PrismaPg({ connectionString: target.href }),
    log: [{ emit: 'event', level: 'query' }],
  });
  let sql: string[] | undefined;
  let logical: number | undefined;
  prisma.$on('query', (event) => sql?.push(event.query));
  const observed = prisma.$extends({
    query: {
      async $allOperations({ args, query }) {
        if (logical !== undefined) logical++;
        return query(args);
      },
    },
  });
  const rollback = new Error('Roll back benchmark sample');

  async function sample(
    operation: (tx: Prisma.TransactionClient) => Promise<unknown>,
  ) {
    let result: { ms: number; logical: number; sql: number } | undefined;
    try {
      await observed.$transaction(async (tx) => {
        sql = [];
        logical = 0;
        const start = performance.now();
        try {
          // The query extension leaves the underlying transaction delegates intact.
          await operation(tx as unknown as Prisma.TransactionClient);
          result = {
            ms: Number((performance.now() - start).toFixed(3)),
            logical,
            sql: sql.filter(
              (statement) =>
                !/^(BEGIN|COMMIT|ROLLBACK|SET TRANSACTION)\b/i.test(statement),
            ).length,
          };
        } finally {
          sql = undefined;
          logical = undefined;
        }
        throw rollback;
      });
    } catch (error) {
      if (error !== rollback) throw error;
    }
    return result!;
  }

  async function benchmark(
    name: string,
    size: number,
    operations: ((tx: Prisma.TransactionClient) => Promise<unknown>)[],
  ) {
    const results = [[], []] as Awaited<ReturnType<typeof sample>>[][];
    const errors: (string | null)[] = [null, null];
    for (let round = 0; round <= 3; round++) {
      for (const index of round % 2 ? [1, 0] : [0, 1]) {
        if (errors[index]) continue;
        try {
          const result = await sample(operations[index]);
          if (round) results[index].push(result);
        } catch (error) {
          const message = String(error);
          if (!message.includes('expired transaction')) throw error;
          errors[index] = message;
        }
      }
    }
    const median = results.map((values) =>
      values.length === 3
        ? values.map((value) => value.ms).sort((a, b) => a - b)[1]
        : null,
    );
    console.log(
      'Benchmark',
      JSON.stringify({
        name,
        size,
        results,
        errors,
        median,
        speedup: median[0] && median[1] ? median[0] / median[1] : null,
      }),
    );
  }

  try {
    const fixture = await seed(prisma);
    if (
      process.argv.includes('--trace-join') ||
      process.argv.includes('--trace-sequential')
    ) {
      await prisma.$transaction(async (tx) => {
        const id = fixture.capacity.get(1)!;
        if (process.argv.includes('--trace-sequential')) {
          await tx.event.findUniqueOrThrow({ where: { id } });
          const registrations = await tx.eventRegistration.findMany({
            where: { eventId: id },
          });
          await tx.eventClub.findMany({ where: { eventId: id } });
          await tx.eventExpense.findMany({ where: { eventId: id } });
          console.log(
            'Sequential relation queries returned',
            registrations.length,
            'registration(s)',
          );
          return;
        }
        const event = await tx.event.findUniqueOrThrow({
          where: { id },
          include: {
            registrations: true,
            collaborators: true,
            eventExpenses: true,
          },
        });
        console.log(
          'Single awaited relation query returned',
          event.registrations.length,
          'registration(s)',
        );
      });
      return;
    }
    const runCapacity = async (minimum: number) => {
      for (const [size, eventId] of fixture.capacity) {
        if (size < minimum) continue;
        await benchmark(
          'capacity',
          size,
          [referenceCapacity, notifyPendingCapacityReached].map(
            (fn) => (tx) => fn(tx, eventId, 'benchmark', notificationTime),
          ),
        );
      }
    };
    if (process.argv.includes('--capacity-only')) {
      await runCapacity(100);
      return;
    }
    const client = new Client({ connectionString: target.href });
    try {
      await client.connect();
      await client.query('BEGIN');
      const identity = await client.query(
        'SELECT current_database() AS "databaseName", current_schema() AS "schemaName"',
      );
      assertTestDatabaseIdentity(identity.rows[0]);
      await evaluatePlans(client, fixture);
    } finally {
      try {
        await client.query('ROLLBACK');
      } finally {
        await client.end();
      }
    }
    for (const [size, clubId] of fixture.finance) {
      await benchmark(
        'finance',
        size,
        [referenceClubEventFinances, aggregateClubEventFinances].map(
          (fn) => (tx) => fn(tx, clubId, notificationTime),
        ),
      );
    }
    await runCapacity(1);
    for (const size of sharedSizes) {
      const eventId = fixture.capacity.get(1000)!;
      const input = {
        ...transition,
        eventId,
        recipientAccountIds: fixture.accounts
          .slice(0, size)
          .map((account) => account.id),
        targetReference: `event:${eventId}`,
      };
      await benchmark(
        'shared',
        size,
        [referencePersistence, persistEventNotifications].map(
          (fn) => (tx) => fn(tx, input),
        ),
      );
    }
  } finally {
    try {
      await prisma.$disconnect();
    } finally {
      await isolation.close();
    }
  }
}

main().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
