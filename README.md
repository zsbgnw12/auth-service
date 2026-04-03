# 独立认证服务 (Auth Service)

生产级认证与授权服务，支持多种认证方式和细粒度权限控制。

## 🎯 核心能力

### 基础认证
- ✅ **JWT 双令牌认证** - Access Token (15分钟) + Refresh Token (7天)
- ✅ **多角色支持** - Customer (客户) / Operator (运营) / Engineer (工程师) / DevOps (运管) / Admin (管理员)
- ✅ **API 密钥认证** - 支持服务间调用和第三方集成
- ✅ **会话管理** - Refresh Token 可追踪、可撤销
- ✅ **密码加密** - bcrypt 安全哈希
- ✅ **灵活的登录方式** - 客户无密码登录 (customerCode) / 员工密码登录

### SSO 单点登录（扩展功能）
- ✅ **统一认证入口** - 一次登录访问所有系统
- ✅ **多系统集成** - 工单系统、AI 大脑、云管平台等
- ✅ **细粒度权限控制** - RBAC + 数据权限双层控制
- ✅ **数据隔离** - 运营只看自己创建的客户数据
- ✅ **角色可见性** - 内部角色（DEVOPS）对外部用户隐藏
- ✅ **跨系统会话管理** - 统一的会话和令牌管理

## 技术栈

- **框架**: NestJS 10.x
- **数据库**: PostgreSQL + Prisma ORM
- **认证**: Passport + JWT
- **加密**: bcryptjs

## 快速开始

### 1. 安装依赖

```bash
npm install
```

### 2. 配置环境变量

```bash
cp .env.example .env
# 编辑 .env 填入数据库连接和密钥
```

### 3. 数据库迁移

```bash
npx prisma migrate dev
```

### 4. 启动服务

```bash
# 开发模式
npm run start:dev

# 生产模式
npm run build
npm run start
```

服务将在 `http://localhost:3000` 启动。

## API 端点

### 认证相关

```
POST /api/auth/customer-login      # 客户登录（使用客户编号）
POST /api/auth/staff-login         # 员工登录（用户名+密码）
POST /api/auth/refresh             # 刷新访问令牌
POST /api/auth/logout              # 登出（撤销刷新令牌）
```

### 用户管理

```
POST /api/users/customers          # 创建客户
POST /api/users/engineers          # 创建工程师
POST /api/users/operators          # 创建运营
GET  /api/users/profile            # 获取当前用户信息
PATCH /api/users/password          # 修改密码
```

### API 密钥管理

```
GET    /api/api-keys               # 列出所有密钥
POST   /api/api-keys               # 创建新密钥
PATCH  /api/api-keys/:id           # 更新密钥
DELETE /api/api-keys/:id           # 删除密钥
```

### 健康检查

```
GET /api/health                    # 服务健康状态
```

## 认证流程

### 客户登录

```typescript
// 1. 客户使用客户编号登录（无需密码）
POST /api/auth/customer-login
{
  "customerCode": "CUST-12345678"
}

// 2. 返回令牌和用户信息
{
  "accessToken": "eyJhbGc...",
  "refreshToken": "eyJhbGc...",
  "expiresIn": 900,
  "user": {
    "id": "uuid",
    "role": "CUSTOMER",
    "customerCode": "CUST-12345678",
    "name": "客户名称",
    "tier": "NORMAL"
  }
}
```

### 员工登录

```typescript
// 1. 使用用户名和密码登录
POST /api/auth/staff-login
{
  "username": "engineer001",
  "password": "password123"
}

// 2. 返回令牌和用户信息
{
  "accessToken": "eyJhbGc...",
  "refreshToken": "eyJhbGc...",
  "expiresIn": 900,
  "user": {
    "id": "uuid",
    "role": "ENGINEER",
    "username": "engineer001",
    "level": "L2"
  }
}
```

### Token 刷新

```typescript
POST /api/auth/refresh
{
  "refreshToken": "eyJhbGc..."
}
```

### API 密钥认证

```bash
# 在请求头中携带 API 密钥
curl -H "X-Api-Key: gd_live_xxxxxxxxxxxxx" \
     https://your-api.com/api/resource
```

## 数据模型

### Customer (客户)

```typescript
{
  customerCode: string      // 唯一客户编号
  name: string             // 客户名称
  tier: NORMAL | KEY | EXCLUSIVE  // 客户等级
}
```

### Engineer (工程师)

```typescript
{
  username: string         // 用户名
  email: string           // 邮箱
  passwordHash: string    // 密码哈希
  level: L1 | L2 | L3     // 技术等级
  role: ENGINEER | ADMIN  // 角色
}
```

