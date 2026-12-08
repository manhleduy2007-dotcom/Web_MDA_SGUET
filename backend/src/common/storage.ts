import {
  BadRequestException,
  Controller,
  Get,
  Global,
  Injectable,
  Logger,
  Module,
  NotFoundException,
  Param,
  Res,
  StreamableFile,
} from '@nestjs/common';
import { SkipThrottle } from '@nestjs/throttler';
import { randomUUID } from 'crypto';
import type { Response } from 'express';
import { createReadStream, promises as fs } from 'fs';
import { join, normalize, resolve, sep } from 'path';
import { Readable } from 'stream';
import type { ReadableStream as WebReadableStream } from 'stream/web';
import { Public } from './auth';

export type Visibility = 'public' | 'private';

/** Giới hạn dung lượng ảnh nhận từ client (client đã nén trước khi gửi) */
export const MAX_IMAGE_BYTES = 6 * 1024 * 1024;

const SIGNATURES: { mime: string; ext: string; test: (b: Buffer) => boolean }[] = [
  { mime: 'image/jpeg', ext: 'jpg', test: (b) => b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff },
  {
    mime: 'image/png',
    ext: 'png',
    test: (b) => b.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a])),
  },
  {
    mime: 'image/webp',
    ext: 'webp',
    test: (b) => b.subarray(0, 4).toString('ascii') === 'RIFF' && b.subarray(8, 12).toString('ascii') === 'WEBP',
  },
];

export interface StoredFile {
  key: string;
  mimeType: string;
  size: number;
}

const EXT_MIME: Record<string, string> = { jpg: 'image/jpeg', png: 'image/png', webp: 'image/webp' };

/**
 * Supabase Storage (khi chạy serverless – Vercel – không có ổ đĩa bền vững).
 * Bật khi có SUPABASE_URL + SUPABASE_SERVICE_ROLE_KEY. Dùng 1 bucket PRIVATE (mặc định "uploads");
 * mọi lượt đọc đều đi qua API nên ảnh bill vẫn cần đăng nhập như cũ.
 */
class SupabaseBucket {
  constructor(
    private readonly url: string,
    private readonly key: string,
    private readonly bucket: string,
  ) {}

  private headers(extra: Record<string, string> = {}): Record<string, string> {
    // Khoá mới (sb_secret_...) chỉ gửi ở header apikey; khoá cũ service_role (JWT) gửi cả Authorization
    const auth: Record<string, string> = this.key.startsWith('sb_') ? {} : { Authorization: `Bearer ${this.key}` };
    return { apikey: this.key, ...auth, ...extra };
  }
  private objectUrl(key: string, prefix = 'object') {
    return `${this.url}/storage/v1/${prefix}/${this.bucket}/${key.split('/').map(encodeURIComponent).join('/')}`;
  }

  async put(key: string, buffer: Buffer, mime: string) {
    const res = await fetch(this.objectUrl(key), {
      method: 'POST',
      headers: this.headers({ 'Content-Type': mime, 'x-upsert': 'false', 'Cache-Control': 'max-age=604800' }),
      body: new Uint8Array(buffer),
    });
    if (!res.ok) throw new Error(`Supabase Storage ${res.status}: ${await res.text()}`);
  }

  async remove(key: string) {
    const res = await fetch(`${this.url}/storage/v1/object/${this.bucket}`, {
      method: 'DELETE',
      headers: this.headers({ 'Content-Type': 'application/json' }),
      body: JSON.stringify({ prefixes: [key] }),
    });
    if (!res.ok) throw new Error(`Supabase Storage ${res.status}: ${await res.text()}`);
  }

  async get(key: string) {
    const res = await fetch(this.objectUrl(key, 'object/authenticated'), { headers: this.headers() });
    if (res.status === 400 || res.status === 404) return null;
    if (!res.ok || !res.body) throw new Error(`Supabase Storage ${res.status}`);
    const len = Number(res.headers.get('content-length'));
    return {
      stream: Readable.fromWeb(res.body as unknown as WebReadableStream<Uint8Array>),
      size: Number.isFinite(len) && len > 0 ? len : undefined,
    };
  }
}

/**
 * Lưu file: mặc định lên ổ đĩa server (thư mục UPLOAD_DIR); có cấu hình Supabase thì lên Supabase Storage.
 *  - public/  : ảnh sản phẩm, QR quỹ – phục vụ tĩnh tại /api/files/public/...
 *  - private/ : ảnh bill chuyển khoản – chỉ đọc qua API có đăng nhập
 * Kiểm tra định dạng bằng "magic bytes" chứ không tin Content-Type do client gửi.
 */
