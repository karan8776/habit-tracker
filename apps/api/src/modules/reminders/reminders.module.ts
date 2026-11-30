import { Module } from '@nestjs/common';
import { PushModule } from '../push/push.module.js';
import { ReminderWorker } from './reminder-worker.js';
import { RemindersService } from './reminders.service.js';

/** Push reminders. Passive until `ReminderWorker.start()` is called (see worker.ts and main.ts). */
@Module({
  imports: [PushModule],
  providers: [RemindersService, ReminderWorker],
  exports: [RemindersService, ReminderWorker],
})
export class RemindersModule {}