### Operator (运营)

```typescript
{
  username: string         // 用户名
  email: string           // 邮箱
  passwordHash: string    // 密码哈希
}
```

### ApiKey (API密钥)

```typescript
{
  name: string            // 密钥名称
  keyPrefix: string       // 密钥前缀（明文）
  keyHash: string         // 密钥哈希
  allowedModules: string[] // 允许访问的模块
  enabled: boolean        // 是否启用
  expiresAt: Date?        // 过期时间
}
```

## 安全机制

1. **密码加密**: bcrypt (10轮盐值)
2. **JWT 签名**: 独立的 access/refresh secret
3. **Token 撤销**: 支持显式登出和会话失效
4. **API 密钥哈希**: SHA-256 存储，明文仅创建时返回一次
5. **角色守卫**: 基于装饰器的细粒度权限控制

## 部署

### Docker 部署

```bash
docker build -t auth-service .
docker run -p 3000:3000 --env-file .env auth-service
```

### 环境变量

```env
# 数据库
DATABASE_URL=postgresql://user:pass@localhost:5432/auth_db

# JWT 密钥
JWT_SECRET=your-super-secret-key-change-in-production
JWT_REFRESH_SECRET=your-refresh-secret-key-change-in-production

# 服务端口
PORT=3000
```

## 📚 完整文档

### 基础文档
- [快速开始](./docs/QUICK_START.md) - 5分钟上手指南
- [API 文档](./docs/API.md) - 完整的 API 接口说明
- [集成指南](./docs/INTEGRATION.md) - 前端/后端集成示例
- [部署指南](./docs/DEPLOYMENT.md) - 生产环境部署
- [项目结构](./PROJECT_STRUCTURE.md) - 代码结构说明

### SSO 设计文档（企业级）
- [📖 SSO 系统设计](./docs/SSO_DESIGN.md) - 完整的架构设计和权限模型
- [💻 SSO Portal 实现](./docs/SSO_PORTAL_IMPLEMENTATION.md) - 前端统一登录门户
- [🗄️ SSO 数据库扩展](./docs/SSO_DATABASE_SCHEMA.md) - 数据模型和迁移脚本
- [🔌 业务系统集成](./docs/SSO_INTEGRATION_GUIDE.md) - 各系统接入示例
- [📋 实施路线图](./docs/SSO_ROADMAP.md) - 9周完整实施计划

### SSO 核心特性

#### 1. 统一认证入口
一次登录，访问工单系统、AI 大脑、云管平台等所有系统。

#### 2. 细粒度权限控制
```typescript
// 权限格式：<resource>:<action>:<scope>
'ticket:read:all'      // 查看所有工单
'ticket:read:own'      // 仅查看自己的工单
'ai:read'              // 使用 AI 功能
'cloud:monitor'        // 监控云资源
```

#### 3. 数据隔离策略
- **普通用户**：只能看自己的数据
- **运营人员**：只能看自己创建的客户的数据
- **技术人员**：只能看分配给自己的工单
- **运管人员**：可以看所有数据，但对普通用户不可见
- **管理员**：全部权限

#### 4. 角色权限矩阵

| 角色 | 工单系统 | AI 大脑 | 云管平台 | 数据范围 |
|------|---------|---------|---------|---------|
| CUSTOMER | ✅ 自己的工单 | ❌ | ❌ | OWN |
| OPERATOR | ✅ 所有工单 | ✅ 自己客户的会话 | ❌ | OWN_CUSTOMERS |
| ENGINEER | ✅ 分配的工单 | ❌ | ✅ 部分资源 | ASSIGNED |
| DEVOPS | ✅ 所有工单 | ✅ 所有会话 | ✅ 所有资源 | ALL（对用户不可见） |
| ADMIN | ✅ 所有 | ✅ 所有 | ✅ 所有 | ALL |

## 开发指南

### 添加新的认证方式

1. 在 `src/auth` 目录创建新的策略文件
2. 在 `AuthModule` 中注册策略
3. 创建对应的 DTO 和控制器方法

### 添加新的用户角色

1. 在 Prisma schema 中添加枚举值
2. 更新 JWT payload 类型
3. 在守卫中添加角色权限

### 接入新的业务系统

参考 [业务系统集成指南](./docs/SSO_INTEGRATION_GUIDE.md)

## 测试

```bash
# 单元测试
npm run test

# E2E 测试
npm run test:e2e

# 测试覆盖率
npm run test:cov
```

## License

MIT
