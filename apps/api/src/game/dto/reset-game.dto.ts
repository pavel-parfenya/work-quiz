import { IsOptional, IsString } from 'class-validator';

export class ResetGameDto {
  @IsOptional()
  @IsString({ message: 'Проверь код организатора.' })
  code?: string;

  @IsOptional()
  @IsString()
  sessionId?: string | null;
}
