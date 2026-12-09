import { formats, maxPlayerPhotoBytes } from '@work-quiz/shared';

export const maxAvatarSourceBytes = 20 * 1024 ** 2;
const PHOTO_ANSWER_MAX_BYTES = 256 * 1024;
const PHOTO_EXTENSIONS: Record<string, string> = {
  'image/jpeg': 'jpg',
  'image/png': 'png',
  'image/webp': 'webp',
};

export interface CropPosition {
  readonly x: number;
  readonly y: number;
}

export interface CropRect {
  readonly x: number;
  readonly y: number;
  readonly width: number;
  readonly height: number;
}

export function clampPosition(value: number): number {
  return Math.max(0, Math.min(1, value));
}

export function cropBounds(
  width: number,
  height: number,
  ratio: number,
  zoom: number,
  position: CropPosition,
): CropRect {
  const cropWidth = Math.min(width, height * ratio) / zoom;
  const cropHeight = Math.min(height, width / ratio) / zoom;
  return {
    x: (width - cropWidth) * clampPosition(position.x),
    y: (height - cropHeight) * clampPosition(position.y),
    width: cropWidth,
    height: cropHeight,
  };
}

export function drawCrop(
  canvas: HTMLCanvasElement,
  image: CanvasImageSource,
  crop: CropRect,
): void {
  const context = canvas.getContext('2d');
  if (!context) return;
  context.clearRect(0, 0, canvas.width, canvas.height);
  context.drawImage(image, crop.x, crop.y, crop.width, crop.height, 0, 0, canvas.width, canvas.height);
}

function createCropCanvas(image: CanvasImageSource, crop: CropRect, scale: number): HTMLCanvasElement {
  const canvas = document.createElement('canvas');
  canvas.width = Math.max(1, Math.round(crop.width * scale));
  canvas.height = Math.max(1, Math.round(crop.height * scale));
  drawCrop(canvas, image, crop);
  return canvas;
}

function encodeCanvas(canvas: HTMLCanvasElement, type: string, quality: number): Promise<Blob | null> {
  return new Promise(resolve => canvas.toBlob(resolve, type, quality));
}

function encodeJpeg(canvas: HTMLCanvasElement, quality: number): Promise<Blob | null> {
  const context = canvas.getContext('2d');
  if (context) {
    context.globalCompositeOperation = 'destination-over';
    context.fillStyle = '#ffffff';
    context.fillRect(0, 0, canvas.width, canvas.height);
  }
  return encodeCanvas(canvas, 'image/jpeg', quality);
}

function toPhotoFile(photo: Blob, original: File, avatar = false): File {
  const name = avatar ? 'avatar' : original.name.replace(/\.[^.]+$/, '') || 'photo';
  const extension = PHOTO_EXTENSIONS[photo.type] ?? 'jpg';
  return new File([photo], `${name}.${extension}`, { type: photo.type });
}

export async function saveCrop(
  file: File,
  image: CanvasImageSource,
  crop: CropRect,
  avatar: boolean,
): Promise<File> {
  const scale = avatar ? 240 / crop.width : Math.min(1, 1920 / Math.max(crop.width, crop.height));
  const canvas = createCropCanvas(image, crop, scale);
  let photo = avatar ? null : await encodeCanvas(canvas, 'image/webp', 0.9);
  const limit = avatar ? maxPlayerPhotoBytes : formats.photo.maxBytes;
  if (!photo || photo.size > limit) photo = await encodeJpeg(canvas, 0.85);
  if (!photo || !photo.size || photo.size > limit) throw new Error('Не удалось сохранить кадр.');
  return toPhotoFile(photo, file, avatar);
}

export async function preparePhotoAnswer(file: File): Promise<File> {
  const url = URL.createObjectURL(file);
  try {
    const image = new Image();
    image.src = url;
    await image.decode();
    const { naturalWidth: width, naturalHeight: height } = image;
    if (!width || !height) throw new Error('Фото пустое.');
    const edge = Math.max(width, height);
    if (edge <= 960 && file.size <= PHOTO_ANSWER_MAX_BYTES && Object.hasOwn(PHOTO_EXTENSIONS, file.type)) {
      return file;
    }

    const crop: CropRect = { x: 0, y: 0, width, height };
    const attempts: ReadonlyArray<readonly [number, number]> = [[960, 0.78], [640, 0.66]];
    for (const [size, quality] of attempts) {
      const canvas = createCropCanvas(image, crop, Math.min(1, size / edge));
      let photo = await encodeCanvas(canvas, 'image/webp', quality);
      if (photo?.type !== 'image/webp') photo = await encodeJpeg(canvas, quality);
      if (photo?.size && photo.size <= PHOTO_ANSWER_MAX_BYTES) return toPhotoFile(photo, file);
    }
    throw new Error('Фото слишком большое.');
  } finally {
    URL.revokeObjectURL(url);
  }
}
