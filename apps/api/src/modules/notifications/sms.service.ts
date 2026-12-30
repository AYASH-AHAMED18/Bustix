import { Injectable, Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { promises as fs } from 'fs';
import * as path from 'path';

@Injectable()
export class SmsService {
  private readonly logger = new Logger(SmsService.name);
  private readonly driver: string;

  constructor(config: ConfigService) {
    this.driver = config.get<string>('SMS_DRIVER') ?? 'log';
  }

  async send(to: string, body: string): Promise<void> {
    if (!to.trim()) return;
    try {
      if (this.driver !== 'log') {
        this.logger.warn(`SMS_DRIVER=${this.driver} is not wired to a gateway; SMS to ${to} was not delivered`);
        return;
      }
      const dir = path.resolve(process.cwd(), process.cwd().endsWith('apps/api') ? '../../.dev' : '.dev');
      await fs.mkdir(dir, { recursive: true });
      await fs.appendFile(
        path.join(dir, 'sms.log'),
        `${JSON.stringify({ at: new Date().toISOString(), to, body })}\n`,
        'utf8',
      );
    } catch (error) {
      this.logger.warn(`SMS delivery failed (${to}): ${(error as Error).message}`);
    }
  }
}
