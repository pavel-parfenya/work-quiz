import { IsInt, IsOptional, IsString } from 'class-validator';

export class PlayerVoteDto {
  @IsOptional()
  @IsString()
  sessionId?: string | null;

  @IsInt({ message: 'Голосование уже закрыто.' })
  roundIndex!: number;

  @IsInt({ message: 'Выбери другого игрока.' })
  index!: number;
}
