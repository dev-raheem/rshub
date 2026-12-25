import { createHmac, timingSafeEqual } from 'node:crypto';
import { mkdir, readFile, rm, writeFile } from 'node:fs/promises';
import { dirname, normalize, resolve, sep } from 'node:path';
import { DeleteObjectCommand, GetObjectCommand, PutObjectCommand, S3Client } from '@aws-sdk/client-s3';
import { getSignedUrl } from '@aws-sdk/s3-request-presigner';
import { Injectable, Logger } from '@nestjs/common';
import { AppConfig } from '../../config/app-config.js';
import { AppException } from '../errors/app-exception.js';

export type Visibility = 'public' | 'private';

export interface StoredObject {
  key: string;
  /** public URL (public objects only) */
  url: string | null;
}

/** Storage provider abstraction: local disk (development) or any S3-compatible object store. */
export interface StorageProvider {
  put(key: string, body: Buffer, contentType: string, visibility: Visibility): Promise<StoredObject>;
  get(key: string, visibility: Visibility): Promise<Buffer>;
  delete(key: string, visibility: Visibility): Promise<void>;
  /** short-lived URL for a private object */
  signedUrl(key: string, expiresInSeconds: number): Promise<string>;
  publicUrl(key: string): string;
}

const SAFE_KEY = /^[a-zA-Z0-9][a-zA-Z0-9/_.-]{0,400}$/;
function assertKey(key: string): void {
  if (!SAFE_KEY.test(key) || key.includes('..')) throw AppException.badRequest('Invalid storage key');
}

class LocalStorageProvider implements StorageProvider {
  constructor(
    private readonly root: string,
    private readonly apiBase: string,
    private readonly secret: string,
  ) {}

  private pathFor(key: string, visibility: Visibility): string {
    assertKey(key);
    const base = resolve(this.root, visibility);
    const full = normalize(resolve(base, key));
    if (!full.startsWith(base + sep)) throw AppException.badRequest('Invalid storage key');
    return full;
  }

  async put(key: string, body: Buffer, _contentType: string, visibility: Visibility): Promise<StoredObject> {
    const p = this.pathFor(key, visibility);
    await mkdir(dirname(p), { recursive: true });
    await writeFile(p, body);
    return { key, url: visibility === 'public' ? this.publicUrl(key) : null };
  }

  async get(key: string, visibility: Visibility): Promise<Buffer> {
    return readFile(this.pathFor(key, visibility));
  }

  async delete(key: string, visibility: Visibility): Promise<void> {
    await rm(this.pathFor(key, visibility), { force: true });
  }

  async signedUrl(key: string, expiresInSeconds: number): Promise<string> {
    assertKey(key);
    const exp = Math.floor(Date.now() / 1000) + expiresInSeconds;
    const sig = createHmac('sha256', this.secret).update(`${key}:${exp}`).digest('base64url');
    return `${this.apiBase}/api/v1/files/private?key=${encodeURIComponent(key)}&exp=${exp}&sig=${sig}`;
  }

  verifySignature(key: string, exp: number, sig: string): boolean {
    if (!Number.isFinite(exp) || exp < Math.floor(Date.now() / 1000)) return false;
    const expected = Buffer.from(createHmac('sha256', this.secret).update(`${key}:${exp}`).digest('base64url'));
    const given = Buffer.from(sig);
    return expected.length === given.length && timingSafeEqual(expected, given);
  }

  publicUrl(key: string): string {
    return `${this.apiBase}/media/${key}`;
  }
}

class S3StorageProvider implements StorageProvider {
  private readonly client: S3Client;

  constructor(private readonly config: AppConfig) {
    const e = config.env;
    this.client = new S3Client({
      region: e.S3_REGION,
      endpoint: e.S3_ENDPOINT || undefined,
      forcePathStyle: e.S3_FORCE_PATH_STYLE,
      credentials: { accessKeyId: e.S3_ACCESS_KEY_ID, secretAccessKey: e.S3_SECRET_ACCESS_KEY },
    });
  }

