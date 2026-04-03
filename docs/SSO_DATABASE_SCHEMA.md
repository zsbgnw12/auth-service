# 数据库 Schema 扩展（SSO 功能）

基于现有的认证服务数据库，添加 SSO 和细粒度权限控制所需的表。

## 扩展的 Prisma Schema

```prisma
// 在现有 schema.prisma 基础上添加以下内容

// ==================== 组织架构 ====================

/// 组织/部门结构
model Organization {
  id          String         @id @default(uuid())
  name        String         // 组织名称
  type        String         @default("DEPARTMENT") // COMPANY, DEPARTMENT, TEAM
  parentId    String?        // 父组织（支持层级）
  parent      Organization?  @relation("OrgHierarchy", fields: [parentId], references: [id])
  children    Organization[] @relation("OrgHierarchy")
  
  // 扩展信息
  description String?
  metadata    Json?          @db.JsonB
  
  // 关联
  users       User[]
  
  isActive    Boolean        @default(true)
  createdBy   String?
  createdAt   DateTime       @default(now())
  updatedAt   DateTime       @updatedAt

  @@index([parentId])
  @@index([type])
  @@map("organizations")
}

// ==================== 扩展用户表 ====================

model User {
  id              String        @id @default(uuid())
  username        String?       @unique
  email           String?       @unique
  passwordHash    String?
  
  // 基础信息
  name            String?
  avatar          String?
  phone           String?
  
  // 角色（扩展）
  role            UserRole      @default(CUSTOMER)
  
  // 组织归属
  organizationId  String?
  organization    Organization? @relation(fields: [organizationId], references: [id])
  
  // 客户特有
  customerCode    String?       @unique
  tier            CustomerTier?
  
  // 工程师特有
  level           EngineerLevel?
  
  // 数据权限范围
  dataScope       DataScope     @default(OWN)
  
  // 可见性控制
  isActive        Boolean       @default(true)
  isVisible       Boolean       @default(true)  // 是否对普通用户可见（DEVOPS 为 false）
  
  // 自定义权限（覆盖角色默认权限）
  customPermissions String[]    @default([])
  
  // 扩展属性
  metadata        Json?         @db.JsonB
  
  // 审计
  createdBy       String?
  createdAt       DateTime      @default(now())
  updatedAt       DateTime      @updatedAt
  lastLoginAt     DateTime?
  
  // 关联
  accessLogs      AccessLog[]
  
  @@index([role])
  @@index([organizationId])
  @@index([isVisible])
  @@index([isActive])
  @@map("users")
}

// 扩展角色枚举
enum UserRole {
  CUSTOMER    // 普通用户/客户
  OPERATOR    // 运营人员
  ENGINEER    // 技术人员
  DEVOPS      // 运管人员（对用户不可见）
  ADMIN       // 管理员
}

// 数据权限范围
enum DataScope {
  ALL             // 所有数据
  OWN             // 仅自己的数据
  OWN_CUSTOMERS   // 自己创建的客户的数据
  ASSIGNED        // 分配给自己的数据
  ORGANIZATION    // 同组织的数据
  NONE            // 无数据访问权限
}

// ==================== 权限管理 ====================

/// 权限定义
model Permission {
  id          String   @id @default(uuid())
  code        String   @unique  // 如：ticket:read:all
  name        String              // 显示名称
  resource    String              // 资源：ticket, ai, cloud, user
  action      String              // 操作：read, write, delete, assign
  scope       String?             // 范围：all, own, assigned
  description String?
  category    String   @default("BUSINESS") // BUSINESS, SYSTEM, ADMIN
  
  // 关联
  roles       RolePermission[]
  
  isActive    Boolean  @default(true)
  createdAt   DateTime @default(now())
  updatedAt   DateTime @updatedAt
  
  @@index([resource])
  @@index([category])
  @@map("permissions")
}

/// 角色权限映射
model RolePermission {
  id           String      @id @default(uuid())
  role         UserRole
  permissionId String
  permission   Permission  @relation(fields: [permissionId], references: [id], onDelete: Cascade)
  
  // 可选：权限过期时间
  expiresAt    DateTime?
  
  createdBy    String?
  createdAt    DateTime    @default(now())
  
  @@unique([role, permissionId])
  @@index([role])
  @@map("role_permissions")
}

// ==================== 系统管理 ====================

/// 系统/应用定义
model System {
  id          String   @id @default(uuid())
  code        String   @unique  // ticket, ai-brain, cloud
  name        String              // 工单系统
  description String?
  url         String              // 系统地址
  iconUrl     String?             // 图标 URL
  
  // 系统类型
  category    String   @default("BUSINESS") // BUSINESS, INTERNAL, ADMIN
  
  // 系统配置
  config      Json?    @db.JsonB
  
  // 状态
  enabled     Boolean  @default(true)
  
  // 关联
  roleAccess  RoleSystemAccess[]
  
  createdBy   String?
  createdAt   DateTime @default(now())
  updatedAt   DateTime @updatedAt
  
  @@index([code])
  @@index([enabled])
  @@map("systems")
}

/// 角色系统访问权限
model RoleSystemAccess {
  id        String        @id @default(uuid())
  role      UserRole
  systemId  String
  system    System        @relation(fields: [systemId], references: [id], onDelete: Cascade)
  
  // 是否默认显示（用户登录后是否展示该系统）
  isDefault Boolean       @default(true)
  
  createdAt DateTime      @default(now())
  
  @@unique([role, systemId])
  @@index([role])
  @@map("role_system_access")
}

// ==================== 数据权限策略 ====================

/// 数据权限策略
model DataScopePolicy {
  id          String    @id @default(uuid())
  role        UserRole  @unique
  scope       DataScope // 该角色的默认数据范围
  description String?
  
  // 策略规则（JSON 格式，可扩展）
  rules       Json?     @db.JsonB
  
  createdAt   DateTime  @default(now())
  updatedAt   DateTime  @updatedAt
  
  @@map("data_scope_policies")
}

// ==================== 会话管理 ====================

/// SSO 会话
model SSOSession {
  id           String   @id @default(uuid())
  userId       String
  sessionId    String   @unique  // 会话 ID
  
  // Token 信息
  accessToken  String   @db.Text
  refreshToken String   @db.Text
  
  // 会话信息
  ipAddress    String?
  userAgent    String?
  fingerprint  String?  // 浏览器指纹
  
  // 访问的系统
  accessedSystems String[] @default([])
  
  // 状态
  isActive     Boolean  @default(true)
  expiresAt    DateTime
  lastActiveAt DateTime @default(now())
  
  createdAt    DateTime @default(now())
  
  @@index([userId])
  @@index([sessionId])
  @@index([isActive])
  @@index([expiresAt])
  @@map("sso_sessions")
}

// ==================== 审计日志 ====================

/// 访问日志
model AccessLog {
  id         String   @id @default(uuid())
  userId     String
  user       User     @relation(fields: [userId], references: [id], onDelete: Cascade)
  userRole   UserRole
  
  // 访问信息
  systemCode String   // 访问的系统
  action     String   // 执行的操作
  resource   String?  // 访问的资源
  resourceId String?  // 资源 ID
  
  // 请求信息
  method     String?  // HTTP 方法
  path       String?  // 请求路径
  ipAddress  String?
  userAgent  String?
  
  // 结果
  success    Boolean
  errorMsg   String?
  responseTime Int?   // 响应时间（毫秒）
  
  // 扩展数据
  metadata   Json?    @db.JsonB
  
  createdAt  DateTime @default(now())
  
  @@index([userId])
  @@index([systemCode])
  @@index([action])
  @@index([success])
  @@index([createdAt])
  @@map("access_logs")
}

/// 敏感操作日志
model SensitiveOperationLog {
  id          String   @id @default(uuid())
  operatorId  String   // 操作者 ID
  operatorRole UserRole
  
  // 操作信息
  operation   String   // 操作类型：CREATE_USER, DELETE_USER, CHANGE_PERMISSION
  targetType  String   // 目标类型：USER, ROLE, PERMISSION
  targetId    String?  // 目标 ID
  
  // 变更信息
  before      Json?    @db.JsonB  // 变更前数据
  after       Json?    @db.JsonB  // 变更后数据
  
  // 审批信息（如需要）
  approvedBy  String?
  approvedAt  DateTime?
  
  ipAddress   String?
  createdAt   DateTime @default(now())
  
  @@index([operatorId])
  @@index([operation])
  @@index([targetType])
  @@index([createdAt])
  @@map("sensitive_operation_logs")
}

// ==================== 系统配置 ====================

/// 系统配置
model SystemConfig {
  id    String @id @default(uuid())
  key   String @unique
  value Json   @db.JsonB
  
  description String?
  category    String  @default("GENERAL") // GENERAL, SECURITY, SSO
  
  updatedBy   String?
  updatedAt   DateTime @updatedAt
  createdAt   DateTime @default(now())
  
  @@index([category])
  @@map("system_configs")
}
```

