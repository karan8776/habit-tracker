import { Injectable } from '@nestjs/common';
import type { Session, User } from '../../generated/prisma/client.js';
import { PrismaService } from '../../prisma/prisma.service.js';
import type { NewSession } from '../auth/sessions.repository.js';

export interface NewAccount {
  email: string;
  passwordHash: string;
  name?: string;
  timezone?: string;
  firstSession: Omit<NewSession, 'userId'>;
}

/** The `users` table. Every method takes the id of the user it acts on. */
@Injectable()
export class UsersRepository {
  constructor(private readonly prisma: PrismaService) {}

  /**
   * Creates the user, their settings and the session of the device signing up in one statement,
   * so a half-created account can't exist. Throws Prisma P2002 if the email is taken.
   */
  async createAccount(account: NewAccount): Promise<{ user: User; session: Session }> {
    const { sessions, ...user } = await this.prisma.user.create({
      data: {
        email: account.email,
        passwordHash: account.passwordHash,
        name: account.name ?? null,
        settings: { create: account.timezone ? { timezone: account.timezone } : {} },
        sessions: { create: account.firstSession },
      },
      include: { sessions: true },
    });
    const [session] = sessions;
    if (!session) throw new Error('Account was created without its first session');
    return { user, session };
  }

  findById(id: string): Promise<User | null> {
    return this.prisma.user.findUnique({ where: { id } });
  }

  /** Case-insensitive (the column is citext). */
  findByEmail(email: string): Promise<User | null> {
    return this.prisma.user.findUnique({ where: { email } });
  }

  /** Throws Prisma P2025 if the user is gone, P2002 if the new email is taken. */
  update(id: string, data: { name?: string | null; email?: string }): Promise<User> {
    return this.prisma.user.update({ where: { id }, data });
  }

  async updatePasswordHash(id: string, passwordHash: string): Promise<void> {
    await this.prisma.user.updateMany({ where: { id }, data: { passwordHash } });
  }

  /** Deletes the user and, through ON DELETE CASCADE, every row they own. */
  async delete(id: string): Promise<boolean> {
    const { count } = await this.prisma.user.deleteMany({ where: { id } });
    return count === 1;
  }
}
