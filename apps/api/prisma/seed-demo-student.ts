/**
 * Demo records for ONE real student, in the LOCAL development database only.
 * Run seed-demo.ts first: this joins its events and uses its invented students.
 *
 *   npx tsx prisma/seed-demo-student.ts --id <university id>             add the records
 *   npx tsx prisma/seed-demo-student.ts --id <university id> --live      send the certificates (API running)
 *   npx tsx prisma/seed-demo-student.ts --id <university id> --catch-up  record who came to events that have now ended
 *   npx tsx prisma/seed-demo-student.ts --remove                         take these records away again
 *
 * The student's account, memberships and club roles are never changed.
 */
import 'dotenv/config'
import { createHash, randomUUID } from 'node:crypto'
import { PrismaPg } from '@prisma/adapter-pg'
import { Prisma, PrismaClient } from '../src/generated/prisma/client'
import { createEventProposalSnapshot } from '../src/modules/events/event-proposal-snapshot'
import { createDefaultCertificateConfiguration } from '../src/shared/events/event-certificate-configuration'
import { reconcileEventInvitations } from '../src/shared/events/event-invitation-lifecycle'
import { API, DAY, ago, assertLocal, at, attempt, day, now, photo, readPassword, removeStudentDemo } from './seed-demo'

type Tx = Prisma.TransactionClient

const MARK = 'de500001'
const uid = () => randomUUID().replace(/^.{8}/, MARK)
const HOUR = 3_600_000

const IEEE = 'Institute of Electrical and Electronics Engineers'
const EWB = 'Engineers Without Borders'
const LRC = 'Language Resource Center'
const PMSA = "Palestinian Medical Students' Association"
const ASCE = 'The American Society For Civil Engineers'
const SCOUTS = "An-Najah Scout's Group"

type Design = {
  layout: 'classic' | 'midnight' | 'ribbon'
  title: string
  text: string
  colors: [background: string, text: string, accent: string, trim?: string]
  presenter?: [name: string, title: string]
}

type Past = {
  club: string
  title: string
  about: string
  category: 'WORKSHOP' | 'SEMINAR' | 'VOLUNTEERING' | 'COMPETITION' | 'TALK' | 'SOCIAL'
  day: number
  from: string
  to: string
  place: string
  image: string
  fees?: [member: number, other: number]
  organizer?: boolean
  missed?: boolean
  design?: Design
}

