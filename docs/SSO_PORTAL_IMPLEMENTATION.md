# SSO Portal 前端实现指南

## 架构设计

### 页面结构

```
SSO Portal (React)
│
├── /login              # 统一登录页
├── /dashboard          # 应用导航中心
├── /profile            # 个人信息
└── /redirect/:system   # 系统跳转页
```

---

## 核心功能实现

### 1. 统一登录页

```tsx
// src/pages/Login.tsx
import React, { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { authService } from '../services/authService';

export default function Login() {
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [loading, setLoading] = useState(false);
  const navigate = useNavigate();

  const handleLogin = async (e: React.FormEvent) => {
    e.preventDefault();
    setLoading(true);

    try {
      const result = await authService.login(username, password);
      
      // 保存 Token 和用户信息
      localStorage.setItem('accessToken', result.accessToken);
      localStorage.setItem('refreshToken', result.refreshToken);
      localStorage.setItem('user', JSON.stringify(result.user));
      
      // 跳转到应用导航页
      navigate('/dashboard');
    } catch (error) {
      alert('登录失败：' + error.message);
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="login-container">
      <div className="login-box">
        <h1>统一登录平台</h1>
        <form onSubmit={handleLogin}>
          <input
            type="text"
            placeholder="用户名"
            value={username}
            onChange={(e) => setUsername(e.target.value)}
            required
          />
          <input
            type="password"
            placeholder="密码"
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            required
          />
          <button type="submit" disabled={loading}>
            {loading ? '登录中...' : '登录'}
          </button>
        </form>
      </div>
    </div>
  );
}
```

### 2. 应用导航中心

```tsx
// src/pages/Dashboard.tsx
import React, { useEffect, useState } from 'react';
import { authService } from '../services/authService';

interface System {
  code: string;
  name: string;
  description: string;
  icon: string;
  url: string;
}

export default function Dashboard() {
  const [systems, setSystems] = useState<System[]>([]);
  const [user, setUser] = useState<any>(null);

  useEffect(() => {
    loadUserAndSystems();
  }, []);

  const loadUserAndSystems = async () => {
    try {
      // 获取用户信息和可访问系统
      const userData = JSON.parse(localStorage.getItem('user') || '{}');
      setUser(userData);
      
      // 从后端获取可访问系统列表（已根据权限过滤）
      const allowedSystems = await authService.getAllowedSystems();
      setSystems(allowedSystems);
    } catch (error) {
      console.error('加载失败:', error);
    }
  };

  const handleSystemClick = (system: System) => {
    // 构建带 Token 的跳转 URL
    const token = localStorage.getItem('accessToken');
    const targetUrl = `${system.url}?sso_token=${token}`;
    
    // 在新标签页打开
    window.open(targetUrl, '_blank');
  };

  return (
    <div className="dashboard">
      <header>
        <h1>应用中心</h1>
        <div className="user-info">
          <span>{user?.name || user?.username}</span>
          <span className="role-badge">{getRoleDisplay(user?.role)}</span>
        </div>
      </header>

      <div className="systems-grid">
        {systems.map((system) => (
          <div
            key={system.code}
            className="system-card"
            onClick={() => handleSystemClick(system)}
          >
            <img src={system.icon} alt={system.name} />
            <h3>{system.name}</h3>
            <p>{system.description}</p>
          </div>
        ))}
      </div>

      {systems.length === 0 && (
        <div className="empty-state">
          <p>暂无可访问的系统</p>
        </div>
      )}
    </div>
  );
}

function getRoleDisplay(role: string): string {
  const roleNames: Record<string, string> = {
    CUSTOMER: '用户',
    OPERATOR: '运营',
    ENGINEER: '技术',
    DEVOPS: '运管',
    ADMIN: '管理员',
  };
  return roleNames[role] || role;
}
```

### 3. Auth Service

