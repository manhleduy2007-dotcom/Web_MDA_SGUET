import { Type } from 'class-transformer';
import {
  ArrayMaxSize,
  ArrayMinSize,
  IsEnum,
  IsInt,
  IsISO8601,
  IsOptional,
  IsString,
  MaxLength,
  Min,
  NotEquals,
  ValidateNested,
} from 'class-validator';
import { PaginationQueryDto } from '../../common/http';
import { MovementType, TransferStatus } from '../../database/entities';

export class QtyLineDto {
  @Type(() => Number)
  @IsInt()
  @Min(1)
  productId: number;

  @Type(() => Number)
  @IsInt()
  @Min(1, { message: 'Số lượng phải lớn hơn 0' })
  quantity: number;
}

export class ReceiptLineDto extends QtyLineDto {
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(0)
  unitCost?: number;
}

export class CreateReceiptDto {
  @Type(() => Number)
  @IsInt()
  warehouseId: number;

  @IsOptional()
  @IsString()
  @MaxLength(160)
  supplier?: string;

  @IsOptional()
  @IsString()
  @MaxLength(500)
  note?: string;

  @ValidateNested({ each: true })
  @Type(() => ReceiptLineDto)
  @ArrayMinSize(1)
  @ArrayMaxSize(200)
  items: ReceiptLineDto[];
}

export class CreateTransferDto {
  @Type(() => Number)
  @IsInt()
  fromWarehouseId: number;

  @Type(() => Number)
  @IsInt()
  toWarehouseId: number;

  @IsOptional()
  @IsString()
  @MaxLength(500)
  note?: string;

  @ValidateNested({ each: true })
  @Type(() => QtyLineDto)
  @ArrayMinSize(1)
  @ArrayMaxSize(200)
  items: QtyLineDto[];
}

export class ReceiveLineDto {
  @Type(() => Number)
  @IsInt()
  productId: number;

  @Type(() => Number)
  @IsInt()
  @Min(0)
  receivedQuantity: number;
}

export class ReceiveTransferDto {
  /** Bỏ trống = nhận đủ như phiếu */
  @IsOptional()
  @ValidateNested({ each: true })
  @Type(() => ReceiveLineDto)
  items?: ReceiveLineDto[];

  @IsOptional()
  @IsString()
  @MaxLength(500)
  note?: string;
}

export class AdjustmentLineDto {
  @Type(() => Number)
  @IsInt()
  productId: number;

  /** + tăng, - giảm */
  @Type(() => Number)
  @IsInt()
  @NotEquals(0)
  delta: number;
}

export class CreateAdjustmentDto {
  @Type(() => Number)
  @IsInt()
  warehouseId: number;

  @IsString()
  @MaxLength(500)
  reason: string;

  @ValidateNested({ each: true })
  @Type(() => AdjustmentLineDto)
  @ArrayMinSize(1)
  @ArrayMaxSize(200)
  items: AdjustmentLineDto[];
}

export class MovementQueryDto extends PaginationQueryDto {
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  warehouseId?: number;

  @IsOptional()
  @Type(() => Number)
  @IsInt()
  productId?: number;

  @IsOptional()
  @IsEnum(MovementType)
  type?: MovementType;

  @IsOptional()
  @IsISO8601()
  from?: string;

  @IsOptional()
  @IsISO8601()
  to?: string;
}

export class TransferQueryDto extends PaginationQueryDto {
  @IsOptional()
  @IsEnum(TransferStatus)
  status?: TransferStatus;

  @IsOptional()
  @Type(() => Number)
  @IsInt()
  warehouseId?: number;
}

export class ReceiptQueryDto extends PaginationQueryDto {
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  warehouseId?: number;

  @IsOptional()
  @IsISO8601()
  from?: string;

  @IsOptional()
  @IsISO8601()
  to?: string;
}

export class ReceiptSummaryQueryDto {
  @IsOptional()
  @IsISO8601()
  from?: string;

  @IsOptional()
  @IsISO8601()
  to?: string;
}
