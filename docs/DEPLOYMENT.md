# 生产部署指南

## 部署方式

本认证服务支持多种部署方式：

1. **Docker Compose**（推荐用于开发和小型部署）
2. **Kubernetes**（推荐用于生产环境）
3. **传统服务器部署**

---

## 1. Docker Compose 部署

### 步骤

```bash
# 1. 克隆或复制项目到服务器
cd auth-service

# 2. 修改 docker-compose.yml 中的环境变量（⚠️ 必须修改密钥）
# 编辑 docker-compose.yml 修改：
# - JWT_SECRET
# - JWT_REFRESH_SECRET
# - POSTGRES_PASSWORD

# 3. 启动服务
docker-compose up -d

# 4. 查看日志
docker-compose logs -f auth-service

# 5. 创建管理员账号
docker-compose exec auth-service node scripts/create-admin.js
```

### 健康检查

```bash
curl http://localhost:3000/api/health
```

---

## 2. Kubernetes 部署

### 创建 Secret

```yaml
# k8s/secret.yaml
apiVersion: v1
kind: Secret
metadata:
  name: auth-service-secrets
type: Opaque
stringData:
  DATABASE_URL: postgresql://user:pass@postgres-service:5432/auth_db?schema=public
  JWT_SECRET: <strong-random-secret>
  JWT_REFRESH_SECRET: <another-strong-secret>
```

### 创建 Deployment

```yaml
# k8s/deployment.yaml
apiVersion: apps/v1
kind: Deployment
metadata:
  name: auth-service
spec:
  replicas: 2
  selector:
    matchLabels:
      app: auth-service
  template:
    metadata:
      labels:
        app: auth-service
    spec:
      containers:
      - name: auth-service
        image: your-registry/auth-service:latest
        ports:
        - containerPort: 3000
        env:
        - name: DATABASE_URL
          valueFrom:
            secretKeyRef:
              name: auth-service-secrets
              key: DATABASE_URL
        - name: JWT_SECRET
          valueFrom:
            secretKeyRef:
              name: auth-service-secrets
              key: JWT_SECRET
        - name: JWT_REFRESH_SECRET
          valueFrom:
            secretKeyRef:
              name: auth-service-secrets
              key: JWT_REFRESH_SECRET
        - name: PORT
          value: "3000"
        - name: NODE_ENV
          value: "production"
        livenessProbe:
          httpGet:
            path: /api/health
            port: 3000
          initialDelaySeconds: 30
          periodSeconds: 10
        readinessProbe:
          httpGet:
            path: /api/health
            port: 3000
          initialDelaySeconds: 5
          periodSeconds: 5
```

### 创建 Service

```yaml
# k8s/service.yaml
apiVersion: v1
kind: Service
metadata:
  name: auth-service
spec:
  selector:
    app: auth-service
  ports:
  - protocol: TCP
    port: 80
    targetPort: 3000
  type: LoadBalancer
```

### 部署

```bash
kubectl apply -f k8s/secret.yaml
kubectl apply -f k8s/deployment.yaml
kubectl apply -f k8s/service.yaml
```

---

## 3. 传统服务器部署

### 环境要求

- Node.js 18+
- PostgreSQL 13+
- PM2（进程管理）

### 步骤

```bash
# 1. 安装 Node.js 和 PostgreSQL
sudo apt-get update
sudo apt-get install nodejs npm postgresql

# 2. 创建数据库
sudo -u postgres psql
CREATE DATABASE auth_db;
CREATE USER auth_user WITH PASSWORD 'secure_password';
GRANT ALL PRIVILEGES ON DATABASE auth_db TO auth_user;
\q

# 3. 复制项目文件
cd /opt
git clone <your-repo-url> auth-service
cd auth-service

# 4. 安装依赖
npm ci --only=production

# 5. 配置环境变量
cp .env.example .env
nano .env
# 修改数据库连接和密钥

# 6. 生成 Prisma Client
npx prisma generate

# 7. 运行数据库迁移
npx prisma migrate deploy

# 8. 构建项目
npm run build

# 9. 安装 PM2
npm install -g pm2

# 10. 启动服务
pm2 start dist/main.js --name auth-service

# 11. 设置开机自启
pm2 startup
pm2 save
```

---

## 安全配置清单

