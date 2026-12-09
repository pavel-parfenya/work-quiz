import { IsBoolean, IsOptional, IsString } from 'class-validator';

export class PauseGameDto {
  @IsOptional()
  @IsString()
  code?: string;

  @IsOptional()
  @IsString()
  sessionId?: string | null;

  @IsBoolean({ message: 'Выбери действие с игрой.' })
  paused!: boolean;
}
