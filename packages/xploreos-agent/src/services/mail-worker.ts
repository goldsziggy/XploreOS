import fs from 'node:fs/promises';
import { ImapFlow } from 'imapflow';
import nodemailer, { type Transporter } from 'nodemailer';

export interface MailWorkerConfig {
  imapHost: string;
  imapPort: number;
  imapUser: string;
  imapPass: string;
  imapTls: boolean;
  smtpHost: string;
  smtpPort: number;
  smtpUser: string;
  smtpPass: string;
  smtpFrom: string;
}

export interface MailWorkerStatus {
  mode: 'mock' | 'live';
  connected: boolean;
  envPath: string;
  lastError: string | null;
}

function parseEnvFile(raw: string): Record<string, string> {
  const result: Record<string, string> = {};
  for (const line of raw.split(/\r?\n/)) {
    const trimmed = line.trim();
    if (!trimmed || trimmed.startsWith('#')) continue;
    const eqIdx = trimmed.indexOf('=');
    if (eqIdx <= 0) continue;
    const key = trimmed.slice(0, eqIdx).trim();
    let val = trimmed.slice(eqIdx + 1).trim();
    if (
      (val.startsWith('"') && val.endsWith('"')) ||
      (val.startsWith("'") && val.endsWith("'"))
    ) {
      val = val.slice(1, -1);
    }
    result[key] = val;
  }
  return result;
}

export class MailWorker {
  private readonly envPath: string;
  private config: MailWorkerConfig | null = null;
  private imapClient: ImapFlow | null = null;
  private smtpTransport: Transporter | null = null;
  private mode: 'mock' | 'live' = 'mock';
  private connected = false;
  private lastError: string | null = null;
  private stopped = false;
  private reconnectTimer: ReturnType<typeof setTimeout> | null = null;
  private loopActive = false;

  constructor(
    private readonly onRawInboundMime: (rawMime: Buffer) => Promise<void>,
    envPath?: string
  ) {
    this.envPath = envPath ?? process.env.XPLOREOS_MAIL_ENV ?? '/etc/xploreos/mail.env';
  }

  getStatus(): MailWorkerStatus {
    return {
      mode: this.mode,
      connected: this.connected,
      envPath: this.envPath,
      lastError: this.lastError,
    };
  }

  async start(): Promise<void> {
    let parsed: Record<string, string> = {};
    try {
      const rawEnv = await fs.readFile(this.envPath, 'utf8');
      parsed = parseEnvFile(rawEnv);
    } catch {
      if (process.env.IMAP_HOST && process.env.IMAP_USER && process.env.IMAP_PASS) {
        parsed = {
          IMAP_HOST: process.env.IMAP_HOST,
          IMAP_PORT: process.env.IMAP_PORT ?? '993',
          IMAP_USER: process.env.IMAP_USER,
          IMAP_PASS: process.env.IMAP_PASS,
          IMAP_TLS: process.env.IMAP_TLS ?? 'true',
          SMTP_HOST: process.env.SMTP_HOST ?? process.env.IMAP_HOST,
          SMTP_PORT: process.env.SMTP_PORT ?? '587',
          SMTP_USER: process.env.SMTP_USER ?? process.env.IMAP_USER,
          SMTP_PASS: process.env.SMTP_PASS ?? process.env.IMAP_PASS,
          SMTP_FROM: process.env.SMTP_FROM ?? process.env.SMTP_USER ?? process.env.IMAP_USER,
        };
      } else {
        this.mode = 'mock';
        this.connected = false;
        console.log(
          `[xploreos-mail] ${this.envPath} not found — running Clubhouse Mail in local SQLite mock mode.`
        );
        return;
      }
    }
    if (!parsed.IMAP_HOST || !parsed.IMAP_USER || !parsed.IMAP_PASS) {
      this.mode = 'mock';
      this.lastError = 'Incomplete IMAP credentials in mail.env';
      console.warn('[xploreos-mail] Incomplete mail.env — falling back to local SQLite mock mode.');
      return;
    }

    this.config = {
      imapHost: parsed.IMAP_HOST,
      imapPort: Number(parsed.IMAP_PORT ?? 993),
      imapUser: parsed.IMAP_USER,
      imapPass: parsed.IMAP_PASS,
      imapTls: parsed.IMAP_TLS !== 'false',
      smtpHost: parsed.SMTP_HOST ?? parsed.IMAP_HOST,
      smtpPort: Number(parsed.SMTP_PORT ?? 587),
      smtpUser: parsed.SMTP_USER ?? parsed.IMAP_USER,
      smtpPass: parsed.SMTP_PASS ?? parsed.IMAP_PASS,
      smtpFrom: parsed.SMTP_FROM ?? parsed.SMTP_USER ?? parsed.IMAP_USER,
    };

    this.stopped = false;
    this.mode = 'live';
    this.smtpTransport = nodemailer.createTransport({
      host: this.config.smtpHost,
      port: this.config.smtpPort,
      secure: this.config.smtpPort === 465,
      auth: {
        user: this.config.smtpUser,
        pass: this.config.smtpPass,
      },
    });

    void this.runImapLoop();
  }

