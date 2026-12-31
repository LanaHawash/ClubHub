/**
 * Demo data for the LOCAL development database only.
 *
 *   npx tsx prisma/seed-demo.ts            add the demo data
 *   npx tsx prisma/seed-demo.ts --live     add the steps that need the API running
 *   npx tsx prisma/seed-demo.ts --remove   take all of it away again
 *
 * Every student here is invented. Their IDs start with 9900 and their emails end
 * in @example.test, so no real person is involved and no email can be delivered.
 * Dates are counted from today: remove and add again to refresh them.
 */
import 'dotenv/config'
import { randomBytes, randomUUID } from 'node:crypto'
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { PrismaPg } from '@prisma/adapter-pg'
import { hash } from 'bcrypt'
import { Prisma, PrismaClient } from '../src/generated/prisma/client'
import { createEventProposalSnapshot } from '../src/modules/events/event-proposal-snapshot'
import { createDefaultCertificateConfiguration } from '../src/shared/events/event-certificate-configuration'
import { reconcileEventInvitations } from '../src/shared/events/event-invitation-lifecycle'

type Tx = Prisma.TransactionClient

const MARK = 'de500000'
const EMAILS = '@example.test'
export const API = process.env.DEMO_API_URL ?? 'http://localhost:3000'
// The backups folder is ignored by git.
const SIGN_INS = join(__dirname, '../../../backups/demo-accounts.txt')
export const DAY = 86_400_000
export const now = new Date()

const uid = () => randomUUID().replace(/^.{8}/, MARK)
export const ago = (days: number) => new Date(now.getTime() - days * DAY)

/** A clock time in Nablus, so many days from today. */
export function at(days: number, time: string) {
  const day = new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Hebron' })
    .format(new Date(now.getTime() + days * DAY))
  const guess = new Date(`${day}T${time}:00Z`)
  const zone = new Intl.DateTimeFormat('en-US', { timeZone: 'Asia/Hebron', timeZoneName: 'longOffset' })
    .formatToParts(guess).find(part => part.type === 'timeZoneName')!.value
  const [, hours, minutes] = /GMT([+-]\d+):(\d+)/.exec(zone)!
  return new Date(guess.getTime() - (Number(hours) * 60 + Number(minutes)) * 60_000)
}

const FIRST = [
  'Lina', 'Rami', 'Sara', 'Omar', 'Dana', 'Yousef', 'Hala', 'Tariq', 'Noor', 'Maya', 'Karim', 'Rana',
  'Samir', 'Layan', 'Adam', 'Jana', 'Fadi', 'Salma', 'Majd', 'Tala', 'Zaid', 'Farah', 'Basel', 'Reem',
]
const LAST = ['Haddad', 'Odeh', 'Mansour', 'Khalil', 'Issa', 'Nasser', 'Saleh', 'Jaber', 'Qasem', 'Darwish', 'Hamdan']

const IEEE = 'Institute of Electrical and Electronics Engineers'
const EWB = 'Engineers Without Borders'
const LRC = 'Language Resource Center'
const PMSA = "Palestinian Medical Students' Association"
const MLSA = "Medical Laboratory Students' Association"
const PHYSICS = 'Student Association for Physics and Astronomy'
const ASCE = 'The American Society For Civil Engineers'
const SCOUTS = "An-Najah Scout's Group"

const MAJORS: [string, number][] = [
  ['Computer Engineering', 9], ['Electrical Engineering', 6], ['Computer Science', 5],
  ['Mechatronics Engineering', 4], ['Cyber Security', 4], ['Telecommunication Engineering', 3],
  ['Civil Engineering', 7], ['Architectural Engineering', 4], ['Industrial Engineering', 4],
  ['Medical Laboratory Sciences', 6], ['Physics', 6], ['Accounting', 6], ['Doctor of Medicine', 8],
]

export const photo = (id: string) => `https://images.unsplash.com/photo-${id}?auto=format&fit=crop&q=80&w=1200`

type Plan = {
  key?: string
  club: string
  title: string
  about: string
  category: 'WORKSHOP' | 'SEMINAR' | 'CAMPAIGN' | 'CONFERENCE' | 'SOCIAL' | 'VOLUNTEERING' | 'COMPETITION' | 'TALK' | 'OTHER'
  day: number
  from: string
  to: string
  endDay?: number
  place: string
  online?: string | null
  image?: string
  fees?: [number, number]
  seats?: number | null
  noRegistration?: boolean
  membersOnly?: boolean
  certificate?: boolean
  with?: string[]
  coming?: number
  organizers?: number
  waiting?: number
  expired?: number
  left?: number
  came?: number
  finished?: boolean
  costs?: [string, number][]
  filed?: boolean
  state?: 'DRAFT' | 'HALF_APPROVED' | 'REJECTED' | 'CANCELLED'
  note?: string
}

