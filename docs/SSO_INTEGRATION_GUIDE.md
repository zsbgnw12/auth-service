# 业务系统 SSO 集成指南

本文档说明如何在各业务系统中集成 SSO 认证和权限控制。

---

## 集成架构

```
业务系统
│
├── SSO Token 接收
├── Token 验证
├── 权限检查
└── 数据过滤
```

---

## 1. 工单系统集成

### 1.1 后端集成

#### Token 验证中间件

```typescript
// ticket-system/backend/src/common/middleware/sso-auth.middleware.ts
import { Injectable, NestMiddleware, UnauthorizedException } from '@nestjs/common';
import { Request, Response, NextFunction } from 'express';
import { JwtService } from '@nestjs/jwt';
import { ConfigService } from '@nestjs/config';

@Injectable()
export class SSOAuthMiddleware implements NestMiddleware {
  constructor(
    private jwt: JwtService,
    private config: ConfigService,
  ) {}

  async use(req: Request, res: Response, next: NextFunction) {
    const token = this.extractToken(req);
    
    if (!token) {
      throw new UnauthorizedException('未提供认证令牌');
    }

    try {
      // 验证 Token
      const payload = this.jwt.verify(token, {
        secret: this.config.get('JWT_SECRET'),
      });

      // 检查系统访问权限
      if (!payload.scope?.systems?.includes('ticket')) {
        throw new UnauthorizedException('无权访问工单系统');
      }

      // 将用户信息附加到请求
      req['user'] = {
        id: payload.sub,
        role: payload.role,
        permissions: payload.permissions || [],
        dataScope: payload.scope?.dataScope || 'NONE',
        organizationId: payload.scope?.organizationId,
        creatorId: payload.scope?.creatorId,
      };

      next();
    } catch (error) {
      throw new UnauthorizedException('Token 无效或已过期');
    }
  }

  private extractToken(req: Request): string | null {
    // 从 Authorization header 提取
    const authHeader = req.headers.authorization;
    if (authHeader?.startsWith('Bearer ')) {
      return authHeader.substring(7);
    }

    // 从 query 参数提取（SSO 跳转）
    const queryToken = req.query.sso_token as string;
    if (queryToken) {
      return queryToken;
    }

    return null;
  }
}
```

#### 权限检查装饰器

```typescript
// ticket-system/backend/src/common/decorators/require-permission.decorator.ts
import { SetMetadata } from '@nestjs/common';

export const PERMISSION_KEY = 'required_permission';

/**
 * 要求指定权限
 * 用法: @RequirePermission('ticket:write')
 */
export const RequirePermission = (permission: string) => 
  SetMetadata(PERMISSION_KEY, permission);
```

#### 权限守卫

```typescript
// ticket-system/backend/src/common/guards/permission.guard.ts
import { Injectable, CanActivate, ExecutionContext, ForbiddenException } from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { PERMISSION_KEY } from '../decorators/require-permission.decorator';

@Injectable()
export class PermissionGuard implements CanActivate {
  constructor(private reflector: Reflector) {}

  canActivate(context: ExecutionContext): boolean {
    const requiredPermission = this.reflector.getAllAndOverride<string>(PERMISSION_KEY, [
      context.getHandler(),
      context.getClass(),
    ]);

    // 如果没有设置权限要求，允许访问
    if (!requiredPermission) {
      return true;
    }

    const request = context.switchToHttp().getRequest();
    const user = request.user;

    if (!user) {
      throw new ForbiddenException('未认证');
    }

    // 管理员拥有所有权限
    if (user.role === 'ADMIN') {
      return true;
    }

    // 检查权限
    const hasPermission = user.permissions.includes(requiredPermission) ||
                         user.permissions.includes('*:*:*');

    if (!hasPermission) {
      throw new ForbiddenException('权限不足');
    }

    return true;
  }
}
```

#### 数据过滤服务

