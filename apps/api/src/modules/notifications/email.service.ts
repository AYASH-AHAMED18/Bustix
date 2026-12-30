import { Injectable, Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { promises as fs } from 'fs';
import * as path from 'path';
import nodemailer, { Transporter } from 'nodemailer';

export interface EmailMessage {
  to: string;
  subject: string;
  html: string;
  text?: string;
  replyTo?: string;
}

@Injectable()
export class EmailService {
  private readonly logger = new Logger(EmailService.name);
  private readonly driver: string;
  private transporter: Transporter | null = null;
  private readonly from: string;

  constructor(config: ConfigService) {
    this.driver = config.get<string>('EMAIL_DRIVER') ?? 'log';
    this.from = config.get<string>('EMAIL_FROM') ?? 'Bustix <no-reply@bustix.local>';
    if (this.driver === 'smtp') {
      const host = config.get<string>('SMTP_HOST');
      const port = Number(config.get<string>('SMTP_PORT') ?? 587);
      if (host) {
        this.transporter = nodemailer.createTransport({
          host,
          port,
          secure: (config.get<string>('SMTP_SECURE') ?? 'false') === 'true',
          auth: config.get<string>('SMTP_USER')
            ? { user: config.get<string>('SMTP_USER'), pass: config.get<string>('SMTP_PASS') }
            : undefined,
        });
      } else {
        this.logger.warn('EMAIL_DRIVER=smtp but SMTP_HOST is missing – falling back to log driver');
      }
    }
  }

  async send(message: EmailMessage): Promise<void> {
    try {
      if (this.driver === 'smtp' && this.transporter) {
        await this.transporter.sendMail({
          from: this.from,
          to: message.to,
          subject: message.subject,
          html: message.html,
          text: message.text ?? message.html.replace(/<[^>]+>/g, ' '),
          ...(message.replyTo ? { replyTo: message.replyTo } : {}),
        });
        return;
      }
      const dir = path.resolve(process.cwd(), process.cwd().endsWith('apps/api') ? '../../.dev' : '.dev');
      await fs.mkdir(dir, { recursive: true });
      const entry = {
        at: new Date().toISOString(),
        from: this.from,
        to: message.to,
        subject: message.subject,
        text: message.text ?? message.html.replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim(),
      };
      await fs.appendFile(path.join(dir, 'mail.log'), `${JSON.stringify(entry)}\n`, 'utf8');
    } catch (error) {
      this.logger.warn(`Email delivery failed (${message.to}): ${(error as Error).message}`);
    }
  }
}
