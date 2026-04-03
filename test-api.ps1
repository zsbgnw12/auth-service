# ============================================
# Auth Service API 测试脚本
# ============================================

$baseUrl = "http://localhost:3000/api"

Write-Host "🧪 开始测试 Auth Service API..." -ForegroundColor Cyan
Write-Host ""

# ============================================
# 1. 健康检查
# ============================================
Write-Host "1️⃣  测试健康检查接口..." -ForegroundColor Yellow
try {
    $health = Invoke-RestMethod -Uri "$baseUrl/health" -Method GET
    Write-Host "  ✅ 健康检查通过" -ForegroundColor Green
    Write-Host "     状态: $($health.status)" -ForegroundColor White
    Write-Host "     数据库: $($health.database)" -ForegroundColor White
    Write-Host "     服务版本: $($health.version)" -ForegroundColor White
} catch {
    Write-Host "  ❌ 健康检查失败: $_" -ForegroundColor Red
    exit 1
}
Write-Host ""

# ============================================
# 2. 创建测试用户
# ============================================
Write-Host "2️⃣  创建测试用户..." -ForegroundColor Yellow

# 创建客户
Write-Host "  📝 创建测试客户..." -ForegroundColor Cyan
$createCustomerBody = @{
    name = "测试客户公司"
    customerCode = "CUST-TEST-$(Get-Random -Maximum 99999999)"
    contactName = "张三"
    contactPhone = "13800138000"
    contactEmail = "test@customer.com"
    tier = "PREMIUM"
} | ConvertTo-Json

try {
    $customer = Invoke-RestMethod -Uri "$baseUrl/users/customers" `
        -Method POST `
        -ContentType "application/json" `
        -Body $createCustomerBody
    Write-Host "  ✅ 客户创建成功" -ForegroundColor Green
    Write-Host "     客户编号: $($customer.customerCode)" -ForegroundColor White
    Write-Host "     客户 ID: $($customer.id)" -ForegroundColor White
    $testCustomerCode = $customer.customerCode
} catch {
    Write-Host "  ⚠️  客户创建失败（可能已存在）: $_" -ForegroundColor Yellow
    $testCustomerCode = "CUST-TEST-12345678"
}
Write-Host ""

# 创建工程师
Write-Host "  📝 创建测试工程师..." -ForegroundColor Cyan
$createEngineerBody = @{
    username = "engineer.test"
    email = "engineer.test@company.com"
    password = "Test123456!"
    level = "SENIOR"
    role = "ENGINEER"
} | ConvertTo-Json

try {
    $engineer = Invoke-RestMethod -Uri "$baseUrl/users/engineers" `
        -Method POST `
        -ContentType "application/json" `
        -Body $createEngineerBody
    Write-Host "  ✅ 工程师创建成功" -ForegroundColor Green
    Write-Host "     用户名: $($engineer.username)" -ForegroundColor White
    Write-Host "     邮箱: $($engineer.email)" -ForegroundColor White
} catch {
    Write-Host "  ⚠️  工程师创建失败（可能已存在）: $_" -ForegroundColor Yellow
}
Write-Host ""

# 创建运营
Write-Host "  📝 创建测试运营..." -ForegroundColor Cyan
$createOperatorBody = @{
    username = "operator.test"
    email = "operator.test@company.com"
    password = "Test123456!"
} | ConvertTo-Json

try {
    $operator = Invoke-RestMethod -Uri "$baseUrl/users/operators" `
        -Method POST `
        -ContentType "application/json" `
        -Body $createOperatorBody
    Write-Host "  ✅ 运营创建成功" -ForegroundColor Green
    Write-Host "     用户名: $($operator.username)" -ForegroundColor White
    Write-Host "     邮箱: $($operator.email)" -ForegroundColor White
} catch {
    Write-Host "  ⚠️  运营创建失败（可能已存在）: $_" -ForegroundColor Yellow
}
Write-Host ""

# ============================================
# 3. 测试客户登录
# ============================================
Write-Host "3️⃣  测试客户登录（客户编号）..." -ForegroundColor Yellow
$customerLoginBody = @{
    customerCode = $testCustomerCode
} | ConvertTo-Json

try {
    $customerAuth = Invoke-RestMethod -Uri "$baseUrl/auth/customer-login" `
        -Method POST `
        -ContentType "application/json" `
        -Body $customerLoginBody
    Write-Host "  ✅ 客户登录成功" -ForegroundColor Green
    Write-Host "     用户: $($customerAuth.user.name)" -ForegroundColor White
    Write-Host "     角色: $($customerAuth.user.role)" -ForegroundColor White
    Write-Host "     Access Token: $($customerAuth.accessToken.Substring(0, 50))..." -ForegroundColor White
    $customerToken = $customerAuth.accessToken
} catch {
    Write-Host "  ❌ 客户登录失败: $_" -ForegroundColor Red
}
Write-Host ""

# ============================================
# 4. 测试员工登录
# ============================================
Write-Host "4️⃣  测试员工登录（用户名+密码）..." -ForegroundColor Yellow
$staffLoginBody = @{
    username = "engineer.test"
    password = "Test123456!"
} | ConvertTo-Json

