import 'reflect-metadata';
import { ValidationPipe } from '@nestjs/common';
import { NestFactory } from '@nestjs/core';
import { ExpressAdapter, type NestExpressApplication } from '@nestjs/platform-express';
import express, { type NextFunction, type Request, type Response } from 'express';
import { AppModule } from './app.module';
import { buildQuizConfig, type QuizConfig, type QuizConfigInput } from './config/quiz-config';
import { GameService } from './game/game.service';

export async function createApiApp(configInput: QuizConfigInput | QuizConfig = {}): Promise<NestExpressApplication> {
  const config: QuizConfig = 'secureCookieAttr' in configInput
    ? configInput
    : buildQuizConfig(configInput);

  const expressApp = express();
  expressApp.disable('x-powered-by');
  expressApp.set('trust proxy', 'loopback, linklocal, uniquelocal');
  expressApp.use((_req: Request, res: Response, next: NextFunction) => {
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('X-Frame-Options', 'DENY');
    res.setHeader('Cache-Control', 'no-store');
    next();
  });
  expressApp.use(express.json({ limit: '4kb', strict: true }));
  expressApp.use((err: unknown, _req: Request, res: Response, next: NextFunction) => {
    if (!err || typeof err !== 'object') {
      next(err);
      return;
    }
    const type = 'type' in err && typeof err.type === 'string' ? err.type : undefined;
    const status = 'status' in err && typeof err.status === 'number' ? err.status : undefined;
    if (type === 'entity.too.large' || status === 413) {
      res.status(413).json({ error: 'Слишком большой запрос.' });
      return;
    }
    if (type === 'entity.parse.failed' || status === 400) {
      res.status(400).json({ error: 'Не удалось прочитать запрос. Попробуй ещё раз.' });
      return;
    }
    next(err);
  });

  const app = await NestFactory.create<NestExpressApplication>(
    AppModule.forRoot(config),
    new ExpressAdapter(expressApp),
    { bodyParser: false, logger: process.env.NODE_ENV === 'test' ? ['error'] : undefined },
  );

  app.useGlobalPipes(
    new ValidationPipe({
      whitelist: true,
      transform: true,
      transformOptions: { enableImplicitConversion: false },
    }),
  );

  const gameService = app.get(GameService);
  const httpServer = app.getHttpServer();
  httpServer.on('listening', () => gameService.useLiveClock(true));
  httpServer.on('close', () => gameService.useLiveClock(false));

  return app;
}
