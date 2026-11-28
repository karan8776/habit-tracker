import { ConflictException, Injectable, NotFoundException } from '@nestjs/common';
import {
  ErrorCode,
  type Settings,
  type UpdateProfileRequest,
  type UpdateSettingsRequest,
  type User,
} from '@habit/shared';
import { incorrectPassword } from '../../common/auth/errors.js';
import { PasswordHasher } from '../../common/crypto/password-hasher.js';
import { Prisma, type User as UserRow } from '../../generated/prisma/client.js';
import { SettingsRepository } from './settings.repository.js';
import { toSettingsResponse, toUserResponse } from './users.mapper.js';
import { UsersRepository } from './users.repository.js';

export const emailTaken = () =>
  new ConflictException({
    code: ErrorCode.AlreadyExists,
    message: 'An account with this email already exists.',
  });

export const isUniqueViolation = (error: unknown) =>
  error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2002';

/** Profile, settings and account deletion for the signed-in user. */
@Injectable()
export class UsersService {
  constructor(
    private readonly users: UsersRepository,
    private readonly settings: SettingsRepository,
    private readonly hasher: PasswordHasher,
  ) {}

  async getProfile(userId: string): Promise<User> {
    return toUserResponse(await this.findUser(userId));
  }

  async updateProfile(userId: string, changes: UpdateProfileRequest): Promise<User> {
    const user = await this.findUser(userId);

    if (changes.email !== undefined && changes.email.toLowerCase() !== user.email.toLowerCase()) {
      await this.confirmPassword(user, changes.currentPassword ?? '', 'currentPassword');
    }

    try {
      const updated = await this.users.update(userId, {
        ...(changes.name !== undefined && { name: changes.name }),
        ...(changes.email !== undefined && { email: changes.email }),
      });
      return toUserResponse(updated);
    } catch (error) {
      if (isUniqueViolation(error)) throw emailTaken();
      throw error;
    }
  }

  /** Deletes the account and all of its data (every table cascades from `users`). */
  async deleteAccount(userId: string, password: string): Promise<void> {
    const user = await this.findUser(userId);
    await this.confirmPassword(user, password, 'password');
    await this.users.delete(userId);
  }

  async getSettings(userId: string): Promise<Settings> {
    return toSettingsResponse(await this.settings.get(userId));
  }

  async updateSettings(userId: string, changes: UpdateSettingsRequest): Promise<Settings> {
    return toSettingsResponse(await this.settings.update(userId, changes));
  }

  private async findUser(userId: string): Promise<UserRow> {
    const user = await this.users.findById(userId);
    if (!user)
      throw new NotFoundException({ code: ErrorCode.NotFound, message: 'Account not found.' });
    return user;
  }

  private async confirmPassword(user: UserRow, password: string, path: string): Promise<void> {
    if (!(await this.hasher.verify(user.passwordHash, password))) throw incorrectPassword(path);
  }
}
