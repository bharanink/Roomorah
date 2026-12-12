import { createHmac, randomBytes, timingSafeEqual } from 'node:crypto';
import type { AppEnv } from '../config/env.js';
import { badRequest, serviceUnavailable } from './errors.js';

export interface CreateGatewayOrderArgs {
  amountPaise: number;
  currency: string;
  receipt: string;
  notes?: Record<string, string>;
}

export interface CreateGatewayOrderResult {
  gatewayOrderId: string;
  amountPaise: number;
  currency: string;
  status: 'created';
  mode: 'test' | 'live';
  keyId: string | null;
  rawPayload: Record<string, unknown>;
}

export interface CreateGatewayRefundArgs {
  gatewayPaymentId: string;
  amountPaise: number;
  notes?: Record<string, string>;
}

export interface CreateGatewayRefundResult {
  gatewayRefundId: string;
  status: 'completed' | 'pending';
  rawPayload: Record<string, unknown>;
}

export interface RazorpayAdapter {
  readonly mode: 'test' | 'live';
  readonly keyId: string | null;
  createOrder(args: CreateGatewayOrderArgs): Promise<CreateGatewayOrderResult>;
  verifyPaymentSignature(args: {
    razorpayOrderId: string;
    razorpayPaymentId: string;
    razorpaySignature: string;
  }): boolean;
  verifyWebhookSignature(rawBody: string | Buffer, signature: string): boolean;
  createRefund(args: CreateGatewayRefundArgs): Promise<CreateGatewayRefundResult>;
}

function hmacSha256Hex(secret: string, payload: string | Buffer): string {
  return createHmac('sha256', secret).update(payload).digest('hex');
}

function safeHexEqual(a: string, b: string): boolean {
  const bufA = Buffer.from(a.trim().toLowerCase(), 'utf8');
  const bufB = Buffer.from(b.trim().toLowerCase(), 'utf8');
  if (bufA.length === 0 || bufA.length !== bufB.length) {
    return false;
  }
  return timingSafeEqual(bufA, bufB);
}

/**
 * Sandbox / Test-mode Razorpay adapter performing deterministic test order creation
 * and real HMAC-SHA256 signature verification without external HTTP dependencies.
 */
export class TestRazorpayAdapter implements RazorpayAdapter {
  readonly mode: 'test' | 'live' = 'test';
  readonly keyId: string;
  private readonly keySecret: string;
  private readonly webhookSecret: string;

  constructor(opts?: { keyId?: string; keySecret?: string; webhookSecret?: string }) {
    this.keyId = opts?.keyId || 'rzp_test_roomorah_sandbox';
    this.keySecret = opts?.keySecret || 'roomorah_razorpay_test_secret_dev_only';
    this.webhookSecret = opts?.webhookSecret || this.keySecret;
  }

  async createOrder(args: CreateGatewayOrderArgs): Promise<CreateGatewayOrderResult> {
    const gatewayOrderId = `order_test_${randomBytes(6).toString('hex')}`;
    return {
      gatewayOrderId,
      amountPaise: args.amountPaise,
      currency: args.currency,
      status: 'created',
      mode: 'test',
      keyId: this.keyId,
      rawPayload: {
        id: gatewayOrderId,
        entity: 'order',
        amount: args.amountPaise,
        currency: args.currency,
        receipt: args.receipt,
        status: 'created',
        notes: args.notes ?? {},
      },
    };
  }

  verifyPaymentSignature(args: {
    razorpayOrderId: string;
    razorpayPaymentId: string;
    razorpaySignature: string;
  }): boolean {
    const expected = hmacSha256Hex(
      this.keySecret,
      `${args.razorpayOrderId}|${args.razorpayPaymentId}`,
    );
    return safeHexEqual(expected, args.razorpaySignature);
  }

  verifyWebhookSignature(rawBody: string | Buffer, signature: string): boolean {
    const expected = hmacSha256Hex(this.webhookSecret, rawBody);
    return safeHexEqual(expected, signature);
  }

  async createRefund(args: CreateGatewayRefundArgs): Promise<CreateGatewayRefundResult> {
    const gatewayRefundId = `rfnd_test_${randomBytes(6).toString('hex')}`;
    return {
      gatewayRefundId,
      status: 'completed',
      rawPayload: {
        id: gatewayRefundId,
        entity: 'refund',
        payment_id: args.gatewayPaymentId,
        amount: args.amountPaise,
        notes: args.notes ?? {},
      },
    };
  }

  /** Helper used strictly inside automated tests to generate valid Razorpay signatures. */
  signTestPayment(orderId: string, paymentId: string): string {
    return hmacSha256Hex(this.keySecret, `${orderId}|${paymentId}`);
  }

