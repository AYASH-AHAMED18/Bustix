import { Body, Controller, Get, Module, Param, Patch, Post, Query } from '@nestjs/common';
import { Injectable } from '@nestjs/common';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import type { Prisma } from '@prisma/client';
import { z } from 'zod';
import type { ContactMessageDto } from '@bustix/shared-types';
import { contactMessageSchema, type ContactMessageInput } from '@bustix/validation';
import { PrismaService } from '../../database/prisma.service';
import { Public, Roles } from '../../common/auth.decorators';
import { zbody, zquery } from '../../common/zod.pipe';
import { AppError, type Paginated } from '../../common/http';
import { buildPaginationMeta, pageArgs } from '../../common/pagination.util';
import { EmailService } from '../notifications/email.service';
import { SettingsService } from '../settings/settings.service';

function toContactDto(m: { id: string; name: string; email: string; subject: string; message: string; handled: boolean; createdAt: Date }): ContactMessageDto {
  return {
    id: m.id,
    name: m.name,
    email: m.email,
    subject: m.subject,
    message: m.message,
    handled: m.handled,
    createdAt: m.createdAt.toISOString(),
  };
}

@Injectable()
export class ContactService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly email: EmailService,
    private readonly settings: SettingsService,
  ) {}

  async create(input: ContactMessageInput): Promise<ContactMessageDto> {
    const created = await this.prisma.contactMessage.create({
      data: {
        name: input.name.trim(),
        email: input.email,
        subject: input.subject.trim(),
        message: input.message.trim(),
      },
    });
    try {
      const settings = await this.settings.getSettings();
      await this.email.send({
        to: settings.supportEmail,
        subject: `[Contact] ${created.subject}`,
        text: `From: ${created.name} <${created.email}>\n\n${created.message}`,
        html: `<p><strong>From:</strong> ${created.name} &lt;${created.email}&gt;</p><p><strong>Subject:</strong> ${created.subject}</p><p>${created.message.replace(/\n/g, '<br/>')}</p>`,
        replyTo: created.email,
      });
    } catch {
      // Email delivery is best-effort; the message is stored regardless.
    }
    return toContactDto(created);
  }

  async list(query: { page: number; pageSize: number; search?: string; handled?: 'true' | 'false' }): Promise<Paginated<ContactMessageDto>> {
    const where: Prisma.ContactMessageWhereInput = {
      ...(query.handled ? { handled: query.handled === 'true' } : {}),
      ...(query.search
        ? {
            OR: [
              { name: { contains: query.search, mode: 'insensitive' } },
              { email: { contains: query.search, mode: 'insensitive' } },
              { subject: { contains: query.search, mode: 'insensitive' } },
              { message: { contains: query.search, mode: 'insensitive' } },
            ],
          }
        : {}),
    };
    const [rows, total] = await Promise.all([
      this.prisma.contactMessage.findMany({ where, orderBy: { createdAt: 'desc' }, ...pageArgs(query.page, query.pageSize) }),
      this.prisma.contactMessage.count({ where }),
    ]);
    return { items: rows.map(toContactDto), meta: buildPaginationMeta(query.page, query.pageSize, total) };
  }

  async setHandled(id: string, handled: boolean): Promise<ContactMessageDto> {
    const existing = await this.prisma.contactMessage.findUnique({ where: { id } });
    if (!existing) throw AppError.notFound('Message');
    const updated = await this.prisma.contactMessage.update({ where: { id }, data: { handled } });
    return toContactDto(updated);
  }
}

const listQuerySchema = z.object({
  page: z.coerce.number().int().min(1).default(1),
  pageSize: z.coerce.number().int().min(1).max(100).default(20),
  search: z.string().trim().max(100).optional(),
  handled: z.enum(['true', 'false']).optional(),
});

const handleSchema = z.object({ handled: z.boolean() });

@ApiTags('contact')
@Controller('contact')
export class ContactController {
  constructor(private readonly service: ContactService) {}

  @Public()
  @Post()
  async create(@Body(zbody(contactMessageSchema)) body: ContactMessageInput): Promise<ContactMessageDto> {
    return this.service.create(body);
  }
}

@ApiTags('admin/contact-messages')
@ApiBearerAuth()
@Controller('admin/contact-messages')
export class AdminContactController {
  constructor(private readonly service: ContactService) {}

  @Get()
  @Roles('SUPER_ADMIN', 'ADMIN', 'MANAGER', 'BOOKING_STAFF')
  async list(@Query(zquery(listQuerySchema)) query: z.infer<typeof listQuerySchema>): Promise<Paginated<ContactMessageDto>> {
    return this.service.list(query);
  }

  @Patch(':id')
  @Roles('SUPER_ADMIN', 'ADMIN', 'MANAGER', 'BOOKING_STAFF')
  async setHandled(@Param('id') id: string, @Body(zbody(handleSchema)) body: z.infer<typeof handleSchema>): Promise<ContactMessageDto> {
    return this.service.setHandled(id, body.handled);
  }
}

@Module({
  controllers: [ContactController, AdminContactController],
  providers: [ContactService],
  exports: [ContactService],
})
export class ContactModule {}
