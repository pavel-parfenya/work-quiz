import { createHash, createHmac, timingSafeEqual } from 'node:crypto';

export function sha256Digest(value: string): Buffer {
  return createHash('sha256').update(value).digest();
}

export function sha256Base64Url(value: string): string {
  return createHash('sha256').update(value).digest('base64url');
}

export function hmacSha256Base64Url(key: Buffer, value: string): string {
  return createHmac('sha256', key).update(value).digest('base64url');
}

export function timingSafeCompareStrings(actual: string, expected: string): boolean {
  const actualBuf = Buffer.from(actual);
  const expectedBuf = Buffer.from(expected);
  if (actualBuf.length !== expectedBuf.length) return false;
  return timingSafeEqual(actualBuf, expectedBuf);
}

export function timingSafeCompareDigest(value: string, expectedDigest: Buffer): boolean {
  return timingSafeEqual(sha256Digest(value), expectedDigest);
}
