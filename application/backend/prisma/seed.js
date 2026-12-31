import { PrismaClient } from '@prisma/client';
import bcrypt from 'bcryptjs';

// Seed refuses to run in production
if (process.env.NODE_ENV === 'production') {
  console.error('Seed refused: cannot run in production environment.');
  process.exit(1);
}

// Validate required seed environment variables
const requiredVars = ['SEED_ADMIN_EMAIL', 'SEED_ADMIN_PASSWORD', 'SEED_HR_EMAIL', 'SEED_HR_PASSWORD'];
const missing = requiredVars.filter((v) => !process.env[v]);
if (missing.length > 0) {
  console.error(`Seed refused: missing environment variables: ${missing.join(', ')}`);
  process.exit(1);
}

const prisma = new PrismaClient();
const BCRYPT_ROUNDS = parseInt(process.env.BCRYPT_ROUNDS ?? '12', 10);

async function main() {
  console.log('Seeding database...');

  // --- Users ---
  const adminPasswordHash = await bcrypt.hash(process.env.SEED_ADMIN_PASSWORD, BCRYPT_ROUNDS);
  const hrPasswordHash = await bcrypt.hash(process.env.SEED_HR_PASSWORD, BCRYPT_ROUNDS);

  await prisma.user.upsert({
    where: { email: process.env.SEED_ADMIN_EMAIL.toLowerCase() },
    update: {},
    create: {
      name: 'Admin User',
      email: process.env.SEED_ADMIN_EMAIL.toLowerCase(),
      passwordHash: adminPasswordHash,
      role: 'ADMIN',
      status: 'ACTIVE',
    },
  });

  await prisma.user.upsert({
    where: { email: process.env.SEED_HR_EMAIL.toLowerCase() },
    update: {},
    create: {
      name: 'HR User',
      email: process.env.SEED_HR_EMAIL.toLowerCase(),
      passwordHash: hrPasswordHash,
      role: 'HR',
      status: 'ACTIVE',
    },
  });

  console.log('Users seeded.');

  // --- Departments ---
  const departments = [
    { name: 'Engineering', description: 'Software development and infrastructure' },
    { name: 'Human Resources', description: 'People operations and talent management' },
    { name: 'Finance', description: 'Financial planning and accounting' },
    { name: 'Marketing', description: 'Brand and demand generation' },
  ];

  const deptMap = {};
  for (const dept of departments) {
    // Names are unique regardless of case, so an exact-match upsert would collide with a
    // renamed or differently cased row. Existing rows are reused and never overwritten.
    const existing = await prisma.department.findFirst({
      where: { name: { equals: dept.name, mode: 'insensitive' } },
    });
    const record = existing ?? (await prisma.department.create({ data: dept }));
    deptMap[dept.name] = record.id;
  }

  console.log('Departments seeded.');

  // --- Employees ---
  const employees = [
    {
      employeeCode: 'EMP001',
      firstName: 'Alice',
      lastName: 'Johnson',
      email: 'alice.johnson@example.com',
      phone: '+1-555-0101',
      departmentId: deptMap['Engineering'],
      designation: 'Senior Software Engineer',
      joiningDate: new Date('2021-03-15'),
      status: 'ACTIVE',
    },
    {
      employeeCode: 'EMP002',
      firstName: 'Bob',
      lastName: 'Smith',
      email: 'bob.smith@example.com',
      phone: '+1-555-0102',
      departmentId: deptMap['Engineering'],
      designation: 'Software Engineer',
      joiningDate: new Date('2022-06-01'),
      status: 'ACTIVE',
    },
    {
      employeeCode: 'EMP003',
      firstName: 'Carol',
      lastName: 'Williams',
      email: 'carol.williams@example.com',
      phone: null,
      departmentId: deptMap['Engineering'],
      designation: 'DevOps Engineer',
      joiningDate: new Date('2020-09-10'),
      status: 'ACTIVE',
    },
    {
      employeeCode: 'EMP004',
      firstName: 'David',
      lastName: 'Brown',
      email: 'david.brown@example.com',
      phone: '+1-555-0104',
      departmentId: deptMap['Human Resources'],
      designation: 'HR Manager',
      joiningDate: new Date('2019-11-20'),
      status: 'ACTIVE',
    },
    {
      employeeCode: 'EMP005',
      firstName: 'Eve',
      lastName: 'Davis',
      email: 'eve.davis@example.com',
      phone: '+1-555-0105',
      departmentId: deptMap['Human Resources'],
      designation: 'HR Specialist',
      joiningDate: new Date('2023-01-10'),
      status: 'ACTIVE',
    },
    {
      employeeCode: 'EMP006',
      firstName: 'Frank',
      lastName: 'Miller',
      email: 'frank.miller@example.com',
      phone: '+1-555-0106',
      departmentId: deptMap['Human Resources'],
      designation: 'Recruiter',
      joiningDate: new Date('2022-08-15'),
      status: 'INACTIVE',
    },
    {
      employeeCode: 'EMP007',
      firstName: 'Grace',
      lastName: 'Wilson',
      email: 'grace.wilson@example.com',
      phone: '+1-555-0107',
      departmentId: deptMap['Finance'],
      designation: 'Finance Manager',
      joiningDate: new Date('2018-04-05'),
      status: 'ACTIVE',
    },
    {
      employeeCode: 'EMP008',
      firstName: 'Henry',
      lastName: 'Moore',
      email: 'henry.moore@example.com',
      phone: null,
      departmentId: deptMap['Finance'],
      designation: 'Accountant',
      joiningDate: new Date('2021-07-20'),
      status: 'ACTIVE',
    },
    {
      employeeCode: 'EMP009',
      firstName: 'Iris',
      lastName: 'Taylor',
      email: 'iris.taylor@example.com',
      phone: '+1-555-0109',
      departmentId: deptMap['Finance'],
      designation: 'Financial Analyst',
      joiningDate: new Date('2023-04-01'),
      status: 'INACTIVE',
    },
    {
      employeeCode: 'EMP010',
      firstName: 'Jack',
      lastName: 'Anderson',
      email: 'jack.anderson@example.com',
      phone: '+1-555-0110',
      departmentId: deptMap['Marketing'],
      designation: 'Marketing Manager',
      joiningDate: new Date('2020-02-14'),
      status: 'ACTIVE',
    },
    {
      employeeCode: 'EMP011',
      firstName: 'Karen',
      lastName: 'Thomas',
      email: 'karen.thomas@example.com',
      phone: '+1-555-0111',
      departmentId: deptMap['Marketing'],
      designation: 'Content Strategist',
      joiningDate: new Date('2022-10-03'),
      status: 'ACTIVE',
    },
    {
      employeeCode: 'EMP012',
      firstName: 'Leo',
      lastName: 'Jackson',
      email: 'leo.jackson@example.com',
      phone: null,
      departmentId: deptMap['Engineering'],
      designation: 'QA Engineer',
      joiningDate: new Date('2021-12-01'),
      status: 'ACTIVE',
    },
  ];

  for (const emp of employees) {
    await prisma.employee.upsert({
      where: { employeeCode: emp.employeeCode },
      update: {},
      create: emp,
    });
  }

  console.log('Employees seeded.');
  console.log('Seed complete.');
}

main()
  .catch((err) => {
    console.error('Seed failed:', err.message);
    process.exit(1);
  })
  .finally(() => prisma.$disconnect());
