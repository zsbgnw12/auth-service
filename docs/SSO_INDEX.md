# SSO 统一认证系统 - 快速索引

## 📘 文档导航

### 我想了解...

#### 系统设计
- **整体架构** → [SSO_DESIGN.md](./SSO_DESIGN.md#架构设计)
- **认证流程** → [SSO_DESIGN.md](./SSO_DESIGN.md#认证流程)
- **权限模型** → [SSO_DESIGN.md](./SSO_DESIGN.md#权限模型)
- **数据隔离策略** → [SSO_DESIGN.md](./SSO_DESIGN.md#权限模型)

#### 具体实现
- **前端 SSO Portal** → [SSO_PORTAL_IMPLEMENTATION.md](./SSO_PORTAL_IMPLEMENTATION.md)
- **数据库设计** → [SSO_DATABASE_SCHEMA.md](./SSO_DATABASE_SCHEMA.md)
- **业务系统接入** → [SSO_INTEGRATION_GUIDE.md](./SSO_INTEGRATION_GUIDE.md)

#### 项目管理
- **实施计划** → [SSO_ROADMAP.md](./SSO_ROADMAP.md)
- **时间安排** → [SSO_ROADMAP.md](./SSO_ROADMAP.md#总时间线)
- **资源需求** → [SSO_ROADMAP.md](./SSO_ROADMAP.md#资源需求)

---

## 🎯 核心概念速查

### 角色定义

| 角色 | 英文 | 说明 | 可见性 |
|------|------|------|-------|
| 客户 | CUSTOMER | 普通用户，提交工单 | 对所有人可见 |
| 运营 | OPERATOR | 管理客户和工单，使用 AI | 对所有人可见 |
| 技术 | ENGINEER | 处理工单，访问云资源 | 对所有人可见 |
| 运管 | DEVOPS | 管理云平台，监控系统 | **对普通用户不可见** |
| 管理员 | ADMIN | 全部权限 | 对所有人可见 |

### 权限格式

```
<resource>:<action>:<scope>

resource: ticket, ai, cloud, customer, user
action: read, write, delete, assign, monitor
scope: all, own, assigned
```

**示例：**
- `ticket:read:all` - 查看所有工单
- `ticket:read:own` - 仅查看自己的工单
- `ai:read` - 使用 AI 功能
- `cloud:monitor` - 监控云资源

### 数据权限范围

| DataScope | 说明 | 适用角色 |
|-----------|------|---------|
| ALL | 所有数据 | DEVOPS, ADMIN |
| OWN | 仅自己的数据 | CUSTOMER |
| OWN_CUSTOMERS | 自己创建的客户的数据 | OPERATOR |
| ASSIGNED | 分配给自己的数据 | ENGINEER |
| ORGANIZATION | 同组织的数据 | - |

---

## 🚀 快速开始

### 1. 基础认证服务部署

```bash
cd auth-service
npm install
cp .env.example .env
npx prisma migrate dev
node scripts/create-admin.js
npm run start:dev
```

访问：`http://localhost:3000/api/health`

### 2. 扩展为 SSO 系统

```bash
# 应用 SSO 数据库迁移
npx prisma migrate dev --name add_sso_features

# 初始化数据
npx ts-node prisma/seeds/permissions.ts
npx ts-node prisma/seeds/systems.ts
npx ts-node prisma/seeds/role-permissions.ts
```

### 3. 部署 SSO Portal

```bash
cd sso-portal
npm install
npm run dev
```

访问：`http://localhost:5173`

### 4. 业务系统接入

参考 [业务系统集成指南](./SSO_INTEGRATION_GUIDE.md)

---

## 📋 关键 API

### 认证相关

```bash
# 登录
POST /api/auth/login
{
  "username": "user001",
  "password": "password123"
}

# 获取可访问系统
GET /api/auth/allowed-systems
Authorization: Bearer <token>

# 获取用户权限
GET /api/auth/permissions
Authorization: Bearer <token>
```

### 权限管理

```bash
# 检查权限
GET /api/auth/check-permission?permission=ticket:write
Authorization: Bearer <token>

# 创建 API 密钥
POST /api/api-keys
Authorization: Bearer <admin-token>
{
  "name": "系统密钥",
  "allowedModules": ["ticket", "ai"]
}
```

---

## 🔍 常见问题

### Q1: 如何添加新的系统？

1. 在数据库中添加系统记录
2. 配置角色访问权限
3. 在 SSO Portal 中展示
4. 业务系统实现 Token 验证

详见：[业务系统集成指南](./SSO_INTEGRATION_GUIDE.md)

### Q2: 如何实现数据隔离？

使用 `DataFilterService` 根据用户的 `dataScope` 自动生成过滤条件：

```typescript
const filter = dataFilterService.getTicketFilter(user);
const tickets = await prisma.ticket.findMany({ where: filter });
```

详见：[SSO_INTEGRATION_GUIDE.md - 数据过滤](./SSO_INTEGRATION_GUIDE.md#数据过滤服务)

### Q3: 运管人员如何对用户隐藏？

1. 创建 DEVOPS 用户时设置 `isVisible: false`
2. 用户列表查询时过滤 `isVisible: true`

```typescript
const users = await prisma.user.findMany({
  where: {
    isVisible: true,
    role: { notIn: ['DEVOPS', 'ADMIN'] }
  }
});
```

详见：[SSO_INTEGRATION_GUIDE.md - 用户可见性](./SSO_INTEGRATION_GUIDE.md#用户列表过滤隐藏-devops)

### Q4: 如何测试权限？

参考权限测试矩阵：

详见：[SSO_INTEGRATION_GUIDE.md - 测试清单](./SSO_INTEGRATION_GUIDE.md#测试清单)

---

## 📊 权限矩阵速查

### 系统访问权限

|  | 工单 | AI | 云管 |
|---|-----|----|----|
| CUSTOMER | ✅ | ❌ | ❌ |
| OPERATOR | ✅ | ✅ | ❌ |
| ENGINEER | ✅ | ❌ | ✅ |
| DEVOPS | ✅ | ✅ | ✅ |
| ADMIN | ✅ | ✅ | ✅ |

### 数据可见范围

|  | 工单 | 客户 | 云资源 |
|---|------|------|-------|
| CUSTOMER | 自己的 | 自己 | - |
| OPERATOR | 所有 | 自己创建的 | - |
| ENGINEER | 分配的 | - | 部分 |
| DEVOPS | 所有 | 所有 | 所有 |
| ADMIN | 所有 | 所有 | 所有 |

---

## 🛠️ 开发资源

### 关键文件位置

```
auth-service/
├── src/auth/              # 认证模块
├── src/user/              # 用户管理
├── src/api-key/           # API 密钥
├── src/common/guards/     # 权限守卫
└── prisma/schema.prisma   # 数据库模型

sso-portal/
├── src/pages/Login.tsx    # 登录页
├── src/pages/Dashboard.tsx # 应用导航
└── src/services/authService.ts # 认证服务

business-systems/
└── src/common/middleware/ # SSO 集成中间件
```

### 扩展点

- **新增角色**：修改 `UserRole` 枚举
- **新增权限**：在 Permission 表添加记录
- **新增系统**：在 System 表添加记录
- **自定义数据过滤**：扩展 DataFilterService

---

## 📞 获取帮助

- 设计问题 → 查看 [SSO_DESIGN.md](./SSO_DESIGN.md)
- 实现问题 → 查看对应的实现指南
- 集成问题 → 查看 [SSO_INTEGRATION_GUIDE.md](./SSO_INTEGRATION_GUIDE.md)
- 部署问题 → 查看 [DEPLOYMENT.md](../DEPLOYMENT.md)

---

**快速跳转：**
- [返回主文档](../README.md)
- [完整设计文档](./SSO_DESIGN.md)
- [实施计划](./SSO_ROADMAP.md)
