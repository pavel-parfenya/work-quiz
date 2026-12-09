import { Logger } from '@nestjs/common';
import { createApiApp } from './app.factory';
import { loadQuizConfigFromEnv } from './config/quiz-config';

async function bootstrap(): Promise<void> {
  const logger = new Logger('Bootstrap');
  const host = process.env.HOST ?? '127.0.0.1';
  const port = Number(process.env.API_PORT ?? process.env.PORT ?? 4444);
  const config = loadQuizConfigFromEnv();
  const app = await createApiApp(config);
  app.enableShutdownHooks();
  await app.listen(port, host);
  logger.log(`Quiz API listening on http://${host}:${port}`);
}

void bootstrap();
