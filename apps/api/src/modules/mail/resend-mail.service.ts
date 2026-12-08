import { Logger } from '@nestjs/common';
import { MailMessage, MailService } from './mail.service';

export const RESEND_ENDPOINT = 'https://api.resend.com/emails';

export interface ResendConfig {
  apiKey: string;
  /** Sender, e.g. `Finnit <no-reply@finnit.app>` (a domain verified in Resend). */
  from: string;
}

type FetchLike = (url: string, init: RequestInit) => Promise<Response>;

/**
 * Sends email through Resend's HTTP API (no SDK). Never logs the message's
 * body: reset emails carry single-use links.
 */
export class ResendMailService extends MailService {
  private readonly logger = new Logger('Mail');

  constructor(
    private readonly config: ResendConfig,
    private readonly fetchFn: FetchLike = (url, init) => fetch(url, init),
  ) {
    super();
  }

  async send(message: MailMessage): Promise<void> {
    const response = await this.fetchFn(RESEND_ENDPOINT, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${this.config.apiKey}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        from: this.config.from,
        to: [message.to],
        subject: message.subject,
        text: message.text,
        ...(message.html ? { html: message.html } : {}),
      }),
      signal: AbortSignal.timeout(10_000),
    });
    if (!response.ok) {
      // Resend's error names the problem (domain, key, limits), never our body.
      const detail = await response.text().catch(() => '');
      this.logger.error(
        `Resend refused an email (HTTP ${response.status}): ${detail.slice(0, 300)}`,
      );
      throw new Error(`Email not sent (HTTP ${response.status})`);
    }
  }
}

/**
 * The configured transport. MAIL_TRANSPORT: `console` (default: logs, sends
 * nothing) or `resend` (needs RESEND_API_KEY and MAIL_FROM; refuses to start
 * without them, so a deployment never silently drops reset emails).
 */
export function mailTransportFromEnv(
  env: NodeJS.ProcessEnv,
  makeConsole: () => MailService,
): MailService {
  const transport = (env.MAIL_TRANSPORT ?? 'console').trim() || 'console';
  if (transport === 'console') return makeConsole();
  if (transport === 'resend') {
    const apiKey = env.RESEND_API_KEY?.trim();
    const from = env.MAIL_FROM?.trim();
    if (!apiKey || !from) {
      throw new Error(
        'MAIL_TRANSPORT=resend needs RESEND_API_KEY and MAIL_FROM (e.g. "Finnit <no-reply@finnit.app>")',
      );
    }
    return new ResendMailService({ apiKey, from });
  }
  throw new Error(
    `Unknown MAIL_TRANSPORT "${transport}": use "console" or "resend"`,
  );
}
