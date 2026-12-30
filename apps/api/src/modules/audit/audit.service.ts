import { Injectable } from '@nestjs/common';
import type { Prisma, PrismaClient } from '@prisma/client';
import { PrismaService } from '../../database/prisma.service';

type Db = PrismaClient | Prisma.TransactionClient;

export interface AuditRecordInput {
  userId?: string | null;
  action: string;
  entity: string;
  entityId?: string | null;
  metadata?: Record<string, unknown>;
  ip?: string | null;
  userAgent?: string | null;
}

@Injectable()
export class AuditService {
  constructor(private readonly prisma: PrismaService) {}

  async record(input: AuditRecordInput, db?: Db): Promise<void> {
    const client = db ?? this.prisma;
    try {
      await client.auditLog.create({
        data: {
          userId: input.userId ?? null,
          action: input.action,
          entity: input.entity,
          entityId: input.entityId ?? null,
          metadata: (input.metadata ?? undefined) as Prisma.InputJsonValue | undefined,
          ip: input.ip ?? null,
          userAgent: input.userAgent?.slice(0, 250) ?? null,
        },
      });
    } catch {
      // Audit failures must never break business operations.
    }
  }
}