### ✅ 必须配置项

- [ ] 修改 `JWT_SECRET` 为强随机密钥
- [ ] 修改 `JWT_REFRESH_SECRET` 为强随机密钥
- [ ] 修改数据库密码
- [ ] 配置 CORS 仅允许可信域名
- [ ] 使用 HTTPS（配置反向代理）
- [ ] 限制数据库访问仅限应用服务器

### ✅ 推荐配置项

- [ ] 配置防火墙规则
- [ ] 启用数据库备份
- [ ] 配置日志收集
- [ ] 设置监控和告警
- [ ] 使用密钥管理服务（如 AWS Secrets Manager）

---

## Nginx 反向代理配置

```nginx
server {
    listen 80;
    server_name auth.yourdomain.com;

    # 重定向到 HTTPS
    return 301 https://$server_name$request_uri;
}

server {
    listen 443 ssl http2;
    server_name auth.yourdomain.com;

    # SSL 证书
    ssl_certificate /etc/nginx/ssl/cert.pem;
    ssl_certificate_key /etc/nginx/ssl/key.pem;

    # SSL 配置
    ssl_protocols TLSv1.2 TLSv1.3;
    ssl_ciphers HIGH:!aNULL:!MD5;

    location / {
        proxy_pass http://localhost:3000;
        proxy_http_version 1.1;
        proxy_set_header Upgrade $http_upgrade;
        proxy_set_header Connection 'upgrade';
        proxy_set_header Host $host;
        proxy_set_header X-Real-IP $remote_addr;
        proxy_set_header X-Forwarded-For $proxy_add_x_forwarded_for;
        proxy_set_header X-Forwarded-Proto $scheme;
        proxy_cache_bypass $http_upgrade;
    }
}
```

---

## 监控和日志

### PM2 日志

```bash
pm2 logs auth-service
pm2 monit
```

### 数据库连接池监控

在应用中添加：

```typescript
setInterval(async () => {
  const metrics = await prisma.$metrics.json();
  console.log('数据库连接:', metrics);
}, 60000);
```

---

## 备份策略

### 数据库备份

```bash
# 每日备份脚本
#!/bin/bash
DATE=$(date +%Y%m%d_%H%M%S)
BACKUP_DIR="/var/backups/postgres"
mkdir -p $BACKUP_DIR

pg_dump -U auth_user -d auth_db | gzip > $BACKUP_DIR/auth_db_$DATE.sql.gz

# 保留最近30天的备份
find $BACKUP_DIR -name "*.sql.gz" -mtime +30 -delete
```

添加到 crontab：

```bash
0 2 * * * /opt/scripts/backup-db.sh
```

---

## 故障排查

### 1. 数据库连接失败

```bash
# 检查 PostgreSQL 是否运行
systemctl status postgresql

# 检查连接
psql -U auth_user -d auth_db -h localhost
```

### 2. 服务无法启动

```bash
# 查看日志
pm2 logs auth-service --lines 100

# 检查端口占用
netstat -tlnp | grep 3000
```

### 3. JWT 验证失败

检查环境变量是否正确设置：

```bash
printenv | grep JWT
```

---

## 性能优化

### 数据库连接池

在 `schema.prisma` 中配置：

```prisma
datasource db {
  provider = "postgresql"
  url      = env("DATABASE_URL")
  
  // 连接池配置
  // DATABASE_URL="postgresql://user:pass@host:5432/db?connection_limit=10"
}
```

### 缓存策略

对于频繁读取的数据（如用户信息），可以添加 Redis 缓存：

```typescript
import Redis from 'ioredis';

const redis = new Redis(process.env.REDIS_URL);

// 缓存用户信息
await redis.setex(`user:${userId}`, 300, JSON.stringify(user));
```

---

## 升级指南

```bash
# 1. 拉取最新代码
git pull origin main

# 2. 安装依赖
npm ci --only=production

# 3. 运行数据库迁移
npx prisma migrate deploy

# 4. 重新构建
npm run build

# 5. 重启服务
pm2 restart auth-service

# 6. 验证
curl http://localhost:3000/api/health
```

---

## 联系支持

如遇问题，请查看：
- [文档](./README.md)
- [API 文档](./docs/API.md)
- [集成指南](./docs/INTEGRATION.md)
