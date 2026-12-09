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
