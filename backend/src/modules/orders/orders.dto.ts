import { Transform, Type } from 'class-transformer';
import {
  ArrayMaxSize,
  ArrayMinSize,
  IsBoolean,
  IsEnum,
  IsInt,
  IsISO8601,
  IsUUID,
  IsOptional,
  IsString,
  Max,
  MaxLength,
  Min,
  MinLength,
  ValidateNested,
  Matches,
} from 'class-validator';
import { PaginationQueryDto } from '../../common/http';
import { OrderStatus, PaymentMethod } from '../../database/entities';
import { QtyLineDto } from '../inventory/inventory.dto';

export class CreateOrderDto {
  @Type(() => Number)
  @IsInt()
  warehouseId: number;

  /** Không bắt buộc – để trống thì ghi "Khách lẻ" */
  @IsOptional()
  @IsString()
  @MaxLength(120)
  buyerName?: string;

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

  /** UUID sinh ở client cho mỗi lần bấm "Thanh toán" – gửi lại cùng mã thì không tạo đơn mới */
  @IsOptional()
  @IsUUID()
  clientRequestId?: string;

  @ValidateNested({ each: true })
  @Type(() => QtyLineDto)
  @ArrayMinSize(1, { message: 'Giỏ hàng trống' })
  @ArrayMaxSize(100)
  items: QtyLineDto[];
}

export class ConfirmPaymentDto {
  /** (Không còn dùng – giữ để bản web cũ gửi lên không bị lỗi) */
  @IsOptional()
  @IsBoolean()
  fundChecked?: boolean;

  @IsOptional()
  @IsString()
  @MaxLength(120)
  paymentRef?: string;

  /** Khách chuyển DƯ để quyên góp thêm: số tiền khách thực chuyển (≥ tiền đơn) */
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(0)
  @Max(1_000_000_000)
  paidAmount?: number;
}

/** Sửa tên / SĐT người mua sau khi bán (khách đồng ý để lại tên sau khi chuyển khoản) */
export class UpdateBuyerDto {
  @IsOptional()
  @IsString()
  @MaxLength(120)
  buyerName?: string;

  @IsOptional()
  @IsString()
  @MaxLength(20)
  buyerPhone?: string;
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

  /** Chỉ đơn không thuộc ca nào (admin bán ngoài ca) */
  @IsOptional()
  @Transform(({ value }) => value === 'true' || value === true)
  @IsBoolean()
  noShift?: boolean;

  /** Chỉ đơn do mình tạo */
  @IsOptional()
  @Transform(({ value }) => value === 'true' || value === true)
  @IsBoolean()
  mine?: boolean;
}

export class OrderDayQueryDto {
  /** Ngày (giờ VN), YYYY-MM-DD */
  @Matches(/^\d{4}-\d{2}-\d{2}$/, { message: 'Ngày không hợp lệ' })
  date: string;

  @IsOptional()
  @Type(() => Number)
  @IsInt()
  warehouseId?: number;
}

export class BankDayQueryDto {
  @IsOptional()
  @Matches(/^\d{4}-\d{2}-\d{2}$/, { message: 'Ngày dạng YYYY-MM-DD' })
  date?: string;
}

export class BankMatchDto {
  @IsString()
  @MaxLength(20)
  code: string;
}

export class SellingShiftQueryDto {
  @Type(() => Number)
  @IsInt()
  warehouseId: number;
}
