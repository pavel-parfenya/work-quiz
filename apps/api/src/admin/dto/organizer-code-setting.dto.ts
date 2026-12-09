import { IsString, MaxLength } from 'class-validator';

export class OrganizerCodeSettingDto {
  @IsString({ message: 'Введи код организатора.' })
  @MaxLength(128, { message: 'Код организатора не должен быть длиннее 128 символов.' })
  code!: string;
}
