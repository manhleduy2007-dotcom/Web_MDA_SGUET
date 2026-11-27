import {
  Body,
  Controller,
  Get,
  Injectable,
  Module,
  NotFoundException,
  Param,
  ParseIntPipe,
  Patch,
  Post,
  Query,
} from '@nestjs/common';
import { InjectRepository, TypeOrmModule } from '@nestjs/typeorm';
import { PartialType } from '@nestjs/mapped-types';
import { Transform, Type } from 'class-transformer';
import {
  IsBoolean,
  IsInt,
  IsOptional,
  IsString,
  IsUrl,
  Matches,
  MaxLength,
  Min,
  MinLength,
} from 'class-validator';
import { Repository } from 'typeorm';
import { AdminOnly } from '../../common/auth';
import { Product, Warehouse } from '../../database/entities';

const upperTrim = ({ value }: { value: unknown }) =>
  typeof value === 'string' ? value.trim().toUpperCase() : value;

class CreateWarehouseDto {
  @Transform(upperTrim)
  @Matches(/^[A-Z0-9_-]{2,30}$/, { message: 'Mã kho 2-30 ký tự: chữ in hoa, số, _ -' })
  code: string;

  @IsString()
  @MinLength(2)
  @MaxLength(120)
  name: string;

  @IsOptional()
  @IsString()
  @MaxLength(255)
  address?: string;

  @IsOptional()
  @IsBoolean()
  isSalesPoint?: boolean;

  @IsOptional()
  @IsBoolean()
  isActive?: boolean;
}
class UpdateWarehouseDto extends PartialType(CreateWarehouseDto) {}

class CreateProductDto {
  @Transform(upperTrim)
  @Matches(/^[A-Z0-9_-]{2,40}$/, { message: 'Mã hàng 2-40 ký tự: chữ in hoa, số, _ -' })
  sku: string;

  @IsString()
  @MinLength(2)
  @MaxLength(160)
  name: string;

  @IsOptional()
  @IsString()
  @MaxLength(20)
  unit?: string;

  @Type(() => Number)
  @IsInt()
  @Min(0)
  price: number;

  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(0)
  costPrice?: number;

  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(0)
  lowStockThreshold?: number;

  @IsOptional()
  @IsUrl({ protocols: ['http', 'https'], require_protocol: true })
  @MaxLength(500)
  imageUrl?: string;

  @IsOptional()
  @IsInt()
  sortOrder?: number;

  @IsOptional()
  @IsBoolean()
  isActive?: boolean;
}
class UpdateProductDto extends PartialType(CreateProductDto) {}

class ActiveQueryDto {
  /** true: chỉ lấy bản ghi đang hoạt động (mặc định); false: lấy tất cả */
  @IsOptional()
  @Transform(({ value }) => value !== 'false')
  @IsBoolean()
  activeOnly?: boolean = true;
}

@Injectable()
export class CatalogService {
  constructor(
    @InjectRepository(Warehouse) private readonly warehouses: Repository<Warehouse>,
    @InjectRepository(Product) private readonly products: Repository<Product>,
  ) {}

  listWarehouses(activeOnly = true) {
    return this.warehouses.find({
      where: activeOnly ? { isActive: true } : {},
      order: { isActive: 'DESC', name: 'ASC' },
    });
  }

  createWarehouse(dto: CreateWarehouseDto) {
    return this.warehouses.save(this.warehouses.create(dto));
  }

  async updateWarehouse(id: number, dto: UpdateWarehouseDto) {
    const wh = await this.warehouses.findOneBy({ id });
    if (!wh) throw new NotFoundException('Không tìm thấy kho');
    return this.warehouses.save(Object.assign(wh, dto));
  }

  listProducts(activeOnly = true) {
    return this.products.find({
      where: activeOnly ? { isActive: true } : {},
      order: { sortOrder: 'ASC', name: 'ASC' },
    });
  }

  createProduct(dto: CreateProductDto) {
    return this.products.save(this.products.create(dto));
  }

  async updateProduct(id: number, dto: UpdateProductDto) {
    const p = await this.products.findOneBy({ id });
    if (!p) throw new NotFoundException('Không tìm thấy mặt hàng');
    return this.products.save(Object.assign(p, dto));
  }
}

@Controller()
export class CatalogController {
  constructor(private readonly service: CatalogService) {}

  @Get('warehouses')
  listWarehouses(@Query() q: ActiveQueryDto) {
    return this.service.listWarehouses(q.activeOnly);
  }

  @AdminOnly()
  @Post('warehouses')
  createWarehouse(@Body() dto: CreateWarehouseDto) {
    return this.service.createWarehouse(dto);
  }

  @AdminOnly()
  @Patch('warehouses/:id')
  updateWarehouse(@Param('id', ParseIntPipe) id: number, @Body() dto: UpdateWarehouseDto) {
    return this.service.updateWarehouse(id, dto);
  }

  @Get('products')
  listProducts(@Query() q: ActiveQueryDto) {
    return this.service.listProducts(q.activeOnly);
  }

  @AdminOnly()
  @Post('products')
  createProduct(@Body() dto: CreateProductDto) {
    return this.service.createProduct(dto);
  }

  @AdminOnly()
  @Patch('products/:id')
  updateProduct(@Param('id', ParseIntPipe) id: number, @Body() dto: UpdateProductDto) {
    return this.service.updateProduct(id, dto);
  }
}

@Module({
  imports: [TypeOrmModule.forFeature([Warehouse, Product])],
  controllers: [CatalogController],
  providers: [CatalogService],
})
export class CatalogModule {}
