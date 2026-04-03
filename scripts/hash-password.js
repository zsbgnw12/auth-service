/**
 * 生成 BCrypt 哈希
 * 
 * 使用方法：
 * node scripts/hash-password.js <password>
 */

const bcrypt = require('bcryptjs');

const password = process.argv[2];

if (!password) {
  console.error('用法: node scripts/hash-password.js <password>');
  process.exit(1);
}

async function main() {
  const hash = await bcrypt.hash(password, 10);
  console.log('原始密码:', password);
  console.log('BCrypt 哈希:', hash);
}

main();
