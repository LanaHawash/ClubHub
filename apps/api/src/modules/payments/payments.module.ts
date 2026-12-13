import { Module } from '@nestjs/common';

import { JwtModule } from '@nestjs/jwt';

import { AuthModule } from '../auth/auth.module';

import { ClubsModule } from '../clubs/clubs.module';

import {
  EventCoreModule,
} from '../events/event-core.module';
import {
  AutomaticPaymentSimulationService,
} from './automatic-payment-simulation.service';

import {
  EventPaymentExpirationService,
} from './event-payment-expiration.service';

import {
  EventPaymentExpirationScheduler,
} from './event-payment-expiration.scheduler';

import { AutomaticRefundSimulationService } from './automatic-refund-simulation.service';

import {
  PaymentsController,
} from './payments.controller';

import {
  EventPaymentProviderEventsService,
} from './event-payment-provider-events.service';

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
  ONLINE_REFUND_PROVIDER,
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
  EventOnlineRefundsService,
} from './event-online-refunds.service';

import {
  PaymentSimulationService,
} from './payment-simulation.service';

import {
  EventPaymentConfirmationService,
} from './event-payment-confirmation.service';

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

import {
  EventPaymentsService,
} from './event-payments.service';

import {
  EventPaymentsController,
} from './event-payments.controller';

import {
  EventOnlinePaymentsService,
} from './event-online-payments.service';


import {
  EventRefundsService,

} from './event-refunds.service';

import {
  EventRefundsController,
} from './event-refunds.controller';

import {
  EventRefundProviderEventsService,
} from './event-refund-provider-events.service';

import {
  EventRefundProviderEventsController,
} from './event-refund-provider-events.controller';

import {
  EventRefundSimulationService,
} from './event-refund-simulation.service';

import {
  EventRefundSimulationController,
} from './event-refund-simulation.controller';

import { EventWithdrawalExpirationService } from './event-withdrawal-expiration.service';
import { EventWithdrawalRecoveryScheduler } from './event-withdrawal-recovery.scheduler';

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
  EventPaymentsController,
  EventRefundsController,
  EventRefundProviderEventsController,
  EventRefundSimulationController,
],

  providers: [
  PaymentsService,
  PaymentConfirmationService,
  OnlinePaymentsService,
  SimulatedPaymentProvider,
  PaymentProviderEventsService,
  PaymentSimulationService,
  EventPaymentProviderEventsService,
  SimulatedPaymentTimeoutService,
  AutomaticPaymentSimulationService,
  AutomaticRefundSimulationService,
  BoardPaymentsService,
  BoardPaymentConfirmationService,
  EventPaymentConfirmationService,
  EventPaymentsService,
  EventOnlinePaymentsService,
  EventPaymentExpirationService,
  EventPaymentExpirationScheduler,
  EventRefundsService,
  EventOnlineRefundsService,
  EventRefundProviderEventsService,
  EventRefundSimulationService,
  EventWithdrawalExpirationService,
  EventWithdrawalRecoveryScheduler,

  {
    provide: ONLINE_PAYMENT_PROVIDER,

    useExisting: SimulatedPaymentProvider,


  },
  {
  provide: ONLINE_REFUND_PROVIDER,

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
  EventPaymentConfirmationService,
  EventPaymentsService,
  EventOnlinePaymentsService,
  EventPaymentExpirationService,
  EventRefundsService,
  EventOnlineRefundsService,
  EventRefundProviderEventsService,
  EventWithdrawalExpirationService,
],
})
export class PaymentsModule {}