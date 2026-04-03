import { Controller, Post, Body, UseGuards, Request, Get, Query, Res, Redirect } from '@nestjs/common';
import { Response } from 'express';
import { AuthService } from './auth.service';
import { EntraIdService } from './entra-id.service';
import {
  CustomerLoginDto,
  StaffLoginDto,
  RefreshTokenDto,
  LogoutDto,
} from './dto/auth.dto';
import { JwtAuthGuard } from '../common/guards/jwt-auth.guard';

@Controller('auth')
export class AuthController {
  constructor(
    private authService: AuthService,
    private entraIdService: EntraIdService,
  ) {}

  /**
   * 客户登录（使用客户编号）
   */
  @Post('customer-login')
  async customerLogin(@Body() dto: CustomerLoginDto) {
    return this.authService.customerLogin(dto.customerCode);
  }

  /**
   * 员工登录（用户名 + 密码）
   */
  @Post('staff-login')
  async staffLogin(@Body() dto: StaffLoginDto) {
    return this.authService.staffLogin(dto.username, dto.password);
  }

  /**
   * 刷新访问令牌
   */
  @Post('refresh')
  async refresh(@Body() dto: RefreshTokenDto) {
    return this.authService.refreshToken(dto.refreshToken);
  }

  /**
   * 登出（撤销 Refresh Token）
   */
  @Post('logout')
  async logout(@Body() dto: LogoutDto) {
    return this.authService.logout(dto.refreshToken);
  }

  /**
   * 获取当前用户信息（需要认证）
   */
  @UseGuards(JwtAuthGuard)
  @Get('profile')
  getProfile(@Request() req) {
    return req.user;
  }

  /**
   * 跳转到 Entra ID 登录页
   */
  @Get('entra-login')
  async entraIdLogin(@Res() res: Response) {
    try {
      const authUrl = await this.entraIdService.getAuthorizationUrl();
      res.redirect(authUrl);
    } catch (error) {
      res.status(500).json({
        error: 'Failed to initiate Entra ID login',
        message: error.message,
      });
    }
  }

  /**
   * Entra ID 回调处理
   */
  @Get('entra-callback')
  async entraIdCallback(
    @Query('code') code: string,
    @Query('error') error: string,
    @Res() res: Response,
  ) {
    // 如果用户拒绝授权
    if (error) {
      const frontendUrl = process.env.FRONTEND_URL || 'http://localhost:5173';
      return res.redirect(`${frontendUrl}/login?error=${encodeURIComponent(error)}`);
    }

    if (!code) {
      const frontendUrl = process.env.FRONTEND_URL || 'http://localhost:5173';
      return res.redirect(`${frontendUrl}/login?error=missing_code`);
    }

    try {
      const result = await this.authService.entraIdLogin(code);

      // 重定向到前端，携带 token
      const frontendUrl = process.env.FRONTEND_URL || 'http://localhost:5173';
      const redirectUrl = `${frontendUrl}/auth/callback?token=${result.accessToken}&refresh=${result.refreshToken}`;

      res.redirect(redirectUrl);
    } catch (error) {
      const frontendUrl = process.env.FRONTEND_URL || 'http://localhost:5173';
      const errorMessage = encodeURIComponent(
        error.message || 'Authentication failed',
      );
      res.redirect(`${frontendUrl}/login?error=${errorMessage}`);
    }
  }
}
