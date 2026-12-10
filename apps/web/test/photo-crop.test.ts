import assert from 'node:assert/strict';
import { test } from 'node:test';
import { cropBounds, preparePhotoAnswer } from '../src/lib/photo-crop';

test('photo cropping preserves frame proportions and keeps the selected area inside the image', () => {
  const center = { x: 0.5, y: 0.5 };
  assert.deepEqual(cropBounds(800, 400, 2, 1, center), { x: 0, y: 0, width: 800, height: 400 });
  assert.deepEqual(cropBounds(800, 400, 1, 1, center), { x: 200, y: 0, width: 400, height: 400 });
  assert.deepEqual(cropBounds(800, 400, 1, 2, { x: 2, y: -1 }), { x: 600, y: 0, width: 200, height: 200 });
  assert.deepEqual(cropBounds(400, 800, 2, 2, center), { x: 100, y: 350, width: 200, height: 100 });
});

test('photo answers keep the image proportions and shrink further when the first rendition is too large', async t => {
  const sizes: Array<[number, number]> = [];
  const originalImage = Object.getOwnPropertyDescriptor(globalThis, 'Image');
  const originalDocument = Object.getOwnPropertyDescriptor(globalThis, 'document');

  class FakeImage {
    src = '';
    naturalWidth = 4000;
    naturalHeight = 3000;
    async decode(): Promise<void> {}
  }

  Object.defineProperty(globalThis, 'Image', {
    configurable: true,
    writable: true,
    value: FakeImage,
  });

  Object.defineProperty(globalThis, 'document', {
    configurable: true,
    writable: true,
    value: {
      createElement() {
        return {
          width: 0,
          height: 0,
          getContext: () => ({ clearRect() {}, drawImage() {} }),
          toBlob(callback: BlobCallback, type?: string) {
            sizes.push([this.width, this.height]);
            callback(new Blob([Buffer.alloc(sizes.length === 1 ? 300_000 : 100_000)], { type }));
          },
        };
      },
    },
  });

  t.after(() => {
    if (originalImage) Object.defineProperty(globalThis, 'Image', originalImage);
    else Reflect.deleteProperty(globalThis, 'Image');
    if (originalDocument) Object.defineProperty(globalThis, 'document', originalDocument);
    else Reflect.deleteProperty(globalThis, 'document');
  });

  const photo = await preparePhotoAnswer(
    new File([Buffer.alloc(500_000)], 'photo.jpg', { type: 'image/jpeg' }),
  );
  assert.deepEqual(sizes, [
    [960, 720],
    [640, 480],
  ]);
  assert.equal(photo.name, 'photo.webp');
  assert.equal(photo.size, 100_000);
});

test('saveCrop retries lower JPEG qualities for avatars and ignores Safari PNG fallback for WebP', async t => {
  const { saveCrop } = await import('../src/lib/photo-crop');
  const originalDocument = Object.getOwnPropertyDescriptor(globalThis, 'document');
  const recorded: Array<{ type: string; quality: number | undefined; width: number }> = [];

  Object.defineProperty(globalThis, 'document', {
    configurable: true,
    writable: true,
    value: {
      createElement() {
        return {
          width: 0,
          height: 0,
          getContext: () => ({ clearRect() {}, drawImage() {}, fillRect() {} }),
          toBlob(callback: BlobCallback, type = 'image/png', quality?: number) {
            recorded.push({ type, quality, width: this.width });
            if (type === 'image/webp') {
              // Simulate Safari returning PNG instead of WebP.
              callback(new Blob([Buffer.alloc(1_500_000)], { type: 'image/png' }));
              return;
            }
            const bytes = quality !== undefined && quality <= 0.65 ? 60_000 : 120_000;
            callback(new Blob([Buffer.alloc(bytes)], { type }));
          },
        };
      },
    },
  });

  t.after(() => {
    if (originalDocument) Object.defineProperty(globalThis, 'document', originalDocument);
    else Reflect.deleteProperty(globalThis, 'document');
  });

  const fakeImage = document.createElement('canvas');
  const avatarFile = await saveCrop(
    new File([Buffer.alloc(10)], 'IMG_0001.HEIC', { type: 'image/heic' }),
    fakeImage,
    { x: 0, y: 0, width: 1000, height: 1000 },
    true,
  );
  assert.equal(avatarFile.name, 'avatar.jpg');
  assert.equal(avatarFile.type, 'image/jpeg');
  assert.equal(avatarFile.size, 60_000);
  assert.equal(recorded.length, 3);

  recorded.length = 0;
  const questionPhoto = await saveCrop(
    new File([Buffer.alloc(10)], 'IMG_0002.HEIC', { type: 'image/heic' }),
    fakeImage,
    { x: 0, y: 0, width: 4000, height: 3000 },
    false,
  );
  assert.equal(questionPhoto.name, 'IMG_0002.jpg');
  assert.equal(questionPhoto.type, 'image/jpeg');
  assert.equal(recorded[0]?.type, 'image/webp');
  assert.equal(recorded[1]?.type, 'image/jpeg');
});

