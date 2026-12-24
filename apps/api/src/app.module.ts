import { Module } from '@nestjs/common';
import { APP_GUARD } from '@nestjs/core';
import { ConfigModule } from '@nestjs/config';
import { ThrottlerModule, ThrottlerGuard } from '@nestjs/throttler';

import { AppController } from './app.controller';
import { AppService } from './app.service';
import { StudentCvModule } from './modules/student-cv/student-cv.module';
import { PrismaModule } from './shared/prisma/prisma.module';
import { UniversityModule } from './modules/university/university.module';
import { AuthModule } from './modules/auth/auth.module';
import { ClubsModule } from './modules/clubs/clubs.module';
import { MembershipApplicationsModule } from './modules/membership-applications/membership-applications.module';
import { EventsModule } from './modules/events/events.module';
import { StudentsModule } from './modules/students/students.module';
import { SupervisorsModule } from './modules/supervisors/supervisors.module';
import { LabelsModule } from './modules/labels/labels.module';
import { PaymentsModule } from './modules/payments/payments.module';
import { NotificationsModule } from './modules/notifications/notifications.module';
import { MessagesModule } from './modules/messages/messages.module';
import { AnnouncementsModule } from './modules/announcements/announcements.module';
@Module({
  imports: [
    ConfigModule.forRoot({ isGlobal: true }),

    PrismaModule,
    UniversityModule,
    AuthModule,
    
    LabelsModule,
    SupervisorsModule,
    ThrottlerModule.forRoot([
      {
        ttl: 60000,
        limit: 1000,
      },
    ]),
    ClubsModule,
MembershipApplicationsModule,
StudentsModule,
PaymentsModule,
    EventsModule,
    NotificationsModule,
       MessagesModule,
    AnnouncementsModule,
    StudentCvModule,
  ],

  controllers: [AppController],

  providers: [
    AppService,
    {
      provide: APP_GUARD,
      useClass: ThrottlerGuard,
    },
  ],
})
export class AppModule {}