import { Injectable, Logger } from '@nestjs/common';
import { AppConfig } from '../../config/app-config.js';

export interface PushMessage {
  title: string;
  body: string;
  data?: Record<string, string>;
  imageUrl?: string;
}

type Messaging = {
  sendEachForMulticast(msg: unknown): Promise<{ responses: { success: boolean; error?: { code?: string } }[] }>;
};

/**
 * Push notifications through Firebase Cloud Messaging (Android + iOS via APNs in FCM).
 * firebase-admin is loaded lazily; without credentials pushes are skipped (logged in dev).
 */
@Injectable()
export class PushService {
  private readonly logger = new Logger(PushService.name);
  private messaging: Messaging | null = null;
  readonly outbox: { tokens: string[]; message: PushMessage }[] = [];

  constructor(private readonly config: AppConfig) {}

  get configured(): boolean {
    return this.config.integrations.fcm && !this.config.isTest;
  }

  private async client(): Promise<Messaging | null> {
    if (!this.configured) return null;
    if (this.messaging) return this.messaging;
    const { initializeApp, getApps, cert } = await import('firebase-admin/app');
    const { getMessaging } = await import('firebase-admin/messaging');
    const app =
      getApps()[0] ??
      initializeApp({
        credential: cert({
          projectId: this.config.env.FIREBASE_PROJECT_ID,
          clientEmail: this.config.env.FIREBASE_CLIENT_EMAIL,
          privateKey: this.config.env.FIREBASE_PRIVATE_KEY.replace(/\\n/g, '\n'),
        }),
      });
    this.messaging = getMessaging(app) as unknown as Messaging;
    return this.messaging;
  }

  /** Sends to device tokens; returns tokens FCM reported as invalid so callers can prune them. */
  async send(tokens: string[], message: PushMessage): Promise<{ invalidTokens: string[] }> {
    if (tokens.length === 0) return { invalidTokens: [] };
    const messaging = await this.client();
    if (!messaging) {
      this.outbox.push({ tokens, message });
      if (this.outbox.length > 200) this.outbox.shift();
      if (this.config.isDev) this.logger.debug(`[DEV PUSH x${tokens.length}] ${message.title}: ${message.body}`);
      return { invalidTokens: [] };
    }
    const invalidTokens: string[] = [];
    for (let i = 0; i < tokens.length; i += 500) {
      const batch = tokens.slice(i, i + 500);
      const res = await messaging.sendEachForMulticast({
        tokens: batch,
        notification: { title: message.title, body: message.body, imageUrl: message.imageUrl },
        data: message.data ?? {},
        android: { priority: 'high', notification: { channelId: 'default', color: '#1E4DD8' } },
        apns: { payload: { aps: { sound: 'default' } } },
      });
      res.responses.forEach((r, idx) => {
        const code = r.error?.code ?? '';
        if (!r.success && (code.includes('registration-token-not-registered') || code.includes('invalid-argument'))) {
          invalidTokens.push(batch[idx]!);
        }
      });
    }
    return { invalidTokens };
  }
}
