import { Module } from '@nestjs/common';
import { JwtModule } from '@nestjs/jwt';

import { AuthModule } from '../auth/auth.module';

import { NotificationsController } from './notifications.controller';

import { NotificationsService } from './notifications.service';

import { ReminderExecutionService } from './reminder-execution.service';
import { ReminderScheduler } from './reminder.scheduler';

import {
  PaymentReminderProducer,
} from '../../shared/notifications/payment-reminder.producer';

import { BoardReminderProducer } from '../../shared/notifications/board-reminder.producer';

import { EventReminderProducer } from '../../shared/notifications/event-reminder.producer';

@Module({
  imports: [
    AuthModule,
    JwtModule.register({}),
  ],
  controllers: [
    NotificationsController,
  ],
 providers: [
  NotificationsService,
  ReminderExecutionService,
  ReminderScheduler,
  PaymentReminderProducer,
  BoardReminderProducer,
  EventReminderProducer,
],
  exports: [
    NotificationsService,
  ],
})
export class NotificationsModule {}