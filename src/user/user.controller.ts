import { Controller, Get, Post, Patch, Body, Param, UseGuards } from '@nestjs/common';
import { UserService } from './user.service';
import {
  CreateCustomerDto,
  CreateEngineerDto,
  CreateOperatorDto,
  ChangePasswordDto,
  UpdateUserDto,
} from './dto/user.dto';
import { JwtAuthGuard } from '../common/guards/jwt-auth.guard';
import { RolesGuard } from '../common/guards/roles.guard';
import { Roles } from '../common/decorators/roles.decorator';
import { CurrentUser } from '../common/decorators/current-user.decorator';

@Controller('users')
@UseGuards(JwtAuthGuard, RolesGuard)
export class UserController {
  constructor(private userService: UserService) {}

  /**
   * 创建客户（仅管理员和运营）
   */
  @Post('customers')
  @Roles('ADMIN', 'OPERATOR')
  async createCustomer(
    @Body() dto: CreateCustomerDto,
    @CurrentUser('id') userId: string,
  ) {
    return this.userService.createCustomer(dto, userId);
  }

  /**
   * 创建工程师（仅管理员）
   */
  @Post('engineers')
  @Roles('ADMIN')
  async createEngineer(
    @Body() dto: CreateEngineerDto,
    @CurrentUser('id') userId: string,
  ) {
    return this.userService.createEngineer(dto, userId);
  }

  /**
   * 创建运营（仅管理员）
   */
  @Post('operators')
  @Roles('ADMIN')
  async createOperator(
    @Body() dto: CreateOperatorDto,
    @CurrentUser('id') userId: string,
  ) {
    return this.userService.createOperator(dto, userId);
  }

  /**
   * 修改密码（所有认证用户）
   */
  @Patch('password')
  async changePassword(
    @Body() dto: ChangePasswordDto,
    @CurrentUser('id') userId: string,
    @CurrentUser('role') role: string,
  ) {
    return this.userService.changePassword(userId, role, dto);
  }

  /**
   * 列出所有客户（仅管理员和运营）
   */
  @Get('customers')
  @Roles('ADMIN', 'OPERATOR')
  async listCustomers() {
    return this.userService.listCustomers();
  }

  /**
   * 列出所有工程师（仅管理员）
   */
  @Get('engineers')
  @Roles('ADMIN')
  async listEngineers() {
    return this.userService.listEngineers();
  }

  /**
   * 列出所有运营（仅管理员）
   */
  @Get('operators')
  @Roles('ADMIN')
  async listOperators() {
    return this.userService.listOperators();
  }

  /**
   * 更新用户状态（仅管理员）
   */
  @Patch(':role/:id')
  @Roles('ADMIN')
  async updateUserStatus(
    @Param('id') userId: string,
    @Param('role') role: string,
    @Body() dto: UpdateUserDto,
  ) {
    return this.userService.updateUserStatus(userId, role, dto);
  }
}
