import { Injectable, UnauthorizedException } from '@nestjs/common';
import { PassportStrategy } from '@nestjs/passport';
import { ExtractJwt, Strategy } from 'passport-jwt';
import { ConfigService } from '@nestjs/config';
import { PrismaService } from '../prisma/prisma.service';

export interface JwtPayload {
  sub: string;  // 用户 ID
  role: 'CUSTOMER' | 'OPERATOR' | 'ENGINEER' | 'ADMIN';
  customerId?: string;
  engineerLevel?: string;
}

@Injectable()
export class JwtStrategy extends PassportStrategy(Strategy) {
  constructor(
    private config: ConfigService,
    private prisma: PrismaService,
  ) {
    super({
      jwtFromRequest: ExtractJwt.fromAuthHeaderAsBearerToken(),
      ignoreExpiration: false,
      secretOrKey: config.get<string>('JWT_SECRET'),
    });
  }

  async validate(payload: JwtPayload) {
    // 验证用户是否仍然存在且激活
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
        customerId: customer.id,
        customerCode: customer.customerCode,
        name: customer.name,
        tier: customer.tier,
      };
    }

    if (payload.role === 'OPERATOR') {
      const operator = await this.prisma.operator.findUnique({
        where: { id: payload.sub },
      });
      if (!operator || !operator.isActive) {
        throw new UnauthorizedException('用户不存在或已被禁用');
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
    if (!engineer || !engineer.isActive) {
      throw new UnauthorizedException('用户不存在或已被禁用');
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
