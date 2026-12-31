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

/** Storage provider abstraction: local disk or any S3-compatible object store (AWS S3, Cloudflare R2, MinIO). */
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

/**
 * Short-lived HMAC-signed links to `GET /api/v1/files/private`, which streams the object through the API.
 * Used by drivers without native presigned URLs (local disk, Netlify Blobs).
 */
class ProxyUrlSigner {
  constructor(
    private readonly apiBase: string,
    private readonly secret: string,
  ) {}

  sign(key: string, expiresInSeconds: number): string {
    assertKey(key);
    const exp = Math.floor(Date.now() / 1000) + expiresInSeconds;
    const sig = createHmac('sha256', this.secret).update(`${key}:${exp}`).digest('base64url');
    return `${this.apiBase}/api/v1/files/private?key=${encodeURIComponent(key)}&exp=${exp}&sig=${sig}`;
  }

  verify(key: string, exp: number, sig: string): boolean {
    if (!Number.isFinite(exp) || exp < Math.floor(Date.now() / 1000)) return false;
    const expected = Buffer.from(createHmac('sha256', this.secret).update(`${key}:${exp}`).digest('base64url'));
    const given = Buffer.from(sig);
    return expected.length === given.length && timingSafeEqual(expected, given);
  }
}

class LocalStorageProvider implements StorageProvider {
  constructor(
    private readonly root: string,
    private readonly apiBase: string,
    readonly signer: ProxyUrlSigner,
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
    return this.signer.sign(key, expiresInSeconds);
  }

  publicUrl(key: string): string {
    return `${this.apiBase}/media/${key}`;
  }
}

/**
 * Netlify Blobs (site-wide stores, persist across deploys). Public objects are served by the API at
 * `/media/<key>` (see app.setup.ts) with CDN caching; private ones only through signed proxy links.
 * Netlify injects the site ID and token at runtime, so there is nothing to configure.
 */
const BLOB_STORES: Record<Visibility, string> = { public: 'media', private: 'private' };

/** Fallback for objects written without metadata (e.g. uploaded with `netlify blobs:set`). */
const TYPES_BY_EXT: Record<string, string> = {
  webp: 'image/webp', avif: 'image/avif', png: 'image/png', jpg: 'image/jpeg', jpeg: 'image/jpeg', gif: 'image/gif', svg: 'image/svg+xml', pdf: 'application/pdf',
};
function contentTypeFromKey(key: string): string {
  return TYPES_BY_EXT[key.split('.').pop()?.toLowerCase() ?? ''] ?? 'application/octet-stream';
}

class NetlifyBlobsStorageProvider implements StorageProvider {
  constructor(
    private readonly apiBase: string,
    readonly signer: ProxyUrlSigner,
  ) {}

  private async store(visibility: Visibility) {
    const { getStore } = await import('@netlify/blobs');
    // strong consistency: an upload is readable immediately (e.g. right after a seller adds an image)
    return getStore({ name: BLOB_STORES[visibility], consistency: 'strong' });
  }

  async put(key: string, body: Buffer, contentType: string, visibility: Visibility): Promise<StoredObject> {
    assertKey(key);
    const bytes = new Uint8Array(body.byteLength);
    bytes.set(body);
    await (await this.store(visibility)).set(key, bytes.buffer, { metadata: { contentType } });
    return { key, url: visibility === 'public' ? this.publicUrl(key) : null };
  }

  async get(key: string, visibility: Visibility): Promise<Buffer> {
    assertKey(key);
    const data = await (await this.store(visibility)).get(key, { type: 'arrayBuffer' });
    if (data === null) throw AppException.notFound('File');
    return Buffer.from(data);
  }

  /** Public object + its content type, for the /media route. Null when missing. */
  async getPublic(key: string): Promise<{ body: Buffer; contentType: string } | null> {
    assertKey(key);
    const entry = await (await this.store('public')).getWithMetadata(key, { type: 'arrayBuffer' });
    if (entry === null) return null;
    const contentType = typeof entry.metadata?.contentType === 'string' ? entry.metadata.contentType : contentTypeFromKey(key);
    return { body: Buffer.from(entry.data), contentType };
  }

  async delete(key: string, visibility: Visibility): Promise<void> {
    assertKey(key);
    await (await this.store(visibility)).delete(key);
  }

  async signedUrl(key: string, expiresInSeconds: number): Promise<string> {
    return this.signer.sign(key, expiresInSeconds);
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
  readonly driver: 'local' | 's3' | 'netlify-blobs';
  readonly localRoot: string;

  constructor(private readonly config: AppConfig) {
    const e = config.env;
    this.driver = e.STORAGE_DRIVER;
    this.localRoot = resolve(e.STORAGE_LOCAL_DIR);
    const apiBase = e.API_PUBLIC_URL.replace(/\/$/, '');
    const signer = new ProxyUrlSigner(apiBase, e.APP_SECRET);
    if (this.driver === 'netlify-blobs') {
      this.provider = new NetlifyBlobsStorageProvider(apiBase, signer);
    } else if (this.driver === 's3') {
      if (!config.integrations.s3) this.logger.warn('STORAGE_DRIVER=s3 but S3 credentials are incomplete — uploads will fail');
      this.provider = new S3StorageProvider(config);
    } else {
      if (config.isProd) this.logger.warn('Using LOCAL disk storage in production — configure S3/R2 for multi-instance deployments');
      this.provider = new LocalStorageProvider(this.localRoot, apiBase, signer);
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

  /** Validate a signed `/files/private` link (local + Netlify Blobs drivers; S3 uses its own presigned URLs). */
  verifyProxySignature(key: string, exp: number, sig: string): boolean {
    const p = this.provider;
    return (p instanceof LocalStorageProvider || p instanceof NetlifyBlobsStorageProvider) && p.signer.verify(key, exp, sig);
  }

  /** Public object for the /media route when the driver keeps media in Netlify Blobs. */
  getPublicBlob(key: string): Promise<{ body: Buffer; contentType: string } | null> {
    const p = this.provider;
    if (!(p instanceof NetlifyBlobsStorageProvider)) return Promise.resolve(null);
    return p.getPublic(key);
  }
}
