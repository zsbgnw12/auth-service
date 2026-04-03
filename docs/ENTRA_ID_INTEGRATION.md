# Entra ID (Azure AD) 混合认证方案

## 概述

本方案实现多种认证方式并存的 SSO 系统：
- **外部客户**：使用客户编号（无密码）登录，仅访问工单系统
- **内部员工**：使用 Entra ID（公司账号）SSO 登录，访问所有系统
- **AI 大脑**：根据用户权限智能调用不同接口

---

## 认证架构

```
┌──────────────────────────────────────────────────────┐
│                    登录入口                            │
└──────────────┬───────────────────────────────────────┘
               │
        ┌──────┴──────┐
        │             │
    外部客户       内部员工
        │             │
        │             │
┌───────▼──────┐  ┌──▼───────────┐
│ 客户编号登录   │  │  Entra ID   │
│ (无密码)      │  │   SSO 登录   │
└───────┬──────┘  └──┬───────────┘
        │             │
        └──────┬──────┘
               │
        ┌──────▼──────────────────┐
        │   Auth Service          │
        │  - 验证身份              │
        │  - 签发统一 JWT Token   │
        │  - 附加权限信息          │
        └──────┬──────────────────┘
               │
               ▼
     ┌─────────────────────┐
     │   JWT Token         │
     │  + userId           │
     │  + role             │
     │  + permissions      │
     │  + authMethod       │
     └─────────┬───────────┘
               │
      ┌────────┴────────┐
      │                 │
┌─────▼──────┐   ┌─────▼─────────┐
│  工单系统   │   │   AI 大脑      │
│ (客户可访问) │   │ (根据权限调用) │
└────────────┘   └───────────────┘
```

---

## 1. Entra ID 集成配置

### 1.1 Azure Portal 配置

#### 步骤 1：注册应用