```typescript
// ticket-system/backend/src/common/services/data-filter.service.ts
import { Injectable } from '@nestjs/common';

@Injectable()
export class DataFilterService {
  /**
   * 根据用户的数据权限范围生成查询过滤条件
   */
  getTicketFilter(user: any): any {
    switch (user.dataScope) {
      case 'ALL':
        // 无过滤，可以看所有工单
        return {};

      case 'OWN':
        // 只能看自己创建的工单
        return { createdBy: user.id };

      case 'OWN_CUSTOMERS':
        // 只能看自己创建的客户的工单
        // 需要先查询自己创建的客户列表
        return {
          customer: {
            createdBy: user.creatorId || user.id,
          },
        };

      case 'ASSIGNED':
        // 只能看分配给自己的工单
        return { assignedEngineerId: user.id };

      case 'ORGANIZATION':
        // 只能看同组织的工单
        return {
          customer: {
            organizationId: user.organizationId,
          },
        };

      default:
        // 无权限，返回不可能匹配的条件
        return { id: null };
    }
  }

  /**
   * 检查用户是否可以访问特定工单
   */
  async canAccessTicket(user: any, ticket: any): Promise<boolean> {
    switch (user.dataScope) {
      case 'ALL':
        return true;

      case 'OWN':
        return ticket.createdBy === user.id;

      case 'OWN_CUSTOMERS':
        // 需要检查这个工单的客户是否由当前用户创建
        return ticket.customer?.createdBy === (user.creatorId || user.id);

      case 'ASSIGNED':
        return ticket.assignedEngineerId === user.id;

      case 'ORGANIZATION':
        return ticket.customer?.organizationId === user.organizationId;

      default:
        return false;
    }
  }
}
```

#### 控制器使用示例

```typescript
// ticket-system/backend/src/ticket/ticket.controller.ts
import { Controller, Get, Post, Body, Param, UseGuards, Request } from '@nestjs/common';
import { TicketService } from './ticket.service';
import { PermissionGuard } from '../common/guards/permission.guard';
import { RequirePermission } from '../common/decorators/require-permission.decorator';

@Controller('tickets')
@UseGuards(PermissionGuard)
export class TicketController {
  constructor(private ticketService: TicketService) {}

  /**
   * 获取工单列表（自动根据数据权限过滤）
   */
  @Get()
  @RequirePermission('ticket:read')  // 这里可以是 ticket:read:own, ticket:read:all 等
  async findAll(@Request() req) {
    return this.ticketService.findAll(req.user);
  }

  /**
   * 创建工单
   */
  @Post()
  @RequirePermission('ticket:write:own')
  async create(@Body() createDto: any, @Request() req) {
    return this.ticketService.create(createDto, req.user);
  }

  /**
   * 分配工单（需要特殊权限）
   */
  @Post(':id/assign')
  @RequirePermission('ticket:assign')
  async assign(@Param('id') id: string, @Body() assignDto: any, @Request() req) {
    return this.ticketService.assign(id, assignDto, req.user);
  }
}
```

#### 服务层实现

```typescript
// ticket-system/backend/src/ticket/ticket.service.ts
import { Injectable, NotFoundException, ForbiddenException } from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service';
import { DataFilterService } from '../common/services/data-filter.service';

@Injectable()
export class TicketService {
  constructor(
    private prisma: PrismaService,
    private dataFilter: DataFilterService,
  ) {}

  /**
   * 查询工单列表（带数据权限过滤）
   */
  async findAll(user: any) {
    const filter = this.dataFilter.getTicketFilter(user);

    const tickets = await this.prisma.ticket.findMany({
      where: filter,
      include: {
        customer: {
          select: {
            id: true,
            name: true,
            tier: true,
          },
        },
        assignedEngineer: {
          select: {
            id: true,
            username: true,
            level: true,
          },
        },
      },
      orderBy: { createdAt: 'desc' },
    });

    return tickets;
  }

  /**
   * 获取单个工单（检查访问权限）
   */
  async findOne(id: string, user: any) {
    const ticket = await this.prisma.ticket.findUnique({
      where: { id },
      include: {
        customer: true,
        assignedEngineer: true,
        messages: true,
      },
    });

    if (!ticket) {
      throw new NotFoundException('工单不存在');
    }

    // 检查是否有权限访问
    const canAccess = await this.dataFilter.canAccessTicket(user, ticket);
    if (!canAccess) {
      throw new ForbiddenException('无权访问此工单');
    }

    return ticket;
  }

  /**
   * 创建工单
   */
  async create(dto: any, user: any) {
    // 客户创建工单
    if (user.role === 'CUSTOMER') {
      return this.prisma.ticket.create({
        data: {
          ...dto,
          customerId: user.id,
          createdBy: user.id,
          createdByRole: 'CUSTOMER',
        },
      });
    }

    // 运营代客户创建工单
    if (user.role === 'OPERATOR') {
      // 验证客户是否由当前运营创建
      const customer = await this.prisma.customer.findUnique({
        where: { id: dto.customerId },
      });

      if (!customer || customer.createdBy !== user.id) {
        throw new ForbiddenException('只能为自己创建的客户提交工单');
      }

      return this.prisma.ticket.create({
        data: {
          ...dto,
          createdBy: user.id,
          createdByRole: 'OPERATOR',
        },
      });
    }

    throw new ForbiddenException('无权创建工单');
  }
}
```

