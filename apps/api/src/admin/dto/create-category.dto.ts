import { IsString, MaxLength } from 'class-validator';
import { maxCategoryLength } from '@work-quiz/shared';

export class CreateCategoryDto {
  @IsString({ message: 'Укажи название категории.' })
  @MaxLength(maxCategoryLength, {
    message: `Сократите название категории до ${maxCategoryLength} символов.`,
  })
  name!: string;
}
