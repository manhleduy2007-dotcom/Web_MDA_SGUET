import { Controller, Get, Module, Query, Res, StreamableFile } from '@nestjs/common';
import { Transform, Type } from 'class-transformer';
import { vnDayBound } from '../../common/http';
import { IsInt, IsISO8601, IsOptional } from 'class-validator';
import { Response } from 'express';
import { AdminOnly } from '../../common/auth';
import { BillsModule, BillsService } from '../bills/bills.module';
import { buildReportWorkbook } from './reports.excel';
import { ReportsService, TZ } from './reports.service';

class RangeQueryDto {
  @IsOptional()
  @Transform(vnDayBound(false))
  @IsISO8601()
  from?: string;

  @IsOptional()
  @Transform(vnDayBound(true))
  @IsISO8601()
  to?: string;
}

class ShiftReportQueryDto extends RangeQueryDto {
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  warehouseId?: number;
}

const fmtDay = (iso: string) =>
  new Intl.DateTimeFormat('vi-VN', { timeZone: TZ, day: '2-digit', month: '2-digit', year: 'numeric' }).format(new Date(iso));

@AdminOnly()
@Controller('reports')
export class ReportsController {
  constructor(
    private readonly service: ReportsService,
    private readonly bills: BillsService,
  ) {}

  @Get('dashboard')
  dashboard(@Query() q: RangeQueryDto) {
    return this.service.dashboard(q.from ?? null, q.to ?? null);
  }

  @Get('daily')
  daily(@Query() q: RangeQueryDto) {
    return this.service.daily(q.from ?? null, q.to ?? null);
  }

  @Get('shifts')
  shifts(@Query() q: ShiftReportQueryDto) {
    return this.service.shifts(q.from ?? null, q.to ?? null, q.warehouseId ?? null);
  }

  /** File Excel tổng hợp: theo ngày, SL theo ngày, theo ca, chi tiết đơn, quyên góp, bill CK */
  @Get('export.xlsx')
  async export(@Query() q: RangeQueryDto, @Res({ passthrough: true }) res: Response) {
    const from = q.from ?? null;
    const to = q.to ?? null;
    const [daily, shifts, orderLines, donations, bills] = await Promise.all([
      this.service.daily(from, to),
      this.service.shifts(from, to),
      this.service.orderLines(from, to),
      this.service.donationRows(from, to),
      this.bills.rows(from, to),
    ]);
    const rangeLabel = from || to ? `(${from ? fmtDay(from) : '…'} – ${to ? fmtDay(to) : '…'})` : '(toàn bộ)';
    const buffer = await buildReportWorkbook({ rangeLabel, daily, shifts, orderLines, donations, bills });
    const stamp = new Date().toISOString().slice(0, 10);
    res.set({ 'Content-Disposition': `attachment; filename="bao-cao-mda-${stamp}.xlsx"` });
    return new StreamableFile(buffer, {
      type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
      length: buffer.length,
    });
  }
}

@Module({
  imports: [BillsModule],
  controllers: [ReportsController],
  providers: [ReportsService],
})
export class ReportsModule {}
