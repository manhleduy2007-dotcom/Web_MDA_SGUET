import { Body, Controller, Delete, Get, HttpCode, Module, Param, ParseIntPipe, Patch, Post, Put, Query, Res, StreamableFile } from '@nestjs/common';
import type { Response } from 'express';
import { AdminOnly, AuthUser, CurrentUser } from '../../common/auth';
import { SchedulesModule } from '../schedules/schedules.module';
import { CandidatesQueryDto, CreateRoundDto, CreateSwapDto, SaveAvailabilityDto, UpdateRoundDto } from './roster.dto';
import { buildAvailabilityWorkbook } from './roster.excel';
import { RosterService } from './roster.service';

@Controller('roster')
export class RosterController {
  constructor(private readonly service: RosterService) {}

  // ---- Đợt báo lịch rảnh ----
  @Get('rounds')
  rounds(@CurrentUser() user: AuthUser) {
    return this.service.listRounds(user);
  }

  @AdminOnly()
  @Post('rounds')
  createRound(@Body() dto: CreateRoundDto, @CurrentUser() user: AuthUser) {
    return this.service.createRound(dto, user);
  }

  @AdminOnly()
  @Patch('rounds/:id')
  updateRound(@Param('id', ParseIntPipe) id: number, @Body() dto: UpdateRoundDto) {
    return this.service.updateRound(id, dto);
  }

  @AdminOnly()
  @Delete('rounds/:id')
  deleteRound(@Param('id', ParseIntPipe) id: number) {
    return this.service.deleteRound(id);
  }

  @Get('rounds/:id/me')
  mine(@Param('id', ParseIntPipe) id: number, @CurrentUser() user: AuthUser) {
    return this.service.myAvailability(id, user);
  }

  @Put('rounds/:id/me')
  save(@Param('id', ParseIntPipe) id: number, @Body() dto: SaveAvailabilityDto, @CurrentUser() user: AuthUser) {
    return this.service.saveAvailability(id, dto, user);
  }

  @AdminOnly()
  @Get('rounds/:id/summary')
  summary(@Param('id', ParseIntPipe) id: number) {
    return this.service.summary(id);
  }

  @AdminOnly()
  @Get('rounds/:id/export.xlsx')
  async export(@Param('id', ParseIntPipe) id: number, @Res({ passthrough: true }) res: Response) {
    const s = await this.service.summary(id);
    const buffer = await buildAvailabilityWorkbook({ title: s.round.title, dates: s.round.dates, slots: s.slots, users: s.users, counts: s.counts });
    res.set({ 'Content-Disposition': `attachment; filename="lich-ranh-${id}.xlsx"` });
    return new StreamableFile(buffer, {
      type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
      length: buffer.length,
    });
  }

  @AdminOnly()
  @Post('rounds/:id/remind')
  @HttpCode(200)
  remind(@Param('id', ParseIntPipe) id: number) {
    return this.service.remind(id);
  }

  // ---- Xếp ca ----
  @AdminOnly()
  @Post('rounds/:id/board')
  prepare(@Param('id', ParseIntPipe) id: number, @CurrentUser() user: AuthUser) {
    return this.service.prepareBoard(id, user);
  }

  @AdminOnly()
  @Get('rounds/:id/board')
  board(@Param('id', ParseIntPipe) id: number) {
    return this.service.board(id);
  }

  @AdminOnly()
  @Post('rounds/:id/publish')
  @HttpCode(200)
  publish(@Param('id', ParseIntPipe) id: number) {
    return this.service.publish(id);
  }

  // ---- Ca của tôi & đổi ca ----
  @Get('my-shifts')
  myShifts(@CurrentUser() user: AuthUser) {
    return this.service.myShifts(user);
  }

  @Get('swaps')
  swaps(@CurrentUser() user: AuthUser) {
    return this.service.mySwaps(user);
  }

  @Get('swap-candidates')
  candidates(@Query() q: CandidatesQueryDto, @CurrentUser() user: AuthUser) {
    return this.service.candidates(q.scheduleId, user);
  }

  @Post('swaps')
  createSwap(@Body() dto: CreateSwapDto, @CurrentUser() user: AuthUser) {
    return this.service.createSwap(dto, user);
  }

  @Post('swaps/:id/accept')
  @HttpCode(200)
  accept(@Param('id', ParseIntPipe) id: number, @CurrentUser() user: AuthUser) {
    return this.service.acceptSwap(id, user);
  }

  @Post('swaps/:id/decline')
  @HttpCode(200)
  decline(@Param('id', ParseIntPipe) id: number, @CurrentUser() user: AuthUser) {
    return this.service.declineSwap(id, user);
  }

  @Post('swaps/:id/cancel')
  @HttpCode(200)
  cancel(@Param('id', ParseIntPipe) id: number, @CurrentUser() user: AuthUser) {
    return this.service.cancelSwap(id, user);
  }
}

@Module({
  imports: [SchedulesModule],
  controllers: [RosterController],
  providers: [RosterService],
})
export class RosterModule {}
