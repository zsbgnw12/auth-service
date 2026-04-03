// ============================================
// Azure Container Apps Auth Service 部署
// ============================================

@description('项目名称前缀')
param projectName string = 'auth-service'

@description('环境名称')
@allowed([
  'dev'
  'staging'
  'prod'
])
param environment string = 'dev'

@description('部署区域')
param location string = resourceGroup().location

@description('数据库管理员用户名')
@secure()
param dbAdminUsername string

@description('数据库管理员密码')
@secure()
param dbAdminPassword string

@description('Entra ID Tenant ID')
@secure()
param entraIdTenantId string

@description('Entra ID Client ID')
@secure()
param entraIdClientId string

@description('Entra ID Client Secret')
@secure()
param entraIdClientSecret string

@description('JWT Secret')
@secure()
param jwtSecret string

@description('JWT Refresh Secret')
@secure()
param jwtRefreshSecret string

// 变量
var uniqueSuffix = uniqueString(resourceGroup().id)
var acrName = 'acr${projectName}${uniqueSuffix}'
var dbServerName = '${projectName}-db-${environment}-${uniqueSuffix}'
var dbName = 'authdb'
var keyVaultName = 'kv-${projectName}-${uniqueSuffix}'
var containerAppName = '${projectName}-app-${environment}'
var containerAppEnvName = '${projectName}-env-${environment}'
var logAnalyticsName = '${projectName}-logs-${environment}'

// ============================================
// 1. Container Registry (镜像仓库)
// ============================================
resource containerRegistry 'Microsoft.ContainerRegistry/registries@2023-01-01-preview' = {
  name: acrName
  location: location
  sku: {
    name: 'Basic'
  }
  properties: {
    adminUserEnabled: true
  }
}

// ============================================
// 2. Log Analytics Workspace (日志)
// ============================================
resource logAnalytics 'Microsoft.OperationalInsights/workspaces@2022-10-01' = {
  name: logAnalyticsName
  location: location
  properties: {
    sku: {
      name: 'PerGB2018'
    }
    retentionInDays: 30
  }
}

// ============================================
// 3. PostgreSQL Flexible Server (数据库)
// ============================================
resource postgresServer 'Microsoft.DBforPostgreSQL/flexibleServers@2022-12-01' = {
  name: dbServerName
  location: location
  sku: {
    name: 'Standard_B1ms'
    tier: 'Burstable'
  }
  properties: {
    version: '15'
    administratorLogin: dbAdminUsername
    administratorLoginPassword: dbAdminPassword
    storage: {
      storageSizeGB: 32
    }
    backup: {
      backupRetentionDays: 7
      geoRedundantBackup: 'Disabled'
    }
    highAvailability: {
      mode: 'Disabled'
    }
  }
}

// 防火墙规则：允许 Azure 服务访问
resource postgresFirewallRule 'Microsoft.DBforPostgreSQL/flexibleServers/firewallRules@2022-12-01' = {
  parent: postgresServer
  name: 'AllowAzureServices'
  properties: {
    startIpAddress: '0.0.0.0'
    endIpAddress: '0.0.0.0'
  }
}

// 创建数据库
resource database 'Microsoft.DBforPostgreSQL/flexibleServers/databases@2022-12-01' = {
  parent: postgresServer
  name: dbName
  properties: {
    charset: 'UTF8'
    collation: 'en_US.utf8'
  }
}

// ============================================
// 4. Key Vault (密钥保险库)
// ============================================
resource keyVault 'Microsoft.KeyVault/vaults@2023-02-01' = {
  name: keyVaultName
  location: location
  properties: {
    sku: {
      family: 'A'
      name: 'standard'
    }
    tenantId: subscription().tenantId
    enableRbacAuthorization: true
    enabledForDeployment: true
    enabledForTemplateDeployment: true
  }
}

// 存储数据库连接字符串
resource dbConnectionStringSecret 'Microsoft.KeyVault/vaults/secrets@2023-02-01' = {
  parent: keyVault
  name: 'DATABASE-URL'
  properties: {
    value: 'postgresql://${dbAdminUsername}:${dbAdminPassword}@${postgresServer.properties.fullyQualifiedDomainName}:5432/${dbName}?schema=public&sslmode=require'
  }
}

// 存储 JWT Secret
resource jwtSecretVault 'Microsoft.KeyVault/vaults/secrets@2023-02-01' = {
  parent: keyVault
  name: 'JWT-SECRET'
  properties: {
    value: jwtSecret
  }
}

resource jwtRefreshSecretVault 'Microsoft.KeyVault/vaults/secrets@2023-02-01' = {
  parent: keyVault
  name: 'JWT-REFRESH-SECRET'
  properties: {
    value: jwtRefreshSecret
  }
}

// 存储 Entra ID 配置
resource entraIdTenantIdSecret 'Microsoft.KeyVault/vaults/secrets@2023-02-01' = {
  parent: keyVault
  name: 'ENTRA-TENANT-ID'
  properties: {
    value: entraIdTenantId
  }
}

resource entraIdClientIdSecret 'Microsoft.KeyVault/vaults/secrets@2023-02-01' = {
  parent: keyVault
  name: 'ENTRA-CLIENT-ID'
  properties: {
    value: entraIdClientId
  }
}

