import { BadRequestException } from '@nestjs/common';
import { Type } from 'class-transformer';
import { ArrayMaxSize, IsArray, IsBoolean, IsOptional, IsString, Matches, MaxLength, ValidateNested } from 'class-validator';

/**
 * Nội dung trang Hướng dẫn do admin sửa. Lưu trong bảng settings (key "guide.content").
 * Chưa có bản lưu → frontend dùng bản mặc định có sẵn trong code.
 * Chữ dùng định dạng rút gọn: **đậm**, `mã`, xuống dòng – frontend tự dựng, KHÔNG nhận HTML.
 */
export const GUIDE_KEY = 'guide.content';
/** Phải bằng DEFAULT_GUIDE_REV ở frontend (utils/guideContent.ts) */
export const DEFAULT_GUIDE_REV = 2;
/** Ảnh: ảnh mặc định trong /guide/*.webp, hoặc ảnh admin tải lên (/api/files/public/guide/...) */
const IMG_RE = /^(\/guide\/[a-z0-9-]+\.webp|\/api\/files\/public\/guide\/[A-Za-z0-9/_.-]+)$/;

export class GuideStepDto {
  @IsString() @MaxLength(150) title: string;
  @IsString() @MaxLength(3000) body: string;
  @IsOptional() @IsString() @Matches(IMG_RE, { message: 'Ảnh không hợp lệ' }) img: string | null;
}

export class GuideSectionDto {
  @IsString() @MaxLength(40) id: string;
  @IsString() @MaxLength(16) emoji: string;
  @IsString() @MaxLength(120) title: string;
  @IsString() @MaxLength(1500) lead: string;
  @IsString() @MaxLength(1500) tip: string;
  @IsString() @MaxLength(1500) warn: string;
  @IsArray() @ArrayMaxSize(25) @ValidateNested({ each: true }) @Type(() => GuideStepDto) steps: GuideStepDto[];
}

export class GuideFaqDto {
  @IsString() @MaxLength(300) q: string;
  @IsString() @MaxLength(1500) a: string;
}

export class SaveGuideDto {
  @IsArray() @ArrayMaxSize(25) @ValidateNested({ each: true }) @Type(() => GuideSectionDto) sections: GuideSectionDto[];
  @IsArray() @ArrayMaxSize(40) @ValidateNested({ each: true }) @Type(() => GuideFaqDto) faq: GuideFaqDto[];
  /** true = tự mở lại hướng dẫn cho mọi nhân sự ở lần vào web tới */
  @IsOptional() @IsBoolean() reshow?: boolean;
}

export interface GuideContent {
  /** Tăng khi admin chọn "hiện lại cho mọi người" – máy nào đã xem bản cũ hơn sẽ tự mở lại */
  rev: number;
  updatedAt: string;
  sections: GuideSectionDto[];
  faq: GuideFaqDto[];
}

const trim = (s: string) => s.replace(/\r\n/g, '\n').trim();

export function normalizeGuide(dto: SaveGuideDto, prevRev: number): GuideContent {
  if (!dto.sections.length) throw new BadRequestException('Hướng dẫn cần ít nhất 1 phần');
  return {
    rev: dto.reshow ? prevRev + 1 : prevRev,
    updatedAt: new Date().toISOString(),
    sections: dto.sections.map((s, i) => ({
      id: trim(s.id) || `phan-${i + 1}`,
      emoji: trim(s.emoji),
      title: trim(s.title) || `Phần ${i + 1}`,
      lead: trim(s.lead),
      tip: trim(s.tip),
      warn: trim(s.warn),
      steps: s.steps.map((st, j) => ({ title: trim(st.title) || `Bước ${j + 1}`, body: trim(st.body), img: st.img || null })),
    })),
    faq: dto.faq.map((f) => ({ q: trim(f.q), a: trim(f.a) })).filter((f) => f.q),
  };
}

/** Khoá file của các ảnh admin đã tải lên trong 1 bản hướng dẫn (để dọn ảnh không còn dùng) */
export function uploadedKeys(c: GuideContent | null): Set<string> {
  const out = new Set<string>();
  for (const s of c?.sections ?? []) for (const st of s.steps) if (st.img?.startsWith('/api/files/')) out.add(st.img.slice('/api/files/'.length));
  return out;
}