const PLANS: Plan[] = [
  // IEEE: already happened
  { key: 'soldering', club: IEEE, title: 'Soldering Basics Workshop', category: 'WORKSHOP', day: -13, from: '10:00', to: '13:00', place: 'Electronics Lab, Engineering Building', image: '1518770660439-4636190af475', fees: [10, 20], seats: 24, certificate: true, coming: 21, organizers: 2, came: 19, finished: true, costs: [['Solder wire and flux', 95], ['Practice boards', 120], ['Snacks and water', 45]], filed: true, about: 'A hands-on session for beginners. Learn how to hold the iron, make a clean joint, and fix common mistakes. Everyone takes home a small blinking circuit they built themselves.' },
  { key: 'careers', club: IEEE, title: 'Careers in Embedded Systems', category: 'TALK', day: -6, from: '18:00', to: '19:30', place: 'Zoom', online: 'https://zoom.us/j/99000000001', image: '1551836022-d5d88e9218df', seats: 60, certificate: true, coming: 26, came: 22, finished: true, about: 'Three graduates talk about their first jobs in embedded systems, what they wish they had learned earlier, and how to prepare for an interview. Questions are welcome.' },
  { key: 'pcb', club: IEEE, title: 'Introduction to PCB Design', category: 'WORKSHOP', day: -3, from: '09:30', to: '14:00', place: 'Computer Lab 3, Engineering Building', image: '1558494949-ef010cbdcc31', fees: [15, 30], seats: 25, certificate: true, coming: 22, organizers: 2, came: 17, costs: [['Printed handouts', 40], ['Sample boards', 160]], about: 'Design your first printed circuit board from start to finish: draw the schematic, place the parts, route the tracks, and export the files a factory needs.' },
  // IEEE: happening now
  { key: 'hackathon', club: IEEE, title: 'Winter Hardware Hackathon', category: 'COMPETITION', day: -1, endDay: 2, from: '09:00', to: '18:00', place: 'Innovation Hub, New Campus', image: '1531482615713-2afd69097998', seats: 40, certificate: true, coming: 28, organizers: 3, came: 9, about: 'Four days, one challenge: build a device that saves energy on campus. Teams of up to four share tools, parts and mentors, then present their work to the judges.' },
  // IEEE: coming up
  { key: 'pi', club: IEEE, title: 'Raspberry Pi Home Automation', category: 'WORKSHOP', day: 6, from: '10:00', to: '14:00', place: 'Electronics Lab, Engineering Building', image: '1553406830-ef2513450d76', fees: [15, 25], seats: 30, certificate: true, coming: 22, organizers: 2, waiting: 4, expired: 2, left: 1, about: 'Turn a Raspberry Pi into the brain of a smart home. You will read sensors, switch a lamp from your phone, and set simple rules that run on their own. Bring a laptop.' },
  { key: 'women', club: IEEE, title: 'Women in Engineering Panel', category: 'SEMINAR', day: 13, from: '12:00', to: '14:00', place: 'Prince Turki Theatre', image: '1515187029135-18ee286d815b', seats: 80, coming: 38, organizers: 2, left: 2, about: 'Engineers from industry and the university share how they got started, the choices that mattered, and the advice they would give their younger selves. Coffee afterwards.' },
  { key: 'python', club: IEEE, title: 'Python for Engineers', category: 'WORKSHOP', day: 19, from: '17:00', to: '19:00', place: 'Google Meet', online: 'https://meet.google.com/demo-only-link', image: '1526374965328-7f61d4dc18c5', seats: 50, certificate: true, coming: 31, about: 'A practical evening of Python for engineering students. Clean up measurement data, draw clear charts, and automate the small jobs that eat your study time.' },
  { key: 'robotics', club: IEEE, title: 'Campus Robotics Competition', category: 'COMPETITION', day: 31, from: '09:00', to: '16:00', place: 'Sports Hall, New Campus', image: '1485827404703-89b55fcc595e', fees: [20, 35], seats: 60, certificate: true, with: [EWB], coming: 24, organizers: 3, waiting: 3, about: 'Line followers, sumo robots and a free category. Enter alone or as a team, test on the real track in the morning, and compete in the afternoon.' },
  { key: 'solar', club: IEEE, title: 'Solar Station Site Visit', category: 'OTHER', day: 41, from: '08:30', to: '13:30', place: 'Meet at the New Campus main gate', image: '1509391366360-2e959784a276', seats: 20, membersOnly: true, coming: 20, about: 'Walk through a working solar station with its engineers. See the panels, inverters and control room, and learn how the station feeds the grid. Transport is included.' },
  { key: 'drone', club: IEEE, title: 'Drone Flying Basics', category: 'WORKSHOP', day: 10, from: '11:00', to: '14:00', place: 'Football Field, New Campus', image: '1473968512647-3e447244af8f', fees: [20, 30], seats: 16, coming: 11, state: 'CANCELLED', note: 'The flying permit was not issued in time.', about: 'Learn how a drone stays in the air, how to plan a safe flight, and how to take steady photos. Everyone gets time at the controls with an instructor.' },
  // IEEE: not public yet
  { club: IEEE, title: 'Signal Processing Crash Course', category: 'WORKSHOP', day: 52, from: '10:00', to: '13:00', place: 'Computer Lab 1, Engineering Building', seats: 30, certificate: true, state: 'DRAFT', about: 'A short, friendly revision of filters, sampling and the Fourier transform before the midterm exams, with worked examples.' },
  { key: 'smart', club: IEEE, title: 'Smart Campus Ideas Day', category: 'CONFERENCE', day: 46, from: '09:00', to: '15:00', place: 'Prince Turki Theatre', image: '1541339907198-e08756dedf3f', seats: 100, certificate: true, state: 'DRAFT', about: 'Students from every faculty pitch one idea that would make campus life easier. The best three get mentoring and parts to build a first version.' },
  { club: IEEE, title: 'Solar Car Exhibition', category: 'OTHER', day: 38, from: '10:00', to: '15:00', place: 'Main Square, New Campus', image: '1581091226825-a6a2a5aee158', noRegistration: true, state: 'HALF_APPROVED', about: 'See the solar car built by engineering students up close, meet the team, and find out how to join next year. Open to everyone, no registration needed.' },
  { club: IEEE, title: 'Night Lab Marathon', category: 'WORKSHOP', day: 35, from: '20:00', to: '23:30', place: 'Electronics Lab, Engineering Building', seats: 20, state: 'REJECTED', note: 'The building closes at 20:00. Please choose an earlier time.', about: 'One long evening in the lab to finish your semester project, with older students around to help when you get stuck.' },

  // Engineers Without Borders
  { key: 'rain', club: EWB, title: 'Rainwater Harvesting Field Day', category: 'VOLUNTEERING', day: -9, from: '09:00', to: '14:00', place: 'Agricultural College, Tulkarm', image: '1542601906990-b4d3fb778b09', fees: [10, 15], seats: 30, certificate: true, coming: 24, organizers: 2, came: 20, finished: true, costs: [['Bus to Tulkarm', 180], ['Gloves and tools', 65]], about: 'Help install a small rainwater tank and learn how to size one for a family home. Wear closed shoes and bring water.' },
  { key: 'water', club: EWB, title: 'Clean Water Workshop', category: 'WORKSHOP', day: 8, from: '10:00', to: '13:00', place: 'Room 1140, Engineering Building', image: '1523240795612-9a054b0db644', fees: [10, 15], seats: 30, certificate: true, coming: 18, organizers: 2, waiting: 3, about: 'Build and test a simple water filter in small groups, then compare results. We finish with how the same design is used in villages without a network.' },
  { club: EWB, title: 'School Renovation Volunteer Day', category: 'VOLUNTEERING', day: 16, from: '08:00', to: '14:00', place: 'Balata School, Nablus', image: '1559027615-cd4628902d4a', seats: 45, certificate: true, coming: 33, organizers: 3, about: 'Paint two classrooms, repair desks and plant a small garden with the pupils. No experience needed. Lunch and transport are on us.' },
  { key: 'structures', club: EWB, title: 'Structural Model Contest', category: 'COMPETITION', day: 27, from: '10:00', to: '15:00', place: 'Civil Lab, Engineering Building', image: '1541976590-713941681591', fees: [15, 15], seats: 40, coming: 16, waiting: 2, about: 'Build the strongest tower you can from the same small box of materials. We load each one until it breaks. The lightest tower that holds the most wins.' },
  { key: 'expo', club: EWB, title: 'Green Technology Expo', category: 'CONFERENCE', day: 49, from: '09:30', to: '16:00', place: 'Exhibition Hall, New Campus', image: '1581091226825-a6a2a5aee158', seats: 120, state: 'DRAFT', about: 'A day of student projects about clean energy, water and recycling, with short talks and a place to try things yourself.' },

  // Other clubs
  { club: LRC, title: 'English Conversation Circle', category: 'SOCIAL', day: 5, from: '13:00', to: '14:30', place: 'Language Resource Center', image: '1509062522246-3755977927d7', seats: 25, coming: 19, about: 'Relaxed conversation in small groups, with a new topic every week. All levels are welcome and mistakes are part of the plan.' },
  { club: LRC, title: 'IELTS Preparation Session', category: 'WORKSHOP', day: 21, from: '11:00', to: '14:00', place: 'Language Resource Center', image: '1434030216411-0b793f4b4173', fees: [15, 25], seats: 30, certificate: true, coming: 14, about: 'What each part of the IELTS exam looks for, with timed practice and personal feedback on one writing task.' },
  { club: PMSA, title: 'First Aid Training', category: 'WORKSHOP', day: 11, from: '10:00', to: '14:00', place: 'Clinical Skills Lab, Faculty of Medicine', image: '1532938911079-1b06ac7ceec7', seats: 35, certificate: true, coming: 27, about: 'Practise CPR, choking and bleeding control on training models with medical students. Useful for everyone, whatever you study.' },
  { club: PMSA, title: 'Blood Donation Day', category: 'CAMPAIGN', day: 17, from: '09:00', to: '15:00', place: 'Main Square, New Campus', noRegistration: true, about: 'One donation can help three people. Come between lectures, it takes about half an hour. Please eat breakfast first.' },
  { club: MLSA, title: 'Medical Lab Open Day', category: 'SEMINAR', day: 23, from: '10:00', to: '13:00', place: 'Medical Laboratory, Faculty of Medicine', image: '1579154204601-01588f351e67', seats: 40, coming: 21, about: 'Follow a blood sample through the lab, look through the microscopes, and ask the students and staff who work there anything you like.' },
  { club: PHYSICS, title: 'Stargazing Night', category: 'SOCIAL', day: 14, from: '18:00', to: '21:00', place: 'Observatory, New Campus', image: '1419242902214-272b3f66ee7a', seats: 50, coming: 36, about: 'See Jupiter, the Orion nebula and the winter sky through the university telescopes. Dress warmly. Hot tea is provided.' },
  { club: ASCE, title: 'Inside a Construction Site', category: 'TALK', day: 29, from: '12:30', to: '14:00', place: 'Room 1230, Engineering Building', image: '1504307651254-35680f356dfd', seats: 60, coming: 25, about: 'A site engineer explains what really happens between the drawing and the finished building, with photos from a project in Nablus.' },
  { club: SCOUTS, title: 'Winter Hike', category: 'SOCIAL', day: 18, from: '07:30', to: '15:00', place: 'Meet at the Old Campus gate', image: '1464822759023-fed622ff2c3b', fees: [20, 30], seats: 40, coming: 23, about: 'A steady ten kilometre walk through the hills around Nablus with a warm lunch on the way. Good shoes are a must.' },
  { club: SCOUTS, title: 'Campfire Evening', category: 'SOCIAL', day: 44, from: '16:00', to: '20:00', place: 'Scout Camp, Nablus', image: '1504280390367-361c6d9f38f4', seats: 50, coming: 17, about: 'Songs, stories, tea and food cooked over the fire. Bring a jacket and someone who has never been to a campfire.' },
]

