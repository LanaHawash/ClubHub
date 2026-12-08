import {
  Body,
  Controller,
  HttpCode,
  Post,
} from '@nestjs/common';

import {
  ProviderPaymentEventDto,
} from './dto/provider-payment-event.dto';

import {
  EventRefundProviderEventsService,
} from './event-refund-provider-events.service';

@Controller('payments/provider-events')
export class EventRefundProviderEventsController {
  constructor(
    private readonly refundEvents:
      EventRefundProviderEventsService,
  ) {}

  @Post('simulated-refunds')
  @HttpCode(200)
  processSimulatedRefundEvent(
    @Body()
    dto: ProviderPaymentEventDto,
  ) {
    return this.refundEvents.processSignedEvent({
      payload:
        dto.payload,

      signature:
        dto.signature,
    });
  }
}