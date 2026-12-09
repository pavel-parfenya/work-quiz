import { IsIn, IsOptional, IsString } from 'class-validator';
import type { AdminResetMode } from '@work-quiz/shared';

export class AdminResetDto {
  @IsOptional()
  @IsString()
  sessionId?: string | null;

  @IsIn(['restart', 'clear'], { message: 'Выбери вариант сброса.' })
  mode!: AdminResetMode;
}
