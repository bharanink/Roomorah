import nodemailer from 'nodemailer';
import type { AppEnv } from '../config/env.js';
import { serviceUnavailable } from './errors.js';
import { sanitizeEmailSubject } from './security.js';

export interface EmailMessage {
  to: string;
  subject: string;
  text: string;
  html: string;
  kind: 'verify_email' | 'password_reset' | 'payment_reminder';
}

export interface EmailAdapter {
  send(message: EmailMessage): Promise<void>;
}

export interface CapturedTestEmail extends EmailMessage {
  capturedAt: string;
  extractedToken?: string;
}

/**
 * In-memory email adapter for development and automated testing.
 * Never logs raw security tokens in production.
 */
export class InMemoryEmailAdapter implements EmailAdapter {
  readonly sent: CapturedTestEmail[] = [];

  async send(message: EmailMessage): Promise<void> {
    const tokenMatch = message.text.match(/[?&]token=([A-Za-z0-9_-]+)/);
    this.sent.push({
      ...message,
      capturedAt: new Date().toISOString(),
      extractedToken: tokenMatch?.[1],
    });
  }

  getLatestFor(email: string, kind?: EmailMessage['kind']): CapturedTestEmail | undefined {
    const normalized = email.trim().toLowerCase();
    for (let i = this.sent.length - 1; i >= 0; i -= 1) {
      const item = this.sent[i]!;
      if (item.to.toLowerCase() === normalized && (!kind || item.kind === kind)) {
        return item;
      }
    }
    return undefined;
  }

  clear(): void {
    this.sent.length = 0;
  }
}

export class SmtpEmailAdapter implements EmailAdapter {
  private readonly transporter: nodemailer.Transporter;
  private readonly from: string;

  constructor(env: AppEnv) {
    if (!env.SMTP_HOST) {
      throw new Error('SMTP_HOST is required when EMAIL_PROVIDER=smtp');
    }
    this.from = env.EMAIL_FROM;
    this.transporter = nodemailer.createTransport({
      host: env.SMTP_HOST,
      port: env.SMTP_PORT,
      secure: env.SMTP_PORT === 465,
      disableFileAccess: true,
      disableUrlAccess: true,
      auth:
        env.SMTP_USER && env.SMTP_PASS ? { user: env.SMTP_USER, pass: env.SMTP_PASS } : undefined,
    });
  }

  async send(message: EmailMessage): Promise<void> {
    await this.transporter.sendMail({
      from: this.from,
      to: message.to,
      subject: sanitizeEmailSubject(message.subject),
      text: message.text,
      html: message.html,
    });
  }
}

export class UnconfiguredEmailAdapter implements EmailAdapter {
  async send(): Promise<void> {
    throw serviceUnavailable('Email delivery provider is not configured for this environment');
  }
}

export function createEmailAdapter(env: AppEnv): EmailAdapter {
  if (env.EMAIL_PROVIDER === 'smtp' && env.SMTP_HOST) {
    return new SmtpEmailAdapter(env);
  }
  if (env.NODE_ENV === 'production' || env.EMAIL_PROVIDER === 'none') {
    return new UnconfiguredEmailAdapter();
  }
  return new InMemoryEmailAdapter();
}