---

## 2. AI 大脑集成

### 2.1 会话数据隔离

```typescript
// ai-brain/backend/src/chat/chat.service.ts
import { Injectable } from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service';

@Injectable()
export class ChatService {
  constructor(private prisma: PrismaService) {}

  /**
   * 获取会话列表（运营只能看自己客户的会话）
   */
  async getSessions(user: any) {
    let filter: any = {};

    if (user.role === 'OPERATOR') {
      // 运营只能看自己创建的客户的会话
      const myCustomers = await this.prisma.customer.findMany({
        where: { createdBy: user.id },
        select: { id: true },
      });

      filter = {
        userId: {
          in: myCustomers.map(c => c.id),
        },
      };
    } else if (user.role === 'CUSTOMER') {
      // 客户只能看自己的会话
      filter = { userId: user.id };
    }
    // ADMIN 和 DEVOPS 可以看所有会话

    return this.prisma.chatSession.findMany({
      where: filter,
      orderBy: { updatedAt: 'desc' },
    });
  }

  /**
   * 创建会话
   */
  async createSession(user: any, title: string) {
    // 客户创建自己的会话
    if (user.role === 'CUSTOMER') {
      return this.prisma.chatSession.create({
        data: {
          userId: user.id,
          title,
        },
      });
    }

    throw new ForbiddenException('无权创建会话');
  }
}
```

---

## 3. 云管平台集成

### 3.1 角色可见性控制

```typescript
// cloud/backend/src/resource/resource.controller.ts
import { Controller, Get, UseGuards, Request } from '@nestjs/common';
import { ResourceService } from './resource.service';
import { PermissionGuard } from '../common/guards/permission.guard';
import { RequirePermission } from '../common/decorators/require-permission.decorator';

@Controller('resources')
@UseGuards(PermissionGuard)
export class ResourceController {
  constructor(private resourceService: ResourceService) {}

  /**
   * 获取云资源列表
   * - DEVOPS: 看所有资源
   * - ENGINEER: 只看分配给自己的部分资源
   * - 其他角色: 无权限
   */
  @Get()
  @RequirePermission('cloud:read')
  async findAll(@Request() req) {
    return this.resourceService.findAll(req.user);
  }
}
```

```typescript
// cloud/backend/src/resource/resource.service.ts
import { Injectable, ForbiddenException } from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service';

@Injectable()
export class ResourceService {
  async findAll(user: any) {
    // DEVOPS 和 ADMIN 可以看所有资源
    if (['DEVOPS', 'ADMIN'].includes(user.role)) {
      return this.prisma.cloudResource.findMany();
    }

    // ENGINEER 只能看部分资源（例如分配给自己的）
    if (user.role === 'ENGINEER') {
      return this.prisma.cloudResource.findMany({
        where: {
          OR: [
            { assignedTo: user.id },
            { isPublic: true },
          ],
        },
      });
    }

    // 其他角色无权限
    throw new ForbiddenException('无权访问云资源');
  }
}
```

### 3.2 用户列表过滤（隐藏 DEVOPS）

```typescript
// common/backend/src/user/user.service.ts
import { Injectable } from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service';

@Injectable()
export class UserService {
  constructor(private prisma: PrismaService) {}

  /**
   * 获取用户列表（根据调用者角色过滤）
   */
  async findAll(currentUser: any) {
    let filter: any = {
      isActive: true,
    };

    // 普通用户（CUSTOMER, OPERATOR, ENGINEER）看不到 DEVOPS 和 ADMIN
    if (['CUSTOMER', 'OPERATOR', 'ENGINEER'].includes(currentUser.role)) {
      filter.isVisible = true;  // DEVOPS 的 isVisible 为 false
      filter.role = {
        notIn: ['DEVOPS', 'ADMIN'],
      };
    }

    // 运营只能看自己创建的客户
    if (currentUser.role === 'OPERATOR') {
      filter = {
        ...filter,
        OR: [
          { createdBy: currentUser.id },
          { role: 'OPERATOR' },  // 可以看其他运营
        ],
      };
    }

    const users = await this.prisma.user.findMany({
      where: filter,
      select: {
        id: true,
        username: true,
        name: true,
        email: true,
        role: true,
        // passwordHash 永远不返回
      },
    });

    return users;
  }
}
```

