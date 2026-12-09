import { IsString } from 'class-validator';

export class AdminLoginDto {
  @IsString({ message: 'Проверь логин и пароль.' })
  username!: string;

  @IsString({ message: 'Проверь логин и пароль.' })
  password!: string;
}