test('isLikelyHeicFile detects HEIC by extension, MIME, and ftyp magic bytes', async () => {
  const { isLikelyHeicFile } = await import('../src/lib/photo-crop');

  assert.equal(await isLikelyHeicFile(new File([Buffer.alloc(32)], 'IMG_1.HEIC', { type: '' })), true);
  assert.equal(await isLikelyHeicFile(new File([Buffer.alloc(32)], 'photo', { type: 'image/heif' })), true);

  const heicHeader = Buffer.concat([
    Buffer.from([0x00, 0x00, 0x00, 0x18]),
    Buffer.from('ftypheic', 'latin1'),
    Buffer.alloc(12),
  ]);
  assert.equal(await isLikelyHeicFile(new File([heicHeader], 'photo.bin', { type: 'application/octet-stream' })), true);

  const pngHeader = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0, 0, 0, 0, 0, 0, 0, 0]);
  assert.equal(await isLikelyHeicFile(new File([pngHeader], 'photo.png', { type: 'image/png' })), false);
});

test('decodePhotoFile falls back to /api/media/convert-heic when native decode fails on HEIC', async t => {
  const { decodePhotoFile } = await import('../src/lib/photo-crop');
  const originalImage = Object.getOwnPropertyDescriptor(globalThis, 'Image');
  const originalFetch = Object.getOwnPropertyDescriptor(globalThis, 'fetch');
  let decodeCalls = 0;
  let fetchUrl = '';

  class FakeImage {
    src = '';
    naturalWidth = 1200;
    naturalHeight = 900;
    async decode(): Promise<void> {
      decodeCalls += 1;
      if (decodeCalls === 1) throw new Error('HEIC unsupported natively');
    }
  }

  Object.defineProperty(globalThis, 'Image', {
    configurable: true,
    writable: true,
    value: FakeImage,
  });

  Object.defineProperty(globalThis, 'fetch', {
    configurable: true,
    writable: true,
    value: async (input: string | URL | Request) => {
      fetchUrl = typeof input === 'string' ? input : input.toString();
      return new Response(new Blob([Buffer.from([0xff, 0xd8, 0xff])], { type: 'image/jpeg' }), {
        status: 200,
        headers: { 'Content-Type': 'image/jpeg' },
      });
    },
  });

  t.after(() => {
    if (originalImage) Object.defineProperty(globalThis, 'Image', originalImage);
    else Reflect.deleteProperty(globalThis, 'Image');
    if (originalFetch) Object.defineProperty(globalThis, 'fetch', originalFetch);
    else Reflect.deleteProperty(globalThis, 'fetch');
  });

  const decoded = await decodePhotoFile(
    new File([Buffer.alloc(32)], 'IMG_9999.HEIC', { type: 'image/heic' }),
  );
  assert.equal(fetchUrl, '/api/media/convert-heic');
  assert.equal(decodeCalls, 2);
  assert.equal(decoded.naturalWidth, 1200);
});
