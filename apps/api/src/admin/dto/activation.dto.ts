import { IsBoolean } from 'class-validator';

export class ActivationDto {
  @IsBoolean({ message: 'Выбери режим игры.' })
  active!: boolean;
}