/** Every certificate looks different, the way each club would design its own. */
const PAST: Past[] = [
  {
    club: IEEE, title: 'Arduino Night Build', category: 'WORKSHOP', day: -12, from: '16:00', to: '19:00', place: 'Electronics Lab, Engineering Building', image: '1553406830-ef2513450d76',
    about: 'Build a small weather station in one evening, from the first wire to the screen.',
    design: { layout: 'midnight', title: 'Certificate of Achievement', text: 'For building a working weather station in one evening.', colors: ['#14213D', '#FFF9EF', '#F5D968'], presenter: ['Lina Haddad', 'Workshop lead'] },
  },
  {
    club: SCOUTS, title: 'Olive Harvest Weekend', category: 'VOLUNTEERING', day: -19, from: '08:00', to: '15:00', place: 'Burin, Nablus', image: '1542601906990-b4d3fb778b09', organizer: true,
    about: 'A day in the fields helping local families bring in the olives.',
    design: { layout: 'ribbon', title: 'Certificate of Appreciation', text: 'With thanks for planning the day and looking after everyone.', colors: ['#FBFAF1', '#1F2E1C', '#55702F', '#C9A227'] },
  },
  {
    club: PMSA, title: 'Healthy Study Habits', category: 'SEMINAR', day: -24, from: '12:00', to: '13:30', place: 'Lecture Hall 2, Faculty of Medicine', image: '1434030216411-0b793f4b4173',
    about: 'Sleep, breaks and food: small changes that help you through exams.',
    design: { layout: 'classic', title: 'Certificate of Attendance', text: 'For taking part in the full seminar.', colors: ['#F7FBFC', '#12333B', '#1F7A8C'], presenter: ['Reem Saleh', 'Medical student'] },
  },
  {
    club: ASCE, title: 'Bridge Building Challenge', category: 'COMPETITION', day: -33, from: '10:00', to: '15:00', place: 'Civil Lab, Engineering Building', image: '1541976590-713941681591',
    about: 'Teams of three build a bridge from paper and glue. The strongest one wins.',
    design: { layout: 'classic', title: 'Second Place', text: 'For a paper bridge that carried 14 kilograms.', colors: ['#FFFDF7', '#3A1A0E', '#B4532A', '#1B2A4A'] },
  },
  {
    club: LRC, title: 'Public Speaking in English', category: 'WORKSHOP', day: -40, from: '11:00', to: '14:00', place: 'Language Resource Center', image: '1509062522246-3755977927d7', fees: [10, 15],
    about: 'Practise a three-minute talk with a small and friendly group.',
    design: { layout: 'ribbon', title: 'Certificate of Completion', text: 'For three hours of practice and one very good talk.', colors: ['#FFFBFC', '#3B0F1D', '#8A1C3B'] },
  },
  {
    club: PMSA, title: 'Mental Health Open Talk', category: 'TALK', day: -16, from: '13:00', to: '14:30', place: 'Prince Turki Theatre', image: '1515187029135-18ee286d815b',
    about: 'An open and gentle talk about stress, with time for questions.',
  },
  {
    club: IEEE, title: 'Circuit Design Basics', category: 'WORKSHOP', day: -29, from: '09:30', to: '12:30', place: 'Computer Lab 3, Engineering Building', image: '1518770660439-4636190af475', missed: true,
    about: 'Read a circuit drawing and make your own.',
    design: { layout: 'classic', title: 'Certificate of Participation', text: 'For completing the circuit design workshop.', colors: ['#FFFDF7', '#1A1028', '#8A5A24'] },
  },
  {
    // The student is an administrator here, so these certificates wait for them to send.
    club: EWB, title: 'Water Station Repair Day', category: 'VOLUNTEERING', day: -8, from: '09:00', to: '13:00', place: 'Askar, Nablus', image: '1523240795612-9a054b0db644', organizer: true,
    about: 'Fix two public water stations together with the municipality team.',
    design: { layout: 'classic', title: 'Certificate of Service', text: 'For a morning of careful work that people use every day.', colors: ['#F6FAFF', '#1B2A4A', '#2F5D9B', '#F5D968'] },
  },
]

/** Events from seed-demo.ts to join. After their day passes, --catch-up records who came. */
const COMING: { title: string; as?: 'ORGANIZER'; pay?: 'ONLINE' | 'CASH' | 'WAITING' }[] = [
  { title: 'First Aid Training' }, { title: 'Stargazing Night' }, { title: 'School Renovation Volunteer Day', as: 'ORGANIZER' },
  { title: 'Winter Hike', pay: 'WAITING' }, { title: 'Python for Engineers' }, { title: 'IELTS Preparation Session', pay: 'ONLINE' },
  { title: 'Inside a Construction Site' }, { title: 'Campus Robotics Competition', pay: 'CASH' }, { title: 'Campfire Evening' },
]

const minutesAfter = (days: number, minutes = 0) => new Date(ago(days).getTime() + minutes * 60_000)

async function findStudent(tx: Tx | PrismaClient, universityId: string) {
  const account = await tx.account.findFirst({
    where: { role: 'STUDENT', status: 'ACTIVE', universityStudent: { universityId } },
    include: { universityStudent: { include: { major: true, memberships: { where: { expiresAt: { gt: now } } } } } },
  })
  if (!account?.universityStudent) throw new Error('No active student account has that university ID.')
  return { accountId: account.id, student: account.universityStudent }
}

type Person = { accountId: string; majorId: string; facultyId: string; clubIds: Set<string> }

