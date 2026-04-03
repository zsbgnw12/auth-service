FROM node:18-alpine AS builder

WORKDIR /app

# 安装 OpenSSL 和其他必要工具
RUN apk add --no-cache openssl libc6-compat

# 复制依赖文件
COPY package*.json ./
COPY prisma ./prisma/

# 安装依赖
RUN npm ci

# 生成 Prisma Client
RUN npx prisma generate

# 复制源代码
COPY . .

# 构建应用
RUN npm run build

# 生产镜像
FROM node:18-alpine

WORKDIR /app

# 安装 OpenSSL 和运行时依赖
RUN apk add --no-cache openssl libc6-compat

# 复制必要文件
COPY --from=builder /app/dist ./dist
COPY --from=builder /app/node_modules ./node_modules
COPY --from=builder /app/package*.json ./
COPY --from=builder /app/prisma ./prisma

# 暴露端口
EXPOSE 3000

# 启动命令
CMD ["npm", "start"]
