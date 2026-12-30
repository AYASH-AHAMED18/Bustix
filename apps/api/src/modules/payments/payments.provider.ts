import type { PaymentProviderName } from '@bustix/shared-types';
import { hmacSha256Hex, md5Hex, safeEqual } from '../../common/crypto.util';
import { resolvePaymentConfig, type PaymentRuntimeConfig } from '../../common/payment-config';

export interface CheckoutParams {
  paymentId: string;
  orderId: string;
  bookingReference: string;
  amount: number;
  currency: string;
  items: string;
  customer: { firstName: string; lastName: string; email: string; phone: string };
}

export interface CheckoutResult {
  checkoutUrl: string;
  fields?: Record<string, string>;
  providerRef: string;
}

export type WebhookOutcome = 'SUCCESS' | 'FAILED' | 'PENDING' | 'CANCELLED';

export interface WebhookResult {
  valid: boolean;
  reason?: string;
  provider: PaymentProviderName;
  orderId: string | null;
  outcome: WebhookOutcome;
  statusCode?: string;
  amount: number;
  currency: string;
  providerTxnId: string | null;
  raw: Record<string, unknown>;
}

export interface PaymentProvider {
  readonly name: PaymentProviderName;
  createCheckout(params: CheckoutParams): Promise<CheckoutResult>;
  parseWebhook(body: Record<string, unknown>, headers: Record<string, string | string[] | undefined>): WebhookResult;
}

function amountString(amount: number): string {
  return amount.toFixed(2);
}

function asString(value: unknown): string {
  if (Array.isArray(value)) return String(value[0] ?? '');
  return value === undefined || value === null ? '' : String(value);
}

function normalizePayHereAmount(value: unknown): number {
  const n = Number(asString(value));
  return Number.isFinite(n) ? n : NaN;
}

export class PayHereProvider implements PaymentProvider {
  readonly name = 'PAYHERE' as const;
  constructor(private readonly config: PaymentRuntimeConfig) {}

  private hash(merchantId: string, orderId: string, amount: string, currency: string, secret: string): string {
    const secretHash = md5Hex(secret).toUpperCase();
    return md5Hex(`${merchantId}${orderId}${amount}${currency}${secretHash}`).toUpperCase();
  }

  private verifySignature(body: Record<string, unknown>): boolean {
    const merchantId = asString(body.merchant_id);
    const orderId = asString(body.order_id);
    const amount = asString(body.payhere_amount);
    const currency = asString(body.payhere_currency);
    const statusCode = asString(body.status_code);
    const signature = asString(body.md5sig).toUpperCase();
    if (!merchantId || !orderId || !amount || !currency || !statusCode || !signature) return false;
    if (merchantId !== this.config.payhereMerchantId) return false;
    const expected = md5Hex(
      `${merchantId}${orderId}${amount}${currency}${statusCode}${md5Hex(this.config.payhereMerchantSecret).toUpperCase()}`,
    ).toUpperCase();
    return safeEqual(expected, signature);
  }

  async createCheckout(params: CheckoutParams): Promise<CheckoutResult> {
    const amount = amountString(params.amount);
    const hash = this.hash(this.config.payhereMerchantId, params.orderId, amount, params.currency, this.config.payhereMerchantSecret);
    const fields: Record<string, string> = {
      merchant_id: this.config.payhereMerchantId,
      return_url: this.config.payhereReturnUrl,
      cancel_url: this.config.payhereCancelUrl,
      notify_url: this.config.payhereNotifyUrl,
      order_id: params.orderId,
      items: params.items.slice(0, 100),
      currency: params.currency,
      amount,
      first_name: params.customer.firstName,
      last_name: params.customer.lastName,
      email: params.customer.email,
      phone: params.customer.phone,
      address: 'Colombo',
      city: 'Colombo',
      country: 'Sri Lanka',
      hash,
    };
    return { checkoutUrl: this.config.payhereCheckoutUrl, fields, providerRef: params.orderId };
  }