async function add(prisma: PrismaClient, universityId: string) {
  await prisma.$transaction(async tx => {
    if (await tx.event.count({ where: { id: { gte: `${MARK}-0000-0000-0000-000000000000`, lte: `${MARK}-ffff-ffff-ffff-ffffffffffff` } } })) {
      throw new Error('These records are already there. Run with --remove first to refresh them.')
    }
    const { accountId, student } = await findStudent(tx, universityId)
    const deanship = await tx.account.findFirstOrThrow({ where: { role: 'DEANSHIP', status: 'ACTIVE' } })
    const clubs = new Map((await tx.club.findMany({
      where: { status: 'ACTIVE' }, include: { supervisor: true, adminAssignments: { where: { revokedAt: null }, orderBy: { position: 'asc' } } },
    })).map(club => [club.name, club]))
    const club = (name: string) => clubs.get(name)!
    const leader = (name: string) => club(name).adminAssignments.find(item => item.position === 'PRESIDENT')!.accountId
    const me: Person = { accountId, majorId: student.majorId, facultyId: student.major.facultyId, clubIds: new Set(student.memberships.map(item => item.clubId)) }
    const others: Person[] = (await tx.account.findMany({
      where: { email: { startsWith: 'demo.', endsWith: '@example.test' }, clubAdminAssignments: { none: {} } },
      include: { universityStudent: { include: { major: true, memberships: { where: { expiresAt: { gt: now } } } } } }, orderBy: { email: 'asc' },
    })).map(item => ({
      accountId: item.id, majorId: item.universityStudent!.majorId, facultyId: item.universityStudent!.major.facultyId,
      clubIds: new Set(item.universityStudent!.memberships.map(row => row.clubId)),
    }))
    if (others.length < 20) throw new Error('Run seed-demo.ts first.')

    async function register(event: { id: string; clubId: string; memberFee: Prisma.Decimal; nonMemberFee: Prisma.Decimal; registrationDeadlineAt: Date | null; revision: number },
      who: Person, registeredAt: Date, options: { as?: 'ORGANIZER'; pay?: 'ONLINE' | 'CASH' | 'WAITING'; cashier: string }) {
      const id = uid(), member = who.clubIds.has(event.clubId), organizer = options.as === 'ORGANIZER'
      const tier = organizer ? 'ORGANIZER' as const : member ? 'MEMBER' as const : 'NON_MEMBER' as const
      const due = organizer ? 0 : Number(member ? event.memberFee : event.nonMemberFee)
      const waiting = due > 0 && options.pay === 'WAITING'
      const confirmedAt = waiting ? null : new Date(registeredAt.getTime() + (due ? 2 * HOUR : 0))
      await tx.eventRegistration.create({
        data: {
          id, eventId: event.id, accountId: who.accountId, participationType: organizer ? 'ORGANIZER' : 'ATTENDEE', quotedTier: tier,
          eligibilitySnapshot: { tier, amount: due.toFixed(2), currency: 'ILS', eligible: true, isMember: member, majorId: who.majorId, facultyId: who.facultyId, eventRevision: event.revision, evaluatedAt: registeredAt.toISOString() },
          registeredRevision: event.revision, amountDue: due, paymentDeadlineAt: event.registrationDeadlineAt, registeredAt, createdAt: registeredAt, confirmedAt,
          organizerClubIds: organizer ? [event.clubId] : undefined, status: waiting ? 'PENDING_PAYMENT' : 'CONFIRMED',
          paymentStatus: !due ? 'NOT_REQUIRED' : waiting ? 'PENDING' : 'PAID',
        },
      })
      await tx.eventRegistrationHistory.createMany({
        data: ([['CREATED', registeredAt], ['CONFIRMED', confirmedAt]] as const).flatMap(([kind, occurredAt]) => occurredAt ? [{
          registrationId: id, generation: 1, kind, revision: event.revision, snapshot: { tier, amount: due.toFixed(2), status: kind }, reason: 'DEMO_DATA',
          actorId: who.accountId, transitionKey: `demo:${id}:${kind}`, occurredAt,
        }] : []),
      })
      if (due > 0) {
        const paymentId = uid(), online = options.pay === 'ONLINE'
        await tx.payment.create({
          data: {
            id: paymentId, eventRegistrationId: id, eventRegistrationGeneration: 1, method: online ? 'ONLINE' : 'IN_PERSON', provider: online ? 'SIMULATED' : 'MANUAL',
            status: waiting ? 'AWAITING_CASH' : 'CONFIRMED', amount: due, confirmedAt, confirmedByAccountId: waiting || online ? null : options.cashier, createdAt: registeredAt,
          },
        })
        if (online) await tx.paymentAttempt.create({ data: attempt(paymentId, confirmedAt!) })
      }
      return { id, due }
    }

    const alert = async (row: { kind: string; title: string; body: string; target: string; eventId: string; when: Date; read: boolean }) => {
      const id = uid()
      await tx.eventNotification.create({
        data: {
          id, recipientAccountId: accountId, eventId: row.eventId, category: 'EVENT', kind: row.kind, title: row.title, body: row.body, targetReference: row.target,
          context: 'PERSONAL', createdAt: row.when, readAt: row.read ? new Date(row.when.getTime() + 5 * HOUR) : null,
          dedupKey: `notification:v2:${createHash('sha256').update(id).digest('hex')}`,
        },
      })
    }

    // Events that already happened
    for (const [index, plan] of PAST.entries()) {
      const target = club(plan.club), creator = leader(plan.club), eventId = uid()
      const startsAt = at(plan.day, plan.from), endsAt = at(plan.day, plan.to), closes = at(plan.day - 1, '20:00')
      const submittedAt = ago(-plan.day + 22), decidedAt = new Date(submittedAt.getTime() + DAY)
      const event = await tx.event.create({
        data: {
          id: eventId, clubId: target.id, createdByAccountId: creator, title: plan.title, description: plan.about, category: plan.category, status: 'PUBLISHED',
          startDate: day(startsAt), endDate: day(endsAt), startTime: plan.from, endTime: plan.to, startsAt, endsAt, deliveryMode: 'IN_PERSON', location: plan.place,
          imageUrl: photo(plan.image), registrationOpen: true, registrationDeadline: day(closes), registrationDeadlineAt: closes, eligibility: 'ALL_STUDENTS', capacity: 40,
          isFree: !plan.fees, memberFee: plan.fees?.[0] ?? 0, nonMemberFee: plan.fees?.[1] ?? 0, issuesCertificate: Boolean(plan.design),
          certificateConfiguration: plan.design && certificate(plan.club, plan.design), approvalRound: 1, submittedAt,
          publishedAt: new Date(decidedAt.getTime() + DAY), createdAt: new Date(submittedAt.getTime() - DAY),
        },
        include: { collaborators: true, eligibleFaculties: true, eligibleMajors: true },
      })
      const common = { eventId, round: 1, revision: 1, proposalSnapshot: createEventProposalSnapshot(event), createdAt: submittedAt, coveredClubIds: [target.id], status: 'APPROVED' as const }
      await tx.eventApproval.createMany({
        data: [
          ...(target.supervisor ? [{ ...common, id: uid(), reviewerKey: `SUPERVISOR:${target.supervisor.id}`, reviewerType: 'SUPERVISOR' as const, supervisorId: target.supervisor.id, reviewerAccountId: target.supervisor.accountId, decidedAt }] : []),
          { ...common, id: uid(), reviewerKey: 'DEANSHIP', reviewerType: 'DEANSHIP' as const, reviewerAccountId: deanship.id, decidedAt: new Date(decidedAt.getTime() + DAY / 2) },
        ],
      })
      const guests = Array.from({ length: 11 }, (_, i) => others[(index * 7 + i * 5) % others.length])
      const mine = await register(event, me, ago(-plan.day + 9), { as: plan.organizer ? 'ORGANIZER' : undefined, pay: 'ONLINE', cashier: creator })
      for (const [i, guest] of [...new Set(guests)].entries()) {
        await register(event, guest, ago(-plan.day + 8 - i * 0.4), { pay: i % 2 ? 'ONLINE' : 'CASH', cashier: creator })
      }
      await reconcileEventInvitations(tx, eventId, new Date(startsAt.getTime() - 2 * DAY))
      // Attendance is only taken where there are certificates.
      if (plan.design) await finish(tx, eventId, creator, plan.missed ? [mine.id] : [])
      await tx.eventNotification.updateMany({ where: { eventId }, data: { readAt: endsAt, createdAt: new Date(startsAt.getTime() - 2 * DAY) } })
    }

    // Events still to come
    for (const [i, plan] of COMING.entries()) {
      const event = await tx.event.findFirst({ where: { title: plan.title, status: 'PUBLISHED', startsAt: { gt: now }, id: { gte: 'de500000-0000-0000-0000-000000000000', lte: 'de500000-ffff-ffff-ffff-ffffffffffff' } }, include: { club: true } })
      if (!event) { console.log(`skipped ${plan.title}: it is not coming up any more`); continue }
      if (await tx.eventRegistration.count({ where: { eventId: event.id, accountId } })) { console.log(`skipped ${plan.title}: already joined`); continue }
      const when = minutesAfter(4.5 - i * 0.45)
      const { id } = await register(event, me, when, { as: plan.as, pay: plan.pay, cashier: clubs.get(event.club.name)?.adminAssignments[0]?.accountId ?? deanship.id })
      const waiting = plan.pay === 'WAITING'
      await alert({
        kind: waiting ? 'REGISTRATION_PAYMENT_REQUIRED' : 'REGISTRATION_CONFIRMED', eventId: event.id, target: `event-registration:${id}`, when, read: i < 5 && !waiting,
        title: waiting ? 'Event payment required' : 'Event registration confirmed',
        body: waiting
          ? 'Your event registration is pending payment. Open your registration to review the amount, deadline and available payment options.'
          : 'Your event registration is confirmed. Open your registration to review the event and any available invitation.',
      })
      await reconcileEventInvitations(tx, event.id, now)
    }

    // The student's own chats with clubs
    async function chat(name: string, studentAccountId: string, started: Date, lines: string[], readByStudent: number, readByClub: number) {
      if (await tx.clubConversation.count({ where: { studentAccountId, clubId: club(name).id } })) { console.log(`skipped a chat with ${name}: there is one already`); return }
      const id = uid(), answering = name === EWB ? accountId : leader(name)
      await tx.clubConversation.create({ data: { id, studentAccountId, clubId: club(name).id, lastSequence: lines.length, createdAt: started, updatedAt: new Date(started.getTime() + lines.length * 18 * 60_000) } })
      await tx.clubMessage.createMany({
        data: lines.map((body, i) => ({
          id: uid(), conversationId: id, body, side: i % 2 ? 'CLUB' as const : 'STUDENT' as const, senderAccountId: i % 2 ? answering : studentAccountId,
          clientMessageId: uid(), sequence: i + 1, createdAt: new Date(started.getTime() + i * 18 * 60_000),
        })),
      })
      await tx.clubConversationReadState.createMany({
        data: [
          { conversationId: id, accountId: studentAccountId, side: 'STUDENT', lastReadSequence: readByStudent },
          { conversationId: id, accountId: answering, side: 'CLUB', lastReadSequence: readByClub },
        ],
      })
    }
    await chat(IEEE, accountId, ago(1.2), ['Hi! Do I bring my own laptop to Python for Engineers?', 'Yes please, with Python already installed.', 'Great. Is there a list of what to install?', 'I will send it to everyone the day before.'], 3, 4)
    await chat(SCOUTS, accountId, ago(2.6), ['How cold does it get on the Winter Hike?', 'Around 6 degrees in the morning. Bring a warm jacket and good shoes.'], 1, 2)
    await chat(LRC, accountId, ago(6), ['Thank you for the public speaking workshop, I really enjoyed it.', 'You did very well! The next one is in the spring.'], 2, 2)
    await chat(EWB, others[3].accountId, ago(0.4), ['Can I still join the school renovation day?'], 1, 0)
    await chat(EWB, others[9].accountId, ago(0.9), ['Will there be food on the renovation day?', 'Yes, lunch and water for everyone.', 'Perfect. Can my sister come too?'], 3, 2)

    // Club group chats
    async function group(name: string, lines: [string, string][], read: number) {
      const row = await tx.clubGroupConversation.upsert({ where: { clubId: club(name).id }, create: { clubId: club(name).id }, update: {} })
      const from = Number(row.lastSequence)
      await tx.clubGroupMessage.createMany({
        data: lines.map(([senderAccountId, body], i) => ({ id: uid(), conversationId: row.id, senderAccountId, clientMessageId: uid(), body, sequence: from + i + 1, createdAt: minutesAfter(3 - i, i * 47) })),
      })
      await tx.clubGroupConversation.update({ where: { id: row.id }, data: { lastSequence: from + lines.length } })
      const key = { conversationId: row.id, accountId, context: 'STUDENT' as const }
      const lastReadSequence = from + read
      await tx.clubGroupReadState.upsert({ where: { conversationId_accountId_context: key }, create: { ...key, lastReadSequence }, update: { lastReadSequence } })
    }
    await group(IEEE, [[leader(IEEE), 'Robotics teams: please send your team name before Thursday.'], [leader(IEEE), 'The Electronics Lab is open for practice every Monday from 14:00.'], [leader(IEEE), 'New soldering kits have arrived. Come and try them!']], 1)
    await group(SCOUTS, [[leader(SCOUTS), 'Meeting for the Winter Hike is at the Old Campus gate, 07:30 sharp.'], [leader(SCOUTS), 'We still need two people to help carry the first aid bags.']], 1)
    await group(EWB, [[accountId, 'Thank you all for the Water Station Repair Day. Both stations work again.'], [accountId, 'Gloves and paint for the school renovation are ready in Room 1140.']], 2)

    // Staff chats: the student as an administrator of Engineers Without Borders
    const isAdmin = club(EWB).adminAssignments.some(item => item.accountId === accountId)
    if (isAdmin) {
      type Side = { accountId: string; context: 'CLUB_ADMIN' | 'DEANSHIP' | 'SUPERVISOR'; clubId?: string }
      const mySide: Side = { accountId, context: 'CLUB_ADMIN', clubId: club(EWB).id }
      const keyOf = (side: Side) => [side.accountId, side.context, side.clubId ?? ''].join(':').toLowerCase().replace(/:(\w+):/, (_, context: string) => `:${context.toUpperCase()}:`)
      const talk = async (other: Side, started: Date, lines: ['me' | 'them', string][], read: number) => {
        const id = uid(), mineId = uid(), theirsId = uid(), conversationKey = [keyOf(mySide), keyOf(other)].sort().join('|')
        if (await tx.staffConversation.count({ where: { conversationKey } })) return
        await tx.staffConversation.create({ data: { id, conversationKey, lastSequence: lines.length, createdAt: started, updatedAt: new Date(started.getTime() + lines.length * 33 * 60_000) } })
        await tx.staffConversationParticipant.createMany({
          data: [{ id: mineId, conversationId: id, ...mySide, lastReadSequence: read }, { id: theirsId, conversationId: id, ...other, lastReadSequence: lines.length }],
        })
        await tx.staffMessage.createMany({
          data: lines.map(([who, body], i) => ({ id: uid(), conversationId: id, senderParticipantId: who === 'me' ? mineId : theirsId, clientMessageId: uid(), body, sequence: i + 1, createdAt: new Date(started.getTime() + i * 33 * 60_000) })),
        })
      }
      await talk({ accountId: deanship.id, context: 'DEANSHIP' }, ago(1.1), [['me', 'Good morning. Can we use the university bus for the school renovation day?'], ['them', 'Yes. Please send the number of students two days before.'], ['them', 'The bus leaves at 07:45 from the main gate.']], 2)
      const supervisor = club(EWB).supervisor
      if (supervisor) await talk({ accountId: supervisor.accountId, context: 'SUPERVISOR' }, ago(3.3), [['them', 'The report for the repair day looks good.'], ['me', 'Thank you! I will send the certificates this week.']], 2)
    }
  }, { timeout: 120_000, maxWait: 10_000 })
  console.log('Records added.')
}