const MEMBERS: [string, number, number][] = [
  // club, first-time members, renewed members
  [IEEE, 19, 8], [EWB, 14, 5], [LRC, 7, 0], [PMSA, 7, 0], [MLSA, 5, 0], [ASCE, 8, 0], [SCOUTS, 9, 0],
]

const CHATS: [string, number, string[]][] = [
  [IEEE, 11, ['Hi, do I need my own Raspberry Pi for the workshop?', 'No, we have one for every two people. Just bring a laptop.', 'Great, thank you!']],
  [IEEE, 33, ['Can I join the robotics competition alone?']],
  [IEEE, 38, ['When will the certificates for the careers talk be sent?', 'This week, right after we check the design.']],
  [IEEE, 20, ['Is the hackathon still open for new teams?']],
  [EWB, 34, ['What should I wear for the school renovation day?', 'Old clothes and closed shoes. We bring the gloves.']],
  [EWB, 39, ['Is there a bus back from Balata School?']],
]

const NEWS: [string, string, 'ACADEMIC_CALENDAR' | 'REGISTRATION' | 'OPPORTUNITIES' | 'GENERAL', boolean, number][] = [
  ['Second semester starts soon', 'Lectures begin in the first week of February. Clubs are asked to finish booking rooms two weeks before their events.', 'ACADEMIC_CALENDAR', true, 1],
  ['Volunteer hours for club organizers', 'Organizers can now ask for their volunteer hours to be added to their activity record at the end of each semester.', 'OPPORTUNITIES', false, 4],
  ['Exhibition Hall bookings', 'The Exhibition Hall can be booked for January and February. Requests are answered within three working days.', 'GENERAL', false, 8],
]

export function assertLocal(connectionString: string | undefined): string {
  if (process.env.NODE_ENV === 'production') throw new Error('Demo data never goes into production.')
  if (!connectionString) throw new Error('DATABASE_URL is missing')
  const url = new URL(connectionString)
  const database = decodeURIComponent(url.pathname.slice(1))
  if (!['localhost', '127.0.0.1', '::1', '[::1]'].includes(url.hostname) || !/^clubhub_(dev|demo_test)$/.test(database)) {
    throw new Error(`Refused: demo data only goes into the local clubhub_dev database, not ${database}.`)
  }
  return connectionString
}

export function readPassword() {
  if (process.env.DEMO_PASSWORD) return process.env.DEMO_PASSWORD
  const saved = existsSync(SIGN_INS) && /^Password: (.+)$/m.exec(readFileSync(SIGN_INS, 'utf8'))?.[1]
  return saved || `Demo-${randomBytes(6).toString('base64url')}-1`
}

