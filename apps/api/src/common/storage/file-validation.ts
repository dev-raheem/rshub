import sharp from 'sharp';
import { AppException, ErrorCode } from '../errors/app-exception.js';

export type DetectedType = 'image/jpeg' | 'image/png' | 'image/webp' | 'image/gif' | 'application/pdf';

/** Detect file type from magic bytes — never trust the client-supplied mimetype or extension. */
export function detectFileType(buf: Buffer): DetectedType | null {
  if (buf.length < 12) return null;
  if (buf[0] === 0xff && buf[1] === 0xd8 && buf[2] === 0xff) return 'image/jpeg';
  if (buf.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]))) return 'image/png';
  if (buf.subarray(0, 4).toString('ascii') === 'RIFF' && buf.subarray(8, 12).toString('ascii') === 'WEBP') return 'image/webp';
  if (buf.subarray(0, 6).toString('ascii') === 'GIF87a' || buf.subarray(0, 6).toString('ascii') === 'GIF89a') return 'image/gif';
  if (buf.subarray(0, 5).toString('ascii') === '%PDF-') return 'application/pdf';
  return null;
}

export interface ProcessedImage {
  buffer: Buffer;
  width: number;
  height: number;
  contentType: 'image/webp';
}

/**
 * Re-encode an uploaded image to WebP: strips EXIF/GPS metadata and any embedded payloads,
 * caps dimensions and rejects decompression bombs.
 */
export async function processImage(input: Buffer, opts: { maxDimension?: number; quality?: number } = {}): Promise<ProcessedImage> {
  const type = detectFileType(input);
  if (!type || type === 'application/pdf') {
    throw AppException.badRequest('Only JPEG, PNG, WebP or GIF images are allowed.', ErrorCode.INVALID_FILE);
  }
  const max = opts.maxDimension ?? 2000;
  try {
    const image = sharp(input, { limitInputPixels: 40_000_000, failOn: 'error' }).rotate();
    const meta = await image.metadata();
    if (!meta.width || !meta.height) throw new Error('no dimensions');
    const { data, info } = await image
      .resize({ width: max, height: max, fit: 'inside', withoutEnlargement: true })
      .webp({ quality: opts.quality ?? 82 })
      .toBuffer({ resolveWithObject: true });
    return { buffer: data, width: info.width, height: info.height, contentType: 'image/webp' };
  } catch {
    throw AppException.badRequest('The image could not be processed. Please upload a valid image file.', ErrorCode.INVALID_FILE);
  }
}

/** Safe file name for display/storage metadata (never used as a path). */
export function sanitizeFileName(name: string): string {
  return (name || 'file').replace(/[^\w.-]+/g, '_').slice(0, 120);
}
