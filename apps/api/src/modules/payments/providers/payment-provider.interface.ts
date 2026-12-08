export type OnlinePaymentProviderName =
  | 'SIMULATED'
  | 'REAL_GATEWAY';

export type ProviderPaymentOutcome =
  | 'SUCCEEDED'
  | 'FAILED'
  | 'UNKNOWN';

export interface InitiateProviderPaymentInput {
  paymentId: string;
  attemptId: string;

  idempotencyKey: string;

  amount: string;
  currency: string;

  nominalDeadlineAt: Date;
  processingGraceEndsAt: Date;
}

export interface InitiateProviderPaymentResult {
  provider: OnlinePaymentProviderName;

  providerPaymentId: string;
  providerAttemptRef: string;

  status: 'PROCESSING';
}

export interface VerifiedProviderPaymentEvent {
  provider: OnlinePaymentProviderName;

  providerEventId: string;
  providerAttemptRef: string;

  outcome: ProviderPaymentOutcome;

  amount: string;
  currency: string;

  occurredAt: Date;

  failureCode?: string;
}

export interface SignedProviderPaymentEvent {
  payload: string;
  signature: string;
}

export interface OnlinePaymentProvider {
  readonly name: OnlinePaymentProviderName;

  initiatePayment(
    input: InitiateProviderPaymentInput,
  ): Promise<InitiateProviderPaymentResult>;

  verifyEvent(
    event: SignedProviderPaymentEvent,
  ): VerifiedProviderPaymentEvent;
}

export const ONLINE_PAYMENT_PROVIDER = Symbol(
  'ONLINE_PAYMENT_PROVIDER',
);

export type ProviderRefundOutcome =
  | 'SUCCEEDED'
  | 'FAILED'
  | 'UNKNOWN';

export interface InitiateProviderRefundInput {
  refundId: string;
operationId: string;
  paymentId: string;

  providerPaymentId: string;

  idempotencyKey: string;

  amount: string;

  currency: string;
}

export interface InitiateProviderRefundResult {
  provider: OnlinePaymentProviderName;
operationId: string;
  providerRefundRef: string;

  status: 'PROCESSING';
}

export interface VerifiedProviderRefundEvent {
  provider: OnlinePaymentProviderName;
  operationId: string;
  providerEventId: string;

  providerRefundRef: string;

  outcome: ProviderRefundOutcome;

  amount: string;

  currency: string;

  occurredAt: Date;

  failureCode?: string;
}

export interface OnlineRefundProvider {
  readonly name: OnlinePaymentProviderName;

  initiateRefund(
    input: InitiateProviderRefundInput,
  ): Promise<InitiateProviderRefundResult>;

  verifyRefundEvent(
    event: SignedProviderPaymentEvent,
  ): VerifiedProviderRefundEvent;
}

export const ONLINE_REFUND_PROVIDER = Symbol(
  'ONLINE_REFUND_PROVIDER',
);