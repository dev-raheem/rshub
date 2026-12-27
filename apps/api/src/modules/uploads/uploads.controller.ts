import { Controller, Get, Post, Query, Res, UploadedFile, UseInterceptors } from '@nestjs/common';
import { FileInterceptor } from '@nestjs/platform-express';
import { ApiConsumes, ApiTags } from '@nestjs/swagger';
import { Throttle } from '@nestjs/throttler';
import { LIMITS } from '@rshub/shared';
import type { Response } from 'express';
import { z } from 'zod';
import type { AuthUser } from '../../common/auth/auth-context.js';
import { CurrentUser, Public, RequireSeller } from '../../common/auth/decorators.js';
import { CryptoService } from '../../common/crypto/crypto.service.js';
import { AppException, ErrorCode } from '../../common/errors/app-exception.js';
import { detectFileType, processImage, sanitizeFileName } from '../../common/storage/file-validation.js';
import { StorageService } from '../../common/storage/storage.service.js';

const purposeSchema = z.object({
  purpose: z.enum(['product', 'brand', 'category', 'banner', 'review', 'return', 'avatar', 'store']),
});
type Purpose = z.infer<typeof purposeSchema>['purpose'];

const MAX_DIM: Record<Purpose, number> = {
  product: 2000, brand: 600, category: 1000, banner: 2400, review: 1600, return: 1600, avatar: 512, store: 1600,
};

export interface UploadedImage {
  key: string;
  url: string;
  width: number;
  height: number;
}

export interface UploadedPrivateFile {
  key: string;
  fileName: string;
  mimeType: string;
  sizeBytes: number;
}

const fileInterceptor = FileInterceptor('file', { limits: { fileSize: LIMITS.maxUploadBytes, files: 1, fields: 5 } });

@ApiTags('uploads')
@Controller()
export class UploadsController {
  constructor(
    private readonly storage: StorageService,
    private readonly crypto: CryptoService,
  ) {}

  private assertCanUpload(user: AuthUser, purpose: Purpose): void {
    const perms = new Set(user.permissions);
    const ok: Record<Purpose, boolean> = {
      product: perms.has('catalog.manage') || user.seller?.status === 'APPROVED',
      store: user.seller !== null || perms.has('sellers.manage'),
      brand: perms.has('catalog.manage'),
      category: perms.has('catalog.manage'),
      banner: perms.has('cms.manage'),
      review: true,
      return: true,
      avatar: true,
    };
    if (!ok[purpose]) throw AppException.forbidden('You are not allowed to upload this type of image.');
  }

  /** Upload a public image (re-encoded to WebP, metadata stripped). Field name: `file`. */
  @Post('uploads/images')
  @Throttle({ default: { limit: 30, ttl: 60_000 } })
  @ApiConsumes('multipart/form-data')
  @UseInterceptors(fileInterceptor)
  async uploadImage(
    @CurrentUser() user: AuthUser,
    @Query({ schema: purposeSchema }) q: z.infer<typeof purposeSchema>,
    @UploadedFile() file?: Express.Multer.File,
  ): Promise<UploadedImage> {
    if (!file) throw AppException.badRequest('Attach an image in the "file" field.', ErrorCode.INVALID_FILE);
    this.assertCanUpload(user, q.purpose);
    const img = await processImage(file.buffer, { maxDimension: MAX_DIM[q.purpose] });
    const now = new Date();
    const key = `${q.purpose}/${now.getUTCFullYear()}/${String(now.getUTCMonth() + 1).padStart(2, '0')}/${this.crypto.randomToken(16)}.webp`;
    const stored = await this.storage.put(key, img.buffer, img.contentType, 'public');
    return { key, url: stored.url!, width: img.width, height: img.height };
  }

  /** Seller KYC document upload (PDF or image) into PRIVATE storage. */
  @Post('uploads/kyc')
  @RequireSeller({ allowUnapproved: true })
  @Throttle({ default: { limit: 20, ttl: 60_000 } })
  @ApiConsumes('multipart/form-data')
  @UseInterceptors(fileInterceptor)
  async uploadKyc(@CurrentUser() user: AuthUser, @UploadedFile() file?: Express.Multer.File): Promise<UploadedPrivateFile> {
    if (!file) throw AppException.badRequest('Attach a document in the "file" field.', ErrorCode.INVALID_FILE);
    const type = detectFileType(file.buffer);
    if (!type || type === 'image/gif') throw AppException.badRequest('Upload a PDF, JPEG, PNG or WebP file.', ErrorCode.INVALID_FILE);
    let body = file.buffer;
    let mimeType: string = type;
    let ext = 'pdf';
    if (type !== 'application/pdf') {
      const img = await processImage(file.buffer, { maxDimension: 2400, quality: 88 });
      body = img.buffer;
      mimeType = img.contentType;
      ext = 'webp';
    }
    const key = `kyc/${user.seller!.id}/${this.crypto.randomToken(16)}.${ext}`;
    await this.storage.put(key, body, mimeType, 'private');
    return { key, fileName: sanitizeFileName(file.originalname), mimeType, sizeBytes: body.length };
  }

  /** Serves a private file from LOCAL storage via a short-lived signed URL (S3 uses presigned URLs). */
  @Public()
  @Get('files/private')
  async privateFile(
    @Query({ schema: z.object({ key: z.string().min(1).max(400), exp: z.coerce.number().int(), sig: z.string().min(10).max(200) }) })
    q: { key: string; exp: number; sig: string },
    @Res() res: Response,
  ) {
    if (this.storage.driver !== 'local' || !this.storage.verifyLocalSignature(q.key, q.exp, q.sig)) {
      throw AppException.forbidden('This link is invalid or has expired.');
    }
    const buf = await this.storage.get(q.key, 'private').catch(() => {
      throw AppException.notFound('File');
    });
    const type = detectFileType(buf) ?? 'application/octet-stream';
    res.setHeader('Content-Type', type);
    res.setHeader('Cache-Control', 'private, no-store');
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Content-Disposition', 'inline');
    res.end(buf);
  }
}
