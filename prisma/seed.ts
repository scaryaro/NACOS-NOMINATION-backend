import { PrismaClient, AdminRole } from '@prisma/client';
import * as bcrypt from 'bcrypt';

const prisma = new PrismaClient();

// [name, required level (minimum), minimum CGPA] - from the official NACOS 2027 poster.
const POSITIONS: [string, number, number][] = [
  ['President', 300, 3.5],
  ['Vice President I', 300, 3.0],
  ['Vice President II', 200, 2.5],
  ['Secretary General', 300, 3.5],
  ['Assistant Secretary General', 200, 2.5],
  ['Financial Secretary', 300, 3.0],
  ['Assistant Financial Secretary', 200, 2.5],
  ['Auditor General I', 300, 3.0],
  ['Auditor II', 200, 2.5],
  ['Treasurer I', 200, 3.0],
  ['Treasurer II', 200, 2.5],
  ['Organizing Secretary', 300, 3.0],
  ['Assistant Organizing Secretary', 200, 3.5],
  ['PRO I', 300, 3.0],
  ['PRO II', 200, 2.5],
  ['Social Director', 300, 3.0],
  ['Assistant Social Director', 200, 2.5],
  ['Provost Marshall', 300, 3.5],
  ['Chief Editor I', 300, 3.0],
  ['Chief Editor II', 200, 2.5],
  ['Sport Director I', 200, 2.5],
  ['Sport Director II', 200, 2.5],
  ['Research Director I', 300, 3.0],
  ['Speaker I', 300, 2.0],
  ['Speaker II', 300, 3.0],
  ['Speaker III', 200, 2.5],
  ['Welfare Director I', 300, 3.0],
  ['Welfare Director II', 200, 2.5],
  ['Tutorial Chairman', 300, 3.5],
  ['Deputy Tutorial Chairman', 200, 3.5],
];

async function main() {
  // Positions (idempotent: re-running never overwrites requirements edited by an admin)
  for (const [i, [name, requiredLevel, minimumCGPA]] of POSITIONS.entries()) {
    await prisma.position.upsert({
      where: { name },
      update: {},
      create: { name, requiredLevel, minimumCGPA, sortOrder: i + 1 },
    });
  }

  // Courses: no official list is invented here. Provide the confirmed list via SEED_COURSES
  // or add courses from the admin dashboard.
  const courses = (process.env.SEED_COURSES || 'Computer Science')
    .split(',').map((c) => c.trim()).filter(Boolean);
  for (const name of courses) {
    await prisma.course.upsert({ where: { name }, update: {}, create: { name } });
  }

  // Election settings. These are only the INITIAL values; admins change them from the dashboard.
  const now = new Date();
  await prisma.electionSetting.upsert({
    where: { id: 1 },
    update: {},
    create: {
      id: 1,
      electionTitle: 'NACOS 2027 Executive Election',
      academicSession: '2027',
      associationName: 'Nigeria Association of Computing Students (NACOS)',
      universityName: "Sa'adu Zungur University, Bauchi State",
      openingDate: now,
      closingDate: new Date(now.getTime() + 30 * 24 * 60 * 60 * 1000),
      applicationStatus: 'OPEN',
      referencePrefix: 'NACOS-2027',
    },
  });

  // First super admin
  const email = (process.env.ADMIN_EMAIL || '').trim().toLowerCase();
  const password = process.env.ADMIN_PASSWORD || '';
  if (!email || password.length < 10) {
    console.warn('Skipping admin creation: set ADMIN_EMAIL and an ADMIN_PASSWORD of at least 10 characters.');
  } else {
    await prisma.admin.upsert({
      where: { email },
      update: {},
      create: {
        email,
        fullName: process.env.ADMIN_NAME || 'NACOS Super Admin',
        password: await bcrypt.hash(password, 12),
        role: AdminRole.SUPER_ADMIN,
      },
    });
    console.log(`Super admin ready: ${email}`);
  }
  console.log('Seed complete.');
}

main().catch((e) => { console.error(e); process.exit(1); }).finally(() => prisma.$disconnect());
