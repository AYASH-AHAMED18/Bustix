import type { PaymentProviderName } from '@bustix/shared-types';

export interface PaymentRuntimeConfig {
  provider: PaymentProviderName;
  mode: 'live' | 'sandbox';
  payhereMerchantId: string;
  payhereMerchantSecret: string;
  payhereMode: 'live' | 'sandbox';
  payhereCheckoutUrl: string;
  payhereReturnUrl: string;
  payhereCancelUrl: string;
  payhereNotifyUrl: string;
  sandboxSecret: string;
  sandboxTtlMinutes: number;
}

/**
 * Resolves the active payment provider. PayHere is only activated when
 * PAYMENT_PROVIDER=payhere AND the merchant credentials are configured;
 * otherwise the built-in sandbox provider is used and clearly reported as
 * sandbox mode to the UI.
 */
export function resolvePaymentConfig(): PaymentRuntimeConfig {
  const env = process.env;
  const merchantId = (env.PAYHERE_MERCHANT_ID ?? '').trim();
  const merchantSecret = (env.PAYHERE_MERCHANT_SECRET ?? '').trim();
  const wantsPayhere = (env.PAYMENT_PROVIDER ?? 'sandbox').toLowerCase() === 'payhere';
  const payhereReady = wantsPayhere && merchantId.length > 0 && merchantSecret.length > 0;
  const payhereMode = (env.PAYHERE_MODE ?? 'sandbox').toLowerCase() === 'live' ? 'live' : 'sandbox';
  return {
    provider: payhereReady ? 'PAYHERE' : 'SANDBOX',
    mode: payhereReady && payhereMode === 'live' ? 'live' : 'sandbox',
    payhereMerchantId: merchantId,
    payhereMerchantSecret: merchantSecret,
    payhereMode,
    payhereCheckoutUrl: env.PAYHERE_CHECKOUT_URL ?? 'https://sandbox.payhere.lk/pay/checkout',
    payhereReturnUrl: env.PAYHERE_RETURN_URL ?? 'http://localhost:3000/checkout/callback',
    payhereCancelUrl: env.PAYHERE_CANCEL_URL ?? 'http://localhost:3000/checkout/callback?status=cancelled',
    payhereNotifyUrl: env.PAYHERE_NOTIFY_URL ?? 'http://localhost:4000/api/v1/payments/webhook/payhere',
    sandboxSecret: env.SANDBOX_PAYMENT_SECRET ?? 'dev-sandbox-webhook-secret-change-me',
    sandboxTtlMinutes: Number(env.SANDBOX_PAYMENT_TTL_MINUTES ?? 15),
  };
}
