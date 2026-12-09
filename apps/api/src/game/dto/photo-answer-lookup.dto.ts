import { IsOptional, IsString } from 'class-validator';

export class PhotoAnswerLookupDto {
  @IsOptional()
  @IsString({ message: 'Проверь код организатора.' })
  code?: string;

  @IsString({ message: 'Фотоответ не найден.' })
  questionId!: string;

  @IsString({ message: 'Фотоответ не найден.' })
  playerId!: string;
}
