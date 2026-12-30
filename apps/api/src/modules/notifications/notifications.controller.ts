import { Controller, Get, Param, Patch, Post, Query } from '@nestjs/common';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import { z } from 'zod';
import { CurrentUser, type AuthUser } from '../../common/auth.decorators';
import { zquery } from '../../common/zod.pipe';
import { NotificationsService } from './notifications.service';

const listQuerySchema = z.object({ unreadOnly: z.enum(['true', 'false']).optional() });

@ApiTags('notifications')
@ApiBearerAuth()
@Controller('notifications')
export class NotificationsController {
  constructor(private readonly service: NotificationsService) {}

  @Get()
  async list(@CurrentUser() user: AuthUser, @Query(zquery(listQuerySchema)) query: z.infer<typeof listQuerySchema>) {
    return this.service.listForUser(user.id, query.unreadOnly === 'true');
  }

  @Post('read-all')
  async markAllRead(@CurrentUser() user: AuthUser) {
    return this.service.markAllRead(user.id);
  }

  @Patch(':id/read')
  async markRead(@CurrentUser() user: AuthUser, @Param('id') id: string) {
    return this.service.markRead(user.id, id);
  }
}