async function add(prisma: PrismaClient) {
  if (await prisma.account.count({ where: { email: { startsWith: 'demo.', endsWith: EMAILS } } })) {
    throw new Error('The demo data is already there. Run with --remove first to refresh it.')
  }
  const password = readPassword()
  const passwordHash = await hash(password, 12)

  const presidents = await prisma.$transaction(async tx => {
    const deanship = await tx.account.findFirstOrThrow({ where: { role: 'DEANSHIP', status: 'ACTIVE' } })
    const clubs = new Map((await tx.club.findMany({
      where: { status: 'ACTIVE' },
      include: {
        supervisor: true,
        eligibleMajors: true,
        membershipFeeVersions: { where: { purpose: 'STANDARD', effectiveAt: { lte: now } }, orderBy: { effectiveAt: 'desc' } },
        adminAssignments: { where: { revokedAt: null, position: 'PRESIDENT' } },
      },
    })).map(club => [club.name, club]))
    const club = (name: string) => {
      const found = clubs.get(name)
      if (!found) throw new Error(`Club not found: ${name}`)
      return found
    }

    // Students
    const taken = new Set((await tx.universityStudent.findMany({ select: { fullName: true } })).map(s => s.fullName))
    const majors = await tx.major.findMany({ where: { name: { in: MAJORS.map(([name]) => name) } } })
    const students: { id: string; accountId: string; name: string; email: string; major: (typeof majors)[number] }[] = []
    let turn = 0
    for (const [majorName, count] of MAJORS) {
      const major = majors.find(item => item.name === majorName)
      if (!major) throw new Error(`Major not found: ${majorName}`)
      for (let i = 0; i < count; i++) {
        let name: string
        do {
          name = `${FIRST[turn % FIRST.length]} ${LAST[(turn * 5 + 2 * Math.floor(turn / FIRST.length)) % LAST.length]}`
          turn++
        } while (taken.has(name))
        taken.add(name)
        students.push({
          id: uid(), accountId: uid(), name, major,
          email: `demo.${name.toLowerCase().replace(' ', '.')}${EMAILS}`,
        })
      }
    }
    // Mix the majors, always in the same order.
    const mixed = students.map((student, i) => ({ student, rank: (i * 37) % 72 }))
      .sort((a, b) => a.rank - b.rank).map(item => item.student)
    await tx.universityStudent.createMany({
      data: mixed.map((s, i) => ({ id: s.id, universityId: `9900${1001 + i}`, email: s.email, fullName: s.name, majorId: s.major.id, createdAt: ago(120) })),
    })
    await tx.account.createMany({
      data: mixed.map(s => ({ id: s.accountId, email: s.email, passwordHash, role: 'STUDENT' as const, universityStudentId: s.id, createdAt: ago(110) })),
    })

    // Members, with the payment behind each membership
    const members = new Map<string, typeof mixed>()
    const applications: Prisma.MembershipApplicationCreateManyInput[] = []
    const payments: Prisma.PaymentCreateManyInput[] = []
    const attempts: Prisma.PaymentAttemptCreateManyInput[] = []
    const memberships: Prisma.MembershipCreateManyInput[] = []
    const mayJoin = (name: string) => {
      const target = club(name)
      const allowed = new Set(target.eligibleMajors.map(item => item.majorId))
      return mixed.filter(s =>
        target.classification === 'MAJOR_BASED' ? allowed.has(s.major.id)
          : target.classification === 'FACULTY_BASED' ? s.major.facultyId === target.facultyId
            : true)
    }
    const officers = new Map<string, (typeof mixed)[number]>()
    const busy = new Set<string>()
    for (const [name, fresh, renewed] of MEMBERS) {
      const target = club(name)
      const joining = mayJoin(name).slice(0, fresh + renewed)
      members.set(name, joining)
      const president = joining.find(s => !busy.has(s.id))!
      busy.add(president.id)
      officers.set(name, president)
      const confirmedBy = target.adminAssignments[0]?.accountId ?? president.accountId
      const fees = target.membershipFeeVersions[0]
      if (!fees) throw new Error(`${name} has no membership fee yet`)
      joining.forEach((student, i) => {
        const renewal = i >= joining.length - renewed
        const paidAt = ago(3 + i * 3.4)
        const online = i % 3 === 1
        const applicationId = uid(), paymentId = uid()
        const amount = renewal ? fees.renewalFee : fees.firstTimeFee
        applications.push({
          id: applicationId, clubId: target.id, studentId: student.id, status: 'PAID', feeType: renewal ? 'RENEWAL' : 'FIRST_TIME',
          quotedAmount: amount, feeVersionId: fees.id, registrationModeAtSubmission: 'ALWAYS_OPEN',
          submittedAt: new Date(paidAt.getTime() - DAY), paymentDeadlineAt: new Date(paidAt.getTime() + 2 * DAY),
          originalDeadlineAt: new Date(paidAt.getTime() + 2 * DAY), paidAt, createdAt: new Date(paidAt.getTime() - DAY),
        })
        payments.push({
          id: paymentId, membershipApplicationId: applicationId, method: online ? 'ONLINE' : 'IN_PERSON',
          provider: online ? 'SIMULATED' : 'MANUAL', status: 'CONFIRMED', amount, confirmedAt: paidAt,
          confirmedByAccountId: online ? null : confirmedBy, createdAt: new Date(paidAt.getTime() - DAY / 2),
        })
        if (online) attempts.push(attempt(paymentId, paidAt))
        if (renewal) {
          memberships.push({ clubId: target.id, studentId: student.id, activatedAt: ago(372 + i * 3), expiresAt: paidAt, confirmedPaymentAt: ago(372 + i * 3) })
        }
        memberships.push({
          clubId: target.id, studentId: student.id, activatedAt: paidAt, expiresAt: new Date(paidAt.getTime() + 365 * DAY),
          confirmedPaymentAt: paidAt, sourceApplicationId: applicationId, sourcePaymentId: paymentId,
        })
      })
    }
    // People waiting at the desk to pay for their IEEE membership
    const ieeeFees = club(IEEE).membershipFeeVersions[0]
    mayJoin(IEEE).slice(27, 31).forEach((student, i) => {
      const applicationId = uid()
      applications.push({
        id: applicationId, clubId: club(IEEE).id, studentId: student.id, feeType: 'FIRST_TIME', quotedAmount: ieeeFees.firstTimeFee,
        feeVersionId: ieeeFees.id, registrationModeAtSubmission: 'ALWAYS_OPEN', submittedAt: ago(1 + i / 4),
        paymentDeadlineAt: at(20 + i, '15:00'), originalDeadlineAt: at(20 + i, '15:00'), createdAt: ago(1 + i / 4),
      })
      payments.push({ id: uid(), membershipApplicationId: applicationId, method: 'IN_PERSON', provider: 'MANUAL', status: 'AWAITING_CASH', amount: ieeeFees.firstTimeFee, createdAt: ago(1 + i / 4) })
    })
    await tx.membershipApplication.createMany({ data: applications })
    await tx.payment.createMany({ data: payments })
    await tx.paymentAttempt.createMany({ data: attempts })
    await tx.membership.createMany({ data: memberships })

    // Boards. A demo president only where the club has nobody in charge.
    const signIns: { club: string; email: string }[] = []
    const leader = new Map<string, string>()
    for (const [name] of MEMBERS) {
      const target = club(name)
      const board = members.get(name)!.filter(s => s === officers.get(name) || !busy.has(s.id)).slice(0, 4)
      const existing = target.adminAssignments[0]
      const positions = existing ? ['Secretary', 'Treasurer', 'Media Officer'] : ['President', 'Secretary', 'Treasurer', 'Media Officer']
      for (const [i, position] of positions.entries()) {
        const student = board[i]
        if (!student) continue
        const appointmentId = uid()
        await tx.boardAppointment.create({
          data: { id: appointmentId, clubId: target.id, studentId: student.id, position, startDate: day(ago(2)), endDate: day(at(240, '12:00')) },
        })
        if (position === 'President') {
          await tx.clubAdminAssignment.create({
            data: { id: uid(), clubId: target.id, accountId: student.accountId, boardAppointmentId: appointmentId, position: 'PRESIDENT', assignedById: deanship.id, assignedAt: ago(2) },
          })
          signIns.push({ club: name, email: student.email })
          leader.set(name, student.accountId)
        }
      }
      if (existing) leader.set(name, existing.accountId)
    }

    // Events
    for (const [index, plan] of PLANS.entries()) {
      await addEvent(tx, plan, index)
    }

    async function addEvent(tx: Tx, plan: Plan, index: number) {
      const target = club(plan.club)
      const creator = leader.get(plan.club) ?? deanship.id
      const startsAt = at(plan.day, plan.from), endsAt = at(plan.endDay ?? plan.day, plan.to)
      const eventId = uid()
      const open = !plan.noRegistration
      const closes = open ? at(plan.day - 1, '20:00') : null
      const state = plan.state
      const visible = !state || state === 'CANCELLED'
      const submittedAt = ago(plan.day < 0 ? 30 - plan.day : 20)
      const fees = plan.fees ?? [0, 0]
      const partners = (plan.with ?? []).map(club)
      const event = await tx.event.create({
        data: {
          id: eventId, clubId: target.id, createdByAccountId: creator, title: plan.title, description: plan.about, category: plan.category,
          status: !state ? 'PUBLISHED' : state === 'HALF_APPROVED' ? 'PENDING_APPROVAL' : state,
          startDate: day(startsAt), endDate: day(endsAt), startTime: plan.from, endTime: plan.to, startsAt, endsAt,
          deliveryMode: plan.online !== undefined ? 'ONLINE' : 'IN_PERSON', location: plan.place, meetingLink: plan.online,
          imageUrl: plan.image ? photo(plan.image) : null, registrationOpen: open,
          registrationDeadline: closes && day(closes), registrationDeadlineAt: closes, eligibility: plan.membersOnly ? 'CLUB_MEMBERS' : 'ALL_STUDENTS',
          capacity: plan.seats ?? null, isFree: !plan.fees, memberFee: fees[0], nonMemberFee: fees[1], issuesCertificate: plan.certificate ?? false,
          certificateConfiguration: plan.certificate ? certificate(plan) : undefined,
          approvalRound: state === 'DRAFT' ? 0 : 1, submittedAt: state === 'DRAFT' ? null : submittedAt,
          publishedAt: visible ? new Date(submittedAt.getTime() + 2 * DAY) : null, createdAt: new Date(submittedAt.getTime() - 2 * DAY),
          ...(state === 'CANCELLED' && { cancelledAt: ago(1), cancelledByAccountId: deanship.id, cancellationReason: plan.note }),
          collaborators: { create: partners.map(partner => ({ id: uid(), clubId: partner.id, status: 'ACCEPTED' as const, invitedByAccountId: creator, respondedByAccountId: leader.get(partner.name)!, respondedAt: submittedAt, acceptedRevision: 1 })) },
        },
        include: { collaborators: true, eligibleFaculties: true, eligibleMajors: true },
      })

      if (state !== 'DRAFT') {
        const covered = [target, ...partners]
        const supervisors = new Map(covered.flatMap(item => (item.supervisor ? [[item.supervisor.id, item.supervisor] as const] : [])))
        const common = { eventId, round: 1, revision: 1, proposalSnapshot: createEventProposalSnapshot(event), createdAt: submittedAt }
        const decidedAt = new Date(submittedAt.getTime() + 1.5 * DAY)
        await tx.eventApproval.createMany({
          data: [
            ...[...supervisors.values()].map(supervisor => ({
              ...common, id: uid(), reviewerKey: `SUPERVISOR:${supervisor.id}`, reviewerType: 'SUPERVISOR' as const, supervisorId: supervisor.id,
              reviewerAccountId: supervisor.accountId, coveredClubIds: covered.filter(item => item.supervisorId === supervisor.id).map(item => item.id).sort(),
              status: state === 'REJECTED' ? 'REJECTED' as const : 'APPROVED' as const, note: state === 'REJECTED' ? plan.note : null, decidedAt,
            })),
            {
              ...common, id: uid(), reviewerKey: 'DEANSHIP', reviewerType: 'DEANSHIP' as const, coveredClubIds: covered.map(item => item.id).sort(),
              ...(visible ? { status: 'APPROVED' as const, reviewerAccountId: deanship.id, decidedAt: new Date(decidedAt.getTime() + DAY / 2) }
                : state === 'REJECTED' ? { status: 'SUPERSEDED' as const, supersededAt: decidedAt } : { status: 'PENDING' as const }),
            },
          ],
        })
      }
      if (!visible || !open) return

      // Who registered
      const clubMembers = new Set([target, ...partners].flatMap(item => (members.get(item.name) ?? []).map(s => s.id)))
      const crew = [
        ...(members.get(plan.club) ?? []).filter(s => s === officers.get(plan.club)),
        ...(members.get(plan.club) ?? []).filter(s => !busy.has(s.id)),
      ].slice(0, plan.organizers ?? 0)
      const others = mixed.map((s, i) => ({ s, rank: (i * 31 + index * 17) % 72 })).sort((a, b) => a.rank - b.rank).map(item => item.s)
        .filter(s => !crew.includes(s) && (!plan.membersOnly || clubMembers.has(s.id)))
      const parts: [number, 'COMING' | 'WAITING' | 'EXPIRED' | 'LEFT'][] = [
        [plan.coming ?? 0, 'COMING'], [plan.waiting ?? 0, 'WAITING'], [plan.expired ?? 0, 'EXPIRED'], [plan.left ?? 0, 'LEFT'],
      ]
      const rows = [
        ...crew.map(student => ({ student, kind: 'CREW' as const })),
        ...parts.flatMap(([count, kind]) => others.splice(0, count).map(student => ({ student, kind }))),
      ]
      const registrations: (Prisma.EventRegistrationCreateManyInput & { id: string })[] = []
      const history: Prisma.EventRegistrationHistoryCreateManyInput[] = []
      const money: Prisma.PaymentCreateManyInput[] = []
      const tries: Prisma.PaymentAttemptCreateManyInput[] = []
      const refunds: Prisma.EventRefundCreateManyInput[] = []
      const spread = Math.min(16, 18 + Math.min(0, plan.day))
      const lastDay = plan.day < 0 ? -plan.day + 1.5 : 0.2
      rows.forEach(({ student, kind }, i) => {
        const id = uid()
        const member = clubMembers.has(student.id)
        const tier = kind === 'CREW' ? 'ORGANIZER' : member ? 'MEMBER' : 'NON_MEMBER'
        const due = kind === 'CREW' ? 0 : member ? fees[0] : fees[1]
        const registeredAt = ago(lastDay + (spread * i) / rows.length)
        const confirmed = kind === 'CREW' || kind === 'COMING' || (kind === 'LEFT')
        const confirmedAt = confirmed ? new Date(registeredAt.getTime() + (due ? 3 * 3_600_000 : 0)) : null
        const cancelled = kind === 'LEFT' || state === 'CANCELLED'
        const online = i % 2 === 0
        const paid = confirmed && due > 0
        const givenBack = paid && cancelled && online
        registrations.push({
          id, eventId, accountId: student.accountId, participationType: kind === 'CREW' ? 'ORGANIZER' : 'ATTENDEE', quotedTier: tier,
          eligibilitySnapshot: { tier, amount: due.toFixed(2), currency: 'ILS', eligible: true, isMember: member, majorId: student.major.id, facultyId: student.major.facultyId, eventRevision: 1, evaluatedAt: registeredAt.toISOString() },
          registeredRevision: 1, amountDue: due, paymentDeadlineAt: kind === 'EXPIRED' ? ago(2) : closes, registeredAt, createdAt: registeredAt, confirmedAt,
          organizerClubIds: kind === 'CREW' ? [target.id] : undefined,
          status: cancelled ? 'CANCELLED' : kind === 'WAITING' ? 'PENDING_PAYMENT' : kind === 'EXPIRED' ? 'EXPIRED' : 'CONFIRMED',
          paymentStatus: !due ? 'NOT_REQUIRED' : givenBack ? 'REFUNDED' : paid ? 'PAID' : kind === 'EXPIRED' ? 'FAILED' : 'PENDING',
          cancelledAt: cancelled ? ago(1) : null,
          endReason: state === 'CANCELLED' ? 'EVENT_CANCELLED' : kind === 'LEFT' ? (paid ? 'VOLUNTARY_WITHDRAWAL' : 'STUDENT_CANCELLED') : kind === 'EXPIRED' ? 'PAYMENT_DEADLINE_EXPIRED' : null,
        })
        const steps: ['CREATED' | 'CONFIRMED' | 'EXPIRED' | 'CANCELLED', Date][] = [['CREATED', registeredAt]]
        if (confirmedAt) steps.push(['CONFIRMED', confirmedAt])
        if (kind === 'EXPIRED') steps.push(['EXPIRED', ago(2)])
        if (cancelled) steps.push(['CANCELLED', ago(1)])
        for (const [step, occurredAt] of steps) {
          history.push({ registrationId: id, generation: 1, kind: step, revision: 1, snapshot: { tier, amount: due.toFixed(2), status: step }, reason: 'DEMO_DATA', actorId: student.accountId, transitionKey: `demo:${id}:${step}`, occurredAt })
        }
        if (due > 0 && (paid || kind === 'WAITING')) {
          const paymentId = uid()
          const cash = kind === 'WAITING' || !online
          money.push({
            id: paymentId, eventRegistrationId: id, eventRegistrationGeneration: 1, method: cash ? 'IN_PERSON' : 'ONLINE', provider: cash ? 'MANUAL' : 'SIMULATED',
            status: !paid ? 'AWAITING_CASH' : !cancelled ? 'CONFIRMED' : givenBack ? 'REFUNDED' : 'REFUND_REQUIRED', amount: due,
            confirmedAt, confirmedByAccountId: paid && cash ? creator : null, createdAt: registeredAt,
          })
          if (!cash) tries.push(attempt(paymentId, confirmedAt!, givenBack))
          if (paid && cancelled) {
            refunds.push({
              id: uid(), paymentId, registrationId: id, generation: 1, reason: state === 'CANCELLED' ? 'EVENT_CANCELLED' : 'VOLUNTARY', amount: due,
              method: cash ? 'IN_PERSON' : 'ONLINE', status: givenBack ? 'COMPLETED' : 'REQUIRED', idempotencyKey: `demo:${id}`, requestedAt: ago(1), completedAt: givenBack ? ago(0.8) : null,
            })
          }
        }
      })
      await tx.eventRegistration.createMany({ data: registrations })
      await tx.eventRegistrationHistory.createMany({ data: history })
      await tx.payment.createMany({ data: money })
      await tx.paymentAttempt.createMany({ data: tries })
      await tx.eventRefund.createMany({ data: refunds })

      // The real code makes the QR codes and typed codes.
      await reconcileEventInvitations(tx, eventId, plan.day < 0 ? ago(-plan.day + 1) : ago(0.1))

      if (plan.came) {
        const codes = new Map((await tx.eventInvitation.findMany({ where: { eventId, revokedAt: null } })).map(item => [item.registrationId, item.id]))
        const confirmed = registrations.filter(item => item.status === 'CONFIRMED')
        const present = confirmed.slice(0, plan.came).map((item, i) => ({
          id: uid(), registrationId: item.id, generation: 1, eventRevision: 1, status: 'PRESENT' as const,
          method: plan.online ? 'MANUAL' as const : i % 5 === 4 ? 'SHORT_CODE' as const : 'QR' as const,
          participationType: item.participationType!, markedByAccountId: creator,
          markedAt: new Date(startsAt.getTime() + (i * 97 + 40) * 1000), invitationId: plan.online ? null : codes.get(item.id)!,
        }))
        await tx.attendance.createMany({ data: present })
        if (plan.finished) {
          const finishedAt = new Date(endsAt.getTime() + 40 * 60_000)
          const ids = new Map(present.map(item => [item.registrationId, item.id]))
          await tx.event.update({
            where: { id: eventId },
            data: {
              attendanceFinalizedAt: finishedAt, attendanceFinalizedByAccountId: creator,
              attendanceFinalizationSnapshot: {
                version: 1, eventRevision: 1, finalizedAt: finishedAt.toISOString(),
                participants: confirmed.map(item => ({
                  registrationId: item.id, generation: 1, eventRevision: 1, participationType: item.participationType!,
                  attendanceId: ids.get(item.id) ?? null, status: ids.has(item.id) ? 'PRESENT' : 'ABSENT',
                })),
              },
            },
          })
        }
      }
      if (plan.costs) {
        const paidOn = new Date(endsAt.getTime() + 5 * 3_600_000)
        await tx.eventExpense.createMany({ data: plan.costs.map(([label, amount]) => ({ id: uid(), eventId, label, amount, createdById: creator, createdAt: paidOn })) })
        if (plan.filed) {
          await tx.event.update({ where: { id: eventId }, data: { expensesFiledAt: new Date(paidOn.getTime() + DAY), expensesFiledByAccountId: creator } })
        }
      }
    }

    // Messages
    for (const [name, who, lines] of CHATS) {
      const student = mixed[who], conversationId = uid(), started = ago(1 + who / 20)
      const last = new Date(started.getTime() + (lines.length - 1) * 25 * 60_000)
      await tx.clubConversation.create({ data: { id: conversationId, studentAccountId: student.accountId, clubId: club(name).id, lastSequence: lines.length, createdAt: started, updatedAt: last } })
      await tx.clubMessage.createMany({
        data: lines.map((body, i) => ({
          id: uid(), conversationId, body, side: i % 2 ? 'CLUB' as const : 'STUDENT' as const, senderAccountId: i % 2 ? leader.get(name)! : student.accountId,
          clientMessageId: uid(), sequence: i + 1, createdAt: new Date(started.getTime() + i * 25 * 60_000),
        })),
      })
    }

    // News from the Deanship
    await tx.announcement.createMany({
      data: NEWS.map(([title, content, category, important, days]) => ({
        id: uid(), title, content, category, priority: important ? 'IMPORTANT' as const : 'NORMAL' as const, status: 'PUBLISHED' as const, targetAll: true,
        createdByAccountId: deanship.id, publishedByAccountId: deanship.id, publishedAt: ago(days), createdAt: ago(days),
      })),
    })
    // Older notifications have been read already.
    await tx.eventNotification.updateMany({ where: { recipientAccountId: { in: mixed.map(s => s.accountId) }, createdAt: { lt: ago(2) } }, data: { readAt: ago(1) } })
    return [...signIns, { club: 'a student without a club role', email: mixed[40].email }]
  }, { timeout: 120_000, maxWait: 10_000 })

  mkdirSync(join(SIGN_INS, '..'), { recursive: true })
  writeFileSync(SIGN_INS, [
    'ClubHub demo sign-ins (this laptop only, not shared by git)', '', `Password: ${password}`, '',
    ...presidents.map(item => `${item.email}  ->  ${item.club}`), '',
    'Every other demo student uses the same password. Their emails look like demo.first.last@example.test.', '',
  ].join('\n'))
  console.log(`Demo data added. Sign-ins are saved in ${SIGN_INS}`)
}

