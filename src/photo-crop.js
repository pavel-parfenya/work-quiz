import { formats, maxPlayerPhotoBytes } from '../public/formats.js';

export const maxAvatarSourceBytes = 20 * 1024 ** 2;
const photoAnswerMaxBytes = 256 * 1024;
const photoExtensions = { 'image/jpeg': 'jpg', 'image/png': 'png', 'image/webp': 'webp' };

export const clampPosition = value => Math.max(0, Math.min(1, value));

export function cropBounds(width, height, ratio, zoom, position) {
  const cropWidth = Math.min(width, height * ratio) / zoom;
  const cropHeight = Math.min(height, width / ratio) / zoom;
  return {
    x: (width - cropWidth) * clampPosition(position.x),
    y: (height - cropHeight) * clampPosition(position.y),
    width: cropWidth,
    height: cropHeight,
  };
}

export function drawCrop(canvas, image, crop) {
  const context = canvas.getContext('2d');
  context.clearRect(0, 0, canvas.width, canvas.height);
  context.drawImage(image, crop.x, crop.y, crop.width, crop.height, 0, 0, canvas.width, canvas.height);
}

function cropCanvas(image, crop, scale) {
  const canvas = document.createElement('canvas');
  canvas.width = Math.max(1, Math.round(crop.width * scale));
  canvas.height = Math.max(1, Math.round(crop.height * scale));
  drawCrop(canvas, image, crop);
  return canvas;
}

const encode = (canvas, type, quality) => new Promise(resolve => canvas.toBlob(resolve, type, quality));

function encodeJpeg(canvas, quality) {
  const context = canvas.getContext('2d');
  context.globalCompositeOperation = 'destination-over';
  context.fillStyle = '#ffffff';
  context.fillRect(0, 0, canvas.width, canvas.height);
  return encode(canvas, 'image/jpeg', quality);
}

function photoFile(photo, file, avatar) {
  const name = avatar ? 'avatar' : file.name.replace(/\.[^.]+$/, '') || 'photo';
  return new File([photo], `${name}.${photoExtensions[photo.type]}`, { type: photo.type });
}

export async function saveCrop(file, image, crop, avatar) {
  const scale = avatar ? 240 / crop.width : Math.min(1, 1920 / Math.max(crop.width, crop.height));
  const canvas = cropCanvas(image, crop, scale);
  let photo = avatar ? null : await encode(canvas, 'image/webp', 0.9);
  const limit = avatar ? maxPlayerPhotoBytes : formats.photo.maxBytes;
  if (!photo || photo.size > limit) photo = await encodeJpeg(canvas, 0.85);
  if (!photo || !photo.size || photo.size > limit) throw new Error('Не удалось сохранить кадр.');
  return photoFile(photo, file, avatar);
}

export async function preparePhotoAnswer(file) {
  const url = URL.createObjectURL(file);
  try {
    const image = new Image();
    image.src = url;
    await image.decode();
    const { naturalWidth: width, naturalHeight: height } = image;
    if (!width || !height) throw new Error('Фото пустое.');
    const edge = Math.max(width, height);
    if (edge <= 960 && file.size <= photoAnswerMaxBytes && Object.hasOwn(photoExtensions, file.type)) return file;

    const crop = { x: 0, y: 0, width, height };
    for (const [size, quality] of [[960, 0.78], [640, 0.66]]) {
      const canvas = cropCanvas(image, crop, Math.min(1, size / edge));
      let photo = await encode(canvas, 'image/webp', quality);
      if (photo?.type !== 'image/webp') photo = await encodeJpeg(canvas, quality);
      if (photo?.size && photo.size <= photoAnswerMaxBytes) return photoFile(photo, file);
    }
    throw new Error('Фото слишком большое.');
  } finally {
    URL.revokeObjectURL(url);
  }
}
