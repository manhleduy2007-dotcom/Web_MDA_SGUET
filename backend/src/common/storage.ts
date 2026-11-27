import { BadRequestException, Global, Injectable, Logger, Module, NotFoundException } from '@nestjs/common';
import { randomUUID } from 'crypto';
import { createReadStream, promises as fs } from 'fs';
import { join, normalize, resolve, sep } from 'path';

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

/**
 * Lưu file lên ổ đĩa server (thư mục UPLOAD_DIR).
 *  - public/  : ảnh sản phẩm, QR quỹ – phục vụ tĩnh tại /api/files/public/...
 *  - private/ : ảnh bill chuyển khoản – chỉ đọc qua API có đăng nhập
 * Kiểm tra định dạng bằng "magic bytes" chứ không tin Content-Type do client gửi.
 */
@Injectable()
export class StorageService {
  private readonly logger = new Logger(StorageService.name);
  readonly root = resolve(process.env.UPLOAD_DIR || join(process.cwd(), 'uploads'));

  async saveImage(buffer: Buffer | undefined, visibility: Visibility, folder: string): Promise<StoredFile> {
    if (!buffer?.length) throw new BadRequestException('Chưa chọn ảnh');
    if (buffer.length > MAX_IMAGE_BYTES) throw new BadRequestException('Ảnh quá lớn (tối đa 6MB)');
    const sig = SIGNATURES.find((s) => s.test(buffer));
    if (!sig) throw new BadRequestException('Chỉ nhận ảnh JPG, PNG hoặc WEBP');

    const now = new Date();
    const month = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}`;
    const key = [visibility, folder, month, `${randomUUID()}.${sig.ext}`].join('/');
    const abs = this.absPath(key);
    await fs.mkdir(join(abs, '..'), { recursive: true });
    await fs.writeFile(abs, buffer, { flag: 'wx' });
    return { key, mimeType: sig.mime, size: buffer.length };
  }

  async remove(key: string | null | undefined) {
    if (!key) return;
    try {
      await fs.unlink(this.absPath(key));
    } catch (e) {
      this.logger.warn(`Không xoá được file ${key}: ${(e as Error).message}`);
    }
  }

  async openStream(key: string) {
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

@Global()
@Module({ providers: [StorageService], exports: [StorageService] })
export class StorageModule {}
