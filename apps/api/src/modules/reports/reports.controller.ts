import { Controller, Get, Query, Res } from '@nestjs/common';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import type { Response } from 'express';
import { z } from 'zod';
import type { DashboardOverviewDto, ReportSummaryDto } from '@bustix/shared-types';
import { Roles } from '../../common/auth.decorators';
import { zquery } from '../../common/zod.pipe';
import { ReportsService } from './reports.service';

const dateString = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'Use YYYY-MM-DD format');
const summaryQuerySchema = z.object({ from: dateString.optional(), to: dateString.optional() });
const exportQuerySchema = z.object({
  type: z.enum(['bookings', 'revenue', 'routes', 'buses']).default('bookings'),
  from: dateString.optional(),
  to: dateString.optional(),
});

@ApiTags('admin/reports')
@ApiBearerAuth()
@Controller('admin/reports')
export class ReportsController {
  constructor(private readonly service: ReportsService) {}

  @Get('dashboard')
  @Roles('SUPER_ADMIN', 'ADMIN', 'MANAGER', 'BOOKING_STAFF')
  async dashboard(): Promise<DashboardOverviewDto> {
    return this.service.dashboard();
  }

  @Get('summary')
  @Roles('SUPER_ADMIN', 'ADMIN', 'MANAGER')
  async summary(@Query(zquery(summaryQuerySchema)) query: z.infer<typeof summaryQuerySchema>): Promise<ReportSummaryDto> {
    return this.service.summary(query.from, query.to);
  }

  @Get('export')
  @Roles('SUPER_ADMIN', 'ADMIN', 'MANAGER')
  async export(
    @Query(zquery(exportQuerySchema)) query: z.infer<typeof exportQuerySchema>,
    @Res() res: Response,
  ): Promise<void> {
    const { csv, filename } = await this.service.exportCsv(query.type, query.from, query.to);
    res.setHeader('Content-Type', 'text/csv; charset=utf-8');
    res.setHeader('Content-Disposition', `attachment; filename="${filename}"`);
    res.send(csv);
  }
}
