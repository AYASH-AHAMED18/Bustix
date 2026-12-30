import { Body, Controller, Get, HttpCode, Patch, Post, Req, Res } from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import { Throttle } from '@nestjs/throttler';
import type { Request, Response } from 'express';
import {
  changePasswordSchema,
  forgotPasswordSchema,
  loginSchema,
  registerSchema,
  resetPasswordSchema,
  updateProfileSchema,
  type ChangePasswordInput,
  type ForgotPasswordInput,
  type LoginInput,
  type RegisterInput,
  type ResetPasswordInput,
  type UpdateProfileInput,
} from '@bustix/validation';
import { AuthService } from './auth.service';
import { CurrentUser, Public, type AuthUser } from '../../common/auth.decorators';
import { zbody } from '../../common/zod.pipe';
import {
  CSRF_COOKIE,
  REFRESH_COOKIE,
  clearAuthCookies,
  ensureCsrfToken,
  setAuthCookies,
} from './auth.cookies';
import { UsersService } from '../users/users.service';

function clientIp(req: Request): string | null {
  const fwd = req.headers['x-forwarded-for'];
  if (typeof fwd === 'string' && fwd.length > 0) return fwd.split(',')[0].trim();
  return req.ip ?? null;
}

@ApiTags('auth')
@Controller('auth')
export class AuthController {
  constructor(
    private readonly auth: AuthService,
    private readonly users: UsersService,
  ) {}

  @Public()
  @Throttle({ default: { limit: 10, ttl: 60_000 } })
  @Post('register')
  @ApiOperation({ summary: 'Register a new customer account' })
  async register(
    @Body(zbody(registerSchema)) input: RegisterInput,
    @Req() req: Request,
    @Res({ passthrough: true }) res: Response,
  ) {
    const result = await this.auth.register(input, clientIp(req), req.headers['user-agent'] ?? null);
    setAuthCookies(res, result);
    return result;
  }

  @Public()
  @Throttle({ default: { limit: 10, ttl: 60_000 } })
  @HttpCode(200)
  @Post('login')
  @ApiOperation({ summary: 'Sign in with email and password' })
  async login(
    @Body(zbody(loginSchema)) input: LoginInput,
    @Req() req: Request,
    @Res({ passthrough: true }) res: Response,
  ) {
    const result = await this.auth.login(input, clientIp(req), req.headers['user-agent'] ?? null);
    setAuthCookies(res, result);
    return result;
  }

  @Public()
  @HttpCode(200)
  @Post('refresh')
  @ApiOperation({ summary: 'Rotate refresh token and obtain a fresh access token' })
  async refresh(@Req() req: Request, @Res({ passthrough: true }) res: Response) {
    const cookies = (req.cookies ?? {}) as Record<string, string | undefined>;
    const bodyToken = typeof req.body?.refreshToken === 'string' ? req.body.refreshToken : undefined;
    try {
      const result = await this.auth.refresh(cookies[REFRESH_COOKIE] ?? bodyToken, clientIp(req), req.headers['user-agent'] ?? null);
      setAuthCookies(res, result);
      return result;
    } catch (error) {
      clearAuthCookies(res);
      throw error;
    }
  }

  @Public()
  @HttpCode(200)
  @Post('logout')
  @ApiOperation({ summary: 'Revoke the current refresh token' })
  async logout(@Req() req: Request, @Res({ passthrough: true }) res: Response) {
    const cookies = (req.cookies ?? {}) as Record<string, string | undefined>;
    const bodyToken = typeof req.body?.refreshToken === 'string' ? req.body.refreshToken : undefined;
    const result = await this.auth.logout(cookies[REFRESH_COOKIE] ?? bodyToken);
    clearAuthCookies(res);
    return result;
  }

  @Public()
  @Get('csrf')
  csrf(@Req() req: Request, @Res({ passthrough: true }) res: Response) {
    const cookies = (req.cookies ?? {}) as Record<string, string | undefined>;
    const csrfToken = ensureCsrfToken(res, cookies[CSRF_COOKIE]);
    return { csrfToken };
  }

  @ApiBearerAuth()
  @Get('me')
  @ApiOperation({ summary: 'Get the authenticated user' })
  async me(@CurrentUser() user: AuthUser) {
    return this.auth.getMe(user.id);
  }

  @ApiBearerAuth()
  @Patch('me')
  @ApiOperation({ summary: 'Update own profile' })
  async updateMe(@CurrentUser() user: AuthUser, @Body(zbody(updateProfileSchema)) input: UpdateProfileInput) {
    return this.users.updateProfile(user.id, input);
  }

  @ApiBearerAuth()
  @HttpCode(200)
  @Post('change-password')
  async changePassword(
    @CurrentUser() user: AuthUser,
    @Body(zbody(changePasswordSchema)) input: ChangePasswordInput,
    @Req() req: Request,
    @Res({ passthrough: true }) res: Response,
  ) {
    const result = await this.auth.changePassword(
      user.id,
      input.currentPassword,
      input.newPassword,
      clientIp(req),
      req.headers['user-agent'] ?? null,
    );
    setAuthCookies(res, result);
    return result;
  }

  @Public()
  @Throttle({ default: { limit: 5, ttl: 300_000 } })
  @HttpCode(200)
  @Post('forgot-password')
  @ApiOperation({ summary: 'Request a password reset link' })
  async forgotPassword(@Body(zbody(forgotPasswordSchema)) input: ForgotPasswordInput, @Req() req: Request) {
    return this.auth.forgotPassword(input.email, clientIp(req));
  }

  @Public()
  @Throttle({ default: { limit: 10, ttl: 300_000 } })
  @HttpCode(200)
  @Post('reset-password')
  @ApiOperation({ summary: 'Reset password using a valid token' })
  async resetPassword(@Body(zbody(resetPasswordSchema)) input: ResetPasswordInput, @Req() req: Request) {
    return this.auth.resetPassword(input, clientIp(req));
  }
}
