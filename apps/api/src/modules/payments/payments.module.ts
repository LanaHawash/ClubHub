import { Module } from '@nestjs/common';

import { JwtModule } from '@nestjs/jwt';

import { AuthModule } from '../auth/auth.module';

import { ClubsModule } from '../clubs/clubs.module';

import {
  EventCoreModule,
} from '../events/event-core.module';

import {
  PaymentsController,
} from './payments.controller';

import {
  PaymentsService,
} from './payments.service';

import {
  PaymentConfirmationService,
} from './payment-confirmation.service';

import {
  OnlinePaymentsController,
} from './online-payments.controller';

import {
  OnlinePaymentsService,
} from './online-payments.service';

import {
  SimulatedPaymentProvider,
} from './providers/simulated-payment.provider';

import {
  ONLINE_PAYMENT_PROVIDER,
} from './providers/payment-provider.interface';
import {
  PaymentProviderEventsController,
} from './payment-provider-events.controller';

import {
  PaymentProviderEventsService,
} from './payment-provider-events.service';
import {
  PaymentSimulationController,
} from './payment-simulation.controller';

import {
  PaymentSimulationService,
} from './payment-simulation.service';

import {
  BoardPaymentsController,
} from './board-payments.controller';

import {
  BoardPaymentsService,
} from './board-payments.service';

import {
  BoardPaymentConfirmationService,
} from './board-payment-confirmation.service';
import {
  SimulatedPaymentTimeoutService,
} from './simulated-payment-timeout.service';
@Module({
  imports: [
    AuthModule,
    ClubsModule,
    EventCoreModule,
    JwtModule.register({}),
  ],

  controllers: [
  PaymentsController,
  OnlinePaymentsController,
  PaymentProviderEventsController,
  PaymentSimulationController,
  BoardPaymentsController,
],

  providers: [
  PaymentsService,
  PaymentConfirmationService,
  OnlinePaymentsService,
  SimulatedPaymentProvider,
  PaymentProviderEventsService,
  PaymentSimulationService,
  SimulatedPaymentTimeoutService,
  BoardPaymentsService,
  BoardPaymentConfirmationService,

  {
    provide: ONLINE_PAYMENT_PROVIDER,

    useExisting: SimulatedPaymentProvider,
  },
],

  exports: [
  PaymentsService,
  PaymentConfirmationService,
  OnlinePaymentsService,
  PaymentProviderEventsService,

  BoardPaymentsService,
  BoardPaymentConfirmationService,
],
})
export class PaymentsModule {}