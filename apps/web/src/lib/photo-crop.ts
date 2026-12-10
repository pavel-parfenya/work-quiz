import { formats, maxPhotoSourceBytes, maxPlayerPhotoBytes } from '@work-quiz/shared';

export const maxAvatarSourceBytes = maxPhotoSourceBytes;
const PHOTO_ANSWER_MAX_BYTES = 256 * 1024;
const PHOTO_EXTENSIONS: Record<string, string> = {
  'image/jpeg': 'jpg',
  'image/png': 'png',
  'image/webp': 'webp',
};
const HEIC_MIME_TYPES = new Set(['image/heic', 'image/heif', 'image/heic-sequence', 'image/heif-sequence']);
const HEIC_NAME_PATTERN = /\.(?:heic|heif)$/i;
const HEIC_BRANDS = new Set(['heic', 'heix', 'hevc', 'hevx', 'mif1', 'msf1', 'heim', 'heis', 'hevm', 'hevs']);

const AVATAR_ATTEMPTS: ReadonlyArray<readonly [number, number]> = [
  [240, 0.85],
  [240, 0.75],
  [240, 0.65],
  [240, 0.52],
  [180, 0.6],
  [180, 0.45],
];

const PHOTO_JPEG_ATTEMPTS: ReadonlyArray<readonly [number, number]> = [
  [1920, 0.86],
  [1920, 0.76],
  [1920, 0.64],
  [1440, 0.72],
  [1440, 0.56],
];

const PHOTO_ANSWER_ATTEMPTS: ReadonlyArray<readonly [number, number]> = [
  [960, 0.78],
  [640, 0.66],
  [512, 0.56],
  [420, 0.46],
];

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

function releaseCanvas(canvas: HTMLCanvasElement): void {
  canvas.width = 0;
  canvas.height = 0;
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

function decodeBlob(blob: Blob): Promise<HTMLImageElement> {
  const url = URL.createObjectURL(blob);
  const image = new Image();
  image.src = url;
  return image
    .decode()
    .then(() => {
      if (!image.naturalWidth || !image.naturalHeight) throw new Error('Фото пустое.');
      return image;
    })
    .finally(() => {
      URL.revokeObjectURL(url);
    });
}

function readAscii(bytes: Uint8Array, start: number, end: number): string {
  let result = '';
  for (let index = start; index < end; index += 1) {
    result += String.fromCharCode(bytes[index] ?? 0);
  }
  return result;
}

export async function isLikelyHeicFile(file: File): Promise<boolean> {
  if (HEIC_MIME_TYPES.has(file.type.toLowerCase()) || HEIC_NAME_PATTERN.test(file.name)) {
    return true;
  }
  if (file.size < 16) return false;
  const header = new Uint8Array(await file.slice(0, 64).arrayBuffer());
  if (header.length < 16 || readAscii(header, 4, 8) !== 'ftyp') return false;
  if (HEIC_BRANDS.has(readAscii(header, 8, 12).toLowerCase())) return true;
  for (let offset = 16; offset + 4 <= header.length; offset += 4) {
    if (HEIC_BRANDS.has(readAscii(header, offset, offset + 4).toLowerCase())) return true;
  }
  return false;
}

async function convertHeicOnServer(file: File, signal?: AbortSignal): Promise<Blob> {
  const data = new FormData();
  data.set('photo', file, file.name || 'photo.heic');
  const response = await fetch('/api/media/convert-heic', {
    method: 'POST',
    body: data,
    signal,
  });
  if (!response.ok) {
    throw new Error('Не удалось открыть HEIC-фото.');
  }
  return response.blob();
}

export async function decodePhotoFile(file: File, signal?: AbortSignal): Promise<HTMLImageElement> {
  try {
    return await decodeBlob(file);
  } catch {
    if (!(await isLikelyHeicFile(file))) {
      throw new Error('Не удалось открыть фото.');
    }
    const jpeg = await convertHeicOnServer(file, signal);
    return decodeBlob(jpeg);
  }
}

async function encodeAvatarCrop(image: CanvasImageSource, crop: CropRect): Promise<Blob | null> {
  for (const [edge, quality] of AVATAR_ATTEMPTS) {
    const canvas = createCropCanvas(image, crop, edge / crop.width);
    try {
      const photo = await encodeJpeg(canvas, quality);
      if (photo?.size && photo.size <= maxPlayerPhotoBytes) return photo;
    } finally {
      releaseCanvas(canvas);
    }
  }
  return null;
}

async function encodeRegularCrop(image: CanvasImageSource, crop: CropRect): Promise<Blob | null> {
  const limit = formats.photo.maxBytes;
  const maxCropEdge = Math.max(crop.width, crop.height);
  const webpCanvas = createCropCanvas(image, crop, Math.min(1, 1920 / maxCropEdge));
  try {
    const webp = await encodeCanvas(webpCanvas, 'image/webp', 0.9);
    if (webp?.type === 'image/webp' && webp.size && webp.size <= limit) return webp;
  } finally {
    releaseCanvas(webpCanvas);
  }

  for (const [edge, quality] of PHOTO_JPEG_ATTEMPTS) {
    const canvas = createCropCanvas(image, crop, Math.min(1, edge / maxCropEdge));
    try {
      const jpeg = await encodeJpeg(canvas, quality);
      if (jpeg?.size && jpeg.size <= limit) return jpeg;
    } finally {
      releaseCanvas(canvas);
    }
  }
  return null;
}

export async function saveCrop(
  file: File,
  image: CanvasImageSource,
  crop: CropRect,
  avatar: boolean,
): Promise<File> {
  const photo = avatar
    ? await encodeAvatarCrop(image, crop)
    : await encodeRegularCrop(image, crop);
  if (!photo || !photo.size) throw new Error('Не удалось сохранить кадр.');
  return toPhotoFile(photo, file, avatar);
}

export async function preparePhotoAnswer(file: File): Promise<File> {
  const image = await decodePhotoFile(file);
  const { naturalWidth: width, naturalHeight: height } = image;
  const edge = Math.max(width, height);
  if (edge <= 960 && file.size <= PHOTO_ANSWER_MAX_BYTES && Object.hasOwn(PHOTO_EXTENSIONS, file.type)) {
    return file;
  }

  const crop: CropRect = { x: 0, y: 0, width, height };
  for (const [size, quality] of PHOTO_ANSWER_ATTEMPTS) {
    const canvas = createCropCanvas(image, crop, Math.min(1, size / edge));
    try {
      let photo = await encodeCanvas(canvas, 'image/webp', quality);
      if (photo?.type !== 'image/webp') photo = await encodeJpeg(canvas, quality);
      if (photo?.size && photo.size <= PHOTO_ANSWER_MAX_BYTES) return toPhotoFile(photo, file);
    } finally {
      releaseCanvas(canvas);
    }
  }
  throw new Error('Фото слишком большое.');
}