  private scheduleReconnect(): void {
    if (this.stopped || this.reconnectTimer) return;
    this.reconnectTimer = setTimeout(() => {
      this.reconnectTimer = null;
      void this.runImapLoop();
    }, 30_000);
    this.reconnectTimer.unref();
  }

  private async runImapLoop(): Promise<void> {
    if (!this.config || this.stopped || this.loopActive) return;
    this.loopActive = true;

    const client = new ImapFlow({
      host: this.config.imapHost,
      port: this.config.imapPort,
      secure: this.config.imapTls,
      auth: {
        user: this.config.imapUser,
        pass: this.config.imapPass,
      },
      logger: false,
    });
    this.imapClient = client;

    client.on('error', (err) => {
      this.connected = false;
      this.lastError = err.message;
      console.warn('[xploreos-mail] IMAP error:', err.message);
    });

    client.on('close', () => {
      this.connected = false;
      if (!this.stopped && !this.loopActive) {
        this.scheduleReconnect();
      }
    });

    try {
      await client.connect();
      this.connected = true;
      this.lastError = null;
      console.log(`[xploreos-mail] Connected to IMAP ${this.config.imapHost} (IDLE active).`);

      const lock = await client.getMailboxLock('INBOX');
      try {
        await this.fetchUnseen(client);
        client.on('exists', () => {
          void this.fetchUnseen(client);
        });
        while (!this.stopped && client.usable) {
          await client.idle();
        }
      } finally {
        lock.release();
      }
    } catch (err) {
      this.connected = false;
      this.lastError = err instanceof Error ? err.message : String(err);
      console.warn('[xploreos-mail] IMAP loop disconnected:', this.lastError);
    } finally {
      this.connected = false;
      this.loopActive = false;
      if (this.imapClient === client) {
        this.imapClient = null;
      }
      try {
        client.close();
      } catch {
        // Ignore close errors on already-closed sockets
      }
      if (!this.stopped) {
        this.scheduleReconnect();
      }
    }
  }

  private async fetchUnseen(client: ImapFlow): Promise<void> {
    try {
      for await (const msg of client.fetch({ seen: false }, { source: true, uid: true })) {
        if (msg.source) {
          await this.onRawInboundMime(Buffer.from(msg.source));
        }
        await client.messageFlagsAdd({ uid: msg.uid }, ['\\Seen'], { uid: true });
      }
    } catch (err) {
      console.warn('[xploreos-mail] Failed fetching unseen messages:', err);
    }
  }

  async sendOutboundMail(input: {
    toEmail: string;
    subject: string;
    text: string;
    attachmentPaths?: Array<{ filename: string; path: string }>;
  }): Promise<{ delivered: boolean; mode: 'mock' | 'live'; messageId?: string }> {
    if (this.mode === 'mock' || !this.smtpTransport || !this.config) {
      console.log(
        `[xploreos-mail] (mock outbound) To: ${input.toEmail} | Subject: ${input.subject}`
      );
      return { delivered: true, mode: 'mock' };
    }

    try {
      const info = await this.smtpTransport.sendMail({
        from: this.config.smtpFrom,
        to: input.toEmail,
        subject: input.subject,
        text: input.text,
        attachments: input.attachmentPaths,
      });
      return { delivered: true, mode: 'live', messageId: info.messageId };
    } catch (err) {
      this.lastError = err instanceof Error ? err.message : String(err);
      console.warn('[xploreos-mail] SMTP send failed:', this.lastError);
      return { delivered: false, mode: 'live' };
    }
  }

  async stop(): Promise<void> {
    this.stopped = true;
    this.connected = false;
    if (this.reconnectTimer) {
      clearTimeout(this.reconnectTimer);
      this.reconnectTimer = null;
    }
    if (this.imapClient) {
      await this.imapClient.logout().catch(() => {});
      this.imapClient = null;
    }
    if (this.smtpTransport) {
      this.smtpTransport.close();
      this.smtpTransport = null;
    }
  }
}