function certificate(club: string, design: Design): Prisma.InputJsonObject {
  const base = createDefaultCertificateConfiguration()
  const [backgroundColor, textColor, accentColor, trimColor] = design.colors
  return {
    ...base, layout: design.layout, title: design.title, description: design.text, preparedBy: club, hostingInstitution: 'An-Najah National University',
    presenter: design.presenter ? { name: design.presenter[0], professionalTitle: design.presenter[1], affiliation: null } : null,
    appearance: { ...base.appearance, backgroundColor, textColor, accentColor, ...(trimColor && { trimColor }) },
  }
}

/** Marks who came and closes the attendance list, as a club administrator would. */
async function finish(tx: Tx, eventId: string, marker: string, absent: string[]) {
  const event = await tx.event.findUniqueOrThrow({ where: { id: eventId } })
  const confirmed = await tx.eventRegistration.findMany({ where: { eventId, status: 'CONFIRMED' }, orderBy: { registeredAt: 'asc' } })
  const codes = new Map((await tx.eventInvitation.findMany({ where: { eventId, revokedAt: null } })).map(item => [item.registrationId, item.id]))
  const already = new Map((await tx.attendance.findMany({ where: { registration: { eventId } } })).map(item => [item.registrationId, item]))
  const present = confirmed.filter((item, i) => !already.has(item.id) && !absent.includes(item.id) && i % 9 !== 8).map((item, i) => {
    const invitationId = event.deliveryMode === 'ONLINE' ? null : codes.get(item.id) ?? null
    return {
      id: uid(), registrationId: item.id, generation: item.generation, eventRevision: event.revision, status: 'PRESENT' as const,
      method: invitationId ? 'QR' as const : 'MANUAL' as const, participationType: item.participationType, markedByAccountId: marker,
      markedAt: new Date(event.startsAt!.getTime() + (i * 71 + 30) * 1000), invitationId,
    }
  })
  await tx.attendance.createMany({ data: present })
  const ids = new Map([...[...already.values()].map(item => [item.registrationId, item.id] as const), ...present.map(item => [item.registrationId, item.id] as const)])
  const finishedAt = new Date(event.endsAt!.getTime() + HOUR)
  await tx.event.update({
    where: { id: eventId },
    data: {
      attendanceFinalizedAt: finishedAt, attendanceFinalizedByAccountId: marker,
      attendanceFinalizationSnapshot: {
        version: 1, eventRevision: event.revision, finalizedAt: finishedAt.toISOString(),
        participants: confirmed.map(item => ({
          registrationId: item.id, generation: item.generation, eventRevision: event.revision, participationType: item.participationType,
          attendanceId: ids.get(item.id) ?? null, status: ids.has(item.id) ? 'PRESENT' : 'ABSENT',
        })),
      },
    },
  })
}

