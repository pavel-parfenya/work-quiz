import { HttpException } from '@nestjs/common';

export class QuizHttpError extends HttpException {
  readonly statusCode: number;

  constructor(message: string, status = 400) {
    super({ error: message }, status);
    this.statusCode = status;
  }
}
