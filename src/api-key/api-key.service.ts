import { Injectable, NotFoundException, BadRequestException } from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service';
import { createHash, randomBytes } from 'crypto';
import { CreateApiKeyDto, UpdateApiKeyDto } from './dto/api-key.dto';

/**
 * 生成 SHA-256 哈希
 */
function hashKey(rawKey: string): string {
  return createHash('sha256').update(rawKey).digest('hex');
}

/**
 * 生成 API 密钥
 * 格式: gd_live_<40位十六进制>
 */
function generateRawKey(): string {
  return `gd_live_${randomBytes(20).toString('hex')}`;
}

@Injectable()
export class ApiKeyService {
  constructor(private readonly prisma: PrismaService) {}

  /**
   * 创建 API 密钥
   */
  async createKey(dto: CreateApiKeyDto, createdBy: string) {
    // 生成原始密钥
    const rawKey = generateRawKey();
    const keyHash = hashKey(rawKey);
    const keyPrefix = rawKey.slice(0, 16);  // 前16位作为前缀

    const record = await this.prisma.apiKey.create({
      data: {
        name: dto.name,
        keyPrefix,
        keyHash,
        allowedModules: dto.allowedModules,
        enabled: true,
        createdBy,
        expiresAt: dto.expiresAt ? new Date(dto.expiresAt) : null,
      },
    });

    // 返回时包含明文密钥（仅此一次）
    return {
      id: record.id,
      name: record.name,
      keyPrefix: record.keyPrefix,
      allowedModules: record.allowedModules,
      enabled: record.enabled,
      createdAt: record.createdAt,
      expiresAt: record.expiresAt,
      key: rawKey,  // ⚠️ 仅创建时返回一次
    };
  }

  /**
   * 列出所有 API 密钥
   */
  async listKeys() {
    const keys = await this.prisma.apiKey.findMany({
      orderBy: { createdAt: 'desc' },
      select: {
        id: true,
        name: true,
        keyPrefix: true,
        allowedModules: true,
        enabled: true,
        createdBy: true,
        createdAt: true,
        updatedAt: true,
        lastUsedAt: true,
        expiresAt: true,
        // keyHash 不返回
      },
    });
    return keys;
  }

  /**
   * 更新 API 密钥
   */
  async updateKey(id: string, dto: UpdateApiKeyDto) {
    const existing = await this.prisma.apiKey.findUnique({ where: { id } });
    if (!existing) {
      throw new NotFoundException('API 密钥不存在');
    }

    const updated = await this.prisma.apiKey.update({
      where: { id },
      data: {
        ...(dto.name !== undefined && { name: dto.name }),
        ...(dto.allowedModules !== undefined && { allowedModules: dto.allowedModules }),
        ...(dto.enabled !== undefined && { enabled: dto.enabled }),
        ...(dto.expiresAt !== undefined && {
          expiresAt: dto.expiresAt ? new Date(dto.expiresAt) : null,
        }),
      },
      select: {
        id: true,
        name: true,
        keyPrefix: true,
        allowedModules: true,
        enabled: true,
        createdBy: true,
        createdAt: true,
        updatedAt: true,
        lastUsedAt: true,
        expiresAt: true,
      },
    });

    return updated;
  }

  /**
   * 删除 API 密钥
   */
  async deleteKey(id: string) {
    const existing = await this.prisma.apiKey.findUnique({ where: { id } });
    if (!existing) {
      throw new NotFoundException('API 密钥不存在');
    }

    await this.prisma.apiKey.delete({ where: { id } });
    return { success: true };
  }

  /**
   * 验证 API 密钥
   * 返回密钥信息或 null
   */
  async validateKey(rawKey: string): Promise<{ id: string; allowedModules: string[] } | null> {
    const keyHash = hashKey(rawKey);

    const apiKey = await this.prisma.apiKey.findUnique({
      where: { keyHash },
    });

    if (!apiKey) {
      return null;
    }

    // 检查是否启用
    if (!apiKey.enabled) {
      return null;
    }

    // 检查是否过期
    if (apiKey.expiresAt && apiKey.expiresAt < new Date()) {
      return null;
    }

    // 更新最后使用时间（异步，不阻塞）
    this.prisma.apiKey
      .update({
        where: { id: apiKey.id },
        data: { lastUsedAt: new Date() },
      })
      .catch(() => {});  // 忽略错误

    return {
      id: apiKey.id,
      allowedModules: apiKey.allowedModules,
    };
  }
}
