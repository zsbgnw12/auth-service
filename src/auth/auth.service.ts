import { Injectable, UnauthorizedException } from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';
import { ConfigService } from '@nestjs/config';
import { PrismaService } from '../prisma/prisma.service';
import { EntraIdService } from './entra-id.service';
import * as bcrypt from 'bcryptjs';
import { randomUUID } from 'crypto';

@Injectable()
export class AuthService {
  private readonly accessSecret: string;
  private readonly refreshSecret: string;

  constructor(
    private prisma: PrismaService,
    private jwt: JwtService,
    private config: ConfigService,
    private entraId: EntraIdService,
  ) {
    const accessSecret = this.config.get<string>('JWT_SECRET');
    const refreshSecret = this.config.get<string>('JWT_REFRESH_SECRET');
    
    if (!accessSecret) {
      throw new Error('JWT_SECRET 环境变量未配置');
    }
    if (!refreshSecret) {
      throw new Error('JWT_REFRESH_SECRET 环境变量未配置');
    }
    
    this.accessSecret = accessSecret;
    this.refreshSecret = refreshSecret;
  }

  /**
   * 客户登录（无密码，使用客户编号）
   */
  async customerLogin(customerCode: string) {
    const customer = await this.prisma.customer.findUnique({
      where: { customerCode },
    });

    if (!customer) {
      throw new UnauthorizedException('客户编号无效');
    }

    const payload = {
      sub: customer.id,
      role: 'CUSTOMER' as const,
      customerId: customer.id,
    };

    return this.signTokens(payload, {
      id: customer.id,
      role: 'CUSTOMER',
      name: customer.name,
      customerCode: customer.customerCode,
      tier: customer.tier,
    });
  }

  /**
   * 员工登录（用户名 + 密码）
   */
  async staffLogin(username: string, password: string) {
    // 先查工程师
    const engineer = await this.prisma.engineer.findUnique({
      where: { username },
    });

    if (engineer) {
      if (!engineer.isActive) {
        throw new UnauthorizedException('账号已被禁用');
      }
      
      const valid = await bcrypt.compare(password, engineer.passwordHash);
      if (!valid) {
        throw new UnauthorizedException('用户名或密码错误');
      }

      // 更新最后登录时间
      await this.prisma.engineer.update({
        where: { id: engineer.id },
        data: { lastLoginAt: new Date() },
      });

      const payload = {
        sub: engineer.id,
        role: engineer.role,
        engineerLevel: engineer.level,
      };

      return this.signTokens(payload, {
        id: engineer.id,
        role: engineer.role,
        username: engineer.username,
        email: engineer.email,
        level: engineer.level,
      });
    }

    // 再查运营
    const operator = await this.prisma.operator.findUnique({
      where: { username },
    });

    if (!operator) {
      throw new UnauthorizedException('用户名或密码错误');
    }

    if (!operator.isActive) {
      throw new UnauthorizedException('账号已被禁用');
    }

    const valid = await bcrypt.compare(password, operator.passwordHash);
    if (!valid) {
      throw new UnauthorizedException('用户名或密码错误');
    }

    // 更新最后登录时间
    await this.prisma.operator.update({
      where: { id: operator.id },
      data: { lastLoginAt: new Date() },
    });

    const payload = {
      sub: operator.id,
      role: 'OPERATOR' as const,
    };

    return this.signTokens(payload, {
      id: operator.id,
      role: 'OPERATOR',
      username: operator.username,
      email: operator.email,
    });
  }

  /**
   * Entra ID 登录（Microsoft SSO）
   */
  async entraIdLogin(code: string) {
    // 1. 使用授权码获取 Entra ID Token
    const { accessToken, account } = await this.entraId.acquireTokenByCode(code);

    // 2. 获取用户详细信息
    const profile = await this.entraId.getUserProfile(accessToken);

    // 3. 在本地数据库中查找用户（通过邮箱）
    const engineer = await this.prisma.engineer.findUnique({
      where: { email: profile.email },
    });

    if (engineer) {
      if (!engineer.isActive) {
        throw new UnauthorizedException('账号已被禁用');
      }

      // 更新最后登录时间
      await this.prisma.engineer.update({
        where: { id: engineer.id },
        data: { lastLoginAt: new Date() },
      });

      // 构建 JWT payload
      const payload = {
        sub: engineer.id,
        role: engineer.role,
        authMethod: 'ENTRA_ID',
        engineerLevel: engineer.level,
      };

      // 构建用户信息
      const userInfo = {
        id: engineer.id,
        role: engineer.role,
        username: engineer.username,
        email: engineer.email,
        level: engineer.level,
        displayName: profile.displayName,
        authMethod: 'ENTRA_ID',
      };

      return this.signTokens(payload, userInfo);
    }

    // 如果找不到，检查是否是运营人员
    const operator = await this.prisma.operator.findUnique({
      where: { email: profile.email },
    });

    if (!operator) {
      throw new UnauthorizedException(
        '用户未授权访问此系统。请联系管理员添加您的账号。',
      );
    }

    if (!operator.isActive) {
      throw new UnauthorizedException('账号已被禁用');
    }

    // 更新最后登录时间
    await this.prisma.operator.update({
      where: { id: operator.id },
      data: { lastLoginAt: new Date() },
    });

    // 构建 JWT payload
    const payload = {
      sub: operator.id,
      role: 'OPERATOR' as const,
      authMethod: 'ENTRA_ID',
    };

    // 构建用户信息
    const userInfo = {
      id: operator.id,
      role: 'OPERATOR',
      username: operator.username,
      email: operator.email,
      displayName: profile.displayName,
      authMethod: 'ENTRA_ID',
    };

    return this.signTokens(payload, userInfo);
  }

