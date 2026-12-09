import { forwardRef, Module } from '@nestjs/common';
import { AuthModule } from '../auth/auth.module';
import { MediaModule } from '../media/media.module';
import { QuestionsModule } from '../questions/questions.module';
import { GameAssetsService } from './game-assets.service';
import { GameController } from './game.controller';
import { GameService } from './game.service';
import { GameStoreService } from './game-store.service';
import { GameVotingService } from './game-voting.service';

@Module({
  imports: [AuthModule, MediaModule, forwardRef(() => QuestionsModule)],
  controllers: [GameController],
  providers: [GameStoreService, GameService, GameAssetsService, GameVotingService],
  exports: [GameService, GameAssetsService, GameStoreService, GameVotingService],
})
export class GameModule {}
