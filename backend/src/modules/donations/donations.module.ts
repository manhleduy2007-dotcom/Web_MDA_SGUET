import {
  BadRequestException,
  Body,
  Controller,
  ForbiddenException,
  Get,
  Injectable,
  Module,
  Post,
  Query,
} from '@nestjs/common';
import { InjectDataSource } from '@nestjs/typeorm';
import { Type } from 'class-transformer';
import {
  IsEnum,
  IsInt,
  IsISO8601,
  IsOptional,
  IsString,
  MaxLength,
  Min,
  MinLength,
} from 'class-validator';
import { DataSource } from 'typeorm';
import { AuthUser, CurrentUser, isAdmin } from '../../common/auth';
import { likePattern, paginate, PaginationQueryDto } from '../../common/http';
import {
  Donation,
  DonationType,
  PaymentMethod,
  Shift,
  ShiftMember,
  ShiftStatus,
} from '../../database/entities';

class CreateDonationDto {
  /** Gắn vào ca trực (để tính tiền mặt bàn giao). Bỏ trống nếu nhận ngoài ca (chỉ admin). */
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  shiftId?: number;

  @IsString()
  @MinLength(1)
  @MaxLength(120)
  donorName: string;

  @IsOptional()
  @IsString()
  @MaxLength(20)
  donorPhone?: string;

  @IsEnum(DonationType)
  type: DonationType;

  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(0)
  amount?: number;

  @IsOptional()
  @IsEnum(PaymentMethod)
  paymentMethod?: PaymentMethod;

  @IsOptional()
  @IsString()
  @MaxLength(1000)
  itemsDescription?: string;

  @IsOptional()
  @IsString()
  @MaxLength(500)
  note?: string;
}

class DonationQueryDto extends PaginationQueryDto {
  @IsOptional()
  @IsEnum(DonationType)
  type?: DonationType;

  @IsOptional()
  @Type(() => Number)
  @IsInt()
  shiftId?: number;

  @IsOptional()
  @IsISO8601()
  from?: string;

  @IsOptional()
  @IsISO8601()
  to?: string;
}

@Injectable()
export class DonationsService {
  constructor(@InjectDataSource() private readonly ds: DataSource) {}

  async create(dto: CreateDonationDto, user: AuthUser) {
    if (dto.type === DonationType.MONEY) {
      if (!dto.amount || dto.amount <= 0) throw new BadRequestException('Vui lòng nhập số tiền quyên góp');
      if (!dto.paymentMethod) throw new BadRequestException('Vui lòng chọn hình thức nhận tiền');
    } else if (!dto.itemsDescription?.trim()) {
      throw new BadRequestException('Vui lòng mô tả đồ quyên góp');
    }

    if (dto.shiftId) {
      const shift = await this.ds.getRepository(Shift).findOneBy({ id: dto.shiftId });
      if (!shift) throw new BadRequestException('Ca trực không tồn tại');
      if (shift.status !== ShiftStatus.OPEN && !isAdmin(user)) {
        throw new ForbiddenException('Ca trực đã kết thúc');
      }
      if (!isAdmin(user)) {
        const member = await this.ds
          .getRepository(ShiftMember)
          .exists({ where: { shiftId: shift.id, userId: user.id } });
        if (!member) throw new ForbiddenException('Bạn không thuộc ca trực này');
      }
    } else if (!isAdmin(user)) {
      throw new BadRequestException('Vui lòng chọn ca trực');
    }

    const repo = this.ds.getRepository(Donation);
    return repo.save(
      repo.create({
        shiftId: dto.shiftId ?? null,
        donorName: dto.donorName.trim(),
        donorPhone: dto.donorPhone?.trim() || null,
        type: dto.type,
        amount: dto.type === DonationType.MONEY ? dto.amount! : 0,
        paymentMethod: dto.type === DonationType.MONEY ? dto.paymentMethod! : null,
        itemsDescription: dto.itemsDescription?.trim() || null,
        note: dto.note?.trim() || null,
        createdById: user.id,
      }),
    );
  }

  async list(q: DonationQueryDto) {
    const qb = this.ds
      .getRepository(Donation)
      .createQueryBuilder('d')
      .leftJoin('d.createdBy', 'u')
      .leftJoin('d.shift', 's')
      .leftJoin('s.warehouse', 'w')
      .addSelect(['u.id', 'u.fullName', 's.id', 'w.id', 'w.name'])
      .orderBy('d.id', 'DESC');
    if (q.type) qb.andWhere('d.type = :type', { type: q.type });
    if (q.shiftId) qb.andWhere('d.shiftId = :sid', { sid: q.shiftId });
    if (q.from) qb.andWhere('d.createdAt >= :from', { from: q.from });
    if (q.to) qb.andWhere('d.createdAt <= :to', { to: q.to });
    if (q.search) {
      qb.andWhere('(d.donorName ILIKE :s OR d.itemsDescription ILIKE :s)', { s: likePattern(q.search) });
    }
    const [items, total] = await qb.skip((q.page - 1) * q.pageSize).take(q.pageSize).getManyAndCount();
    return paginate(items, total, q);
  }
}

@Controller('donations')
export class DonationsController {
  constructor(private readonly service: DonationsService) {}

  @Post()
  create(@Body() dto: CreateDonationDto, @CurrentUser() user: AuthUser) {
    return this.service.create(dto, user);
  }

  @Get()
  list(@Query() q: DonationQueryDto) {
    return this.service.list(q);
  }
}

@Module({
  controllers: [DonationsController],
  providers: [DonationsService],
})
export class DonationsModule {}
