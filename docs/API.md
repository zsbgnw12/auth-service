# API 接口文档

## 基础信息

- **Base URL**: `http://localhost:3000/api`
- **认证方式**: Bearer Token (JWT) 或 API Key (Header: `X-Api-Key`)
- **Content-Type**: `application/json`

---

## 认证接口

### 1. 客户登录

客户使用客户编号登录（无需密码）。

```http
POST /auth/customer-login
Content-Type: application/json

{
  "customerCode": "CUST-12345678"
}
```

**响应**:

```json
{
  "accessToken": "eyJhbGc...",
  "refreshToken": "eyJhbGc...",
  "expiresIn": 900,
  "user": {
    "id": "uuid",
    "role": "CUSTOMER",
    "name": "客户名称",
    "customerCode": "CUST-12345678",
    "tier": "NORMAL"
  }
}
```

### 2. 员工登录

工程师和运营使用用户名密码登录。

```http
POST /auth/staff-login
Content-Type: application/json

{
  "username": "engineer001",
  "password": "password123"
}
```

**响应**:

```json
{
  "accessToken": "eyJhbGc...",
  "refreshToken": "eyJhbGc...",
  "expiresIn": 900,
  "user": {
    "id": "uuid",
    "role": "ENGINEER",
    "username": "engineer001",
    "email": "engineer@example.com",
    "level": "L2"
  }
}
```

### 3. 刷新令牌

Access Token 过期后使用 Refresh Token 获取新令牌。

```http
POST /auth/refresh
Content-Type: application/json

{
  "refreshToken": "eyJhbGc..."
}
```

### 4. 登出

撤销 Refresh Token。

```http
POST /auth/logout
Content-Type: application/json

{
  "refreshToken": "eyJhbGc..."
}
```

### 5. 获取当前用户信息

```http
GET /auth/profile
Authorization: Bearer YOUR_ACCESS_TOKEN
```

---

## 用户管理接口

### 1. 创建客户

**权限**: ADMIN, OPERATOR

```http
POST /users/customers
Authorization: Bearer YOUR_ACCESS_TOKEN
Content-Type: application/json

{
  "name": "测试客户",
  "tier": "NORMAL"  // NORMAL | KEY | EXCLUSIVE
}
```

**响应**:

```json
{
  "id": "uuid",
  "customerCode": "CUST-12345678",
  "name": "测试客户",
  "tier": "NORMAL",
  "createdAt": "2026-04-03T10:00:00Z"
}
```

### 2. 创建工程师

**权限**: ADMIN

```http
POST /users/engineers
Authorization: Bearer YOUR_ACCESS_TOKEN
Content-Type: application/json

{
  "username": "engineer001",
  "email": "engineer@example.com",
  "password": "password123",
  "level": "L2",  // L1 | L2 | L3
  "isAdmin": false
}
```

### 3. 创建运营

**权限**: ADMIN

```http
POST /users/operators
Authorization: Bearer YOUR_ACCESS_TOKEN
Content-Type: application/json

{
  "username": "operator001",
  "email": "operator@example.com",
  "password": "password123"
}
```

### 4. 修改密码

**权限**: 所有认证用户

```http
PATCH /users/password
Authorization: Bearer YOUR_ACCESS_TOKEN
Content-Type: application/json

{
  "oldPassword": "old123",
  "newPassword": "new123"
}
```

### 5. 列出所有客户

**权限**: ADMIN, OPERATOR

```http
GET /users/customers
Authorization: Bearer YOUR_ACCESS_TOKEN
```

### 6. 列出所有工程师

**权限**: ADMIN

```http
GET /users/engineers
Authorization: Bearer YOUR_ACCESS_TOKEN
```

### 7. 列出所有运营

**权限**: ADMIN

```http
GET /users/operators
Authorization: Bearer YOUR_ACCESS_TOKEN
```

### 8. 更新用户状态

**权限**: ADMIN

```http
PATCH /users/:role/:id
Authorization: Bearer YOUR_ACCESS_TOKEN
Content-Type: application/json

{
  "email": "newemail@example.com",
  "isActive": false
}
```

---

## API 密钥管理

### 1. 列出所有 API 密钥

**权限**: ADMIN

```http
GET /api-keys
Authorization: Bearer YOUR_ACCESS_TOKEN
```

### 2. 创建 API 密钥

**权限**: ADMIN

```http
POST /api-keys
Authorization: Bearer YOUR_ACCESS_TOKEN
Content-Type: application/json

{
  "name": "测试密钥",
  "allowedModules": ["users", "auth"],
  "expiresAt": "2027-12-31T23:59:59Z"  // 可选
}
```

**响应**:

```json
{
  "id": "uuid",
  "name": "测试密钥",
  "keyPrefix": "gd_live_xxxxxxxx",
  "allowedModules": ["users", "auth"],
  "enabled": true,
  "createdAt": "2026-04-03T10:00:00Z",
  "expiresAt": "2027-12-31T23:59:59Z",
  "key": "gd_live_xxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxx"
}
```

⚠️ **重要**: `key` 字段仅在创建时返回一次，请妥善保存！

### 3. 更新 API 密钥

**权限**: ADMIN

```http
PATCH /api-keys/:id
Authorization: Bearer YOUR_ACCESS_TOKEN
Content-Type: application/json

{
  "name": "新名称",
  "allowedModules": ["users"],
  "enabled": false
}
```

### 4. 删除 API 密钥

**权限**: ADMIN

```http
DELETE /api-keys/:id
Authorization: Bearer YOUR_ACCESS_TOKEN
```

---

## 健康检查

```http
GET /health
```

**响应**:

```json
{
  "status": "ok",
  "timestamp": "2026-04-03T10:00:00Z",
  "database": "connected",
  "service": "auth-service",
  "version": "1.0.0"
}
```

---

## 错误响应

所有错误响应遵循统一格式：

```json
{
  "statusCode": 401,
  "message": "无效的认证令牌",
  "error": "Unauthorized"
}
```

### 常见错误码

- **400**: 请求参数错误
- **401**: 未认证或令牌无效
- **403**: 权限不足
- **404**: 资源不存在
- **409**: 冲突（如用户名已存在）
- **500**: 服务器内部错误

---

## 使用示例

### JavaScript / TypeScript

```typescript
// 客户登录
const response = await fetch('http://localhost:3000/api/auth/customer-login', {
  method: 'POST',
  headers: { 'Content-Type': 'application/json' },
  body: JSON.stringify({ customerCode: 'CUST-12345678' }),
});

const { accessToken, user } = await response.json();

// 使用 Access Token 调用受保护接口
const profile = await fetch('http://localhost:3000/api/auth/profile', {
  headers: { 'Authorization': `Bearer ${accessToken}` },
});
```

### cURL

```bash
# 登录
curl -X POST http://localhost:3000/api/auth/staff-login \
  -H "Content-Type: application/json" \
  -d '{"username":"admin","password":"admin123"}'

# 使用 API 密钥
curl -X GET http://localhost:3000/api/users/customers \
  -H "X-Api-Key: gd_live_xxxxxxxxxxxxx"
```
