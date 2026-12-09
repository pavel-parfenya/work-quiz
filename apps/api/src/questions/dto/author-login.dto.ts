import { IsString } from 'class-validator';

export class AuthorLoginDto {
  @IsString({ message: 'Введи никнейм длиной от 1 до 120 символов.' })
  name!: string;
}