```typescript
// src/services/authService.ts
import axios from 'axios';

const API_BASE_URL = process.env.REACT_APP_AUTH_API_URL || 'http://localhost:3000/api';

class AuthService {
  private client = axios.create({
    baseURL: API_BASE_URL,
  });

  constructor() {
    // 请求拦截器：添加 Token
    this.client.interceptors.request.use((config) => {
      const token = localStorage.getItem('accessToken');
      if (token) {
        config.headers.Authorization = `Bearer ${token}`;
      }
      return config;
    });

    // 响应拦截器：自动刷新 Token
    this.client.interceptors.response.use(
      (response) => response,
      async (error) => {
        const originalRequest = error.config;

        if (error.response?.status === 401 && !originalRequest._retry) {
          originalRequest._retry = true;

          try {
            const refreshToken = localStorage.getItem('refreshToken');
            const { data } = await axios.post(`${API_BASE_URL}/auth/refresh`, {
              refreshToken,
            });

            localStorage.setItem('accessToken', data.accessToken);
            localStorage.setItem('refreshToken', data.refreshToken);

            originalRequest.headers.Authorization = `Bearer ${data.accessToken}`;
            return this.client(originalRequest);
          } catch (refreshError) {
            localStorage.clear();
            window.location.href = '/login';
            return Promise.reject(refreshError);
          }
        }

        return Promise.reject(error);
      }
    );
  }

  /**
   * 登录
   */
  async login(username: string, password: string) {
    const { data } = await this.client.post('/auth/login', {
      username,
      password,
    });
    return data;
  }

  /**
   * 登出
   */
  async logout() {
    const refreshToken = localStorage.getItem('refreshToken');
    try {
      await this.client.post('/auth/logout', { refreshToken });
    } finally {
      localStorage.clear();
      window.location.href = '/login';
    }
  }

  /**
   * 获取可访问的系统列表
   */
  async getAllowedSystems() {
    const { data } = await this.client.get('/auth/allowed-systems');
    return data.systems;
  }

  /**
   * 获取当前用户权限
   */
  async getPermissions() {
    const { data } = await this.client.get('/auth/permissions');
    return data;
  }

  /**
   * 检查是否有指定权限
   */
  async hasPermission(permission: string): Promise<boolean> {
    const { data } = await this.client.get('/auth/check-permission', {
      params: { permission },
    });
    return data.hasPermission;
  }
}

export const authService = new AuthService();
```

### 4. 权限控制组件

```tsx
// src/components/PermissionGuard.tsx
import React, { useEffect, useState } from 'react';
import { authService } from '../services/authService';

interface PermissionGuardProps {
  permission: string;
  children: React.ReactNode;
  fallback?: React.ReactNode;
}

export function PermissionGuard({ 
  permission, 
  children, 
  fallback = null 
}: PermissionGuardProps) {
  const [hasPermission, setHasPermission] = useState(false);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    checkPermission();
  }, [permission]);

  const checkPermission = async () => {
    try {
      const result = await authService.hasPermission(permission);
      setHasPermission(result);
    } catch (error) {
      setHasPermission(false);
    } finally {
      setLoading(false);
    }
  };

  if (loading) {
    return <div>检查权限...</div>;
  }

  return hasPermission ? <>{children}</> : <>{fallback}</>;
}

// 使用示例
function SomeComponent() {
  return (
    <div>
      <PermissionGuard permission="ticket:write">
        <button>创建工单</button>
      </PermissionGuard>
      
      <PermissionGuard 
        permission="user:write"
        fallback={<div>无权限</div>}
      >
        <button>管理用户</button>
      </PermissionGuard>
    </div>
  );
}
```

### 5. 路由守卫

```tsx
// src/components/PrivateRoute.tsx
import React from 'react';
import { Navigate } from 'react-router-dom';

interface PrivateRouteProps {
  children: React.ReactNode;
  requiredRoles?: string[];
}

export function PrivateRoute({ children, requiredRoles }: PrivateRouteProps) {
  const user = JSON.parse(localStorage.getItem('user') || 'null');
  const token = localStorage.getItem('accessToken');

  // 未登录
  if (!token || !user) {
    return <Navigate to="/login" replace />;
  }

  // 检查角色
  if (requiredRoles && !requiredRoles.includes(user.role)) {
    return <Navigate to="/unauthorized" replace />;
  }

  return <>{children}</>;
}

// 使用示例
import { Routes, Route } from 'react-router-dom';

function App() {
  return (
    <Routes>
      <Route path="/login" element={<Login />} />
      
      <Route 
        path="/dashboard" 
        element={
          <PrivateRoute>
            <Dashboard />
          </PrivateRoute>
        } 
      />
      
      <Route 
        path="/admin" 
        element={
          <PrivateRoute requiredRoles={['ADMIN']}>
            <AdminPanel />
          </PrivateRoute>
        } 
      />
    </Routes>
  );
}
```