resource entraIdClientSecretVault 'Microsoft.KeyVault/vaults/secrets@2023-02-01' = {
  parent: keyVault
  name: 'ENTRA-CLIENT-SECRET'
  properties: {
    value: entraIdClientSecret
  }
}

// ============================================
// 5. Container Apps Environment (容器应用环境)
// ============================================
resource containerAppEnv 'Microsoft.App/managedEnvironments@2023-05-01' = {
  name: containerAppEnvName
  location: location
  properties: {
    appLogsConfiguration: {
      destination: 'log-analytics'
      logAnalyticsConfiguration: {
        customerId: logAnalytics.properties.customerId
        sharedKey: logAnalytics.listKeys().primarySharedKey
      }
    }
  }
}

// ============================================
// 6. Container App (认证服务)
// ============================================
resource containerApp 'Microsoft.App/containerApps@2023-05-01' = {
  name: containerAppName
  location: location
  identity: {
    type: 'SystemAssigned'
  }
  properties: {
    managedEnvironmentId: containerAppEnv.id
    configuration: {
      activeRevisionsMode: 'Single'
      ingress: {
        external: true
        targetPort: 3000
        transport: 'auto'
        allowInsecure: false
      }
      registries: [
        {
          server: containerRegistry.properties.loginServer
          username: containerRegistry.listCredentials().username
          passwordSecretRef: 'acr-password'
        }
      ]
      secrets: [
        {
          name: 'acr-password'
          value: containerRegistry.listCredentials().passwords[0].value
        }
        {
          name: 'database-url'
          keyVaultUrl: dbConnectionStringSecret.properties.secretUri
          identity: 'system'
        }
        {
          name: 'jwt-secret'
          keyVaultUrl: jwtSecretVault.properties.secretUri
          identity: 'system'
        }
        {
          name: 'jwt-refresh-secret'
          keyVaultUrl: jwtRefreshSecretVault.properties.secretUri
          identity: 'system'
        }
        {
          name: 'entra-tenant-id'
          keyVaultUrl: entraIdTenantIdSecret.properties.secretUri
          identity: 'system'
        }
        {
          name: 'entra-client-id'
          keyVaultUrl: entraIdClientIdSecret.properties.secretUri
          identity: 'system'
        }
        {
          name: 'entra-client-secret'
          keyVaultUrl: entraIdClientSecretVault.properties.secretUri
          identity: 'system'
        }
      ]
    }
    template: {
      containers: [
        {
          name: 'auth-service'
          image: '${containerRegistry.properties.loginServer}/auth-service:latest'
          resources: {
            cpu: json('0.5')
            memory: '1Gi'
          }
          env: [
            {
              name: 'NODE_ENV'
              value: environment
            }
            {
              name: 'PORT'
              value: '3000'
            }
            {
              name: 'DATABASE_URL'
              secretRef: 'database-url'
            }
            {
              name: 'JWT_SECRET'
              secretRef: 'jwt-secret'
            }
            {
              name: 'JWT_REFRESH_SECRET'
              secretRef: 'jwt-refresh-secret'
            }
            {
              name: 'ENTRA_TENANT_ID'
              secretRef: 'entra-tenant-id'
            }
            {
              name: 'ENTRA_CLIENT_ID'
              secretRef: 'entra-client-id'
            }
            {
              name: 'ENTRA_CLIENT_SECRET'
              secretRef: 'entra-client-secret'
            }
            {
              name: 'ENTRA_AUTHORITY'
              value: 'https://login.microsoftonline.com/${entraIdTenantId}'
            }
            {
              name: 'ENTRA_REDIRECT_URI'
              value: 'https://${containerAppName}.${containerAppEnv.properties.defaultDomain}/api/auth/entra-callback'
            }
          ]
        }
      ]
      scale: {
        minReplicas: 1
        maxReplicas: 3
        rules: [
          {
            name: 'http-scaling'
            http: {
              metadata: {
                concurrentRequests: '50'
              }
            }
          }
        ]
      }
    }
  }
}

// ============================================
// 授予 Container App 访问 Key Vault 的权限
// ============================================
resource keyVaultRoleAssignment 'Microsoft.Authorization/roleAssignments@2022-04-01' = {
  name: guid(keyVault.id, containerApp.id, 'KeyVaultSecretsUser')
  scope: keyVault
  properties: {
    roleDefinitionId: subscriptionResourceId('Microsoft.Authorization/roleDefinitions', '4633458b-17de-408a-b874-0445c86b69e6') // Key Vault Secrets User
    principalId: containerApp.identity.principalId
    principalType: 'ServicePrincipal'
  }
}

// ============================================
// 输出
// ============================================
output containerRegistryLoginServer string = containerRegistry.properties.loginServer
output containerRegistryName string = containerRegistry.name
output databaseServerFqdn string = postgresServer.properties.fullyQualifiedDomainName
output databaseName string = dbName
output keyVaultName string = keyVault.name
output containerAppUrl string = 'https://${containerApp.properties.configuration.ingress.fqdn}'
output containerAppName string = containerApp.name