---

## 4. 统一 API 网关（可选）

如果希望在网关层统一处理认证和权限，可以使用 Kong、Traefik 等。

### Kong 示例配置

```yaml
# kong.yml
services:
  - name: ticket-service
    url: http://ticket-backend:3001
    routes:
      - name: ticket-route
        paths:
          - /api/tickets
    plugins:
      - name: jwt
        config:
          secret_is_base64: false
          key_claim_name: sub
      - name: request-transformer
        config:
          add:
            headers:
              - X-User-Id:$(headers.x-user-id)
              - X-User-Role:$(headers.x-user-role)

  - name: ai-service
    url: http://ai-backend:3002
    routes:
      - name: ai-route
        paths:
          - /api/ai
    plugins:
      - name: jwt
        config:
          secret_is_base64: false
```

---

## 5. 前端集成

### 5.1 接收 SSO Token

```typescript
// src/App.tsx
import { useEffect } from 'react';
import { useSearchParams, useNavigate } from 'react-router-dom';

function App() {
  const [searchParams] = useSearchParams();
  const navigate = useNavigate();

  useEffect(() => {
    // 检查是否有 SSO Token
    const ssoToken = searchParams.get('sso_token');
    
    if (ssoToken) {
      // 保存 Token
      localStorage.setItem('accessToken', ssoToken);
      
      // 验证并获取用户信息
      verifyToken(ssoToken).then(() => {
        // 清除 URL 中的 token
        navigate(window.location.pathname, { replace: true });
      });
    }
  }, [searchParams]);

  return <YourApp />;
}
```

### 5.2 权限控制组件

```tsx
// src/components/PermissionGuard.tsx
import { usePermission } from '../hooks/usePermission';

export function PermissionGuard({ 
  permission, 
  children, 
  fallback = null 
}) {
  const hasPermission = usePermission(permission);
  
  return hasPermission ? children : fallback;
}

// 使用
<PermissionGuard permission="ticket:write">
  <button>创建工单</button>
</PermissionGuard>
```

---

## 6. 测试清单

### 权限测试矩阵

| 角色 | 工单系统 | AI 大脑 | 云管平台 | 可见用户 |
|------|---------|---------|---------|---------|
| CUSTOMER | ✅ 自己的工单 | ❌ | ❌ | 仅自己 |
| OPERATOR | ✅ 所有工单 | ✅ 自己客户的会话 | ❌ | 自己创建的客户 |
| ENGINEER | ✅ 分配的工单 | ❌ | ✅ 部分资源 | 相关用户 |
| DEVOPS | ✅ 所有工单 | ✅ 所有会话 | ✅ 所有资源 | 对外不可见 |
| ADMIN | ✅ 所有 | ✅ 所有 | ✅ 所有 | 所有 |

### 测试用例示例

```typescript
// ticket-system/test/permissions.e2e.spec.ts
describe('工单权限测试', () => {
  it('客户只能看到自己的工单', async () => {
    const customerToken = await loginAs('customer001');
    
    const response = await request(app)
      .get('/api/tickets')
      .set('Authorization', `Bearer ${customerToken}`);
    
    expect(response.status).toBe(200);
    expect(response.body.every(t => t.createdBy === 'customer001-id')).toBe(true);
  });

  it('运营只能看到自己创建的客户的工单', async () => {
    const operatorToken = await loginAs('operator001');
    
    const response = await request(app)
      .get('/api/tickets')
      .set('Authorization', `Bearer ${operatorToken}`);
    
    expect(response.status).toBe(200);
    // 验证所有工单的客户都是该运营创建的
  });

  it('DEVOPS 角色对普通用户不可见', async () => {
    const customerToken = await loginAs('customer001');
    
    const response = await request(app)
      .get('/api/users')
      .set('Authorization', `Bearer ${customerToken}`);
    
    expect(response.body.every(u => u.role !== 'DEVOPS')).toBe(true);
  });
});
```

---

这个集成指南覆盖了各业务系统接入 SSO 的核心要点！
