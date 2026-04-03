# ============================================
# Azure Auth Service 部署脚本
# ============================================

param(
    [string]$ResourceGroup = "AuthData",
    [string]$Location = "eastasia",
    [string]$Environment = "dev",
    [switch]$SkipBuild
)

Write-Host "🚀 开始部署 Auth Service 到 Azure..." -ForegroundColor Cyan

# ============================================
# 1. 生成密钥
# ============================================
Write-Host "`n📝 生成安全密钥..." -ForegroundColor Yellow

function New-RandomSecret {
    param([int]$Length = 64)
    $bytes = New-Object byte[] $Length
    $rng = [System.Security.Cryptography.RandomNumberGenerator]::Create()
    $rng.GetBytes($bytes)
    return [Convert]::ToBase64String($bytes)
}

$dbAdminUsername = "authadmin"
$dbAdminPassword = New-RandomSecret -Length 32
$jwtSecret = New-RandomSecret -Length 48
$jwtRefreshSecret = New-RandomSecret -Length 48

Write-Host "  ✓ 数据库密码已生成" -ForegroundColor Green
Write-Host "  ✓ JWT 密钥已生成" -ForegroundColor Green

# ============================================
# 2. 获取 Entra ID 配置
# ============================================
Write-Host "`n🔐 配置 Entra ID..." -ForegroundColor Yellow
Write-Host "请按照以下步骤配置 Entra ID：" -ForegroundColor Cyan
Write-Host "1. 访问 https://portal.azure.com" -ForegroundColor White
Write-Host "2. 进入 Azure Active Directory > 应用注册 > 新注册" -ForegroundColor White
Write-Host "3. 名称：SSO Auth Service" -ForegroundColor White
Write-Host "4. 重定向 URI：稍后配置（部署后获得）" -ForegroundColor White
Write-Host ""

$entraIdTenantId = Read-Host "请输入 Tenant ID (或留空稍后配置)"
$entraIdClientId = Read-Host "请输入 Client ID (或留空稍后配置)"
$entraIdClientSecret = Read-Host "请输入 Client Secret (或留空稍后配置)"

# 如果未配置，使用占位符
if ([string]::IsNullOrWhiteSpace($entraIdTenantId)) {
    $entraIdTenantId = "placeholder-tenant-id"
    Write-Host "  ⚠️  将使用占位符，请稍后更新" -ForegroundColor Yellow
}
if ([string]::IsNullOrWhiteSpace($entraIdClientId)) {
    $entraIdClientId = "placeholder-client-id"
    Write-Host "  ⚠️  将使用占位符，请稍后更新" -ForegroundColor Yellow
}
if ([string]::IsNullOrWhiteSpace($entraIdClientSecret)) {
    $entraIdClientSecret = "placeholder-client-secret"
    Write-Host "  ⚠️  将使用占位符，请稍后更新" -ForegroundColor Yellow
}

# ============================================
# 3. 部署 Azure 资源
# ============================================
Write-Host "`n☁️  部署 Azure 基础设施..." -ForegroundColor Yellow

$deploymentName = "auth-service-deployment-$(Get-Date -Format 'yyyyMMddHHmmss')"

$deploymentResult = az deployment group create `
    --name $deploymentName `
    --resource-group $ResourceGroup `
    --template-file "azure-deploy/main.bicep" `
    --parameters environment=$Environment `
    --parameters location=$Location `
    --parameters dbAdminUsername=$dbAdminUsername `
    --parameters dbAdminPassword=$dbAdminPassword `
    --parameters jwtSecret=$jwtSecret `
    --parameters jwtRefreshSecret=$jwtRefreshSecret `
    --parameters entraIdTenantId=$entraIdTenantId `
    --parameters entraIdClientId=$entraIdClientId `
    --parameters entraIdClientSecret=$entraIdClientSecret `
    --query 'properties.outputs' `
    -o json | ConvertFrom-Json

if ($LASTEXITCODE -ne 0) {
    Write-Host "  ❌ 部署失败" -ForegroundColor Red
    exit 1
}

Write-Host "  ✓ 基础设施部署成功" -ForegroundColor Green

# 提取输出
$acrLoginServer = $deploymentResult.containerRegistryLoginServer.value
$acrName = $deploymentResult.containerRegistryName.value
$containerAppUrl = $deploymentResult.containerAppUrl.value
$keyVaultName = $deploymentResult.keyVaultName.value
$dbServerFqdn = $deploymentResult.databaseServerFqdn.value
$dbName = $deploymentResult.databaseName.value

Write-Host "`n📋 部署信息：" -ForegroundColor Cyan
Write-Host "  Container Registry: $acrLoginServer" -ForegroundColor White
Write-Host "  Database Server: $dbServerFqdn" -ForegroundColor White
Write-Host "  Key Vault: $keyVaultName" -ForegroundColor White
Write-Host "  App URL: $containerAppUrl" -ForegroundColor White

