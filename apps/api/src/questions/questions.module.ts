import { forwardRef, Module } from '@nestjs/common';
import { AuthModule } from '../auth/auth.module';
import { GameModule } from '../game/game.module';
import { MediaModule } from '../media/media.module';
import { AuthorController } from './author.controller';
import { QuestionParserService } from './question-parser.service';
import { QuestionsController } from './questions.controller';
import { QuestionsRepository } from './questions.repository';

@Module({
  imports: [AuthModule, MediaModule, forwardRef(() => GameModule)],
  controllers: [AuthorController, QuestionsController],
  providers: [QuestionsRepository, QuestionParserService],
  exports: [QuestionsRepository],
})
export class QuestionsModule {}