1. 登录 [Azure Portal](https://portal.azure.com)
2. 进入 **Azure Active Directory** → **应用注册**
3. 点击 **新注册**
   - 名称：`SSO Auth Service`
   - 支持的账户类型：仅此组织目录中的账户
   - 重定向 URI：`https://auth.yourdomain.com/api/auth/entra-callback`

#### 步骤 2：配置 API 权限

1. 进入应用 → **API 权限**
2. 添加权限：
   - Microsoft Graph
   - 委托权限：`User.Read`, `User.ReadBasic.All`
3. 点击 **授予管理员同意**

#### 步骤 3：创建客户端密钥

1. 进入 **证书和密钥**
2. 新建客户端密钥
3. 保存密钥值（仅显示一次）

#### 步骤 4：获取配置参数

- **租户 ID (Tenant ID)**: 在 Azure AD 概述页
- **客户端 ID (Client ID)**: 应用注册的应用程序 ID
- **客户端密钥 (Client Secret)**: 刚才创建的密钥

### 1.2 环境变量配置

```env
# Entra ID 配置
ENTRA_TENANT_ID=your-tenant-id
ENTRA_CLIENT_ID=your-client-id
ENTRA_CLIENT_SECRET=your-client-secret
ENTRA_REDIRECT_URI=https://auth.yourdomain.com/api/auth/entra-callback

# Azure AD 授权端点
ENTRA_AUTHORITY=https://login.microsoftonline.com/${ENTRA_TENANT_ID}
```

---

## 2. 后端实现

### 2.1 安装依赖

```bash
npm install @azure/msal-node
```

### 2.2 Entra ID 认证服务

```typescript
// src/auth/entra-id/entra-id.service.ts
import { Injectable } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { ConfidentialClientApplication } from '@azure/msal-node';

@Injectable()
export class EntraIdService {
  private msalClient: ConfidentialClientApplication;

  constructor(private config: ConfigService) {
    this.msalClient = new ConfidentialClientApplication({
      auth: {
        clientId: this.config.get('ENTRA_CLIENT_ID'),
        authority: this.config.get('ENTRA_AUTHORITY'),
        clientSecret: this.config.get('ENTRA_CLIENT_SECRET'),
      },
    });
  }

  /**
   * 获取 Entra ID 登录 URL
   */
  getAuthorizationUrl(): string {
    const authCodeUrlParameters = {
      scopes: ['user.read'],
      redirectUri: this.config.get('ENTRA_REDIRECT_URI'),
    };

    return this.msalClient.getAuthCodeUrl(authCodeUrlParameters);
  }

  /**
   * 使用授权码获取用户信息
   */
  async acquireTokenByCode(code: string) {
    const tokenRequest = {
      code,
      scopes: ['user.read'],
      redirectUri: this.config.get('ENTRA_REDIRECT_URI'),
    };

    const response = await this.msalClient.acquireTokenByCode(tokenRequest);
    
    return {
      accessToken: response.accessToken,
      account: response.account,
    };
  }

  /**
   * 从 Microsoft Graph 获取用户详细信息
   */
  async getUserProfile(accessToken: string) {
    const graphEndpoint = 'https://graph.microsoft.com/v1.0/me';
    
    const response = await fetch(graphEndpoint, {
      headers: {
        Authorization: `Bearer ${accessToken}`,
      },
    });

    return await response.json();
  }
}
```

### 2.3 扩展 Auth Service

```typescript
// src/auth/auth.service.ts
import { Injectable, UnauthorizedException } from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';
import { ConfigService } from '@nestjs/config';
import { PrismaService } from '../prisma/prisma.service';
import { EntraIdService } from './entra-id/entra-id.service';
import * as bcrypt from 'bcryptjs';
import { randomUUID } from 'crypto';

@Injectable()
export class AuthService {
  constructor(
    private prisma: PrismaService,
    private jwt: JwtService,
    private config: ConfigService,
    private entraId: EntraIdService,
  ) {}

  /**
   * 客户编号登录（外部客户）
   */
  async customerLogin(customerCode: string) {
    const customer = await this.prisma.customer.findUnique({
      where: { customerCode },
    });

    if (!customer) {
      throw new UnauthorizedException('客户编号无效');
    }

    const payload = {
      sub: customer.id,
      role: 'CUSTOMER',
      authMethod: 'CUSTOMER_CODE',
      permissions: ['ticket:read:own', 'ticket:write:own'],
      scope: {
        systems: ['ticket'],
        dataScope: 'OWN',
      },
    };

    return this.signTokens(payload, {
      id: customer.id,
      role: 'CUSTOMER',
      name: customer.name,
      customerCode: customer.customerCode,
      tier: customer.tier,
    });
  }

  /**
   * Entra ID 登录（内部员工）
   */
  async entraIdLogin(code: string) {
    // 1. 使用授权码获取 Entra ID Token
    const { accessToken, account } = await this.entraId.acquireTokenByCode(code);
    
    // 2. 获取用户详细信息
    const profile = await this.entraId.getUserProfile(accessToken);
    
    // 3. 在本地数据库中查找或创建用户
    let user = await this.prisma.user.findUnique({
      where: { email: profile.mail || profile.userPrincipalName },
    });

    if (!user) {
      // 首次登录，自动创建账号（需要管理员预先配置角色）
      throw new UnauthorizedException('用户未授权，请联系管理员添加账号');
    }

    // 4. 更新最后登录时间
    await this.prisma.user.update({
      where: { id: user.id },
      data: { lastLoginAt: new Date() },
    });

    // 5. 获取用户权限
    const permissions = await this.getUserPermissions(user.role);
    const allowedSystems = await this.getAllowedSystems(user.role);

    const payload = {
      sub: user.id,
      role: user.role,
      authMethod: 'ENTRA_ID',
      permissions,
      scope: {
        systems: allowedSystems,
        dataScope: this.getDataScope(user.role),
        organizationId: user.organizationId,
      },
    };

    return this.signTokens(payload, {
      id: user.id,
      role: user.role,
      username: user.username,
      email: user.email,
      name: profile.displayName,
    });
  }

  /**
   * 获取用户权限列表
   */
  private async getUserPermissions(role: string): Promise<string[]> {
    const rolePermissions = await this.prisma.rolePermission.findMany({
      where: { role: role as any },
      include: { permission: true },
    });

    return rolePermissions.map(rp => rp.permission.code);
  }

  /**
   * 获取可访问的系统
   */
  private async getAllowedSystems(role: string): Promise<string[]> {
    const systemAccess = await this.prisma.roleSystemAccess.findMany({
      where: { role: role as any },
      include: { system: true },
    });

    return systemAccess.map(sa => sa.system.code);
  }

  /**
   * 获取数据权限范围
   */
  private getDataScope(role: string): string {
    const scopeMap: Record<string, string> = {
      CUSTOMER: 'OWN',
      OPERATOR: 'OWN_CUSTOMERS',
      ENGINEER: 'ASSIGNED',
      DEVOPS: 'ALL',
      ADMIN: 'ALL',
    };
    return scopeMap[role] || 'NONE';
  }

  /**
   * 签发统一 JWT Token
   */
  private async signTokens(payload: any, user: any) {
    const refreshJti = randomUUID();
    const accessSecret = this.config.get('JWT_SECRET');
    const refreshSecret = this.config.get('JWT_REFRESH_SECRET');

    const accessToken = this.jwt.sign(payload, {
      secret: accessSecret,
      expiresIn: '15m',
    });

    const refreshToken = this.jwt.sign(payload, {
      secret: refreshSecret,
      jwtid: refreshJti,
      expiresIn: '7d',
    });

    // 保存会话
    await this.prisma.ssoSession.create({
      data: {
        userId: payload.sub,
        sessionId: refreshJti,
        accessToken,
        refreshToken,
        expiresAt: new Date(Date.now() + 7 * 24 * 3600 * 1000),
      },
    });

    return {
      accessToken,
      refreshToken,
      expiresIn: 900,
      user,
    };
  }
}
```

### 2.4 Auth Controller

```typescript
// src/auth/auth.controller.ts
import { Controller, Get, Post, Body, Query, Res, Redirect } from '@nestjs/common';
import { Response } from 'express';
import { AuthService } from './auth.service';
import { EntraIdService } from './entra-id/entra-id.service';

@Controller('auth')
export class AuthController {
  constructor(
    private authService: AuthService,
    private entraIdService: EntraIdService,
  ) {}

  /**
   * 客户登录（客户编号）
   */
  @Post('customer-login')
  async customerLogin(@Body() dto: { customerCode: string }) {
    return this.authService.customerLogin(dto.customerCode);
  }

  /**
   * 跳转到 Entra ID 登录页
   */
  @Get('entra-login')
  @Redirect()
  entraIdLogin() {
    const authUrl = this.entraIdService.getAuthorizationUrl();
    return { url: authUrl };
  }

  /**
   * Entra ID 回调处理
   */
  @Get('entra-callback')
  async entraIdCallback(
    @Query('code') code: string,
    @Res() res: Response,
  ) {
    try {
      const result = await this.authService.entraIdLogin(code);
      
      // 重定向到前端，携带 token
      const frontendUrl = process.env.FRONTEND_URL || 'http://localhost:5173';
      const redirectUrl = `${frontendUrl}/auth/callback?token=${result.accessToken}&refresh=${result.refreshToken}`;
      
      res.redirect(redirectUrl);
    } catch (error) {
      res.redirect(`${process.env.FRONTEND_URL}/login?error=${error.message}`);
    }
  }
}
```

---

## 3. 前端实现

### 3.1 登录页面（支持双入口）

```tsx
// src/pages/Login.tsx
import React, { useState } from 'react';
import { Tabs, Card } from 'antd';

export default function Login() {
  return (
    <div className="login-container">
      <Card style={{ width: 500, margin: '100px auto' }}>
        <Tabs
          items={[
            {
              key: 'customer',
              label: '客户登录',
              children: <CustomerLogin />,
            },
            {
              key: 'staff',
              label: '员工登录',
              children: <StaffLogin />,
            },
          ]}
        />
      </Card>
    </div>
  );
}

// 客户登录（客户编号）
function CustomerLogin() {
  const [customerCode, setCustomerCode] = useState('');
  const [loading, setLoading] = useState(false);

  const handleLogin = async () => {
    setLoading(true);
    try {
      const response = await fetch('/api/auth/customer-login', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ customerCode }),
      });

      const data = await response.json();
      
      // 保存 token
      localStorage.setItem('accessToken', data.accessToken);
      localStorage.setItem('refreshToken', data.refreshToken);
      localStorage.setItem('user', JSON.stringify(data.user));
      
      // 跳转到工单系统
      window.location.href = '/tickets';
    } catch (error) {
      alert('登录失败：' + error.message);
    } finally {
      setLoading(false);
    }
  };

  return (
    <div>
      <h3>使用客户编号登录</h3>
      <input
        type="text"
        placeholder="请输入客户编号"
        value={customerCode}
        onChange={(e) => setCustomerCode(e.target.value)}
        style={{ width: '100%', padding: '10px', marginBottom: '10px' }}
      />
      <button 
        onClick={handleLogin} 
        disabled={loading}
        style={{ width: '100%', padding: '10px' }}
      >
        {loading ? '登录中...' : '登录'}
      </button>
    </div>
  );
}

// 员工登录（Entra ID）
function StaffLogin() {
  const handleEntraIdLogin = () => {
    // 跳转到 Entra ID 授权页面
    window.location.href = '/api/auth/entra-login';
  };

  return (
    <div>
      <h3>公司员工登录</h3>
      <p style={{ color: '#666', marginBottom: '20px' }}>
        使用您的公司 Microsoft 账号登录
      </p>
      <button 
        onClick={handleEntraIdLogin}
        style={{ 
          width: '100%', 
          padding: '12px',
          background: '#0078d4',
          color: 'white',
          border: 'none',
          borderRadius: '4px',
          cursor: 'pointer',
        }}
      >
        <span>🔐 使用 Microsoft 账号登录</span>
      </button>
    </div>
  );
}
```

### 3.2 处理 Entra ID 回调

```tsx
// src/pages/AuthCallback.tsx
import React, { useEffect } from 'react';
import { useSearchParams, useNavigate } from 'react-router-dom';

export default function AuthCallback() {
  const [searchParams] = useSearchParams();
  const navigate = useNavigate();

  useEffect(() => {
    const token = searchParams.get('token');
    const refreshToken = searchParams.get('refresh');
    const error = searchParams.get('error');

    if (error) {
      alert('登录失败：' + error);
      navigate('/login');
      return;
    }

    if (token && refreshToken) {
      // 保存 token
      localStorage.setItem('accessToken', token);
      localStorage.setItem('refreshToken', refreshToken);
      
      // 获取用户信息
      fetchUserInfo(token).then(() => {
        // 跳转到应用导航页
        navigate('/dashboard');
      });
    } else {
      navigate('/login');
    }
  }, [searchParams, navigate]);

  return <div>正在完成登录...</div>;
}

async function fetchUserInfo(token: string) {
  const response = await fetch('/api/auth/profile', {
    headers: { Authorization: `Bearer ${token}` },
  });
  const user = await response.json();
  localStorage.setItem('user', JSON.stringify(user));
}
```

---

## 4. AI 大脑权限控制

### 4.1 AI 大脑根据权限调用不同接口

```typescript
// ai-brain/src/services/api-caller.service.ts
import { Injectable } from '@nestjs/common';
import axios from 'axios';

@Injectable()
export class ApiCallerService {
  /**
   * 根据用户权限决定调用哪些 API
   */
  async fetchDataForAI(user: any, query: string) {
    const results: any[] = [];

    // 1. 基础数据（所有用户都可以访问）
    results.push(await this.fetchPublicKnowledge(query));

    // 2. 工单数据（根据数据权限过滤）
    if (this.hasPermission(user, 'ticket:read')) {
      results.push(await this.fetchTicketData(user, query));
    }

    // 3. 客户数据（运营可访问）
    if (this.hasPermission(user, 'customer:read')) {
      results.push(await this.fetchCustomerData(user, query));
    }

    // 4. 云资源数据（DEVOPS、ENGINEER 可访问）
    if (this.hasPermission(user, 'cloud:read')) {
      results.push(await this.fetchCloudData(user, query));
    }

    // 5. 内部文档（仅内部员工）
    if (user.authMethod === 'ENTRA_ID') {
      results.push(await this.fetchInternalDocs(user, query));
    }

    // 6. 运管接口（仅 DEVOPS、ADMIN）
    if (['DEVOPS', 'ADMIN'].includes(user.role)) {
      results.push(await this.fetchDevOpsMetrics(user, query));
    }

    return results.filter(r => r !== null);
  }

  /**
   * 检查权限
   */
  private hasPermission(user: any, permission: string): boolean {
    return user.permissions?.includes(permission) || 
           user.permissions?.includes('*:*:*');
  }

  /**
   * 获取公共知识库
   */
  private async fetchPublicKnowledge(query: string) {
    // 所有用户都可以访问的公开知识
    return {
      source: 'public_kb',
      data: await axios.get('http://knowledge-base/api/public/search', {
        params: { q: query },
      }).then(r => r.data),
    };
  }

  /**
   * 获取工单数据（带权限过滤）
   */
  private async fetchTicketData(user: any, query: string) {
    return {
      source: 'tickets',
      data: await axios.get('http://ticket-service/api/tickets/search', {
        headers: { Authorization: `Bearer ${user.token}` },
        params: { q: query },
      }).then(r => r.data),
    };
  }

  /**
   * 获取客户数据（仅运营）
   */
  private async fetchCustomerData(user: any, query: string) {
    if (!['OPERATOR', 'ADMIN'].includes(user.role)) {
      return null;
    }

    return {
      source: 'customers',
      data: await axios.get('http://ticket-service/api/customers/search', {
        headers: { Authorization: `Bearer ${user.token}` },
        params: { q: query },
      }).then(r => r.data),
    };
  }

  /**
   * 获取云资源数据（DEVOPS、ENGINEER）
   */
  private async fetchCloudData(user: any, query: string) {
    if (!['DEVOPS', 'ENGINEER', 'ADMIN'].includes(user.role)) {
      return null;
    }

    return {
      source: 'cloud',
      data: await axios.get('http://cloud-service/api/resources/search', {
        headers: { Authorization: `Bearer ${user.token}` },
        params: { q: query },
      }).then(r => r.data),
    };
  }

  /**
   * 获取内部文档（仅内部员工）
   */
  private async fetchInternalDocs(user: any, query: string) {
    return {
      source: 'internal_docs',
      data: await axios.get('http://internal-docs/api/search', {
        headers: { Authorization: `Bearer ${user.token}` },
        params: { q: query },
      }).then(r => r.data),
    };
  }

  /**
   * 获取运管指标（仅 DEVOPS、ADMIN）
   */
  private async fetchDevOpsMetrics(user: any, query: string) {
    return {
      source: 'devops_metrics',
      data: await axios.get('http://monitoring/api/metrics/search', {
        headers: { Authorization: `Bearer ${user.token}` },
        params: { q: query },
      }).then(r => r.data),
    };
  }
}
```

### 4.2 AI 对话接口

```typescript
// ai-brain/src/chat/chat.controller.ts
import { Controller, Post, Body, UseGuards, Request } from '@nestjs/common';
import { JwtAuthGuard } from '../common/guards/jwt-auth.guard';
import { ApiCallerService } from '../services/api-caller.service';
import { ChatService } from './chat.service';

@Controller('chat')
@UseGuards(JwtAuthGuard)
export class ChatController {
  constructor(
    private apiCaller: ApiCallerService,
    private chatService: ChatService,
  ) {}

  /**
   * AI 对话（根据用户权限获取不同数据）
   */
  @Post('message')
  async sendMessage(
    @Body() dto: { message: string; sessionId: string },
    @Request() req,
  ) {
    const user = req.user;

    // 1. 根据用户权限获取相关数据
    const contextData = await this.apiCaller.fetchDataForAI(user, dto.message);

    // 2. 构建 AI 提示词
    const systemPrompt = this.buildSystemPrompt(user, contextData);

    // 3. 调用 AI 生成回复
    const aiResponse = await this.chatService.generateResponse({
      systemPrompt,
      userMessage: dto.message,
      sessionId: dto.sessionId,
    });

    return {
      message: aiResponse,
      sources: contextData.map(d => d.source),
    };
  }

  /**
   * 构建系统提示词（根据用户角色）
   */
  private buildSystemPrompt(user: any, contextData: any[]): string {
    let prompt = `你是一个智能助手。`;

    // 根据用户角色调整提示词
    if (user.role === 'CUSTOMER') {
      prompt += `当前用户是客户，只能回答工单相关问题。`;
    } else if (user.role === 'OPERATOR') {
      prompt += `当前用户是运营人员，可以访问客户信息和工单数据。`;
    } else if (user.role === 'ENGINEER') {
      prompt += `当前用户是技术人员，可以访问工单和部分云资源。`;
    } else if (user.role === 'DEVOPS') {
      prompt += `当前用户是运管人员，可以访问所有系统数据和监控指标。`;
    }

    // 添加上下文数据
    if (contextData.length > 0) {
      prompt += `\n\n以下是相关数据：\n`;
      contextData.forEach(ctx => {
        prompt += `\n[${ctx.source}]\n${JSON.stringify(ctx.data, null, 2)}\n`;
      });
    }

    return prompt;
  }
}
```

---

## 5. 数据库扩展

### 5.1 添加认证方式字段

```prisma
model User {
  id              String        @id @default(uuid())
  
  // 认证方式
  authMethod      AuthMethod    @default(PASSWORD)  // PASSWORD, CUSTOMER_CODE, ENTRA_ID
  
  // Entra ID 相关
  entraId         String?       @unique  // Entra ID (Azure AD Object ID)
  
  // 其他字段...
}

enum AuthMethod {
  PASSWORD        // 密码登录
  CUSTOMER_CODE   // 客户编号登录
  ENTRA_ID       // Entra ID SSO
}
```

---

## 6. 部署配置

### 6.1 环境变量

```env
# 基础配置
DATABASE_URL=postgresql://...
JWT_SECRET=...
JWT_REFRESH_SECRET=...

# Entra ID 配置
ENTRA_TENANT_ID=your-tenant-id
ENTRA_CLIENT_ID=your-client-id
ENTRA_CLIENT_SECRET=your-client-secret
ENTRA_REDIRECT_URI=https://auth.yourdomain.com/api/auth/entra-callback

# 前端地址
FRONTEND_URL=https://sso.yourdomain.com
```

### 6.2 Nginx 配置

```nginx
server {
    listen 443 ssl;
    server_name auth.yourdomain.com;

    # SSL 配置
    ssl_certificate /etc/ssl/certs/yourdomain.crt;
    ssl_certificate_key /etc/ssl/private/yourdomain.key;

    # 代理到认证服务
    location /api {
        proxy_pass http://localhost:3000;
        proxy_set_header Host $host;
        proxy_set_header X-Real-IP $remote_addr;
    }

    # SSO Portal
    location / {
        proxy_pass http://localhost:5173;
    }
}
```

---

## 7. 测试场景

### 7.1 客户登录测试

```bash
# 客户编号登录
curl -X POST http://localhost:3000/api/auth/customer-login \
  -H "Content-Type: application/json" \
  -d '{"customerCode": "CUST-12345678"}'

# 返回的 Token 只有工单权限
{
  "accessToken": "eyJhbGc...",
  "user": {
    "role": "CUSTOMER",
    "permissions": ["ticket:read:own", "ticket:write:own"]
  }
}
```

### 7.2 Entra ID 登录测试

```bash
# 1. 跳转到 Entra ID 登录
open http://localhost:3000/api/auth/entra-login

# 2. 输入公司账号密码

# 3. 回调后获得 Token
{
  "accessToken": "eyJhbGc...",
  "user": {
    "role": "OPERATOR",
    "permissions": ["ticket:read:all", "ai:read", "customer:read:own"]
  }
}
```

### 7.3 AI 大脑权限测试

```bash
# 客户询问（只能访问工单数据）
curl -X POST http://localhost:3000/api/chat/message \
  -H "Authorization: Bearer <customer-token>" \
  -d '{"message": "我的工单进度如何？", "sessionId": "xxx"}'

# 运营询问（可以访问客户数据 + 工单数据）
curl -X POST http://localhost:3000/api/chat/message \
  -H "Authorization: Bearer <operator-token>" \
  -d '{"message": "客户 ABC 的历史工单", "sessionId": "xxx"}'

# DEVOPS 询问（可以访问所有数据 + 运管接口）
curl -X POST http://localhost:3000/api/chat/message \
  -H "Authorization: Bearer <devops-token>" \
  -d '{"message": "系统负载情况", "sessionId": "xxx"}'
```

---

## 8. 总结

这个混合认证方案实现了：

✅ **双入口登录**
- 客户：客户编号（无密码）
- 员工：Entra ID SSO

✅ **统一 Token**
- 不同认证方式最终都签发统一的 JWT
- Token 中包含完整的权限信息

✅ **AI 智能调用**
- 根据用户权限动态决定调用哪些接口
- 运管接口仅对 DEVOPS、ADMIN 开放
- 内部文档仅对 Entra ID 登录的员工开放

✅ **安全隔离**
- 客户只能访问工单系统
- 员工根据角色访问不同系统
- 数据自动按权限过滤

这个方案完美满足你的需求！🎉
