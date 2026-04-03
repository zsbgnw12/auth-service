import { Injectable, NotFoundException, ConflictException, BadRequestException } from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service';
import * as bcrypt from 'bcryptjs';
import { randomUUID } from 'crypto';
import {
  CreateCustomerDto,
  CreateEngineerDto,
  CreateOperatorDto,
  ChangePasswordDto,
  UpdateUserDto,
} from './dto/user.dto';

/**
 * 生成客户编号
 * 格式：CUST-<8位十六进制>
 */
function generateCustomerCode(): string {
  const uid = randomUUID().replace(/-/g, '').substring(0, 8).toUpperCase();
  return `CUST-${uid}`;
}

@Injectable()
export class UserService {
  constructor(private prisma: PrismaService) {}

  /**
   * 创建客户
   */
  async createCustomer(dto: CreateCustomerDto, createdBy: string) {
    let customerCode: string;
    let attempts = 0;

    // 确保客户编号唯一
    do {
      customerCode = generateCustomerCode();
      const existing = await this.prisma.customer.findUnique({
        where: { customerCode },
      });
      if (!existing) break;
      attempts++;
    } while (attempts < 5);

    if (attempts >= 5) {
      throw new BadRequestException('生成客户编号失败，请重试');
    }

    return this.prisma.customer.create({
      data: {
        customerCode,
        name: dto.name,
        tier: (dto.tier || 'NORMAL') as any,
        createdBy,
      },
    });
  }

  /**
   * 创建工程师
   */
  async createEngineer(dto: CreateEngineerDto, createdBy: string) {
    // 检查用户名是否已存在
    const existingUsername = await this.prisma.engineer.findUnique({
      where: { username: dto.username },
    });
    if (existingUsername) {
      throw new ConflictException('用户名已存在');
    }

    // 检查邮箱是否已存在
    const existingEmail = await this.prisma.engineer.findUnique({
      where: { email: dto.email },
    });
    if (existingEmail) {
      throw new ConflictException('邮箱已存在');
    }

    // 加密密码
    const passwordHash = await bcrypt.hash(dto.password, 10);

    return this.prisma.engineer.create({
      data: {
        username: dto.username,
        email: dto.email,
        passwordHash,
        level: dto.level as any,
        role: dto.isAdmin ? 'ADMIN' : 'ENGINEER',
        createdBy,
      },
      select: {
        id: true,
        username: true,
        email: true,
        level: true,
        role: true,
        isActive: true,
        createdAt: true,
      },
    });
  }

  /**
   * 创建运营
   */
  async createOperator(dto: CreateOperatorDto, createdBy: string) {
    // 检查用户名是否已存在
    const existingUsername = await this.prisma.operator.findUnique({
      where: { username: dto.username },
    });
    if (existingUsername) {
      throw new ConflictException('用户名已存在');
    }

    // 检查邮箱是否已存在
    const existingEmail = await this.prisma.operator.findUnique({
      where: { email: dto.email },
    });
    if (existingEmail) {
      throw new ConflictException('邮箱已存在');
    }

    // 加密密码
    const passwordHash = await bcrypt.hash(dto.password, 10);

    return this.prisma.operator.create({
      data: {
        username: dto.username,
        email: dto.email,
        passwordHash,
        createdBy,
      },
      select: {
        id: true,
        username: true,
        email: true,
        isActive: true,
        createdAt: true,
      },
    });
  }

  /**
   * 修改密码
   */
  async changePassword(userId: string, role: string, dto: ChangePasswordDto) {
    if (role === 'CUSTOMER') {
      throw new BadRequestException('客户无需密码');
    }

    if (role === 'OPERATOR') {
      const user = await this.prisma.operator.findUnique({
        where: { id: userId },
      });
      if (!user) {
        throw new NotFoundException('用户不存在');
      }

      // 验证旧密码
      const valid = await bcrypt.compare(dto.oldPassword, user.passwordHash);
      if (!valid) {
        throw new BadRequestException('旧密码错误');
      }

      // 更新密码
      const passwordHash = await bcrypt.hash(dto.newPassword, 10);
      await this.prisma.operator.update({
        where: { id: userId },
        data: { passwordHash },
      });

      return { success: true };
    }

    // ENGINEER or ADMIN
    const user = await this.prisma.engineer.findUnique({
      where: { id: userId },
    });
    if (!user) {
      throw new NotFoundException('用户不存在');
    }

    // 验证旧密码
    const valid = await bcrypt.compare(dto.oldPassword, user.passwordHash);
    if (!valid) {
      throw new BadRequestException('旧密码错误');
    }

    // 更新密码
    const passwordHash = await bcrypt.hash(dto.newPassword, 10);
    await this.prisma.engineer.update({
      where: { id: userId },
      data: { passwordHash },
    });

    return { success: true };
  }

  /**
   * 列出所有客户
   */
  async listCustomers() {
    return this.prisma.customer.findMany({
      orderBy: { createdAt: 'desc' },
    });
  }

  /**
   * 列出所有工程师
   */
  async listEngineers() {
    return this.prisma.engineer.findMany({
      select: {
        id: true,
        username: true,
        email: true,
        level: true,
        role: true,
        isActive: true,
        createdAt: true,
        lastLoginAt: true,
      },
      orderBy: { createdAt: 'desc' },
    });
  }

  /**
   * 列出所有运营
   */
  async listOperators() {
    return this.prisma.operator.findMany({
      select: {
        id: true,
        username: true,
        email: true,
        isActive: true,
        createdAt: true,
        lastLoginAt: true,
      },
      orderBy: { createdAt: 'desc' },
    });
  }

  /**
   * 更新用户状态（管理员功能）
   */
  async updateUserStatus(userId: string, role: string, dto: UpdateUserDto) {
    if (role === 'OPERATOR') {
      return this.prisma.operator.update({
        where: { id: userId },
        data: dto,
      });
    }

    // ENGINEER or ADMIN
    return this.prisma.engineer.update({
      where: { id: userId },
      data: dto,
    });
  }
}
