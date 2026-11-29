import { BadRequestException } from '@nestjs/common';

import {
  MAX_IMAGE_SIZE,
  detectImage,
  validateUploadedImage,
  isStoredImageFilename,
  getStoredImageMime,
} from './image-validation';

describe('Image validation', () => {
  const png = Buffer.from([
    137, 80, 78, 71, 13, 10, 26, 10,
  ]);

  const jpeg = Buffer.from([
    0xff, 0xd8, 0xff, 0xe0,
  ]);

  const webp = Buffer.from(
    'RIFF0000WEBP',
    'ascii',
  );

  it('accepts PNG signatures', () => {
    expect(
      validateUploadedImage({
        buffer: png,
        mimetype: 'image/png',
      }),
    ).toEqual({
      extension: 'png',
      mime: 'image/png',
    });
  });

  it('accepts JPEG signatures', () => {
    expect(
      validateUploadedImage({
        buffer: jpeg,
        mimetype: 'image/jpeg',
      }),
    ).toEqual({
      extension: 'jpg',
      mime: 'image/jpeg',
    });
  });

  it('accepts WebP signatures', () => {
    expect(
      validateUploadedImage({
        buffer: webp,
        mimetype: 'image/webp',
      }),
    ).toEqual({
      extension: 'webp',
      mime: 'image/webp',
    });
  });

  it('rejects missing files', () => {
    expect(() =>
      validateUploadedImage(),
    ).toThrow(BadRequestException);
  });

  it('rejects empty files', () => {
    expect(() =>
      validateUploadedImage({
        buffer: Buffer.alloc(0),
        mimetype: 'image/png',
      }),
    ).toThrow(BadRequestException);
  });

  it('rejects unsupported file types', () => {
    expect(() =>
      validateUploadedImage({
        buffer: Buffer.from('Not an image'),
        mimetype: 'text/plain',
      }),
    ).toThrow(BadRequestException);
  });

  it('rejects SVG images', () => {
    expect(() =>
      validateUploadedImage({
        buffer: Buffer.from('<svg></svg>'),
        mimetype: 'image/svg+xml',
      }),
    ).toThrow(BadRequestException);
  });

  it('rejects mismatched MIME types', () => {
    expect(() =>
      validateUploadedImage({
        buffer: png,
        mimetype: 'image/jpeg',
      }),
    ).toThrow(BadRequestException);
  });

  it('rejects oversized images', () => {
    const buffer =
      Buffer.alloc(MAX_IMAGE_SIZE + 1);

    png.copy(buffer);

    expect(() =>
      validateUploadedImage({
        buffer,
        mimetype: 'image/png',
      }),
    ).toThrow(BadRequestException);
  });

  it('accepts the exact maximum file size', () => {
    const buffer =
      Buffer.alloc(MAX_IMAGE_SIZE);

    png.copy(buffer);

    expect(
      validateUploadedImage({
        buffer,
        mimetype: 'image/png',
      }),
    ).toEqual({
      extension: 'png',
      mime: 'image/png',
    });
  });

  it('rejects unrecognized signatures', () => {
    expect(
      detectImage(Buffer.from('invalid')),
    ).toBeNull();
  });

  it('accepts generated image filenames', () => {
    expect(
      isStoredImageFilename(
        '550e8400-e29b-41d4-a716-446655440000.png',
      ),
    ).toBe(true);
  });

  it('rejects path traversal', () => {
    expect(
      isStoredImageFilename('../../photo.png'),
    ).toBe(false);
  });

  it('rejects unsupported filename extensions', () => {
    expect(
      isStoredImageFilename(
        '550e8400-e29b-41d4-a716-446655440000.svg',
      ),
    ).toBe(false);
  });

  it('returns the correct stored image MIME types', () => {
    expect(getStoredImageMime('photo.png'))
      .toBe('image/png');

    expect(getStoredImageMime('photo.jpg'))
      .toBe('image/jpeg');

    expect(getStoredImageMime('photo.webp'))
      .toBe('image/webp');
  });
});