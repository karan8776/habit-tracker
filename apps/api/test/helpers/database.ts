import { PrismaPg } from '@prisma/adapter-pg';
import { PrismaClient } from '../../src/generated/prisma/client.js';

/** Deletes every user (and, by cascade, everything they own) from the given database. */
export async function deleteAllUsers(databaseUrl: string): Promise<void> {
  const prisma = new PrismaClient({ adapter: new PrismaPg({ connectionString: databaseUrl }) });
  try {
    await prisma.$executeRawUnsafe('TRUNCATE TABLE "users" CASCADE');
  } finally {
    await prisma.$disconnect();
  }
}