try {
    $staffAuth = Invoke-RestMethod -Uri "$baseUrl/auth/staff-login" `
        -Method POST `
        -ContentType "application/json" `
        -Body $staffLoginBody
    Write-Host "  ✅ 员工登录成功" -ForegroundColor Green
    Write-Host "     用户: $($staffAuth.user.username)" -ForegroundColor White
    Write-Host "     角色: $($staffAuth.user.role)" -ForegroundColor White
    Write-Host "     等级: $($staffAuth.user.level)" -ForegroundColor White
    Write-Host "     Access Token: $($staffAuth.accessToken.Substring(0, 50))..." -ForegroundColor White
    $staffToken = $staffAuth.accessToken
} catch {
    Write-Host "  ❌ 员工登录失败: $_" -ForegroundColor Red
}
Write-Host ""

# ============================================
# 5. 测试获取用户信息
# ============================================
Write-Host "5️⃣  测试获取用户信息（需要认证）..." -ForegroundColor Yellow
try {
    $profile = Invoke-RestMethod -Uri "$baseUrl/auth/profile" `
        -Method GET `
        -Headers @{ Authorization = "Bearer $staffToken" }
    Write-Host "  ✅ 用户信息获取成功" -ForegroundColor Green
    Write-Host "     用户 ID: $($profile.sub)" -ForegroundColor White
    Write-Host "     角色: $($profile.role)" -ForegroundColor White
} catch {
    Write-Host "  ❌ 用户信息获取失败: $_" -ForegroundColor Red
}
Write-Host ""

# ============================================
# 6. 测试 Token 刷新
# ============================================
Write-Host "6️⃣  测试 Token 刷新..." -ForegroundColor Yellow
$refreshBody = @{
    refreshToken = $staffAuth.refreshToken
} | ConvertTo-Json

try {
    $refreshed = Invoke-RestMethod -Uri "$baseUrl/auth/refresh" `
        -Method POST `
        -ContentType "application/json" `
        -Body $refreshBody
    Write-Host "  ✅ Token 刷新成功" -ForegroundColor Green
    Write-Host "     新 Access Token: $($refreshed.accessToken.Substring(0, 50))..." -ForegroundColor White
} catch {
    Write-Host "  ❌ Token 刷新失败: $_" -ForegroundColor Red
}
Write-Host ""

# ============================================
# 7. 测试登出
# ============================================
Write-Host "7️⃣  测试登出..." -ForegroundColor Yellow
$logoutBody = @{
    refreshToken = $staffAuth.refreshToken
} | ConvertTo-Json

try {
    $logout = Invoke-RestMethod -Uri "$baseUrl/auth/logout" `
        -Method POST `
        -ContentType "application/json" `
        -Body $logoutBody
    Write-Host "  ✅ 登出成功" -ForegroundColor Green
} catch {
    Write-Host "  ❌ 登出失败: $_" -ForegroundColor Red
}
Write-Host ""

# ============================================
# 8. 测试 Entra ID 登录（仅检查端点）
# ============================================
Write-Host "8️⃣  测试 Entra ID 登录端点..." -ForegroundColor Yellow
try {
    # 注意：这会返回重定向，我们只检查端点是否存在
    $entraUrl = "$baseUrl/auth/entra-login"
    Write-Host "  ℹ️  Entra ID 登录 URL: $entraUrl" -ForegroundColor Cyan
    Write-Host "  ⚠️  需要在浏览器中测试（会重定向到 Microsoft 登录页）" -ForegroundColor Yellow
} catch {
    Write-Host "  ❌ Entra ID 端点测试失败: $_" -ForegroundColor Red
}
Write-Host ""

# ============================================
# 测试总结
# ============================================
Write-Host "━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━" -ForegroundColor DarkGray
Write-Host "✅ 测试完成！" -ForegroundColor Green
Write-Host "━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━" -ForegroundColor DarkGray
Write-Host ""
Write-Host "🎯 主要端点：" -ForegroundColor Cyan
Write-Host "  健康检查:    GET  $baseUrl/health" -ForegroundColor White
Write-Host "  客户登录:    POST $baseUrl/auth/customer-login" -ForegroundColor White
Write-Host "  员工登录:    POST $baseUrl/auth/staff-login" -ForegroundColor White
Write-Host "  Entra ID:    GET  $baseUrl/auth/entra-login" -ForegroundColor White
Write-Host "  刷新 Token:  POST $baseUrl/auth/refresh" -ForegroundColor White
Write-Host "  登出:        POST $baseUrl/auth/logout" -ForegroundColor White
Write-Host "  用户信息:    GET  $baseUrl/auth/profile" -ForegroundColor White
Write-Host ""
Write-Host "📝 测试数据：" -ForegroundColor Cyan
Write-Host "  客户编号: $testCustomerCode" -ForegroundColor White
Write-Host "  工程师:   engineer.test / Test123456!" -ForegroundColor White
Write-Host "  运营:     operator.test / Test123456!" -ForegroundColor White
Write-Host ""
