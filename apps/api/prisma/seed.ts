import { PrismaClient } from '@prisma/client';
import { runSeed } from '../src/lib/seed.js';

const prisma = new PrismaClient();

runSeed(prisma)
  .then(async () => {
    await prisma.$disconnect();
  })
  .catch(async (error) => {
    console.error('Seed failed:', error);
    await prisma.$disconnect();
    process.exit(1);
  });