export const day = (value: Date) => new Date(`${new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Hebron' }).format(value)}T00:00:00Z`)

export function attempt(paymentId: string, paidAt: Date, refunded = false): Prisma.PaymentAttemptCreateManyInput {
  const id = uid(), started = new Date(paidAt.getTime() - 60_000)
  const deadline = new Date(paidAt.getTime() + DAY)
  return {
    id, paymentId, provider: 'SIMULATED', status: refunded ? 'REFUNDED' : 'SUCCEEDED', idempotencyKey: `demo:${id}`, providerAttemptRef: `demo-${id}`,
    initiatedAt: started, nominalDeadlineAt: deadline, processingGraceEndsAt: new Date(deadline.getTime() + 30 * 60_000),
    providerEventAt: paidAt, receivedAt: paidAt, resolvedAt: paidAt, createdAt: started,
  }
}

function certificate(plan: Plan): Prisma.InputJsonObject {
  const base = createDefaultCertificateConfiguration()
  return {
    ...base,
    description: 'With thanks for your effort and good company.',
    hostingInstitution: 'An-Najah National University',
    preparedBy: plan.club,
    appearance: { ...base.appearance },
  }
}

/** Steps done by the real API, so its own rules and notifications apply. */
async function live(prisma: PrismaClient) {
  const password = readPassword()
  const tokens = new Map<string, string>()
  async function call(email: string, method: string, path: string, body?: unknown) {
    if (!tokens.has(email)) {
      const reply = await fetch(`${API}/auth/login`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ email, password }) })
      if (!reply.ok) throw new Error(`Demo sign-in failed (${reply.status})`)
      tokens.set(email, (await reply.json() as { accessToken: string }).accessToken)
    }
    const reply = await fetch(`${API}${path}`, {
      method, headers: { 'content-type': 'application/json', authorization: `Bearer ${tokens.get(email)}` }, body: body === undefined ? undefined : JSON.stringify(body),
    })
    const text = await reply.text()
    if (!reply.ok) throw new Error(`${method} ${path} -> ${reply.status} ${text.slice(0, 300)}`)
    return text ? JSON.parse(text) : null
  }
  const find = (title: string) => prisma.event.findFirstOrThrow({ where: { id: { gte: `${MARK}-0000-0000-0000-000000000000`, lte: `${MARK}-ffff-ffff-ffff-ffffffffffff` }, title }, include: { club: { include: { adminAssignments: { where: { revokedAt: null, position: 'PRESIDENT' }, include: { account: true } } } } } })
  async function step(label: string, run: () => Promise<unknown>) {
    try {
      await run()
      console.log(`done    ${label}`)
    } catch (error) {
      process.exitCode = 1
      console.log(`failed  ${label}: ${(error as Error).message}`)
    }
  }

  const pi = await find('Raspberry Pi Home Automation')
  const president = pi.club.adminAssignments[0].account.email
  await step('students ask for refunds', async () => {
    const paid = await prisma.payment.findMany({
      where: { status: 'CONFIRMED', eventRegistration: { eventId: pi.id, status: 'CONFIRMED' } },
      include: { eventRegistration: { include: { account: true } } }, orderBy: { id: 'asc' },
    })
    const cash = paid.filter(item => item.method === 'IN_PERSON').slice(0, 3), online = paid.filter(item => item.method === 'ONLINE').slice(0, 2)
    const reasons = ['I have an exam that day.', undefined, 'My lecture was moved to the same time.', 'I will be travelling.', undefined]
    for (const [i, payment] of [...cash, ...online].entries()) {
      const registration = payment.eventRegistration!
      const request = await call(registration.account.email, 'POST', `/event-registrations/${registration.id}/withdrawals`, reasons[i] ? { reason: reasons[i] } : {})
      if (i === 0) await call(president, 'PATCH', `/events/${pi.id}/withdrawals/${request.id}/decision`, { decision: 'APPROVE' })
    }
  })
  await step('send Smart Campus Ideas Day for approval', async () => {
    const event = await find('Smart Campus Ideas Day')
    await call(president, 'PATCH', `/events/${event.id}/submit`, { expectedRevision: event.revision })
  })
  await step('ask to change the Women in Engineering Panel', async () => {
    const event = await find('Women in Engineering Panel')
    const change = await call(president, 'POST', `/events/${event.id}/revisions`, {
      baseRevision: event.revision, startsAt: event.startsAt, endsAt: event.endsAt, deliveryMode: 'IN_PERSON', location: 'Exhibition Hall, New Campus',
      registrationDeadlineAt: event.registrationDeadlineAt, capacity: 120, issuesCertificate: event.issuesCertificate, collaboratingClubIds: [],
    })
    await call(president, 'PATCH', `/events/${event.id}/revisions/${change.id ?? change.revision?.id}/submit`, {})
  })
  await step('ask to cancel the Solar Station Site Visit', async () => {
    const event = await find('Solar Station Site Visit')
    await call(president, 'POST', `/events/${event.id}/cancellation-requests`, { reason: 'The station closed for repairs that week.' })
  })
  await step('send the Soldering Basics certificates', async () => {
    const event = await find('Soldering Basics Workshop')
    await call(president, 'POST', `/events/${event.id}/certificates`)
  })
}

