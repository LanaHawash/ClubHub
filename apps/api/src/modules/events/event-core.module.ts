import { Module } from '@nestjs/common';

import {
  EventRegistrationLifecycleService,
} from './event-registration-lifecycle.service';

import {
  EventOrganizerParticipationService,
} from './event-organizer-participation.service';

@Module({
  providers: [
    EventRegistrationLifecycleService,
    EventOrganizerParticipationService,
  ],

  exports: [
    EventRegistrationLifecycleService,
    EventOrganizerParticipationService,
  ],
})
export class EventCoreModule {}