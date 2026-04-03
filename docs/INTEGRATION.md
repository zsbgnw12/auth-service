# 集成指南

本文档说明如何将认证服务集成到您的应用中。

## 架构概述

```
┌─────────────────┐         ┌─────────────────┐
│                 │         │                 │
│  前端应用        │◄───────►│  认证服务        │
│  (React/Vue)    │  HTTP   │  (auth-service) │
│                 │         │                 │
└─────────────────┘         └─────────────────┘
                                     │
                                     ▼
                            ┌─────────────────┐
                            │   PostgreSQL    │
                            │   数据库         │
                            └─────────────────┘
```

## 前端集成

### 1. 安装依赖

```bash
npm install axios
```

### 2. 创建 API 客户端

```typescript
// src/api/authClient.ts
import axios from 'axios';

const API_BASE_URL = 'http://localhost:3000/api';

// 创建 axios 实例
const authClient = axios.create({
  baseURL: API_BASE_URL,
  headers: {
    'Content-Type': 'application/json',
  },
});

// 请求拦截器：添加 Access Token
authClient.interceptors.request.use(
  (config) => {
    const token = localStorage.getItem('accessToken');
    if (token) {
      config.headers.Authorization = `Bearer ${token}`;
    }
    return config;
  },
  (error) => Promise.reject(error)
);

// 响应拦截器：自动刷新令牌
authClient.interceptors.response.use(
  (response) => response,
  async (error) => {
    const originalRequest = error.config;

    // 如果是 401 且未重试过，尝试刷新令牌
    if (error.response?.status === 401 && !originalRequest._retry) {
      originalRequest._retry = true;

      try {
        const refreshToken = localStorage.getItem('refreshToken');
        const { data } = await axios.post(`${API_BASE_URL}/auth/refresh`, {
          refreshToken,
        });

        // 保存新令牌
        localStorage.setItem('accessToken', data.accessToken);
        localStorage.setItem('refreshToken', data.refreshToken);

        // 重试原请求
        originalRequest.headers.Authorization = `Bearer ${data.accessToken}`;
        return authClient(originalRequest);
      } catch (refreshError) {
        // 刷新失败，跳转到登录页
        localStorage.clear();
        window.location.href = '/login';
        return Promise.reject(refreshError);
      }
    }

    return Promise.reject(error);
  }
);

export default authClient;
```

### 3. 创建认证 Service

```typescript
// src/services/authService.ts
import authClient from '../api/authClient';

export const authService = {
  // 客户登录
  async customerLogin(customerCode: string) {
    const { data } = await authClient.post('/auth/customer-login', {
      customerCode,
    });
    this.saveTokens(data);
    return data;
  },

  // 员工登录
  async staffLogin(username: string, password: string) {
    const { data } = await authClient.post('/auth/staff-login', {
      username,
      password,
    });
    this.saveTokens(data);
    return data;
  },

  // 登出
  async logout() {
    const refreshToken = localStorage.getItem('refreshToken');
    if (refreshToken) {
      await authClient.post('/auth/logout', { refreshToken }).catch(() => {});
    }
    this.clearTokens();
  },

  // 获取当前用户
  async getCurrentUser() {
    const { data } = await authClient.get('/auth/profile');
    return data;
  },

  // 保存令牌
  saveTokens(data: any) {
    localStorage.setItem('accessToken', data.accessToken);
    localStorage.setItem('refreshToken', data.refreshToken);
    localStorage.setItem('user', JSON.stringify(data.user));
  },

  // 清除令牌
  clearTokens() {
    localStorage.removeItem('accessToken');
    localStorage.removeItem('refreshToken');
    localStorage.removeItem('user');
  },

  // 获取存储的用户信息
  getStoredUser() {
    const userStr = localStorage.getItem('user');
    return userStr ? JSON.parse(userStr) : null;
  },
};
```

### 4. React 示例：AuthContext

