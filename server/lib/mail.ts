/** Outgoing email. Without SMTP_URL nothing is sent and people are pointed to their teacher instead. */

import type { FastifyBaseLogger } from 'fastify';
import type { Config } from '../config.js';

export interface Mailer {
  /** False when no mail server is configured. */
  readonly on: boolean;
  send(to: string, subject: string, text: string): Promise<void>;
  /** Signs in to the mail server without sending anything. Rejects when that fails. */
  verify(): Promise<void>;
}

export function makeMailer(cfg: Config, log: FastifyBaseLogger): Mailer {
  if (!cfg.smtpUrl) {
    return {
      on: false,
      verify: async () => undefined,
      async send(_to, subject, text) {
        // Development only: the link has to be readable somewhere.
        if (!cfg.production && !cfg.test) log.info(`[mail not configured] ${subject}\n${text}`);
      },
    };
  }
  let transport: Promise<import('nodemailer').Transporter> | null = null;
  const open = () => (transport ??= import('nodemailer').then((m) => m.default.createTransport(cfg.smtpUrl!, { from: cfg.mailFrom })));
  return {
    on: true,
    async verify() {
      await (await open()).verify();
    },
    async send(to, subject, text) {
      const t = await open();
      await t.sendMail({ from: cfg.mailFrom, to, subject, text });
    },
  };
}