/** Takes away what seed-demo-student.ts added. Its rows start with de500001. */
export async function removeStudentDemo(tx: Tx) {
  const run = (sql: string) => tx.$executeRawUnsafe(sql)
  const mine = (column: string) => `"${column}"::text LIKE 'de500001-%'`
  const events = `(SELECT "id" FROM "Event" WHERE ${mine('id')})`
  const regs = `(SELECT "id" FROM "EventRegistration" WHERE ${mine('id')} OR "eventId" IN ${events})`
  const pays = `(SELECT "id" FROM "Payment" WHERE "eventRegistrationId" IN ${regs})`
  for (const [table, where] of [
    ['Certificate', `"registrationId" IN ${regs}`], ['Attendance', `"registrationId" IN ${regs}`], ['EventInvitation', `"registrationId" IN ${regs}`],
    ['EventRefund', `"registrationId" IN ${regs}`], ['EventWithdrawalRequest', `"registrationId" IN ${regs}`],
    ['PaymentProviderEvent', `"paymentAttemptId" IN (SELECT "id" FROM "PaymentAttempt" WHERE "paymentId" IN ${pays})`],
    ['PaymentAttempt', `"paymentId" IN ${pays}`], ['Payment', `"id" IN ${pays}`], ['EventRegistrationHistory', `"registrationId" IN ${regs}`],
    ['EventNotification', `${mine('id')} OR "eventId" IN ${events} OR split_part("targetReference", ':', 2) IN (SELECT "id"::text FROM "EventRegistration" WHERE ${mine('id')})`],
    ['EventRegistration', `"id" IN ${regs}`], ['EventExpense', `"eventId" IN ${events}`], ['EventCancellationRequest', `"eventId" IN ${events}`],
    ['EventApproval', `"eventId" IN ${events}`], ['EventClub', `"eventId" IN ${events}`], ['Event', mine('id')],
    ['ClubGroupMessage', mine('id')], ['StaffMessage', `"conversationId" IN (SELECT "id" FROM "StaffConversation" WHERE ${mine('id')})`],
    ['StaffConversationParticipant', `"conversationId" IN (SELECT "id" FROM "StaffConversation" WHERE ${mine('id')})`], ['StaffConversation', mine('id')],
    ['ClubConversationReadState', `"conversationId" IN (SELECT "id" FROM "ClubConversation" WHERE ${mine('id')})`],
    ['ClubMessage', `"conversationId" IN (SELECT "id" FROM "ClubConversation" WHERE ${mine('id')})`], ['ClubConversation', mine('id')],
  ]) {
    await run(`DELETE FROM "${table}" WHERE ${where}`)
  }
  await run('UPDATE "ClubGroupConversation" g SET "lastSequence" = COALESCE((SELECT max(m."sequence") FROM "ClubGroupMessage" m WHERE m."conversationId" = g."id"), 0)')
  await run('UPDATE "ClubGroupReadState" r SET "lastReadSequence" = LEAST(r."lastReadSequence", g."lastSequence") FROM "ClubGroupConversation" g WHERE g."id" = r."conversationId"')
}

