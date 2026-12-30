import { Body, Controller, Get, Put, Req } from '@nestjs/common';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import type { Request } from 'express';
import { settingsUpdateSchema, type SettingsUpdateInput } from '@bustix/validation';
import { CurrentUser, Public, Roles, type AuthUser } from '../../common/auth.decorators';
import { zbody } from '../../common/zod.pipe';
import { SettingsService } from './settings.service';

@ApiTags('settings')
@Controller()
export class SettingsController {
  constructor(private readonly settings: SettingsService) {}

  @Public()
  @Get('settings/public')
  async publicSettings() {
    return this.settings.getPublicSettings();
  }

  @ApiBearerAuth()
  @Get('admin/settings')
  @Roles('SUPER_ADMIN', 'ADMIN', 'MANAGER')
  async adminSettings() {
    return this.settings.getSettings(true);
  }

  @ApiBearerAuth()
  @Put('admin/settings')
  @Roles('SUPER_ADMIN', 'ADMIN')
  async update(
    @CurrentUser() user: AuthUser,
    @Body(zbody(settingsUpdateSchema)) input: SettingsUpdateInput,
    @Req() req: Request,
  ) {
    return this.settings.update(input, user.id, { ip: req.ip ?? null, userAgent: req.headers['user-agent'] ?? null });
  }
}
