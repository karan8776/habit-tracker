import { Prisma } from '../../generated/prisma/client.js';

/** A unique constraint was violated (P2002): the email, or a client-generated id, is taken. */
export const isUniqueViolation = (error: unknown) =>
  error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2002';

/** The record an update or delete needed wasn't found (P2025), e.g. its version had changed. */
export const isRecordNotFound = (error: unknown) =>
  error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2025';
