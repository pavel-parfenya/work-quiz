import { IsInt, IsString } from 'class-validator';

export class PhotoVoteDto {
  @IsString({ message: 'Голосование уже закрыто.' })
  sessionId!: string;

  @IsString({ message: 'Голосование уже закрыто.' })
  questionId!: string;

  @IsInt({ message: 'Выбери один из фотоответов.' })
  index!: number;
}