@Injectable()
export class StorageService {
  private readonly logger = new Logger(StorageService.name);
  readonly root = resolve(process.env.UPLOAD_DIR || join(process.cwd(), 'uploads'));
  private readonly remote =
    process.env.SUPABASE_URL && process.env.SUPABASE_SERVICE_ROLE_KEY
      ? new SupabaseBucket(
          process.env.SUPABASE_URL.replace(/\/+$/, ''),
          process.env.SUPABASE_SERVICE_ROLE_KEY,
          process.env.SUPABASE_BUCKET || 'uploads',
        )
      : null;

  get driver() {
    return this.remote ? 'supabase' : 'disk';
  }

  async saveImage(buffer: Buffer | undefined, visibility: Visibility, folder: string): Promise<StoredFile> {
    if (!buffer?.length) throw new BadRequestException('Chưa chọn ảnh');
    if (buffer.length > MAX_IMAGE_BYTES) throw new BadRequestException('Ảnh quá lớn (tối đa 6MB)');
    const sig = SIGNATURES.find((s) => s.test(buffer));
    if (!sig) throw new BadRequestException('Chỉ nhận ảnh JPG, PNG hoặc WEBP');

    const now = new Date();
    const month = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}`;
    const key = [visibility, folder, month, `${randomUUID()}.${sig.ext}`].join('/');
    if (this.remote) {
      try {
        await this.remote.put(key, buffer, sig.mime);
      } catch (e) {
        this.logger.error((e as Error).message);
        throw new BadRequestException('Không lưu được ảnh, thử lại sau ít phút');
      }
      return { key, mimeType: sig.mime, size: buffer.length };
    }
    const abs = this.absPath(key);
    await fs.mkdir(join(abs, '..'), { recursive: true });
    await fs.writeFile(abs, buffer, { flag: 'wx' });
    return { key, mimeType: sig.mime, size: buffer.length };
  }

  async remove(key: string | null | undefined) {
    if (!key) return;
    try {
      if (this.remote) await this.remote.remove(key);
      else await fs.unlink(this.absPath(key));
    } catch (e) {
      this.logger.warn(`Không xoá được file ${key}: ${(e as Error).message}`);
    }
  }

  async openStream(key: string): Promise<{ stream: Readable; size?: number }> {
    if (this.remote) {
      if (key.includes('..')) throw new BadRequestException('Đường dẫn file không hợp lệ');
      const f = await this.remote.get(key);
      if (!f) throw new NotFoundException('Không tìm thấy file');
      return f;
    }
    const abs = this.absPath(key);
    try {
      const stat = await fs.stat(abs);
      return { stream: createReadStream(abs), size: stat.size };
    } catch {
      throw new NotFoundException('Không tìm thấy file');
    }
  }

  /** URL công khai cho file public (VD: ảnh sản phẩm) */
  publicUrl(key: string) {
    if (!key.startsWith('public/')) throw new Error('File không phải public');
    return `/api/files/${key}`;
  }

  /** Chặn path traversal: key luôn phải nằm trong thư mục gốc */
  private absPath(key: string) {
    const abs = normalize(join(this.root, key));
    if (!abs.startsWith(this.root + sep)) throw new BadRequestException('Đường dẫn file không hợp lệ');
    return abs;
  }
}

/**
 * Ảnh public (sản phẩm, QR quỹ): /api/files/public/...
 * Chạy ổ đĩa thì main.ts đã phục vụ tĩnh trước; route này dùng khi lưu trên Supabase Storage.
 */
@Controller('files')
export class FilesController {
  constructor(private readonly storage: StorageService) {}

  @Public()
  @SkipThrottle()
  @Get('public/*path')
  async publicFile(@Param('path') path: string[] | string, @Res({ passthrough: true }) res: Response) {
    const rest = Array.isArray(path) ? path.join('/') : path;
    const key = `public/${rest}`;
    const { stream, size } = await this.storage.openStream(key);
    res.setHeader('Cache-Control', 'public, max-age=604800, immutable');
    return new StreamableFile(stream, { type: EXT_MIME[key.split('.').pop() ?? ''] ?? 'application/octet-stream', length: size });
  }
}

@Global()
@Module({ controllers: [FilesController], providers: [StorageService], exports: [StorageService] })
export class StorageModule {}
