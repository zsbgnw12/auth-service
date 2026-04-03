import { NestFactory } from '@nestjs/core';
import { ValidationPipe } from '@nestjs/common';
import { AppModule } from './app.module';

async function bootstrap() {
  const app = await NestFactory.create(AppModule);
  
  // 全局前缀
  app.setGlobalPrefix('api');
  
  // 全局验证管道
  app.useGlobalPipes(
    new ValidationPipe({
      whitelist: true,        // 自动移除未定义的属性
      transform: true,        // 自动类型转换
      forbidNonWhitelisted: true,  // 拒绝未定义的属性
    }),
  );
  
  // 启用 CORS
  app.enableCors({
    origin: process.env.CORS_ORIGINS?.split(',') || '*',
    credentials: true,
  });
  
  const port = process.env.PORT || 3000;
  await app.listen(port);
  
  console.log(`🚀 认证服务已启动在端口 ${port}`);
  console.log(`📍 API 地址: http://localhost:${port}/api`);
  console.log(`💊 健康检查: http://localhost:${port}/api/health`);
}

bootstrap();
