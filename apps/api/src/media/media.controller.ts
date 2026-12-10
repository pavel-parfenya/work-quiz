import { Controller, HttpCode, Post, Req, Res } from '@nestjs/common';
import type { Request, Response } from 'express';
import { formats, maxPhotoSourceBytes } from '@work-quiz/shared';
import { Public, RateLimit } from '../common/decorators/auth.decorators';
import { QuizHttpError } from '../common/http-error';
import { isMultipartRequest, readMultipartFormData } from '../common/utils/multipart.util';
import { isHeicMagicBytes } from '../common/utils/validation.util';
import { MediaService } from './media.service';

@Controller('api/media')
export class MediaController {
  constructor(private readonly mediaService: MediaService) {}

  @Public()
  @RateLimit({ keyPrefix: 'media-heic', limit: 20 })
  @Post('convert-heic')
  @HttpCode(200)
  async convertHeic(@Req() request: Request, @Res() response: Response): Promise<void> {
    if (!isMultipartRequest(request)) {
      throw new QuizHttpError('Отправь фото в формате HEIC.');
    }
    const sizeError = `Проверь размер файла. ${formats.photo.description}.`;
    const form = await readMultipartFormData(request, maxPhotoSourceBytes + 4096, sizeError);
    const file = form.get('photo');
    if (!(file instanceof File) || !file.size) {
      throw new QuizHttpError('Выбери фото ещё раз.');
    }
    if (file.size > maxPhotoSourceBytes) {
      throw new QuizHttpError(sizeError, 413);
    }
    const bytes = Buffer.from(await file.arrayBuffer());
    if (!isHeicMagicBytes(bytes)) {
      throw new QuizHttpError('Поддерживается конвертация только HEIC/HEIF.');
    }
    const jpeg = await this.mediaService.convertHeicToJpeg(bytes);
    response.writeHead(200, {
      'Content-Type': 'image/jpeg',
      'Content-Length': jpeg.length,
      'Cache-Control': 'no-store',
    });
    response.end(jpeg);
  }
}