async function remove(prisma: PrismaClient) {
  await prisma.$transaction(async tx => {
    await removeStudentDemo(tx)
    const run = (sql: string) => tx.$executeRawUnsafe(sql)
    await run(`CREATE TEMP TABLE demo_accounts ON COMMIT DROP AS SELECT "id", "universityStudentId" AS student FROM "Account" WHERE "email" LIKE 'demo.%${EMAILS}'`)
    await run(`CREATE TEMP TABLE demo_events ON COMMIT DROP AS SELECT "id" FROM "Event" WHERE "id"::text LIKE '${MARK}-%' OR "createdByAccountId" IN (SELECT "id" FROM demo_accounts)`)
    await run(`CREATE TEMP TABLE demo_regs ON COMMIT DROP AS SELECT "id" FROM "EventRegistration" WHERE "eventId" IN (SELECT "id" FROM demo_events) OR "accountId" IN (SELECT "id" FROM demo_accounts)`)
    await run(`CREATE TEMP TABLE demo_pays ON COMMIT DROP AS SELECT p."id" FROM "Payment" p LEFT JOIN "MembershipApplication" a ON a."id" = p."membershipApplicationId" WHERE p."eventRegistrationId" IN (SELECT "id" FROM demo_regs) OR a."studentId" IN (SELECT student FROM demo_accounts)`)
    const regs = '(SELECT "id" FROM demo_regs)', events = '(SELECT "id" FROM demo_events)', people = '(SELECT "id" FROM demo_accounts)'
    const students = '(SELECT student FROM demo_accounts)', pays = '(SELECT "id" FROM demo_pays)'
    const chats = `(SELECT "id" FROM "ClubConversation" WHERE "studentAccountId" IN ${people})`
    for (const [table, where] of [
      ['Certificate', `"registrationId" IN ${regs}`], ['Attendance', `"registrationId" IN ${regs}`], ['EventInvitation', `"registrationId" IN ${regs}`],
      ['EventRefund', `"registrationId" IN ${regs}`], ['EventWithdrawalRequest', `"registrationId" IN ${regs}`], ['Membership', `"studentId" IN ${students}`],
      ['PaymentProviderEvent', `"paymentAttemptId" IN (SELECT "id" FROM "PaymentAttempt" WHERE "paymentId" IN ${pays})`], ['PaymentAttempt', `"paymentId" IN ${pays}`], ['Payment', `"id" IN ${pays}`],
      ['EventRegistrationHistory', `"registrationId" IN ${regs}`], ['EventRegistration', `"id" IN ${regs}`], ['MembershipApplication', `"studentId" IN ${students}`],
      ['BoardNomination', `"studentId" IN ${students}`], ['ClubAdminAssignment', `"accountId" IN ${people}`], ['BoardAppointment', `"studentId" IN ${students}`],
      ['EventNotification', `"eventId" IN ${events} OR "recipientAccountId" IN ${people}`], ['EventExpense', `"eventId" IN ${events}`], ['EventCancellationRequest', `"eventId" IN ${events}`],
      ['EventApproval', `"eventId" IN ${events}`], ['EventRevisionCollaborator', `"revisionId" IN (SELECT "id" FROM "EventRevision" WHERE "eventId" IN ${events})`], ['EventRevision', `"eventId" IN ${events}`],
      ['EventEligibleFaculty', `"eventId" IN ${events}`], ['EventEligibleMajor', `"eventId" IN ${events}`], ['EventClub', `"eventId" IN ${events}`], ['Event', `"id" IN ${events}`],
      ['ClubConversationReadState', `"conversationId" IN ${chats} OR "accountId" IN ${people}`], ['ClubMessage', `"conversationId" IN ${chats}`], ['ClubConversation', `"studentAccountId" IN ${people}`],
      ['Announcement', `"id"::text LIKE '${MARK}-%'`], ['Account', `"id" IN ${people}`], ['UniversityStudent', `"id" IN ${students}`],
    ]) {
      await run(`DELETE FROM "${table}" WHERE ${where}`)
    }
  }, { timeout: 120_000 })
  console.log('Demo data removed.')
}

async function main() {
  const prisma = new PrismaClient({ adapter: new PrismaPg({ connectionString: assertLocal(process.env.DATABASE_URL) }) })
  try {
    if (process.argv.includes('--remove')) await remove(prisma)
    else if (process.argv.includes('--live')) await live(prisma)
    else await add(prisma)
  } finally {
    await prisma.$disconnect()
  }
}

if (require.main === module) main().catch(error => {
  console.error('Demo data failed:', error instanceof Error ? error.message : error)
  process.exitCode = 1
})
