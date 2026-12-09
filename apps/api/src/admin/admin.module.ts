import { Module } from '@nestjs/common';
import { AuthModule } from '../auth/auth.module';
import { GameModule } from '../game/game.module';
import { MediaModule } from '../media/media.module';
import { QuestionsModule } from '../questions/questions.module';
import { AdminController } from './admin.controller';

@Module({
  imports: [AuthModule, GameModule, MediaModule, QuestionsModule],
  controllers: [AdminController],
})
export class AdminModule {}
