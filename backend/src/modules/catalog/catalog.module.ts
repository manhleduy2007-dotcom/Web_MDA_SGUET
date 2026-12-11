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
  Delete,
  Post,
  Query,
  UploadedFile,
  UseInterceptors,
} from '@nestjs/common';
import { FileInterceptor } from '@nestjs/platform-express';
import { InjectRepository, TypeOrmModule } from '@nestjs/typeorm';
import { PartialType } from '@nestjs/mapped-types';
import { Transform, Type } from 'class-transformer';
import {
  IsIn,
  IsBoolean,
  IsInt,
  IsOptional,
  IsString,
  ValidateIf,
  Matches,
  MaxLength,
  Min,
  MinLength,
} from 'class-validator';
import { IsNull, Repository } from 'typeorm';
import { AdminOnly, AuthUser, CurrentUser } from '../../common/auth';
import { visibleWarehouseIds } from '../../common/zones';
import { EventsService } from '../../common/events';
import { MAX_IMAGE_BYTES, StorageService } from '../../common/storage';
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

  /** CITY = nội thành (Xuân Thuỷ: G3, GD4), HOA_LAC = Hoà Lạc */
  @IsOptional()
  @IsIn(['CITY', 'HOA_LAC'])
  zone?: 'CITY' | 'HOA_LAC';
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

  @IsOptional()
  @Transform(({ value }) => (typeof value === 'string' ? value.trim() || null : value))
  @IsString()
  @MaxLength(60)
  category?: string | null;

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

  /** Link ảnh ngoài (https://...) – hoặc dùng API tải ảnh lên */
  @IsOptional()
  @Transform(({ value }) => (value === '' ? null : value))
  @ValidateIf((o: CreateProductDto) => o.imageUrl !== null)
  @Matches(/^(https:\/\/|http:\/\/|\/api\/files\/public\/)[^\s]+$/, { message: 'Link ảnh không hợp lệ' })
  @MaxLength(500)
  imageUrl?: string | null;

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
    private readonly storage: StorageService,
    private readonly events: EventsService,
  ) {}

  async listWarehouses(activeOnly = true, user?: AuthUser) {
    const all = await this.warehouses.find({
      where: activeOnly ? { isActive: true } : {},
      order: { isActive: 'DESC', name: 'ASC' },
    });
    // Nhân sự chỉ thấy điểm thuộc cơ sở mình (Xuân Thuỷ / Hoà Lạc)
    const ids = user ? await visibleWarehouseIds(this.warehouses.manager, user) : null;
    return ids ? all.filter((w) => ids.includes(w.id)) : all;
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
      where: activeOnly ? { isActive: true, deletedAt: IsNull() } : { deletedAt: IsNull() },
      order: { sortOrder: 'ASC', name: 'ASC' },
    });
  }

  async categories(): Promise<string[]> {
    const rows: { category: string }[] = await this.products
      .createQueryBuilder('p')
      .select('DISTINCT p.category', 'category')
      .where('p.category IS NOT NULL AND p.deleted_at IS NULL')
      .orderBy('category')
      .getRawMany();
    return rows.map((r) => r.category);
  }

  async createProduct(dto: CreateProductDto) {
    const saved = await this.products.save(this.products.create(dto));
    this.events.emit({ type: 'catalog' });
    return saved;
  }

  async updateProduct(id: number, dto: UpdateProductDto) {
    const p = await this.products.findOneBy({ id });
    if (!p) throw new NotFoundException('Không tìm thấy mặt hàng');
    const saved = await this.products.save(Object.assign(p, dto));
    this.events.emit({ type: 'catalog' });
    return saved;
  }

  /**
   * Xoá mặt hàng. Chưa từng bán / nhập / kiểm kê → xoá hẳn. Đã có lịch sử → ẩn hẳn (ngừng bán + đánh dấu đã xoá):
   * không còn hiện ở bán hàng, kho, kiểm hàng, danh sách mặt hàng; đơn cũ vẫn giữ đúng tên & giá.
   */
  async deleteProduct(id: number) {
    const p = await this.products.findOneBy({ id });
    if (!p || p.deletedAt) throw new NotFoundException('Không tìm thấy mặt hàng');
    const [ref] = await this.products.query(
      `SELECT EXISTS (SELECT 1 FROM order_items WHERE product_id = $1)
           OR EXISTS (SELECT 1 FROM stock_movements WHERE product_id = $1)
           OR EXISTS (SELECT 1 FROM stock_receipt_items WHERE product_id = $1)
           OR EXISTS (SELECT 1 FROM stock_transfer_items WHERE product_id = $1)
           OR EXISTS (SELECT 1 FROM shift_stock_checks WHERE product_id = $1)
           OR EXISTS (SELECT 1 FROM table_fills WHERE product_id = $1) AS used`,
      [id],
    );
    let mode: 'deleted' | 'archived';
    if (!ref.used) {
      await this.products.manager.transaction(async (em) => {
        await em.query(`DELETE FROM stocks WHERE product_id = $1`, [id]);
        await em.query(`DELETE FROM products WHERE id = $1`, [id]);
      });
      await this.storage.remove(p.imageUrl?.startsWith('/api/files/') ? p.imageUrl.replace('/api/files/', '') : null);
      mode = 'deleted';
    } else {
      await this.products.update(id, { isActive: false, deletedAt: new Date() });
      mode = 'archived';
    }
    this.events.emit({ type: 'catalog' });
    return { id, mode };
  }

  /** Tải ảnh sản phẩm lên server (ảnh public, hiển thị ở màn bán hàng) */
  async uploadProductImage(id: number, file: Express.Multer.File | undefined) {
    const p = await this.products.findOneBy({ id });
    if (!p) throw new NotFoundException('Không tìm thấy mặt hàng');
    const stored = await this.storage.saveImage(file?.buffer, 'public', 'products');
    const old = p.imageUrl?.startsWith('/api/files/') ? p.imageUrl.replace('/api/files/', '') : null;
    p.imageUrl = this.storage.publicUrl(stored.key);
    const saved = await this.products.save(p);
    await this.storage.remove(old);
    this.events.emit({ type: 'catalog' });
    return saved;
  }
}

@Controller()
export class CatalogController {
  constructor(private readonly service: CatalogService) {}

  @Get('warehouses')
  listWarehouses(@Query() q: ActiveQueryDto, @CurrentUser() user: AuthUser) {
    return this.service.listWarehouses(q.activeOnly, user);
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

  @Get('products/categories')
  categories() {
    return this.service.categories();
  }

  @AdminOnly()
  @Post('products/:id/image')
  @UseInterceptors(FileInterceptor('file', { limits: { fileSize: MAX_IMAGE_BYTES } }))
  uploadImage(@Param('id', ParseIntPipe) id: number, @UploadedFile() file?: Express.Multer.File) {
    return this.service.uploadProductImage(id, file);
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

  @AdminOnly()
  @Delete('products/:id')
  deleteProduct(@Param('id', ParseIntPipe) id: number) {
    return this.service.deleteProduct(id);
  }
}

@Module({
  imports: [TypeOrmModule.forFeature([Warehouse, Product])],
  controllers: [CatalogController],
  providers: [CatalogService],
})
export class CatalogModule {}
