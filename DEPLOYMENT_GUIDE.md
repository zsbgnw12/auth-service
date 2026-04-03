# Auth Service 快速部署指南

## 前言

本指南将帮助你将 Auth Service（支持 Entra ID 混合认证）部署到 Azure Container Apps。

---

## 📋 前提条件

1. **Azure CLI** 已安装并登录
   ```bash
   az login
   ```

2. **Docker** 已安装并运行

3. **Node.js 18+** 已安装

4. **Azure 资源组** 已创建
   - 资源组：`AuthData`
   - 区域：`eastasia`

---

## 🚀 部署步骤

### 步骤 1：配置 Entra ID 应用

1. 访问 [Azure Portal](https://portal.azure.com)
2. 进入 **Azure Active Directory** → **应用注册**
3. 点击 **新注册**
   - 名称：`SSO Auth Service`
   - 支持的账户类型：仅此组织目录中的账户
   - 重定向 URI：**先留空，部署后填写**

4. 记录以下信息：
   - **租户 ID (Tenant ID)**：在 Azure AD 概述页
   - **客户端 ID (Client ID)**：应用的应用程序 ID

5. 创建客户端密钥：
   - 进入 **证书和密钥** → **新建客户端密钥**
   - 记录 **密钥值**（仅显示一次！）

6. 配置 API 权限：
   - 进入 **API 权限** → **添加权限**
   - 选择 **Microsoft Graph** → **委托权限**
   - 添加：`User.Read`, `User.ReadBasic.All`
   - 点击 **授予管理员同意**

### 步骤 2：运行部署脚本

```powershell
cd auth-service
.\deploy.ps1
```

脚本会提示你输入：
- **Tenant ID**（步骤 1 记录的）
- **Client ID**（步骤 1 记录的）
- **Client Secret**（步骤 1 记录的）

部署过程：
1. ✅ 生成数据库密码和 JWT 密钥
2. ✅ 部署 Azure 资源（ACR、PostgreSQL、Key Vault、Container Apps）
3. ✅ 构建 Docker 镜像
4. ✅ 推送镜像到 ACR
5. ✅ 启动 Container App

### 步骤 3：配置 Entra ID 回调 URL

部署完成后，脚本会输出 Auth Service URL，例如：
```
https://auth-service-app-dev-xxxxx.eastasia.azurecontainerapps.io
```

回到 Azure Portal：
1. **应用注册** → 你的应用 → **身份验证**
2. 添加平台 → **Web**
3. 重定向 URI：
   ```
   https://auth-service-app-dev-xxxxx.eastasia.azurecontainerapps.io/api/auth/entra-callback
   ```

### 步骤 4：初始化数据库

```powershell
cd auth-service

# 从 Key Vault 获取数据库连接字符串
$kvName = (Get-Content deployment-info.json | ConvertFrom-Json).keyVaultName
$dbUrl = az keyvault secret show --vault-name $kvName --name DATABASE-URL --query value -o tsv

# 设置环境变量
$env:DATABASE_URL = $dbUrl

# 运行数据库迁移
npx prisma migrate deploy

# （可选）填充初始数据
npx prisma db seed
```

### 步骤 5：测试服务

```powershell
# 获取 Auth Service URL
$authUrl = (Get-Content deployment-info.json | ConvertFrom-Json).containerAppUrl

# 测试健康检查
Invoke-RestMethod -Uri "$authUrl/api/health"
```

预期输出：
```json
{
  "status": "ok",
  "timestamp": "2026-04-03T...",
  "database": "connected",
  "service": "auth-service",
  "version": "1.0.0"
}
```

### 步骤 6：测试登录流程

#### 客户登录测试
```powershell
$response = Invoke-RestMethod -Uri "$authUrl/api/auth/customer-login" `
  -Method POST `
  -ContentType "application/json" `
  -Body '{"customerCode": "CUST-12345678"}'

$response | ConvertTo-Json
```

#### Entra ID 登录测试
1. 在浏览器访问：
   ```
   https://auth-service-app-dev-xxxxx.eastasia.azurecontainerapps.io/api/auth/entra-login
   ```

2. 输入公司 Microsoft 账号
3. 授权后会重定向到前端（携带 token）

---

## 🔧 后续配置

### 添加员工账号

员工需要先在数据库中创建账号，然后才能通过 Entra ID 登录：

```sql
-- 添加工程师
INSERT INTO "Engineer" (
  id, username, email, "passwordHash", role, level, "isActive"
) VALUES (
  gen_random_uuid(),
  'john.doe',
  'john.doe@company.com',  -- 必须与 Entra ID 邮箱一致
  '',  -- Entra ID 登录不需要密码
  'ENGINEER',
  'SENIOR',
  true
);

-- 添加运营人员
INSERT INTO "Operator" (
  id, username, email, "passwordHash", "isActive"
) VALUES (
  gen_random_uuid(),
  'jane.smith',
  'jane.smith@company.com',  -- 必须与 Entra ID 邮箱一致
  '',
  true
);
```

### 更新环境变量

如需更新环境变量（如 Entra ID 配置）：

```powershell
$kvName = (Get-Content deployment-info.json | ConvertFrom-Json).keyVaultName

# 更新 Key Vault 中的密钥
az keyvault secret set --vault-name $kvName --name ENTRA-CLIENT-ID --value "new-client-id"

# 重启 Container App 使其生效
$appName = (Get-Content deployment-info.json | ConvertFrom-Json).containerAppName
az containerapp revision restart --name $appName --resource-group AuthData
```

---

## 📊 监控和日志

### 查看日志

```powershell
# 实时日志
az containerapp logs tail --name auth-service-app-dev --resource-group AuthData --follow

# 历史日志
az monitor log-analytics query `
  --workspace <workspace-id> `
  --analytics-query "ContainerAppConsoleLogs_CL | where TimeGenerated > ago(1h)"
```

### 查看指标

```powershell
az monitor metrics list `
  --resource <container-app-id> `
  --metric "Requests" `
  --start-time 2026-04-03T00:00:00Z
```

---

## 🔒 安全建议

1. **定期轮换密钥**
   - 每 90 天轮换 Entra ID Client Secret
   - 每 180 天轮换 JWT 密钥

2. **数据库安全**
   - 使用 Azure Private Link 隔离数据库
   - 启用审计日志

3. **网络安全**
   - 启用 Container Apps 的 IP 限制
   - 使用 Application Gateway + WAF

4. **监控和告警**
   - 配置登录失败告警
   - 配置数据库连接错误告警

---

## 🆘 故障排查

### 问题：Entra ID 登录失败

**检查**：
1. 回调 URL 是否正确配置
2. Client Secret 是否过期
3. 用户邮箱是否在数据库中

**解决**：
```powershell
# 查看 Container App 日志
az containerapp logs tail --name auth-service-app-dev --resource-group AuthData --follow
```

### 问题：数据库连接失败

**检查**：
1. PostgreSQL 防火墙规则
2. 连接字符串是否正确

**解决**：
```powershell
# 测试数据库连接
$dbUrl = az keyvault secret show --vault-name $kvName --name DATABASE-URL --query value -o tsv
psql "$dbUrl" -c "SELECT 1"
```

### 问题：Container App 无法启动

**检查**：
```powershell
# 查看最新版本状态
az containerapp revision list `
  --name auth-service-app-dev `
  --resource-group AuthData `
  --query "[0].{Name:name, Active:properties.active, Status:properties.provisioningState}" `
  -o table
```

---

## 📚 相关文档

- [Entra ID 集成完整设计](./docs/ENTRA_ID_INTEGRATION.md)
- [SSO 系统设计](./docs/SSO_DESIGN.md)
- [API 文档](./docs/API.md)
- [数据库架构](./docs/DATABASE_SCHEMA.md)

---

## 🎉 下一步

部署完成后，你可以：
1. 集成到工单系统、AI 大脑、云管平台
2. 开发 SSO Portal 前端
3. 实现更细粒度的权限控制
4. 添加审计日志和合规性报告
