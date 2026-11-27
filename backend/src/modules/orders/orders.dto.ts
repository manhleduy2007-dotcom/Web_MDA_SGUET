import { Transform, Type } from 'class-transformer';
import {
  ArrayMaxSize,
  ArrayMinSize,
  IsBoolean,
  IsEnum,
  IsInt,
  IsISO8601,
  IsOptional,
  IsString,
  MaxLength,
  MinLength,
  ValidateNested,
} from 'class-validator';
import { PaginationQueryDto } from '../../common/http';
import { OrderStatus, PaymentMethod } from '../../database/entities';
import { QtyLineDto } from '../inventory/inventory.dto';

export class CreateOrderDto {
  @Type(() => Number)
  @IsInt()
  warehouseId: number;

  @IsString()
  @MinLength(1, { message: 'Vui lòng nhập tên người mua' })
  @MaxLength(120)
  buyerName: string;

  @IsOptional()
  @IsString()
  @MaxLength(20)
  buyerPhone?: string;

  @IsEnum(PaymentMethod)
  paymentMethod: PaymentMethod;

  @IsOptional()
  @IsString()
  @MaxLength(500)
  note?: string;

  @ValidateNested({ each: true })
  @Type(() => QtyLineDto)
  @ArrayMinSize(1, { message: 'Giỏ hàng trống' })
  @ArrayMaxSize(100)
  items: QtyLineDto[];
}

export class ConfirmPaymentDto {
  @IsOptional()
  @IsString()
  @MaxLength(120)
  paymentRef?: string;
}

export class CancelOrderDto {
  @IsString()
  @MinLength(2, { message: 'Vui lòng nhập lý do huỷ' })
  @MaxLength(400)
  reason: string;
}

export class OrderQueryDto extends PaginationQueryDto {
  @IsOptional()
  @IsEnum(OrderStatus)
  status?: OrderStatus;

  @IsOptional()
  @IsEnum(PaymentMethod)
  paymentMethod?: PaymentMethod;

  @IsOptional()
  @Type(() => Number)
  @IsInt()
  warehouseId?: number;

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

  /** Chỉ đơn do mình tạo */
  @IsOptional()
  @Transform(({ value }) => value === 'true' || value === true)
  @IsBoolean()
  mine?: boolean;
}