# ============================================
# 4. 构建 Docker 镜像
# ============================================
if (-not $SkipBuild) {
    Write-Host "`n🐳 构建 Docker 镜像..." -ForegroundColor Yellow

    # 登录到 ACR
    az acr login --name $acrName
    if ($LASTEXITCODE -ne 0) {
        Write-Host "  ❌ ACR 登录失败" -ForegroundColor Red
        exit 1
    }

    # 构建镜像
    docker build -t "${acrLoginServer}/auth-service:latest" -f Dockerfile .
    if ($LASTEXITCODE -ne 0) {
        Write-Host "  ❌ 镜像构建失败" -ForegroundColor Red
        exit 1
    }

    Write-Host "  ✓ 镜像构建成功" -ForegroundColor Green

    # 推送镜像
    Write-Host "`n📤 推送镜像到 ACR..." -ForegroundColor Yellow
    docker push "${acrLoginServer}/auth-service:latest"
    if ($LASTEXITCODE -ne 0) {
        Write-Host "  ❌ 镜像推送失败" -ForegroundColor Red
        exit 1
    }

    Write-Host "  ✓ 镜像推送成功" -ForegroundColor Green

    # ============================================
    # 5. 更新 Container App
    # ============================================
    Write-Host "`n🔄 更新 Container App..." -ForegroundColor Yellow

    $containerAppName = $deploymentResult.containerAppName.value
    az containerapp update `
        --name $containerAppName `
        --resource-group $ResourceGroup `
        --image "${acrLoginServer}/auth-service:latest"

    if ($LASTEXITCODE -ne 0) {
        Write-Host "  ❌ Container App 更新失败" -ForegroundColor Red
        exit 1
    }

    Write-Host "  ✓ Container App 更新成功" -ForegroundColor Green
}

# ============================================
# 6. 初始化数据库
# ============================================
Write-Host "`n💾 初始化数据库..." -ForegroundColor Yellow
Write-Host "请手动执行以下命令初始化数据库：" -ForegroundColor Cyan
Write-Host ""
Write-Host "cd auth-service" -ForegroundColor White
Write-Host "npx prisma migrate deploy" -ForegroundColor White
Write-Host ""
Write-Host "数据库连接信息已保存在 Key Vault: $keyVaultName" -ForegroundColor Yellow

# ============================================
# 7. 配置 Entra ID 回调 URL
# ============================================
Write-Host "`n🔗 配置 Entra ID 回调 URL..." -ForegroundColor Yellow
$callbackUrl = "$containerAppUrl/api/auth/entra-callback"
Write-Host "请在 Azure Portal 中添加以下回调 URL：" -ForegroundColor Cyan
Write-Host "  $callbackUrl" -ForegroundColor White

# ============================================
# 完成
# ============================================
Write-Host "`n✅ 部署完成！" -ForegroundColor Green
Write-Host ""
Write-Host "━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━" -ForegroundColor DarkGray
Write-Host "📊 部署摘要" -ForegroundColor Cyan
Write-Host "━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━" -ForegroundColor DarkGray
Write-Host "  🌐 Auth Service URL: " -NoNewline -ForegroundColor Yellow
Write-Host $containerAppUrl -ForegroundColor White
Write-Host "  🔐 Key Vault: " -NoNewline -ForegroundColor Yellow
Write-Host $keyVaultName -ForegroundColor White
Write-Host "  💾 Database: " -NoNewline -ForegroundColor Yellow
Write-Host "$dbServerFqdn/$dbName" -ForegroundColor White
Write-Host "  📦 Container Registry: " -NoNewline -ForegroundColor Yellow
Write-Host $acrLoginServer -ForegroundColor White
Write-Host ""
Write-Host "━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━" -ForegroundColor DarkGray
Write-Host "⚠️  后续步骤" -ForegroundColor Yellow
Write-Host "━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━" -ForegroundColor DarkGray
Write-Host "  1. 在 Azure Portal 配置 Entra ID 回调 URL："
Write-Host "     $callbackUrl" -ForegroundColor Cyan
Write-Host "  2. 运行数据库迁移："
Write-Host "     npx prisma migrate deploy" -ForegroundColor Cyan
Write-Host "  3. 测试认证接口："
Write-Host "     $containerAppUrl/api/health" -ForegroundColor Cyan
Write-Host ""

# 保存配置信息
$configOutput = @{
    deploymentTime = Get-Date -Format "yyyy-MM-dd HH:mm:ss"
    resourceGroup = $ResourceGroup
    containerAppUrl = $containerAppUrl
    acrLoginServer = $acrLoginServer
    keyVaultName = $keyVaultName
    databaseServer = $dbServerFqdn
    databaseName = $dbName
    entraIdCallbackUrl = $callbackUrl
} | ConvertTo-Json

$configOutput | Out-File -FilePath "deployment-info.json" -Encoding UTF8
Write-Host "  ✓ 部署信息已保存到 deployment-info.json" -ForegroundColor Green