  private bucket(visibility: Visibility): string {
    const e = this.config.env;
    const b = visibility === 'public' ? e.S3_BUCKET_PUBLIC : e.S3_BUCKET_PRIVATE || e.S3_BUCKET_PUBLIC;
    if (!b) throw AppException.notConfigured('S3 storage');
    return b;
  }

  /** Private objects in a shared bucket live under the `private/` prefix (bucket policy must deny public reads). */
  private objectKey(key: string, visibility: Visibility): string {
    assertKey(key);
    const e = this.config.env;
    return visibility === 'private' && !e.S3_BUCKET_PRIVATE ? `private/${key}` : key;
  }

  async put(key: string, body: Buffer, contentType: string, visibility: Visibility): Promise<StoredObject> {
    await this.client.send(
      new PutObjectCommand({
        Bucket: this.bucket(visibility),
        Key: this.objectKey(key, visibility),
        Body: body,
        ContentType: contentType,
        CacheControl: visibility === 'public' ? 'public, max-age=31536000, immutable' : 'private, no-store',
      }),
    );
    return { key, url: visibility === 'public' ? this.publicUrl(key) : null };
  }

  async get(key: string, visibility: Visibility): Promise<Buffer> {
    const res = await this.client.send(new GetObjectCommand({ Bucket: this.bucket(visibility), Key: this.objectKey(key, visibility) }));
    const bytes = await res.Body?.transformToByteArray();
    if (!bytes) throw AppException.notFound('File');
    return Buffer.from(bytes);
  }

  async delete(key: string, visibility: Visibility): Promise<void> {
    await this.client.send(new DeleteObjectCommand({ Bucket: this.bucket(visibility), Key: this.objectKey(key, visibility) }));
  }

  async signedUrl(key: string, expiresInSeconds: number): Promise<string> {
    return getSignedUrl(
      this.client,
      new GetObjectCommand({ Bucket: this.bucket('private'), Key: this.objectKey(key, 'private') }),
      { expiresIn: expiresInSeconds },
    );
  }

  publicUrl(key: string): string {
    const e = this.config.env;
    if (e.S3_PUBLIC_BASE_URL) return `${e.S3_PUBLIC_BASE_URL.replace(/\/$/, '')}/${key}`;
    if (e.S3_ENDPOINT) return `${e.S3_ENDPOINT.replace(/\/$/, '')}/${e.S3_BUCKET_PUBLIC}/${key}`;
    return `https://${e.S3_BUCKET_PUBLIC}.s3.${e.S3_REGION}.amazonaws.com/${key}`;
  }
}

@Injectable()
export class StorageService implements StorageProvider {
  private readonly logger = new Logger(StorageService.name);
  private readonly provider: StorageProvider;
  readonly driver: 'local' | 's3';
  readonly localRoot: string;

  constructor(private readonly config: AppConfig) {
    this.driver = config.env.STORAGE_DRIVER;
    this.localRoot = resolve(config.env.STORAGE_LOCAL_DIR);
    if (this.driver === 's3') {
      if (!config.integrations.s3) this.logger.warn('STORAGE_DRIVER=s3 but S3 credentials are incomplete — uploads will fail');
      this.provider = new S3StorageProvider(config);
    } else {
      if (config.isProd) this.logger.warn('Using LOCAL disk storage in production — configure S3 for multi-instance deployments');
      this.provider = new LocalStorageProvider(this.localRoot, config.env.API_PUBLIC_URL.replace(/\/$/, ''), config.env.APP_SECRET);
    }
  }

  put(key: string, body: Buffer, contentType: string, visibility: Visibility) {
    return this.provider.put(key, body, contentType, visibility);
  }
  get(key: string, visibility: Visibility) {
    return this.provider.get(key, visibility);
  }
  delete(key: string, visibility: Visibility) {
    return this.provider.delete(key, visibility);
  }
  signedUrl(key: string, expiresInSeconds = 300) {
    return this.provider.signedUrl(key, expiresInSeconds);
  }
  publicUrl(key: string) {
    return this.provider.publicUrl(key);
  }

  /** Local driver only: validate a signed private-file URL. */
  verifyLocalSignature(key: string, exp: number, sig: string): boolean {
    return this.provider instanceof LocalStorageProvider && this.provider.verifySignature(key, exp, sig);
  }
}