---

## 系统集成示例

### 业务系统接收 SSO Token

```typescript
// 工单系统 - src/utils/ssoAuth.ts
import { useEffect } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';

export function useSSOAuth() {
  const [searchParams] = useSearchParams();
  const navigate = useNavigate();

  useEffect(() => {
    const ssoToken = searchParams.get('sso_token');
    
    if (ssoToken) {
      // 验证 SSO Token
      validateAndStoreToken(ssoToken);
      
      // 清除 URL 中的 token
      navigate(window.location.pathname, { replace: true });
    }
  }, [searchParams]);
}

async function validateAndStoreToken(ssoToken: string) {
  try {
    // 调用认证服务验证 Token
    const response = await fetch('http://auth-service/api/auth/verify', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ token: ssoToken }),
    });

    const { valid, user, permissions } = await response.json();

    if (valid) {
      // 保存到本地
      localStorage.setItem('accessToken', ssoToken);
      localStorage.setItem('user', JSON.stringify(user));
      localStorage.setItem('permissions', JSON.stringify(permissions));
    }
  } catch (error) {
    console.error('SSO Token 验证失败:', error);
  }
}
```

---

## 样式示例

```css
/* src/styles/dashboard.css */
.dashboard {
  min-height: 100vh;
  background: #f5f7fa;
}

.dashboard header {
  background: white;
  padding: 1.5rem 2rem;
  box-shadow: 0 2px 4px rgba(0,0,0,0.1);
  display: flex;
  justify-content: space-between;
  align-items: center;
}

.user-info {
  display: flex;
  gap: 1rem;
  align-items: center;
}

.role-badge {
  padding: 0.25rem 0.75rem;
  background: #1a73e8;
  color: white;
  border-radius: 1rem;
  font-size: 0.875rem;
}

.systems-grid {
  display: grid;
  grid-template-columns: repeat(auto-fill, minmax(250px, 1fr));
  gap: 1.5rem;
  padding: 2rem;
  max-width: 1200px;
  margin: 0 auto;
}

.system-card {
  background: white;
  padding: 2rem;
  border-radius: 8px;
  box-shadow: 0 2px 8px rgba(0,0,0,0.1);
  cursor: pointer;
  transition: transform 0.2s, box-shadow 0.2s;
  text-align: center;
}

.system-card:hover {
  transform: translateY(-4px);
  box-shadow: 0 4px 12px rgba(0,0,0,0.15);
}

.system-card img {
  width: 64px;
  height: 64px;
  margin-bottom: 1rem;
}

.system-card h3 {
  margin: 0.5rem 0;
  font-size: 1.25rem;
}

.system-card p {
  color: #666;
  font-size: 0.875rem;
}

.empty-state {
  text-align: center;
  padding: 4rem 2rem;
  color: #999;
}
```

---

## 部署配置

### 环境变量

```env
# .env.production
REACT_APP_AUTH_API_URL=https://auth.example.com/api
REACT_APP_TICKET_URL=https://ticket.example.com
REACT_APP_AI_URL=https://ai.example.com
REACT_APP_CLOUD_URL=https://cloud.example.com
```

### Nginx 配置

```nginx
server {
    listen 80;
    server_name sso.example.com;

    root /var/www/sso-portal;
    index index.html;

    # SPA 路由支持
    location / {
        try_files $uri $uri/ /index.html;
    }

    # API 代理
    location /api {
        proxy_pass http://auth-service:3000;
        proxy_set_header Host $host;
        proxy_set_header X-Real-IP $remote_addr;
    }
}
```

这个 SSO Portal 可以作为统一的登录和应用导航入口！
