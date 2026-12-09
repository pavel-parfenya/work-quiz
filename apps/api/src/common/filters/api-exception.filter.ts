import {
  type ArgumentsHost,
  Catch,
  type ExceptionFilter,
  HttpException,
  Logger,
} from '@nestjs/common';
import type { Response } from 'express';
import { QuizHttpError } from '../http-error';

interface BodyParserError {
  status?: number;
  type?: string;
}

function isBodyParserError(value: unknown): value is BodyParserError {
  return typeof value === 'object' && value !== null && ('type' in value || 'status' in value);
}

function extractHttpExceptionMessage(exception: HttpException): string {
  const payload = exception.getResponse();
  if (typeof payload === 'string') return payload;
  if (typeof payload === 'object' && payload !== null) {
    if ('error' in payload && typeof payload.error === 'string' && !('message' in payload)) {
      return payload.error;
    }
    if ('message' in payload) {
      if (Array.isArray(payload.message) && typeof payload.message[0] === 'string') {
        return payload.message[0];
      }
      if (typeof payload.message === 'string') {
        return payload.message;
      }
    }
  }
  return 'Не удалось обработать запрос.';
}

@Catch()
export class ApiExceptionFilter implements ExceptionFilter {
  private readonly logger = new Logger(ApiExceptionFilter.name);

  catch(exception: unknown, host: ArgumentsHost): void {
    const response = host.switchToHttp().getResponse<Response>();
    if (response.destroyed) return;
    if (response.headersSent) {
      response.destroy();
      return;
    }

    if (exception instanceof QuizHttpError) {
      this.sendJson(response, exception.statusCode, extractHttpExceptionMessage(exception));
      return;
    }

    if (exception instanceof HttpException) {
      const status = exception.getStatus();
      const message = status === 404
        ? 'Страница не найдена.'
        : extractHttpExceptionMessage(exception);
      this.sendJson(response, status, message);
      return;
    }

    if (isBodyParserError(exception)) {
      if (exception.type === 'entity.too.large' || exception.status === 413) {
        this.sendJson(response, 413, 'Слишком большой запрос.');
        return;
      }
      if (exception.type === 'entity.parse.failed' || exception.status === 400) {
        this.sendJson(response, 400, 'Не удалось прочитать запрос. Попробуй ещё раз.');
        return;
      }
    }

    const detail = exception instanceof Error ? exception.message : 'Unknown internal error';
    this.logger.error(`Unhandled API error: ${detail}`);
    this.sendJson(response, 500, 'Сервер не смог обработать запрос. Попробуй ещё раз.');
  }

  private sendJson(response: Response, status: number, error: string): void {
    response.status(status);
    response.setHeader('Content-Type', 'application/json; charset=utf-8');
    response.setHeader('Cache-Control', 'no-store');
    response.end(JSON.stringify({ error }));
  }
}
