# SSO 统一认证与权限管理系统设计文档

## 📋 目录

1. [系统概述](#系统概述)
2. [架构设计](#架构设计)
3. [认证流程](#认证流程)
4. [权限模型](#权限模型)
5. [数据模型](#数据模型)
6. [API 设计](#api-设计)
7. [实施方案](#实施方案)
8. [安全机制](#安全机制)

---

## 系统概述

### 业务需求

**集成的系统：**
- 🎫 **工单系统** - 技术支持工单管理
- 🧠 **AI 大脑** - 智能助手和知识库
- ☁️ **云管平台** - 云资源管理

**用户角色与权限：**

| 角色 | 权限范围 | 数据可见性 |
|------|---------|-----------|
| **普通用户（Customer）** | 只能提交和查看自己的工单 | 仅自己的数据 |
| **运营人员（Operator）** | 管理工单、使用 AI 大脑 | 只能看到自己创建/管理的客户数据 |
| **技术人员（Engineer）** | 处理工单、访问云管平台部分功能 | 分配给自己的工单、部分云资源 |
| **运管人员（DevOps）** | 管理云资源、监控系统 | 对普通用户不可见，可见所有系统数据 |
| **管理员（Admin）** | 全部权限 | 所有数据 |

### 核心挑战

1. **单点登录（SSO）** - 一次登录访问所有系统
2. **细粒度权限控制** - 不同角色不同权限
3. **数据隔离** - 运营只能看自己的客户，技术只能看分配的工单
4. **角色可见性** - 运管角色对用户隐藏
5. **跨系统会话管理** - 统一的会话和令牌

---

## 架构设计

### 整体架构

```
┌─────────────────────────────────────────────────────────────┐
│                         用户浏览器                            │
└────────────┬────────────────────────────────────────────────┘
             │
             ├─────── SSO Portal (统一入口)
             │
        ┌────▼────────────────────────────────┐
        │     SSO 认证服务 (Auth Service)      │
        │  - 统一登录                           │
        │  - Token 签发                         │
        │  - 权限验证                           │
        │  - 会话管理                           │
        └────┬────────────────────────────────┘
             │
             │ (JWT Token + Permissions)
             │
    ┌────────┴────────┬─────────────┬──────────────┐
    │                 │             │              │
┌───▼────┐      ┌────▼─────┐  ┌───▼──────┐  ┌────▼──────┐
│ 工单系统 │      │ AI 大脑   │  │ 云管平台  │  │  未来系统  │
│ Ticket  │      │ AI Brain │  │  Cloud   │  │   ...     │
└─────────┘      └──────────┘  └──────────┘  └───────────┘
     │                │              │
     └────────────────┴──────────────┴────────────┐
                                                   │
                                        ┌──────────▼─────┐
                                        │  PostgreSQL    │
                                        │  (共享用户库)   │
                                        └────────────────┘
```

### 技术架构

```
┌──────────────────────────────────────────────────────┐
│                    前端层                              │
├──────────────────────────────────────────────────────┤
│  SSO Portal (React)                                  │
│  - 统一登录页                                          │
│  - 应用导航                                            │
│  - 权限过滤                                            │
└──────────────────────────────────────────────────────┘
                        │
                        ▼
┌──────────────────────────────────────────────────────┐
│                   API 网关层                          │
├──────────────────────────────────────────────────────┤
│  - Token 验证                                         │
│  - 路由转发                                            │
│  - 权限检查                                            │
│  - 日志审计                                            │
└──────────────────────────────────────────────────────┘
                        │
                        ▼
┌──────────────────────────────────────────────────────┐
│                 认证服务层                             │
├──────────────────────────────────────────────────────┤
│  Auth Service (NestJS)                               │
│  - 用户认证                                            │
│  - Token 签发                                          │
│  - 权限管理                                            │
│  - 角色管理                                            │
│  - 组织架构                                            │
└──────────────────────────────────────────────────────┘
                        │
                        ▼
┌──────────────────────────────────────────────────────┐
│                  业务服务层                            │
├──────────────────────────────────────────────────────┤
│  Ticket Service  │  AI Brain Service  │  Cloud Service│
│  - 工单管理       │  - 智能对话        │  - 资源管理    │
│  - 数据过滤       │  - 知识库          │  - 监控告警    │
└──────────────────────────────────────────────────────┘
                        │
                        ▼
┌──────────────────────────────────────────────────────┐
│                   数据层                              │
├──────────────────────────────────────────────────────┤
│  PostgreSQL (用户/权限)                               │
│  PostgreSQL (业务数据)                                │
│  Redis (会话/缓存)                                     │
└──────────────────────────────────────────────────────┘
```

---

## 认证流程

### 1. SSO 登录流程

```
用户                 SSO Portal          Auth Service        业务系统
 │                      │                    │                  │
 ├──1. 访问工单系统──────►│                    │                  │
 │                      │                    │                  │
 │                      ├──2. 检查登录状态────►│                  │
 │                      │                    │                  │
 │                      │◄──3. 未登录---------┤                  │
 │                      │                    │                  │
 │◄──4. 跳转登录页-------┤                    │                  │
 │                      │                    │                  │
 ├──5. 输入凭证─────────►│                    │                  │
 │                      │                    │                  │
 │                      ├──6. 提交认证请求────►│                  │
 │                      │                    │                  │
 │                      │                    ├──7. 验证用户       │
 │                      │                    ├──8. 查询权限       │
 │                      │                    ├──9. 签发Token      │
 │                      │                    │                  │
 │                      │◄──10. 返回Token-----┤                  │
 │                      │                    │                  │
 │◄──11. 设置Cookie------┤                    │                  │
 │                      │                    │                  │
 ├──12. 携带Token访问────┼────────────────────┼─────────────────►│
 │                      │                    │                  │
 │                      │                    │◄──13. 验证Token---┤
 │                      │                    │                  │
 │                      │                    ├──14. 返回用户信息──►│
 │                      │                    │                  │
 │◄──15. 返回业务数据────┼────────────────────┼──────────────────┤
 │                      │                    │                  │
```

### 2. Token 结构

**JWT Payload 设计：**

```json
{
  "sub": "user-uuid",
  "role": "OPERATOR",
  "permissions": [
    "ticket:read",
    "ticket:write",
    "ai:read",
    "customer:read:own"
  ],
  "scope": {
    "systems": ["ticket", "ai-brain"],
    "dataScope": "OWN_CUSTOMERS",
    "organizationId": "org-uuid",
    "creatorId": "user-uuid"
  },
  "metadata": {
    "tier": "KEY",
    "level": "L2"
  },
  "iat": 1712134800,
  "exp": 1712135700
}
```

### 3. 跨系统访问

```typescript
// 业务系统验证 Token
function verifyAndExtract(token: string) {
  const payload = jwt.verify(token, JWT_SECRET);
  
  return {
    userId: payload.sub,
    role: payload.role,
    permissions: payload.permissions,
    dataScope: payload.scope.dataScope,
    organizationId: payload.scope.organizationId,
    allowedSystems: payload.scope.systems,
  };
}

// 检查系统访问权限
function canAccessSystem(payload, systemName: string) {
  return payload.scope.systems.includes(systemName);
}

// 检查操作权限
function hasPermission(payload, permission: string) {
  return payload.permissions.includes(permission);
}
```

---

## 权限模型

### 1. RBAC + ABAC 混合模型

#### 角色定义（RBAC）

```typescript
enum UserRole {
  CUSTOMER = 'CUSTOMER',           // 普通用户/客户
  OPERATOR = 'OPERATOR',           // 运营人员
  ENGINEER = 'ENGINEER',           // 技术人员
  DEVOPS = 'DEVOPS',              // 运管人员
  ADMIN = 'ADMIN',                 // 管理员
}

// 角色分组（用于可见性控制）
const ROLE_GROUPS = {
  PUBLIC: ['CUSTOMER', 'OPERATOR', 'ENGINEER'],  // 对用户可见
  INTERNAL: ['DEVOPS', 'ADMIN'],                 // 对用户不可见
};
```

#### 权限定义（细粒度）

```typescript
// 权限格式：<resource>:<action>:<scope>
const PERMISSIONS = {
  // 工单系统
  'ticket:read:all',           // 读取所有工单
  'ticket:read:own',           // 读取自己的工单
  'ticket:read:assigned',      // 读取分配的工单
  'ticket:write:own',          // 创建/修改自己的工单
  'ticket:assign',             // 分配工单
  'ticket:close',              // 关闭工单
  
  // AI 大脑
  'ai:read',                   // 使用 AI 功能
  'ai:admin',                  // 管理 AI 配置
  
  // 云管平台
  'cloud:read:all',            // 查看所有资源
  'cloud:read:own',            // 查看自己的资源
  'cloud:write',               // 管理资源
  'cloud:monitor',             // 监控系统
  
  // 客户管理
  'customer:read:all',         // 查看所有客户
  'customer:read:own',         // 查看自己创建的客户
  'customer:write',            // 管理客户
  
  // 用户管理
  'user:read',                 // 查看用户
  'user:write',                // 管理用户
};
```

#### 角色权限映射

```typescript
const ROLE_PERMISSIONS = {
  CUSTOMER: [
    'ticket:read:own',
    'ticket:write:own',
  ],
  
  OPERATOR: [
    'ticket:read:all',
    'ticket:assign',
    'ticket:close',
    'ai:read',
    'customer:read:own',        // 只能看自己创建的客户
    'customer:write',
  ],
  
  ENGINEER: [
    'ticket:read:assigned',      // 只能看分配给自己的
    'ticket:write:assigned',
    'cloud:read:own',            // 只能看部分云资源
  ],
  
  DEVOPS: [
    'cloud:read:all',
    'cloud:write',
    'cloud:monitor',
    'ticket:read:all',           // 可以看工单但对客户不可见
  ],
  
  ADMIN: [
    '*:*:*',                     // 所有权限
  ],
};
```

### 2. 数据权限（Data Scope）

```typescript
enum DataScope {
  ALL = 'ALL',                    // 所有数据
  OWN = 'OWN',                    // 仅自己的数据
  OWN_CUSTOMERS = 'OWN_CUSTOMERS',// 自己创建的客户的数据
  ASSIGNED = 'ASSIGNED',          // 分配给自己的数据
  ORGANIZATION = 'ORGANIZATION',  // 同组织的数据
  NONE = 'NONE',                  // 无数据访问权限
}

// 角色的数据范围
const ROLE_DATA_SCOPE = {
  CUSTOMER: DataScope.OWN,
  OPERATOR: DataScope.OWN_CUSTOMERS,
  ENGINEER: DataScope.ASSIGNED,
  DEVOPS: DataScope.ALL,
  ADMIN: DataScope.ALL,
};
```

### 3. 系统访问权限

```typescript
// 角色可访问的系统
const ROLE_ALLOWED_SYSTEMS = {
  CUSTOMER: ['ticket'],
  OPERATOR: ['ticket', 'ai-brain'],
  ENGINEER: ['ticket', 'cloud'],
  DEVOPS: ['ticket', 'ai-brain', 'cloud'],
  ADMIN: ['ticket', 'ai-brain', 'cloud'],
};
```

### 4. 权限检查实现

```typescript
class PermissionService {
  /**
   * 检查用户是否有指定权限
   */
  hasPermission(user: User, permission: string): boolean {
    // 管理员拥有所有权限
    if (user.role === 'ADMIN') {
      return true;
    }
    
    // 获取角色的权限列表
    const rolePermissions = ROLE_PERMISSIONS[user.role] || [];
    
    // 检查是否有通配符权限
    if (rolePermissions.includes('*:*:*')) {
      return true;
    }
    
    // 精确匹配
    if (rolePermissions.includes(permission)) {
      return true;
    }
    
    // 通配符匹配
    return rolePermissions.some(p => this.matchWildcard(p, permission));
  }
  
  /**
   * 获取数据过滤条件
   */
  getDataFilter(user: User, resource: string): DataFilter {
    const dataScope = ROLE_DATA_SCOPE[user.role];
    
    switch (dataScope) {
      case DataScope.ALL:
        return {}; // 无过滤
        
      case DataScope.OWN:
        return { createdBy: user.id };
        
      case DataScope.OWN_CUSTOMERS:
        // 只能看自己创建的客户的数据
        return {
          customer: {
            createdBy: user.id,
          },
        };
        
      case DataScope.ASSIGNED:
        return { assignedTo: user.id };
        
      case DataScope.ORGANIZATION:
        return { organizationId: user.organizationId };
        
      default:
        return { id: null }; // 无数据访问权限
    }
  }
  
  /**
   * 检查是否可以访问系统
   */
  canAccessSystem(user: User, systemName: string): boolean {
    const allowedSystems = ROLE_ALLOWED_SYSTEMS[user.role] || [];
    return allowedSystems.includes(systemName);
  }
}
```

---

## 数据模型

### 核心表结构

```prisma
// ==================== 用户与组织 ====================

model Organization {
  id          String   @id @default(uuid())
  name        String   // 组织名称
  type        String   // 组织类型：COMPANY, DEPARTMENT, TEAM
  parentId    String?  // 父组织 ID（支持层级结构）
  
  users       User[]
  createdAt   DateTime @default(now())
  updatedAt   DateTime @updatedAt
  
  @@map("organizations")
}

model User {
  id              String       @id @default(uuid())
  username        String?      @unique
  email           String?      @unique
  passwordHash    String?
  
  // 角色
  role            UserRole     @default(CUSTOMER)
  
  // 组织归属
  organizationId  String?
  organization    Organization? @relation(fields: [organizationId], references: [id])
  
  // 客户特有字段
  customerCode    String?      @unique
  name            String?
  tier            CustomerTier?
  
  // 工程师特有字段
  level           EngineerLevel?
  
  // 状态
  isActive        Boolean      @default(true)
  isVisible       Boolean      @default(true)  // 是否对普通用户可见
  
  // 扩展属性
  metadata        Json?        @db.JsonB
  
  createdBy       String?
  createdAt       DateTime     @default(now())
  updatedAt       DateTime     @updatedAt
  lastLoginAt     DateTime?
  
  @@index([role])
  @@index([organizationId])
  @@index([isVisible])
  @@map("users")
}

enum UserRole {
  CUSTOMER
  OPERATOR
  ENGINEER
  DEVOPS
  ADMIN
}

// ==================== 权限管理 ====================

model Permission {
  id          String   @id @default(uuid())
  code        String   @unique  // 如：ticket:read:all
  name        String   // 显示名称
  resource    String   // 资源：ticket, ai, cloud
  action      String   // 操作：read, write, delete
  scope       String?  // 范围：all, own, assigned
  description String?
  
  roles       RolePermission[]
  
  @@index([resource])
  @@map("permissions")
}

model RolePermission {
  id           String      @id @default(uuid())
  role         UserRole
  permissionId String
  permission   Permission  @relation(fields: [permissionId], references: [id])
  
  createdAt    DateTime    @default(now())
  
  @@unique([role, permissionId])
  @@map("role_permissions")
}

// ==================== 系统访问控制 ====================

model SystemAccess {
  id          String   @id @default(uuid())
  systemCode  String   // ticket, ai-brain, cloud
  systemName  String   // 显示名称
  systemUrl   String   // 系统地址
  iconUrl     String?  // 图标
  description String?
  enabled     Boolean  @default(true)
  
  roleAccess  RoleSystemAccess[]
  
  @@map("systems")
}

model RoleSystemAccess {
  id        String        @id @default(uuid())
  role      UserRole
  systemId  String
  system    SystemAccess  @relation(fields: [systemId], references: [id])
  
  @@unique([role, systemId])
  @@map("role_system_access")
}

// ==================== 数据权限 ====================

model DataScopePolicy {
  id          String    @id @default(uuid())
  role        UserRole  @unique
  scope       DataScope // ALL, OWN, OWN_CUSTOMERS, ASSIGNED
  description String?
  
  @@map("data_scope_policies")
}

enum DataScope {
  ALL
  OWN
  OWN_CUSTOMERS
  ASSIGNED
  ORGANIZATION
  NONE
}

// ==================== 审计日志 ====================

model AccessLog {
  id         String   @id @default(uuid())
  userId     String
  userRole   UserRole
  systemCode String   // 访问的系统
  action     String   // 执行的操作
  resource   String?  // 访问的资源
  ipAddress  String?
  userAgent  String?
  success    Boolean
  errorMsg   String?
  
  createdAt  DateTime @default(now())
  
  @@index([userId])
  @@index([systemCode])
  @@index([createdAt])
  @@map("access_logs")
}
```

---

## API 设计

### 1. 认证 API

```typescript
// POST /api/auth/login
{
  "username": "operator001",
  "password": "password123"
}

// Response
{
  "accessToken": "eyJhbGc...",
  "refreshToken": "eyJhbGc...",
  "expiresIn": 900,
  "user": {
    "id": "uuid",
    "username": "operator001",
    "role": "OPERATOR",
    "permissions": ["ticket:read:all", "ai:read"],
    "allowedSystems": [
      {
        "code": "ticket",
        "name": "工单系统",
        "url": "https://ticket.example.com"
      },
      {
        "code": "ai-brain",
        "name": "AI 大脑",
        "url": "https://ai.example.com"
      }
    ],
    "dataScope": "OWN_CUSTOMERS"
  }
}
```

### 2. 权限查询 API

```typescript
// GET /api/auth/permissions
// 获取当前用户的所有权限

// Response
{
  "permissions": [
    "ticket:read:all",
    "ticket:assign",
    "ai:read",
    "customer:read:own"
  ],
  "dataScope": "OWN_CUSTOMERS",
  "allowedSystems": ["ticket", "ai-brain"]
}

// GET /api/auth/check-permission?permission=ticket:write
// 检查是否有指定权限

// Response
{
  "hasPermission": true
}

// GET /api/auth/allowed-systems
// 获取可访问的系统列表

// Response
{
  "systems": [
    {
      "code": "ticket",
      "name": "工单系统",
      "url": "https://ticket.example.com",
      "icon": "https://cdn.example.com/ticket.png"
    }
  ]
}
```

### 3. 用户管理 API（带权限过滤）

```typescript
// GET /api/users
// 根据角色的数据权限过滤用户列表

// OPERATOR 调用时，只能看到：
// 1. 自己创建的客户
// 2. 同级别的运营
// 不会看到 DEVOPS 角色的用户（isVisible: false）

// Response
{
  "users": [
    {
      "id": "uuid",
      "name": "客户A",
      "role": "CUSTOMER",
      "createdBy": "current-operator-id"  // 自己创建的
    }
  ]
}
```

### 4. 数据过滤中间件

```typescript
// 工单系统调用示例
// GET /api/tickets

// 解析 Token
const user = verifyToken(request.headers.authorization);

// 根据用户角色自动过滤
let query = {};

switch (user.dataScope) {
  case 'OWN':
    query = { createdBy: user.id };
    break;
    
  case 'OWN_CUSTOMERS':
    // 只能看自己创建的客户的工单
    const myCustomers = await getCustomersByCreator(user.id);
    query = { customerId: { in: myCustomers.map(c => c.id) } };
    break;
    
  case 'ASSIGNED':
    query = { assignedTo: user.id };
    break;
    
  case 'ALL':
    // 无过滤
    break;
}

const tickets = await prisma.ticket.findMany({ where: query });
```

---

## 实施方案

### 阶段 1：基础认证服务（2周）

**目标：** 实现 SSO 基础功能

- [x] 用户表设计和迁移
- [ ] 基础认证 API（登录、登出、刷新）
- [ ] JWT Token 签发
- [ ] 基础权限表
- [ ] 角色管理

### 阶段 2：权限系统（2周）

**目标：** 完善权限控制

- [ ] RBAC 权限模型实现
- [ ] 数据权限过滤
- [ ] 权限查询 API
- [ ] 权限检查中间件
- [ ] 审计日志

### 阶段 3：SSO Portal（2周）

**目标：** 统一登录入口

- [ ] 登录页面
- [ ] 应用导航页
- [ ] 根据权限显示可用系统
- [ ] 单点登录跳转
- [ ] 会话管理

### 阶段 4：业务系统集成（3周）

**目标：** 接入各业务系统

- [ ] 工单系统接入
- [ ] AI 大脑接入
- [ ] 云管平台接入
- [ ] API 网关配置
- [ ] Token 验证中间件

### 阶段 5：测试与优化（1周）

- [ ] 权限测试
- [ ] 数据隔离测试
- [ ] 性能优化
- [ ] 安全审计

---

## 安全机制

### 1. Token 安全

```typescript
// Token 包含指纹
const tokenPayload = {
  ...userInfo,
  fingerprint: sha256(userAgent + ipAddress),
};

// 验证时检查指纹
function verifyFingerprint(token, request) {
  const currentFingerprint = sha256(
    request.headers['user-agent'] + 
    request.ip
  );
  
  if (token.fingerprint !== currentFingerprint) {
    throw new Error('Token 指纹不匹配');
  }
}
```

### 2. 敏感操作二次验证

```typescript
// 修改用户权限时需要管理员密码
POST /api/users/:id/permissions
{
  "permissions": [...],
  "adminPassword": "verify-password"
}
```

### 3. IP 白名单（运管角色）

```typescript
// DEVOPS 角色只能从特定 IP 访问
const DEVOPS_IP_WHITELIST = ['10.0.0.0/8', '172.16.0.0/12'];

function checkDevOpsAccess(user, ip) {
  if (user.role === 'DEVOPS') {
    if (!isIpInWhitelist(ip, DEVOPS_IP_WHITELIST)) {
      throw new ForbiddenException('IP not allowed');
    }
  }
}
```

### 4. 数据脱敏

```typescript
// 不同角色看到的数据详细程度不同
function sanitizeUser(user, viewerRole) {
  const result = { ...user };
  
  // 非管理员不能看到敏感信息
  if (viewerRole !== 'ADMIN') {
    delete result.passwordHash;
    delete result.email; // 或部分隐藏
  }
  
  // CUSTOMER 看不到内部字段
  if (viewerRole === 'CUSTOMER') {
    delete result.createdBy;
    delete result.organizationId;
  }
  
  return result;
}
```

---

## 总结

这个 SSO 系统的核心设计思路：

1. **统一认证入口** - 一次登录，访问所有系统
2. **细粒度权限** - RBAC + 数据权限双层控制
3. **数据隔离** - 通过 Data Scope 自动过滤数据
4. **角色可见性** - 内部角色对外部用户隐藏
5. **可扩展性** - 新系统接入只需配置权限

### 关键技术点

- **JWT Token** 携带完整的权限信息
- **中间件过滤** 在数据层自动应用权限规则
- **审计日志** 记录所有敏感操作
- **会话管理** Redis 缓存 + Token 黑名单

这个设计可以满足你的所有需求，并且具有良好的可扩展性！
