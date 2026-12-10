import { type DynamicModule, Global, Module } from '@nestjs/common';
import { APP_FILTER, APP_GUARD } from '@nestjs/core';
import { AdminModule } from './admin/admin.module';
import { AuthModule } from './auth/auth.module';
import { ApiExceptionFilter } from './common/filters/api-exception.filter';
import { RateLimitGuard } from './common/guards/rate-limit.guard';
import { SessionGuard } from './common/guards/session.guard';
import { QUIZ_CONFIG, type QuizConfig } from './config/quiz-config';
import { GameModule } from './game/game.module';
import { HealthController } from './health.controller';
import { MediaModule } from './media/media.module';
import { QuestionsModule } from './questions/questions.module';

@Global()
@Module({})
export class QuizConfigModule {
  static forRoot(config: QuizConfig): DynamicModule {
    return {
      module: QuizConfigModule,
      providers: [{ provide: QUIZ_CONFIG, useValue: config }],
      exports: [QUIZ_CONFIG],
    };
  }
}

@Module({})
export class AppModule {
  static forRoot(config: QuizConfig): DynamicModule {
    return {
      module: AppModule,
      imports: [
        QuizConfigModule.forRoot(config),
        AuthModule,
        MediaModule,
        QuestionsModule,
        GameModule,
        AdminModule,
      ],
      controllers: [HealthController],
      providers: [
        { provide: APP_GUARD, useClass: SessionGuard },
        { provide: APP_GUARD, useClass: RateLimitGuard },
        { provide: APP_FILTER, useClass: ApiExceptionFilter },
      ],
    };
  }
}
