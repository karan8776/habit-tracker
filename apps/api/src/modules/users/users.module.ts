import { Module } from '@nestjs/common';
import { PasswordHasher } from '../../common/crypto/password-hasher.js';
import { SettingsRepository } from './settings.repository.js';
import { UsersController } from './users.controller.js';
import { UsersRepository } from './users.repository.js';
import { UsersService } from './users.service.js';

/** `/me` and `/me/settings`: profile, preferences and account deletion. */
@Module({
  controllers: [UsersController],
  providers: [UsersService, UsersRepository, SettingsRepository, PasswordHasher],
  exports: [UsersRepository, PasswordHasher],
})
export class UsersModule {}
