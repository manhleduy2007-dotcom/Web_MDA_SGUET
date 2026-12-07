import {
  ArgumentsHost,
  Catch,
  ExceptionFilter,
  HttpException,
  HttpStatus,
  Logger,
} from '@nestjs/common';
import { Type } from 'class-transformer';
import { IsInt, IsOptional, IsString, Max, MaxLength, Min } from 'class-validator';
import { Response } from 'express';
import { QueryFailedError } from 'typeorm';

export class PaginationQueryDto {
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  page = 1;

  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(200)
  pageSize = 20;

  @IsOptional()
  @IsString()
  @MaxLength(100)
  search?: string;
}

export interface Paginated<T> {
  items: T[];
  total: number;
  page: number;
  pageSize: number;
}

export const paginate = <T>(items: T[], total: number, q: PaginationQueryDto): Paginated<T> => ({
  items,
  total,
  page: q.page,
  pageSize: q.pageSize,
});

/** Escape ký tự đặc biệt của LIKE */
export const likePattern = (s: string) => `%${s.replace(/[\\%_]/g, (c) => '\\' + c)}%`;

const PG_MESSAGES: Record<string, string> = {
  '23505': 'Dữ liệu bị trùng (mã / tên đăng nhập đã tồn tại)',
  '23503': 'Dữ liệu tham chiếu không tồn tại hoặc đang được sử dụng',
  '23514': 'Dữ liệu không hợp lệ (vi phạm ràng buộc, ví dụ tồn kho âm)',
};

/** Chuẩn hoá lỗi trả về: { statusCode, message } */
@Catch()
export class AllExceptionsFilter implements ExceptionFilter {
  private readonly logger = new Logger('Exception');

  catch(exception: unknown, host: ArgumentsHost) {
    const res = host.switchToHttp().getResponse<Response>();

    if (exception instanceof HttpException) {
      const body = exception.getResponse();
      const message =
        typeof body === 'string' ? body : ((body as { message?: unknown }).message ?? exception.message);
      // Lỗi có "code" (vd. TABLE_SHORT) giữ nguyên các trường kèm theo để giao diện xử lý riêng
      const extra = typeof body === 'object' && body && 'code' in body ? (body as Record<string, unknown>) : {};
      return res.status(exception.getStatus()).json({ ...extra, statusCode: exception.getStatus(), message });
    }

    if (exception instanceof QueryFailedError) {
      const code = (exception as QueryFailedError & { code?: string }).code;
      if (code && PG_MESSAGES[code]) {
        const status = code === '23505' ? HttpStatus.CONFLICT : HttpStatus.BAD_REQUEST;
        return res.status(status).json({ statusCode: status, message: PG_MESSAGES[code] });
      }
    }

    this.logger.error(exception instanceof Error ? exception.stack : String(exception));
    return res
      .status(HttpStatus.INTERNAL_SERVER_ERROR)
      .json({ statusCode: 500, message: 'Lỗi hệ thống, vui lòng thử lại' });
  }
}

/** Dùng với @Transform: "2026-12-29" (chỉ ngày) → đầu / cuối ngày theo giờ Việt Nam; ISO đầy đủ giữ nguyên */
export const vnDayBound =
  (end: boolean) =>
  ({ value }: { value: unknown }) =>
    typeof value === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(value)
      ? new Date(`${value}T${end ? '23:59:59.999' : '00:00:00.000'}+07:00`).toISOString()
      : value;
