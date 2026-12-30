import { Controller, Get, Query } from '@nestjs/common';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import { z } from 'zod';
import { PrismaService } from '../../database/prisma.service';
import { Roles } from '../../common/auth.decorators';
import { zquery } from '../../common/zod.pipe';
import { buildPaginationMeta, pageArgs } from '../../common/pagination.util';
import type { AuditLogDto } from '@bustix/shared-types';
import type { Paginated } from '../../common/http';

const auditQuerySchema = z.object({
  page: z.coerce.number().int().min(1).default(1),
  pageSize: z.coerce.number().int().min(1).max(100).default(20),
  search: z.string().trim().max(100).optional(),
  entity: z.string().trim().max(60).optional(),
});

@ApiTags('admin/audit-logs')
@ApiBearerAuth()
@Controller('admin/audit-logs')
export class AuditController {
  constructor(private readonly prisma: PrismaService) {}

  @Get()
  @Roles('SUPER_ADMIN', 'ADMIN')
  async list(
    @Query(zquery(auditQuerySchema)) query: z.infer<typeof auditQuerySchema>,
  ): Promise<Paginated<AuditLogDto>> {
    const where = {
      ...(query.entity ? { entity: query.entity } : {}),
      ...(query.search
        ? {
            OR: [
              { action: { contains: query.search, mode: 'insensitive' as const } },
              { entityId: { contains: query.search, mode: 'insensitive' as const } },
              { user: { email: { contains: query.search, mode: 'insensitive' as const } } },
            ],
          }
        : {}),
    };
    const [rows, total] = await Promise.all([
      this.prisma.auditLog.findMany({
        where,
        include: { user: { select: { email: true } } },
        orderBy: { createdAt: 'desc' },
        ...pageArgs(query.page, query.pageSize),
      }),
      this.prisma.auditLog.count({ where }),
    ]);
    return {
      items: rows.map((row) => ({
        id: row.id,
        userId: row.userId,
        userEmail: row.user?.email ?? null,
        action: row.action,
        entity: row.entity,
        entityId: row.entityId,
        metadata: (row.metadata as Record<string, unknown> | null) ?? null,
        ip: row.ip,
        createdAt: row.createdAt.toISOString(),
      })),
      meta: buildPaginationMeta(query.page, query.pageSize, total),
    };
  }
}