/** Demo events the student joined that have ended since: record who came. */
async function catchUp(prisma: PrismaClient, universityId: string) {
  const { accountId } = await findStudent(prisma, universityId)
  const events = await prisma.event.findMany({
    where: { endsAt: { lt: now }, status: 'PUBLISHED', issuesCertificate: true, attendanceFinalizedAt: null, registrations: { some: { accountId, id: { gte: `${MARK}-0000-0000-0000-000000000000`, lte: `${MARK}-ffff-ffff-ffff-ffffffffffff` }, status: 'CONFIRMED' } } },
    include: { club: { include: { adminAssignments: { where: { revokedAt: null }, orderBy: { position: 'asc' } } } } },
  })
  for (const event of events) {
    const marker = event.club.adminAssignments[0]?.accountId ?? event.createdByAccountId
    await prisma.$transaction(tx => finish(tx, event.id, marker, []), { timeout: 60_000 })
    console.log(`done    attendance for ${event.title}`)
  }
  if (!events.length) console.log('Nothing has ended since last time.')
}

/** The real API sends the certificates, so its own rules and notifications apply. */
async function live(prisma: PrismaClient, universityId: string) {
  const { accountId } = await findStudent(prisma, universityId)
  const password = readPassword()
  const events = await prisma.event.findMany({
    where: { issuesCertificate: true, certificatesIssuedAt: null, attendanceFinalizedAt: { not: null }, registrations: { some: { accountId, id: { gte: `${MARK}-0000-0000-0000-000000000000`, lte: `${MARK}-ffff-ffff-ffff-ffffffffffff` } } } },
    include: { club: { include: { adminAssignments: { where: { revokedAt: null, position: 'PRESIDENT' }, include: { account: true } } } } },
  })
  for (const event of events) {
    const email = event.club.adminAssignments[0]?.account.email
    if (!email?.endsWith('@example.test')) { console.log(`waiting ${event.title}: its club administrator sends these certificates in the app`); continue }
    const signIn = await fetch(`${API}/auth/login`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ email, password }) })
    if (!signIn.ok) throw new Error(`Demo sign-in failed (${signIn.status})`)
    const { accessToken } = await signIn.json() as { accessToken: string }
    const reply = await fetch(`${API}/events/${event.id}/certificates`, { method: 'POST', headers: { authorization: `Bearer ${accessToken}` } })
    console.log(reply.ok ? `sent    ${event.title}` : `failed  ${event.title}: ${reply.status} ${(await reply.text()).slice(0, 200)}`)
    if (!reply.ok) process.exitCode = 1
  }
}

async function main() {
  const prisma = new PrismaClient({ adapter: new PrismaPg({ connectionString: assertLocal(process.env.DATABASE_URL) }) })
  const flag = (name: string) => process.argv.includes(name)
  try {
    if (flag('--remove')) {
      await prisma.$transaction(tx => removeStudentDemo(tx), { timeout: 60_000 })
      console.log('Records removed.')
      return
    }
    const universityId = process.argv[process.argv.indexOf('--id') + 1]
    if (!flag('--id') || !/^\d+$/.test(universityId ?? '')) throw new Error('Say which student: --id <university id>')
    if (flag('--live')) await live(prisma, universityId)
    else if (flag('--catch-up')) await catchUp(prisma, universityId)
    else await add(prisma, universityId)
  } finally {
    await prisma.$disconnect()
  }
}

main().catch(error => {
  console.error('Demo records failed:', error instanceof Error ? error.message : error)
  process.exitCode = 1
})
