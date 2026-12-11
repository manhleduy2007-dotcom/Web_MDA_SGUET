import { Controller, Get, Module } from '@nestjs/common';
import { DataSource } from 'typeorm';
import { AuthUser, CurrentUser } from './auth';

/** Gộp các máy hỏi trong cùng ~2 giây vào 1 truy vấn (mỗi instance) */
const CACHE_MS = 2_000;

/**
 * "Có gì thay đổi?" – 1 lượt gọi nhẹ thay cho việc tải lại 6–7 loại dữ liệu mỗi chu kỳ.
 * Trả về số thứ tự mới nhất của từng nhóm dữ liệu (stock:<điểm>, order:<điểm>, schedule, …).
 * Trình duyệt so với lần trước, nhóm nào tăng mới tải lại đúng các màn hình liên quan.
 * Số do trigger trong DB ghi (migration LiveVersions) nên đúng cả khi chạy nhiều instance serverless.
 */
@Controller('live')
export class LiveController {
  private cache: { at: number; rows: Promise<{ k: string; v: string }[]> } | null = null;

  constructor(private readonly ds: DataSource) {}

  private rows() {
    const now = Date.now();
    if (this.cache && now - this.cache.at < CACHE_MS) return this.cache.rows;
    const rows = this.ds.query(`SELECT k, max(id)::text AS v FROM live_events GROUP BY k`) as Promise<{ k: string; v: string }[]>;
    this.cache = { at: now, rows };
    rows.catch(() => (this.cache = null));
    // Dọn dòng cũ (thỉnh thoảng) – chỉ cần số MỚI NHẤT của mỗi nhóm
    if (Math.random() < 0.002) {
      this.ds
        .query(
          `DELETE FROM live_events e WHERE e.created_at < now() - interval '2 days'
             AND e.id < (SELECT max(id) FROM live_events x WHERE x.k = e.k)`,
        )
        .catch(() => undefined);
    }
    return rows;
  }

  @Get()
  async versions(@CurrentUser() user: AuthUser) {
    const mine = `notif:${user.id}`;
    const v: Record<string, string> = {};
    for (const r of await this.rows()) {
      // Thông báo cá nhân: chỉ nhóm của chính mình
      if (r.k.startsWith('notif:') && r.k !== mine) continue;
      v[r.k === mine ? 'notif' : r.k] = r.v;
    }
    return { v };
  }
}

@Module({ controllers: [LiveController] })
export class LiveModule {}
