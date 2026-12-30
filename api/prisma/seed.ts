import { PrismaClient } from '@prisma/client';
import { hashPassword } from '../src/middleware/auth.js';

const prisma = new PrismaClient();

async function main() {
  const admin = await prisma.user.upsert({
    where: { email: 'admin@stackpilot.dev' },
    update: {},
    create: {
      email: 'admin@stackpilot.dev',
      name: 'StackPilot Admin',
      passwordHash: hashPassword('ChangeMe!Admin2026'),
      role: 'ADMIN',
    },
  });

  const existingCount = await prisma.environment.count({ where: { userId: admin.id } });
  if (existingCount === 0) {
    await prisma.environment.create({
      data: {
        userId: admin.id,
        name: 'Starter 3-Tier VPC',
        region: 'us-east-1',
        stateJson: { vpcs: 1, subnets: 2 },
        resources: {
          createMany: {
            data: [
              { service: 'vpc', resourceId: 'vpc-001', name: 'prod-vpc', status: 'available' },
              { service: 'ec2', resourceId: 'i-001', name: 'web-01', status: 'running' },
              { service: 's3', resourceId: 'stackpilot-assets', name: 'stackpilot-assets', status: 'available' },
            ],
          },
        },
      },
    });
  }

  console.log('Seed completed cleanly.');
}

main()
  .catch((e) => {
    console.error(e);
    process.exit(1);
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