```typescript
// src/contexts/AuthContext.tsx
import React, { createContext, useContext, useState, useEffect } from 'react';
import { authService } from '../services/authService';

interface User {
  id: string;
  role: string;
  username?: string;
  name?: string;
}

interface AuthContextType {
  user: User | null;
  login: (type: 'customer' | 'staff', credentials: any) => Promise<void>;
  logout: () => Promise<void>;
  isAuthenticated: boolean;
}

const AuthContext = createContext<AuthContextType>({} as AuthContextType);

export function AuthProvider({ children }: { children: React.ReactNode }) {
  const [user, setUser] = useState<User | null>(null);

  useEffect(() => {
    const storedUser = authService.getStoredUser();
    if (storedUser) {
      setUser(storedUser);
    }
  }, []);

  const login = async (type: 'customer' | 'staff', credentials: any) => {
    let data;
    if (type === 'customer') {
      data = await authService.customerLogin(credentials.customerCode);
    } else {
      data = await authService.staffLogin(credentials.username, credentials.password);
    }
    setUser(data.user);
  };

  const logout = async () => {
    await authService.logout();
    setUser(null);
  };

  return (
    <AuthContext.Provider
      value={{
        user,
        login,
        logout,
        isAuthenticated: !!user,
      }}
    >
      {children}
    </AuthContext.Provider>
  );
}

export const useAuth = () => useContext(AuthContext);
```

### 5. 登录页面示例

```typescript
// src/pages/Login.tsx
import React, { useState } from 'react';
import { useAuth } from '../contexts/AuthContext';
import { useNavigate } from 'react-router-dom';

export default function Login() {
  const [customerCode, setCustomerCode] = useState('');
  const { login } = useAuth();
  const navigate = useNavigate();

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      await login('customer', { customerCode });
      navigate('/dashboard');
    } catch (error) {
      alert('登录失败');
    }
  };

  return (
    <form onSubmit={handleSubmit}>
      <input
        type="text"
        placeholder="客户编号"
        value={customerCode}
        onChange={(e) => setCustomerCode(e.target.value)}
      />
      <button type="submit">登录</button>
    </form>
  );
}
```

---

## 后端集成（微服务）

### 1. Node.js / Express 验证 JWT

```typescript
import jwt from 'jsonwebtoken';

const JWT_SECRET = 'your-jwt-secret';

function verifyToken(req, res, next) {
  const token = req.headers.authorization?.split(' ')[1];
  
  if (!token) {
    return res.status(401).json({ message: '未提供令牌' });
  }

  try {
    const decoded = jwt.verify(token, JWT_SECRET);
    req.user = decoded;
    next();
  } catch (error) {
    return res.status(401).json({ message: '令牌无效' });
  }
}
```

### 2. 使用 API 密钥调用

```typescript
import axios from 'axios';

const apiKey = 'gd_live_xxxxxxxxxxxxx';

const response = await axios.get('http://localhost:3000/api/users/customers', {
  headers: {
    'X-Api-Key': apiKey,
  },
});
```

---

## 部署配置

### 环境变量

生产环境必须配置以下环境变量：

```env
DATABASE_URL=postgresql://user:pass@host:5432/auth_db
JWT_SECRET=<strong-random-secret>
JWT_REFRESH_SECRET=<another-strong-secret>
PORT=3000
NODE_ENV=production
CORS_ORIGINS=https://your-frontend.com,https://your-app.com
```

### CORS 配置

修改 `src/main.ts`:

```typescript
app.enableCors({
  origin: process.env.CORS_ORIGINS?.split(',') || '*',
  credentials: true,
});
```

### Docker 部署

```dockerfile
FROM node:18-alpine
WORKDIR /app
COPY package*.json ./
RUN npm ci --only=production
COPY . .
RUN npx prisma generate
RUN npm run build
EXPOSE 3000
CMD ["npm", "start"]
```

---

## 最佳实践

1. **令牌存储**: 使用 `localStorage` 或 `httpOnly` cookie
2. **自动刷新**: 在 axios 拦截器中实现自动刷新
3. **安全传输**: 生产环境必须使用 HTTPS
4. **密钥轮换**: 定期更新 JWT 密钥
5. **日志审计**: 记录所有认证操作

---

## 故障排查

### 1. CORS 错误

确保后端 CORS 配置包含前端域名。

### 2. 令牌过期

检查 Access Token 是否过期，使用 Refresh Token 刷新。

### 3. 数据库连接失败

检查 `DATABASE_URL` 是否正确配置。

### 4. 401 未认证

确保请求头包含有效的 `Authorization: Bearer <token>`。