---

## 数据迁移脚本

### 1. 初始化权限数据

```typescript
// prisma/seeds/permissions.ts
import { PrismaClient } from '@prisma/client';

const prisma = new PrismaClient();

const PERMISSIONS = [
  // 工单系统
  { code: 'ticket:read:all', name: '查看所有工单', resource: 'ticket', action: 'read', scope: 'all' },
  { code: 'ticket:read:own', name: '查看自己的工单', resource: 'ticket', action: 'read', scope: 'own' },
  { code: 'ticket:read:assigned', name: '查看分配的工单', resource: 'ticket', action: 'read', scope: 'assigned' },
  { code: 'ticket:write:own', name: '创建/编辑自己的工单', resource: 'ticket', action: 'write', scope: 'own' },
  { code: 'ticket:assign', name: '分配工单', resource: 'ticket', action: 'assign', scope: null },
  { code: 'ticket:close', name: '关闭工单', resource: 'ticket', action: 'close', scope: null },
  
  // AI 大脑
  { code: 'ai:read', name: '使用 AI 功能', resource: 'ai', action: 'read', scope: null },
  { code: 'ai:admin', name: '管理 AI 配置', resource: 'ai', action: 'admin', scope: null },
  
  // 云管平台
  { code: 'cloud:read:all', name: '查看所有云资源', resource: 'cloud', action: 'read', scope: 'all' },
  { code: 'cloud:read:own', name: '查看部分云资源', resource: 'cloud', action: 'read', scope: 'own' },
  { code: 'cloud:write', name: '管理云资源', resource: 'cloud', action: 'write', scope: null },
  { code: 'cloud:monitor', name: '监控系统', resource: 'cloud', action: 'monitor', scope: null },
  
  // 客户管理
  { code: 'customer:read:all', name: '查看所有客户', resource: 'customer', action: 'read', scope: 'all' },
  { code: 'customer:read:own', name: '查看自己的客户', resource: 'customer', action: 'read', scope: 'own' },
  { code: 'customer:write', name: '管理客户', resource: 'customer', action: 'write', scope: null },
  
  // 用户管理
  { code: 'user:read', name: '查看用户', resource: 'user', action: 'read', scope: null },
  { code: 'user:write', name: '管理用户', resource: 'user', action: 'write', scope: null },
];

async function seedPermissions() {
  console.log('开始初始化权限...');
  
  for (const perm of PERMISSIONS) {
    await prisma.permission.upsert({
      where: { code: perm.code },
      update: {},
      create: perm,
    });
  }
  
  console.log('权限初始化完成！');
}

seedPermissions()
  .catch(console.error)
  .finally(() => prisma.$disconnect());
```