  parseWebhook(body: Record<string, unknown>): WebhookResult {
    const orderId = asString(body.order_id) || null;
    const statusCode = asString(body.status_code);
    const amount = normalizePayHereAmount(body.payhere_amount);
    const currency = asString(body.payhere_currency) || 'LKR';
    const valid = this.verifySignature(body);
    let outcome: WebhookOutcome = 'PENDING';
    if (statusCode === '2') outcome = 'SUCCESS';
    else if (statusCode === '0') outcome = 'PENDING';
    else if (statusCode === '-1') outcome = 'CANCELLED';
    else if (statusCode === '-2' || statusCode === '-3') outcome = 'FAILED';
    return {
      valid,
      reason: valid ? undefined : 'Invalid PayHere signature or merchant id',
      provider: 'PAYHERE',
      orderId,
      outcome,
      statusCode,
      amount,
      currency,
      providerTxnId: orderId,
      raw: body,
    };
  }
}

export class SandboxProvider implements PaymentProvider {
  readonly name = 'SANDBOX' as const;
  constructor(private readonly config: PaymentRuntimeConfig) {}

  async createCheckout(params: CheckoutParams): Promise<CheckoutResult> {
    const webOrigin = (process.env.WEB_ORIGIN ?? 'http://localhost:3000').replace(/\/$/, '');
    return {
      checkoutUrl: `${webOrigin}/checkout/sandbox/${params.paymentId}`,
      fields: { orderId: params.orderId },
      providerRef: params.orderId,
    };
  }

  parseWebhook(body: Record<string, unknown>, headers: Record<string, string | string[] | undefined>): WebhookResult {
    const orderId = asString(body.orderId ?? body.order_id) || null;
    const signature = asString(headers['x-sandbox-signature']);
    const rawStatus = asString(body.status ?? body.outcome).toLowerCase();
    const outcome: WebhookOutcome =
      rawStatus === 'success' || rawStatus === 'paid' ? 'SUCCESS' : rawStatus === 'failure' || rawStatus === 'failed' ? 'FAILED' : rawStatus === 'cancelled' ? 'CANCELLED' : 'PENDING';
    const amount = Number(body.amount ?? 0);
    // Sandbox webhooks must be HMAC-signed with the sandbox secret (same signing helper exposed in docs/tests).
    const signingPayload = `${orderId ?? ''}:${outcome}:${Number.isFinite(amount) ? amount.toFixed(2) : '0.00'}`;
    const expected = hmacSha256Hex(this.config.sandboxSecret, signingPayload);
    const valid = Boolean(signature) && safeEqual(expected, signature);
    return {
      valid,
      reason: valid ? undefined : 'Invalid sandbox webhook signature',
      provider: 'SANDBOX',
      orderId,
      outcome,
      statusCode: rawStatus,
      amount: Number.isFinite(amount) ? amount : NaN,
      currency: asString(body.currency) || 'LKR',
      providerTxnId: asString(body.txnId) || null,
      raw: body,
    };
  }
}

export function sandboxWebhookSignature(secret: string, orderId: string, outcome: WebhookOutcome, amount: number): string {
  return hmacSha256Hex(secret, `${orderId}:${outcome}:${amount.toFixed(2)}`);
}

export function getActiveProvider(): { provider: PaymentProvider; config: PaymentRuntimeConfig } {
  const config = resolvePaymentConfig();
  if (config.provider === 'PAYHERE') {
    return { provider: new PayHereProvider(config), config };
  }
  return { provider: new SandboxProvider(config), config };
}

export function getProviderByName(name: PaymentProviderName): { provider: PaymentProvider; config: PaymentRuntimeConfig } {
  const config = resolvePaymentConfig();
  if (name === 'PAYHERE') {
    return { provider: new PayHereProvider(config), config };
  }
  return { provider: new SandboxProvider(config), config };
}
