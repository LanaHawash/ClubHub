import { BadRequestException } from '@nestjs/common';

export const MAX_IMAGE_SIZE = 5 * 1024 * 1024;

export type UploadedImage = {
  buffer: Buffer;
  mimetype: string;
};

export function detectImage(buffer: Buffer) {
  if (
    buffer.length >= 8 &&
    buffer.subarray(0, 8).equals(
      Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]),
    )
  ) {
    return {
      extension: 'png',
      mime: 'image/png',
    };
  }

  if (
    buffer.length >= 3 &&
    buffer[0] === 0xff &&
    buffer[1] === 0xd8 &&
    buffer[2] === 0xff
  ) {
    return {
      extension: 'jpg',
      mime: 'image/jpeg',
    };
  }

  if (
    buffer.length >= 12 &&
    buffer.toString('ascii', 0, 4) === 'RIFF' &&
    buffer.toString('ascii', 8, 12) === 'WEBP'
  ) {
    return {
      extension: 'webp',
      mime: 'image/webp',
    };
  }

  return null;
}

export function validateUploadedImage(
  file?: UploadedImage,
) {
  if (!file?.buffer || file.buffer.length === 0) {
    throw new BadRequestException('Choose an image.');
  }

  if (file.buffer.length > MAX_IMAGE_SIZE) {
    throw new BadRequestException(
      'Image must not exceed 5 MB.',
    );
  }

  const detected = detectImage(file.buffer);

  if (!detected || detected.mime !== file.mimetype) {
    throw new BadRequestException(
      'Only valid JPG, PNG, and WebP images are accepted.',
    );
  }

  return detected;
}

export function isStoredImageFilename(
  filename: string,
): boolean {
  return /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\.(png|jpg|webp)$/.test(
    filename,
  );
}

export function getStoredImageMime(
  filename: string,
): string {
  const extension = filename.split('.').pop();

  if (extension === 'png') {
    return 'image/png';
  }

  if (extension === 'webp') {
    return 'image/webp';
  }

  return 'image/jpeg';
}