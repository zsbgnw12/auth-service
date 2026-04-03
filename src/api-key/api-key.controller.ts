import { Controller, Get, Post, Patch, Delete, Body, Param, UseGuards } from '@nestjs/common';
import { ApiKeyService } from './api-key.service';
import { CreateApiKeyDto, UpdateApiKeyDto } from './dto/api-key.dto';
import { JwtAuthGuard } from '../common/guards/jwt-auth.guard';
import { RolesGuard } from '../common/guards/roles.guard';
import { Roles } from '../common/decorators/roles.decorator';
import { CurrentUser } from '../common/decorators/current-user.decorator';

@Controller('api-keys')
@UseGuards(JwtAuthGuard, RolesGuard)
@Roles('ADMIN')  // 仅管理员可访问
export class ApiKeyController {
  constructor(private apiKeyService: ApiKeyService) {}

  /**
   * 列出所有 API 密钥
   */
  @Get()
  async listKeys() {
    return this.apiKeyService.listKeys();
  }

  /**
   * 创建新的 API 密钥
   */
  @Post()
  async createKey(@Body() dto: CreateApiKeyDto, @CurrentUser('id') userId: string) {
    return this.apiKeyService.createKey(dto, userId);
  }

  /**
   * 更新 API 密钥
   */
  @Patch(':id')
  async updateKey(@Param('id') id: string, @Body() dto: UpdateApiKeyDto) {
    return this.apiKeyService.updateKey(id, dto);
  }

  /**
   * 删除 API 密钥
   */
  @Delete(':id')
  async deleteKey(@Param('id') id: string) {
    return this.apiKeyService.deleteKey(id);
  }
}
