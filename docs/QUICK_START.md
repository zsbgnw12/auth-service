# 快速开始指南

## 1. 安装依赖

```bash
npm install
```

## 2. 配置环境变量

复制示例配置文件：

```bash
cp .env.example .env
```

编辑 `.env` 文件，配置数据库连接和密钥：

```env
DATABASE_URL="postgresql://postgres:password@localhost:5432/auth_db?schema=public"
JWT_SECRET="your-super-secret-key-here"
JWT_REFRESH_SECRET="your-refresh-secret-key-here"
PORT=3000
```

## 3. 数据库设置

### 创建数据库

```bash
# PostgreSQL
createdb auth_db
```

### 运行数据库迁移

```bash
npx prisma generate
npx prisma migrate dev --name init
```

### （可选）打开 Prisma Studio 管理数据

```bash
npx prisma studio
```

## 4. 启动服务

### 开发模式

```bash
npm run start:dev
```

### 生产模式

```bash
npm run build
npm start
```

服务将在 `http://localhost:3000` 启动。

## 5. 测试 API

### 健康检查

```bash
curl http://localhost:3000/api/health
```

### 创建第一个管理员账号

首先需要直接操作数据库创建管理员账号：

```typescript
// 使用 Prisma Studio 或直接 SQL
// 密码: admin123 的哈希值
INSERT INTO engineers (id, username, email, password_hash, level, role, is_active, created_at, updated_at)
VALUES (
  gen_random_uuid(),
  'admin',
  'admin@example.com',
  '$2a$10$YourBcryptHashHere',
  'L3',
  'ADMIN',
  true,
  NOW(),
  NOW()
);
```

或使用 Node.js 脚本：

```javascript
const bcrypt = require('bcryptjs');
const hash = await bcrypt.hash('admin123', 10);
console.log(hash); // 复制这个哈希值到数据库
```

### 管理员登录

```bash
curl -X POST http://localhost:3000/api/auth/staff-login \
  -H "Content-Type: application/json" \
  -d '{
    "username": "admin",
    "password": "admin123"
  }'
```

返回：

```json
{
  "accessToken": "eyJhbGc...",
  "refreshToken": "eyJhbGc...",
  "expiresIn": 900,
  "user": {
    "id": "...",
    "role": "ADMIN",
    "username": "admin",
    "email": "admin@example.com",
    "level": "L3"
  }
}
```

### 使用访问令牌调用受保护接口

```bash
curl -X GET http://localhost:3000/api/auth/profile \
  -H "Authorization: Bearer YOUR_ACCESS_TOKEN"
```

## 6. 创建客户和其他用户

### 创建客户

```bash
curl -X POST http://localhost:3000/api/users/customers \
  -H "Authorization: Bearer YOUR_ACCESS_TOKEN" \
  -H "Content-Type: application/json" \
  -d '{
    "name": "测试客户",
    "tier": "NORMAL"
  }'
```

返回的客户编号（customerCode）可用于登录。

### 客户登录

```bash
curl -X POST http://localhost:3000/api/auth/customer-login \
  -H "Content-Type: application/json" \
  -d '{
    "customerCode": "CUST-12345678"
  }'
```

### 创建工程师

```bash
curl -X POST http://localhost:3000/api/users/engineers \
  -H "Authorization: Bearer YOUR_ADMIN_ACCESS_TOKEN" \
  -H "Content-Type: application/json" \
  -d '{
    "username": "engineer001",
    "email": "engineer@example.com",
    "password": "password123",
    "level": "L2",
    "isAdmin": false
  }'
```

## 7. API 密钥管理

### 创建 API 密钥

```bash
curl -X POST http://localhost:3000/api/api-keys \
  -H "Authorization: Bearer YOUR_ADMIN_ACCESS_TOKEN" \
  -H "Content-Type: application/json" \
  -d '{
    "name": "测试密钥",
    "allowedModules": ["users", "auth"]
  }'
```

⚠️ **重要**: 返回的 `key` 字段只显示一次，请妥善保存！

### 使用 API 密钥调用接口

```bash
curl -X GET http://localhost:3000/api/users/customers \
  -H "X-Api-Key: gd_live_xxxxxxxxxxxxx"
```

## 8. 常见问题

### 数据库连接失败

检查 PostgreSQL 是否运行：

```bash
pg_isready
```

### JWT 密钥未配置

确保 `.env` 文件中配置了 `JWT_SECRET` 和 `JWT_REFRESH_SECRET`。

### 端口占用

修改 `.env` 文件中的 `PORT` 配置。

## 9. 下一步

- 阅读 [API 文档](./docs/API.md)
- 查看 [集成指南](./docs/INTEGRATION.md)
- 配置生产环境部署

## 10. 开发工具

- Prisma Studio: `npx prisma studio`
- 数据库迁移: `npx prisma migrate dev`
- 生成 Prisma Client: `npx prisma generate`
- 查看日志: 服务会在控制台输出详细日志
