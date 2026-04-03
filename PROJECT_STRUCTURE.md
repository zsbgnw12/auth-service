# 项目结构

```
auth-service/
├── README.md                 # 项目说明
├── CHANGELOG.md             # 更新日志
├── package.json             # 依赖配置
├── tsconfig.json            # TypeScript 配置
├── nest-cli.json            # NestJS CLI 配置
├── Dockerfile               # Docker 镜像构建
├── docker-compose.yml       # Docker Compose 配置
├── .env.example             # 环境变量示例
├── .gitignore              # Git 忽略文件
│
├── prisma/                  # 数据库
│   └── schema.prisma        # 数据库模型定义
│
├── scripts/                 # 工具脚本
│   ├── create-admin.js      # 创建管理员账号
│   └── hash-password.js     # 生成密码哈希
│
├── docs/                    # 文档
│   ├── API.md              # API 接口文档
│   ├── QUICK_START.md      # 快速开始
│   ├── INTEGRATION.md      # 集成指南
│   └── DEPLOYMENT.md       # 部署指南
│
└── src/                     # 源代码
    ├── main.ts             # 应用入口
    ├── app.module.ts       # 根模块
    ├── app.controller.ts   # 根控制器（健康检查）
    │
    ├── prisma/             # Prisma 模块
    │   ├── prisma.module.ts
    │   └── prisma.service.ts
    │
    ├── auth/               # 认证模块
    │   ├── auth.module.ts
    │   ├── auth.controller.ts
    │   ├── auth.service.ts
    │   ├── jwt.strategy.ts
    │   └── dto/
    │       └── auth.dto.ts
    │
    ├── user/               # 用户管理模块
    │   ├── user.module.ts
    │   ├── user.controller.ts
    │   ├── user.service.ts
    │   └── dto/
    │       └── user.dto.ts
    │
    ├── api-key/            # API 密钥模块
    │   ├── api-key.module.ts
    │   ├── api-key.controller.ts
    │   ├── api-key.service.ts
    │   └── dto/
    │       └── api-key.dto.ts
    │
    └── common/             # 通用模块
        ├── decorators/     # 装饰器
        │   ├── roles.decorator.ts
        │   └── current-user.decorator.ts
        └── guards/         # 守卫
            ├── jwt-auth.guard.ts
            └── roles.guard.ts
```

## 核心模块说明

### 1. Prisma 模块
- 数据库连接管理
- 全局可用
- 自动连接和断开

### 2. Auth 模块
- **功能**: 认证和授权
- **端点**:
  - POST /api/auth/customer-login
  - POST /api/auth/staff-login
  - POST /api/auth/refresh
  - POST /api/auth/logout
  - GET /api/auth/profile

### 3. User 模块
- **功能**: 用户管理
- **端点**:
  - POST /api/users/customers
  - POST /api/users/engineers
  - POST /api/users/operators
  - PATCH /api/users/password
  - GET /api/users/customers
  - GET /api/users/engineers
  - GET /api/users/operators

### 4. API Key 模块
- **功能**: API 密钥管理
- **端点**:
  - GET /api/api-keys
  - POST /api/api-keys
  - PATCH /api/api-keys/:id
  - DELETE /api/api-keys/:id

### 5. Common 模块
- **装饰器**:
  - @Roles() - 角色权限装饰器
  - @CurrentUser() - 获取当前用户
- **守卫**:
  - JwtAuthGuard - JWT 认证守卫
  - RolesGuard - 角色权限守卫

## 数据模型

### Customer (客户)
- customerCode: 唯一客户编号
- name: 客户名称
- tier: 等级（NORMAL/KEY/EXCLUSIVE）

### Engineer (工程师)
- username: 用户名
- email: 邮箱
- passwordHash: 密码哈希
- level: 等级（L1/L2/L3）
- role: 角色（ENGINEER/ADMIN）

### Operator (运营)
- username: 用户名
- email: 邮箱
- passwordHash: 密码哈希

### AuthRefreshSession (刷新令牌会话)
- userId: 用户 ID
- role: 用户角色
- jti: JWT ID
- expiresAt: 过期时间
- revokedAt: 撤销时间

### ApiKey (API 密钥)
- name: 密钥名称
- keyPrefix: 密钥前缀
- keyHash: 密钥哈希
- allowedModules: 允许访问的模块
- enabled: 是否启用

### AuthAuditLog (审计日志)
- userId: 用户 ID
- action: 操作类型
- success: 是否成功
- ipAddress: IP 地址

## 技术栈

- **框架**: NestJS 10.x
- **语言**: TypeScript 5.x
- **数据库**: PostgreSQL 13+
- **ORM**: Prisma 5.x
- **认证**: Passport + JWT
- **加密**: bcryptjs
- **运行时**: Node.js 18+

## 开发命令

```bash
# 安装依赖
npm install

# 开发模式
npm run start:dev

# 生产构建
npm run build

# 启动生产服务
npm start

# 数据库迁移
npx prisma migrate dev

# 生成 Prisma Client
npx prisma generate

# 打开 Prisma Studio
npx prisma studio

# 运行测试
npm test

# 代码检查
npm run lint
```

## 环境变量

```env
DATABASE_URL          # PostgreSQL 连接字符串
JWT_SECRET           # JWT 访问令牌密钥
JWT_REFRESH_SECRET   # JWT 刷新令牌密钥
PORT                 # 服务端口（默认 3000）
NODE_ENV            # 环境（development/production）
CORS_ORIGINS        # 允许的跨域来源（逗号分隔）
```
