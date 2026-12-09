import { IsOptional, IsString } from 'class-validator';

export class OrganizerCodeDto {
  @IsOptional()
  @IsString({ message: 'Проверь код организатора.' })
  code?: string;
}
