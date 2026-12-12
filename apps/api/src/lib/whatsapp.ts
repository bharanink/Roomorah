import type { AppEnv } from '../config/env.js';

export interface WhatsappMessage {
  toPhone: string;
  body: string;
  metadata?: Record<string, string>;
}

export interface WhatsappDeliveryResult {
  status: 'sent' | 'not_configured' | 'failed';
  errorMessage?: string;
}

export interface WhatsappAdapter {
  send(message: WhatsappMessage): Promise<WhatsappDeliveryResult>;
}

export class InMemoryWhatsappAdapter implements WhatsappAdapter {
  readonly sent: Array<WhatsappMessage & { sentAt: string }> = [];

  async send(message: WhatsappMessage): Promise<WhatsappDeliveryResult> {
    this.sent.push({ ...message, sentAt: new Date().toISOString() });
    return { status: 'sent' };
  }
}

export class UnconfiguredWhatsappAdapter implements WhatsappAdapter {
  async send(): Promise<WhatsappDeliveryResult> {
    return {
      status: 'not_configured',
      errorMessage: 'WhatsApp delivery provider is not configured for this environment',
    };
  }
}

export class WebhookWhatsappAdapter implements WhatsappAdapter {
  constructor(
    private readonly apiUrl: string,
    private readonly apiToken: string,
  ) {}

  async send(message: WhatsappMessage): Promise<WhatsappDeliveryResult> {
    try {
      const res = await fetch(this.apiUrl, {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${this.apiToken}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          to: message.toPhone,
          text: message.body,
          metadata: message.metadata ?? {},
        }),
      });
      if (!res.ok) {
        return {
          status: 'failed',
          errorMessage: `WhatsApp provider returned HTTP ${res.status}`,
        };
      }
      return { status: 'sent' };
    } catch (err) {
      return {
        status: 'failed',
        errorMessage: err instanceof Error ? err.message : 'WhatsApp delivery request failed',
      };
    }
  }
}

export function createWhatsappAdapter(env: AppEnv): WhatsappAdapter {
  if (env.WHATSAPP_PROVIDER === 'webhook' && env.WHATSAPP_API_URL && env.WHATSAPP_API_TOKEN) {
    return new WebhookWhatsappAdapter(env.WHATSAPP_API_URL, env.WHATSAPP_API_TOKEN);
  }
  if (
    env.WHATSAPP_PROVIDER === 'local' ||
    (env.NODE_ENV === 'test' && env.WHATSAPP_PROVIDER !== 'none')
  ) {
    return new InMemoryWhatsappAdapter();
  }
  return new UnconfiguredWhatsappAdapter();
}
