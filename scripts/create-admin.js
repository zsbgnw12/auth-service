/**
 * 初始化脚本：创建第一个管理员账号
 * 
 * 使用方法：
 * 1. npm install
 * 2. npx prisma generate
 * 3. node scripts/create-admin.js
 */

const { PrismaClient } = require('@prisma/client');
const bcrypt = require('bcryptjs');
const readline = require('readline');

const prisma = new PrismaClient();

const rl = readline.createInterface({
  input: process.stdin,
  output: process.stdout,
});

function question(prompt) {
  return new Promise((resolve) => {
    rl.question(prompt, resolve);
  });
}

async function main() {
  console.log('===== 创建管理员账号 =====\n');

  const username = await question('用户名: ');
  const email = await question('邮箱: ');
  const password = await question('密码: ');

  if (!username || !email || !password) {
    console.error('❌ 用户名、邮箱和密码不能为空');
    process.exit(1);
  }

  // 检查用户名是否已存在
  const existing = await prisma.engineer.findUnique({
    where: { username },
  });

  if (existing) {
    console.error('❌ 用户名已存在');
    process.exit(1);
  }

  // 创建管理员
  const passwordHash = await bcrypt.hash(password, 10);

  const admin = await prisma.engineer.create({
    data: {
      username,
      email,
      passwordHash,
      level: 'L3',
      role: 'ADMIN',
      isActive: true,
    },
  });

  console.log('\n✅ 管理员账号创建成功！');
  console.log(`ID: ${admin.id}`);
  console.log(`用户名: ${admin.username}`);
  console.log(`邮箱: ${admin.email}`);
  console.log(`角色: ${admin.role}`);
}

main()
  .catch((error) => {
    console.error('❌ 创建失败:', error.message);
    process.exit(1);
  })
  .finally(async () => {
    await prisma.$disconnect();
    rl.close();
  });
