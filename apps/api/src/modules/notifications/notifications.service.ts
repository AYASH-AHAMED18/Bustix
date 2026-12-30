import { Injectable } from '@nestjs/common';
import type { Notification, NotificationType, Prisma } from '@prisma/client';
import { PrismaService } from '../../database/prisma.service';
import { EmailService } from './email.service';
import { SmsService } from './sms.service';
import { RealtimeGateway } from '../realtime/realtime.gateway';
import type { NotificationDto } from '@bustix/shared-types';

export function toNotificationDto(n: Notification): NotificationDto {
  return {
    id: n.id,
    userId: n.userId,
    type: n.type as NotificationType,
    title: n.title,
    message: n.message,
    data: (n.data as Record<string, unknown> | null) ?? null,
    readAt: n.readAt ? n.readAt.toISOString() : null,
    createdAt: n.createdAt.toISOString(),
  };
}

function escapeHtml(value: string): string {
  return value
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

export function renderEmail(title: string, message: string, cta?: { label: string; url: string }): string {
  const ctaHtml = cta
    ? `<p style="margin-top:24px"><a href="${cta.url}" style="background:#7041A6;color:#fff;padding:12px 20px;border-radius:10px;text-decoration:none;font-weight:600">${escapeHtml(cta.label)}</a></p>`
    : '';
  return `<!doctype html><html><body style="margin:0;background:#FAF9FC;font-family:Inter,Arial,sans-serif;color:#241D2A">
  <div style="max-width:560px;margin:0 auto;padding:32px 16px">
    <div style="background:#fff;border-radius:18px;padding:32px;border:1px solid #EEE6F5">
      <div style="font-weight:700;font-size:20px;color:#542B78;margin-bottom:20px">Bustix</div>
      <h1 style="font-size:20px;margin:0 0 12px">${escapeHtml(title)}</h1>
      <p style="font-size:15px;line-height:1.6;color:#4b4453;margin:0">${escapeHtml(message).replace(/\n/g, '<br/>')}</p>
      ${ctaHtml}
      <p style="margin-top:28px;font-size:12px;color:#A7A1AC">This is an automated message from Bustix. Please do not reply directly to this email.</p>
    </div>
  </div>
</body></html>`;
}

export interface CreateNotificationInput {
  userId: string;
  type: NotificationType;
  title: string;
  message: string;
  data?: Record<string, unknown>;
  email?: string | false;
  emailCta?: { label: string; url: string };
}

export interface SendGuestNotificationInput {
  email?: string | null;
  phone?: string | null;
  title: string;
  message: string;
  emailCta?: { label: string; url: string };
}

@Injectable()
export class NotificationsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly email: EmailService,
    private readonly sms: SmsService,
    private readonly realtime: RealtimeGateway,
  ) {}

  /** Delivers booking notifications to a guest through their supplied contact details. */
  async sendGuest(input: SendGuestNotificationInput): Promise<void> {
    if (input.email) {
      await this.email.send({
        to: input.email,
        subject: `${input.title} – Bustix`,
        html: renderEmail(input.title, input.message, input.emailCta),
        text: `${input.title}\n\n${input.message}`,
      });
    }
    if (input.phone) {
      await this.sms.send(input.phone, `${input.title}: ${input.message}`);
    }
  }

  async create(input: CreateNotificationInput): Promise<NotificationDto> {
    const notification = await this.prisma.notification.create({
      data: {
        userId: input.userId,
        type: input.type,
        title: input.title,
        message: input.message,
        data: (input.data ?? undefined) as Prisma.InputJsonValue | undefined,
      },
    });
    const dto = toNotificationDto(notification);
    try {
      this.realtime.emitNotification(input.userId, dto as unknown as Record<string, unknown>);
    } catch {
      // realtime is best-effort
    }
    if (input.email !== false) {
      let to = input.email;
      if (!to) {
        const user = await this.prisma.user.findUnique({ where: { id: input.userId }, select: { email: true } });
        to = user?.email;
      }
      if (to) {
        void this.email.send({
          to,
          subject: `${input.title} – Bustix`,
          html: renderEmail(input.title, input.message, input.emailCta),
          text: `${input.title}\n\n${input.message}`,
        });
      }
    }
    return dto;
  }

  async listForUser(userId: string, unreadOnly = false): Promise<{ items: NotificationDto[]; unreadCount: number }> {
    const [rows, unreadCount] = await Promise.all([
      this.prisma.notification.findMany({
        where: { userId, ...(unreadOnly ? { readAt: null } : {}) },
        orderBy: { createdAt: 'desc' },
        take: 50,
      }),
      this.prisma.notification.count({ where: { userId, readAt: null } }),
    ]);
    return { items: rows.map(toNotificationDto), unreadCount };
  }

  async markRead(userId: string, id: string): Promise<NotificationDto> {
    await this.prisma.notification.updateMany({ where: { id, userId, readAt: null }, data: { readAt: new Date() } });
    const notification = await this.prisma.notification.findFirstOrThrow({ where: { id, userId } });
    return toNotificationDto(notification);
  }

  async markAllRead(userId: string): Promise<{ updated: number }> {
    const res = await this.prisma.notification.updateMany({ where: { userId, readAt: null }, data: { readAt: new Date() } });
    return { updated: res.count };
  }
}