  /**
   * 刷新访问令牌
   */
  async refreshToken(token: string) {
    try {
      const payload = this.jwt.verify(token, {
        secret: this.refreshSecret,
      });

      // 检查会话是否有效
      const active = await this.prisma.authRefreshSession.findFirst({
        where: {
          jti: payload.jti,
          userId: payload.sub,
          role: payload.role,
          revokedAt: null,
          expiresAt: { gt: new Date() },
        },
      });

      if (!active) {
        throw new UnauthorizedException('Refresh Token 无效或已撤销');
      }

      // 撤销旧的 refresh token
      await this.revokeSessionByJti(payload.jti);

      // 加载最新的用户信息
      const profile = await this.loadUserProfile(payload);

      // 签发新的令牌对
      const newPayload = {
        sub: payload.sub,
        role: payload.role,
        customerId: payload.customerId,
        engineerLevel: payload.engineerLevel,
      };

      return this.signTokens(newPayload, profile);
    } catch (error) {
      throw new UnauthorizedException('Refresh Token 无效或已过期');
    }
  }

  /**
   * 登出（撤销 Refresh Token）
   */
  async logout(refreshToken: string) {
    try {
      const payload = this.jwt.verify(refreshToken, {
        secret: this.refreshSecret,
      });
      await this.revokeSessionByJti(payload.jti);
      return { success: true };
    } catch {
      // 登出是幂等的，即使 token 无效也返回成功
      return { success: true };
    }
  }

  /**
   * 签发令牌对（Access Token + Refresh Token）
   */
  private async signTokens(payload: any, user: any) {
    const refreshJti = randomUUID();

    const accessToken = this.jwt.sign(payload, {
      secret: this.accessSecret,
      expiresIn: '15m',  // 15 分钟
    });

    const refreshToken = this.jwt.sign(payload, {
      secret: this.refreshSecret,
      jwtid: refreshJti,
      expiresIn: '7d',  // 7 天
    });

    // 保存 refresh token 会话
    const expiresAt = new Date(Date.now() + 7 * 24 * 3600 * 1000);
    await this.prisma.authRefreshSession.create({
      data: {
        userId: payload.sub,
        role: payload.role,
        jti: refreshJti,
        expiresAt,
      },
    });

    return {
      accessToken,
      refreshToken,
      expiresIn: 900,  // 秒
      user,
    };
  }

  /**
   * 撤销指定 JTI 的会话
   */
  private async revokeSessionByJti(jti?: string) {
    if (!jti) return;
    await this.prisma.authRefreshSession.updateMany({
      where: { jti, revokedAt: null },
      data: { revokedAt: new Date() },
    });
  }

  /**
   * 加载用户最新信息
   */
  private async loadUserProfile(payload: any) {
    if (payload.role === 'CUSTOMER') {
      const customer = await this.prisma.customer.findUnique({
        where: { id: payload.sub },
      });
      if (!customer) {
        throw new UnauthorizedException('用户不存在');
      }
      return {
        id: customer.id,
        role: 'CUSTOMER',
        name: customer.name,
        customerCode: customer.customerCode,
        tier: customer.tier,
      };
    }

    if (payload.role === 'OPERATOR') {
      const operator = await this.prisma.operator.findUnique({
        where: { id: payload.sub },
      });
      if (!operator) {
        throw new UnauthorizedException('用户不存在');
      }
      return {
        id: operator.id,
        role: 'OPERATOR',
        username: operator.username,
        email: operator.email,
      };
    }

    // ENGINEER or ADMIN
    const engineer = await this.prisma.engineer.findUnique({
      where: { id: payload.sub },
    });
    if (!engineer) {
      throw new UnauthorizedException('用户不存在');
    }
    return {
      id: engineer.id,
      role: engineer.role,
      username: engineer.username,
      email: engineer.email,
      level: engineer.level,
    };
  }
}