  signTestWebhook(rawBody: string | Buffer): string {
    return hmacSha256Hex(this.webhookSecret, rawBody);
  }
}

/**
 * Live/API Razorpay adapter calling Razorpay REST API (`/v1/orders`, `/v1/payments/:id/refund`)
 * with server-side keyId & keySecret Basic auth and HMAC-SHA256 verification.
 */
export class HttpRazorpayAdapter implements RazorpayAdapter {
  readonly mode: 'test' | 'live';
  readonly keyId: string;
  private readonly keySecret: string;
  private readonly webhookSecret: string;

  constructor(opts: {
    mode: 'test' | 'live';
    keyId: string;
    keySecret: string;
    webhookSecret?: string;
  }) {
    this.mode = opts.mode;
    this.keyId = opts.keyId;
    this.keySecret = opts.keySecret;
    this.webhookSecret = opts.webhookSecret || opts.keySecret;
  }

  private authHeader(): string {
    return `Basic ${Buffer.from(`${this.keyId}:${this.keySecret}`).toString('base64')}`;
  }

  async createOrder(args: CreateGatewayOrderArgs): Promise<CreateGatewayOrderResult> {
    const res = await fetch('https://api.razorpay.com/v1/orders', {
      method: 'POST',
      headers: {
        Authorization: this.authHeader(),
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        amount: args.amountPaise,
        currency: args.currency,
        receipt: args.receipt,
        notes: args.notes ?? {},
      }),
    });

    const json = (await res.json()) as Record<string, unknown>;
    if (!res.ok || typeof json.id !== 'string') {
      throw badRequest('Failed to initialize Razorpay payment order');
    }

    return {
      gatewayOrderId: json.id,
      amountPaise: args.amountPaise,
      currency: args.currency,
      status: 'created',
      mode: this.mode,
      keyId: this.keyId,
      rawPayload: json,
    };
  }

  verifyPaymentSignature(args: {
    razorpayOrderId: string;
    razorpayPaymentId: string;
    razorpaySignature: string;
  }): boolean {
    const expected = hmacSha256Hex(
      this.keySecret,
      `${args.razorpayOrderId}|${args.razorpayPaymentId}`,
    );
    return safeHexEqual(expected, args.razorpaySignature);
  }

  verifyWebhookSignature(rawBody: string | Buffer, signature: string): boolean {
    const expected = hmacSha256Hex(this.webhookSecret, rawBody);
    return safeHexEqual(expected, signature);
  }

  async createRefund(args: CreateGatewayRefundArgs): Promise<CreateGatewayRefundResult> {
    const res = await fetch(
      `https://api.razorpay.com/v1/payments/${encodeURIComponent(args.gatewayPaymentId)}/refund`,
      {
        method: 'POST',
        headers: {
          Authorization: this.authHeader(),
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          amount: args.amountPaise,
          notes: args.notes ?? {},
        }),
      },
    );

    const json = (await res.json()) as Record<string, unknown>;
    if (!res.ok || typeof json.id !== 'string') {
      throw badRequest('Gateway refund request failed cleanly without modifying records');
    }

    return {
      gatewayRefundId: json.id,
      status: json.status === 'processed' ? 'completed' : 'pending',
      rawPayload: json,
    };
  }
}

export function createRazorpayAdapter(env: AppEnv): RazorpayAdapter {
  if (env.RAZORPAY_MODE === 'live') {
    if (!env.RAZORPAY_KEY_ID || !env.RAZORPAY_KEY_SECRET) {
      throw serviceUnavailable('Razorpay live credentials are required when RAZORPAY_MODE=live');
    }
    return new HttpRazorpayAdapter({
      mode: 'live',
      keyId: env.RAZORPAY_KEY_ID,
      keySecret: env.RAZORPAY_KEY_SECRET,
      webhookSecret: env.RAZORPAY_WEBHOOK_SECRET,
    });
  }

  if (env.RAZORPAY_KEY_ID && env.RAZORPAY_KEY_SECRET && env.NODE_ENV !== 'test') {
    return new HttpRazorpayAdapter({
      mode: 'test',
      keyId: env.RAZORPAY_KEY_ID,
      keySecret: env.RAZORPAY_KEY_SECRET,
      webhookSecret: env.RAZORPAY_WEBHOOK_SECRET,
    });
  }

  return new TestRazorpayAdapter({
    keyId: env.RAZORPAY_KEY_ID,
    keySecret: env.RAZORPAY_KEY_SECRET,
    webhookSecret: env.RAZORPAY_WEBHOOK_SECRET,
  });
}