### 2. 初始化系统数据

```typescript
// prisma/seeds/systems.ts
import { PrismaClient } from '@prisma/client';

const prisma = new PrismaClient();

const SYSTEMS = [
  {
    code: 'ticket',
    name: '工单系统',
    description: '技术支持工单管理',
    url: 'https://ticket.example.com',
    iconUrl: '/icons/ticket.svg',
    category: 'BUSINESS',
  },
  {
    code: 'ai-brain',
    name: 'AI 大脑',
    description: '智能助手和知识库',
    url: 'https://ai.example.com',
    iconUrl: '/icons/ai.svg',
    category: 'BUSINESS',
  },
  {
    code: 'cloud',
    name: '云管平台',
    description: '云资源管理',
    url: 'https://cloud.example.com',
    iconUrl: '/icons/cloud.svg',
    category: 'INTERNAL',
  },
];

async function seedSystems() {
  console.log('开始初始化系统...');
  
  for (const sys of SYSTEMS) {
    await prisma.system.upsert({
      where: { code: sys.code },
      update: {},
      create: sys,
    });
  }
  
  console.log('系统初始化完成！');
}

seedSystems()
  .catch(console.error)
  .finally(() => prisma.$disconnect());
```

### 3. 初始化角色权限映射

```typescript
// prisma/seeds/role-permissions.ts
import { PrismaClient } from '@prisma/client';

const prisma = new PrismaClient();

const ROLE_PERMISSION_MAPPING = {
  CUSTOMER: [
    'ticket:read:own',
    'ticket:write:own',
  ],
  
  OPERATOR: [
    'ticket:read:all',
    'ticket:assign',
    'ticket:close',
    'ai:read',
    'customer:read:own',
    'customer:write',
  ],
  
  ENGINEER: [
    'ticket:read:assigned',
    'cloud:read:own',
  ],
  
  DEVOPS: [
    'cloud:read:all',
    'cloud:write',
    'cloud:monitor',
    'ticket:read:all',
  ],
  
  ADMIN: [
    // 管理员通过代码逻辑拥有所有权限，无需数据库配置
  ],
};

async function seedRolePermissions() {
  console.log('开始初始化角色权限映射...');
  
  for (const [role, permCodes] of Object.entries(ROLE_PERMISSION_MAPPING)) {
    for (const code of permCodes) {
      const permission = await prisma.permission.findUnique({
        where: { code },
      });
      
      if (permission) {
        await prisma.rolePermission.upsert({
          where: {
            role_permissionId: {
              role: role as any,
              permissionId: permission.id,
            },
          },
          update: {},
          create: {
            role: role as any,
            permissionId: permission.id,
          },
        });
      }
    }
  }
  
  console.log('角色权限映射初始化完成！');
}

seedRolePermissions()
  .catch(console.error)
  .finally(() => prisma.$disconnect());
```

---

## 运行迁移

```bash
# 1. 生成迁移文件
npx prisma migrate dev --name add_sso_features

# 2. 应用迁移
npx prisma migrate deploy

# 3. 运行种子数据
npx ts-node prisma/seeds/permissions.ts
npx ts-node prisma/seeds/systems.ts
npx ts-node prisma/seeds/role-permissions.ts
```

这个扩展的数据库 Schema 为 SSO 系统提供了完整的数据支撑！
