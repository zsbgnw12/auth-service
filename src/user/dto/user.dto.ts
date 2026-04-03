import { IsString, IsNotEmpty, IsEnum, IsOptional, IsEmail, MinLength, IsBoolean } from 'class-validator';

// 创建客户
export class CreateCustomerDto {
  @IsString()
  @IsNotEmpty()
  name: string;

  @IsOptional()
  @IsEnum(['NORMAL', 'KEY', 'EXCLUSIVE'])
  tier?: 'NORMAL' | 'KEY' | 'EXCLUSIVE';
}

// 创建工程师
export class CreateEngineerDto {
  @IsString()
  @IsNotEmpty()
  username: string;

  @IsEmail()
  email: string;

  @IsString()
  @MinLength(6)
  password: string;

  @IsEnum(['L1', 'L2', 'L3'])
  level: 'L1' | 'L2' | 'L3';

  @IsOptional()
  @IsBoolean()
  isAdmin?: boolean;
}

// 创建运营
export class CreateOperatorDto {
  @IsString()
  @IsNotEmpty()
  username: string;

  @IsEmail()
  email: string;

  @IsString()
  @MinLength(6)
  password: string;
}

// 修改密码
export class ChangePasswordDto {
  @IsString()
  @IsNotEmpty()
  oldPassword: string;

  @IsString()
  @MinLength(6)
  newPassword: string;
}

// 更新用户信息
export class UpdateUserDto {
  @IsOptional()
  @IsEmail()
  email?: string;

  @IsOptional()
  @IsBoolean()
  isActive?: boolean;
}
