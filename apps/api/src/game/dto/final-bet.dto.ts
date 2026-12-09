import { Type } from 'class-transformer';
import {
  IsDefined,
  IsIn,
  IsInt,
  IsObject,
  IsOptional,
  IsString,
  Min,
  ValidateIf,
  ValidateNested,
} from 'class-validator';

export class FinalBetPayloadDto {
  @IsIn(['red', 'black', 'zero'], { message: 'Выбери цвет и укажи ставку в пределах своего баланса.' })
  color!: 'red' | 'black' | 'zero';

  @IsInt({ message: 'Выбери цвет и укажи ставку в пределах своего баланса.' })
  @Min(1, { message: 'Выбери цвет и укажи ставку в пределах своего баланса.' })
  cents!: number;
}

export class FinalBetDto {
  @IsOptional()
  @IsString()
  sessionId?: string | null;

  @ValidateIf((_, value) => value !== null)
  @IsDefined({ message: 'Выбери цвет и укажи ставку в пределах своего баланса.' })
  @IsObject({ message: 'Выбери цвет и укажи ставку в пределах своего баланса.' })
  @ValidateNested()
  @Type(() => FinalBetPayloadDto)
  bet!: FinalBetPayloadDto | null;
}
