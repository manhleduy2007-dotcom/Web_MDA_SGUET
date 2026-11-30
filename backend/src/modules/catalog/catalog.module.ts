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
import { Repository } from 'typeorm';
import { AdminOnly } from '../../common/auth';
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

  /** CITY = nội thành (G3, GD4, Xuân Thuỷ), HOA_LAC = Hoà Lạc */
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

  async categories(): Promise<string[]> {
    const rows: { category: string }[] = await this.products
      .createQueryBuilder('p')
      .select('DISTINCT p.category', 'category')
      .where('p.category IS NOT NULL')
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

  /** Tra cứu ảnh sản phẩm từ Openverse & Wikimedia Commons để gắn link cho mặt hàng */
  async searchOnlineImages(rawQuery?: string) {
    const q = rawQuery?.trim() ?? '';
    if (q.length < 2) return [];

    type Item = { title: string; thumbUrl: string; url: string; source: 'Openverse' | 'Wikimedia' };
    const out: Item[] = [];
    const seen = new Set<string>();
    const push = (it: Item) => {
      if (!it.url.startsWith('https://') || it.url.length > 500 || seen.has(it.url)) return;
      seen.add(it.url);
      out.push(it);
    };

    const [ov, wm] = await Promise.allSettled([
      fetch(`https://api.openverse.org/v1/images/?q=${encodeURIComponent(q)}&page_size=8&mature=false`, {
        headers: { 'User-Agent': 'MDA-SGUET/1.0' },
        signal: AbortSignal.timeout(5000),
      }).then((r) => (r.ok ? r.json() : null)),
      fetch(
        `https://commons.wikimedia.org/w/api.php?action=query&generator=search&gsrnamespace=6&gsrsearch=${encodeURIComponent(q)}&gsrlimit=6&prop=imageinfo&iiprop=url|mime&iiurlwidth=400&format=json`,
        {
          headers: { 'User-Agent': 'MDA-SGUET/1.0' },
          signal: AbortSignal.timeout(5000),
        },
      ).then((r) => (r.ok ? r.json() : null)),
    ]);

    if (ov.status === 'fulfilled' && Array.isArray(ov.value?.results)) {
      for (const r of ov.value.results as { title?: string; url?: string; thumbnail?: string }[]) {
        const picked = r.thumbnail && r.thumbnail.length <= 500 ? r.thumbnail : r.url;
        if (picked && r.thumbnail) {
          push({ title: r.title?.slice(0, 80) || q, thumbUrl: r.thumbnail, url: picked, source: 'Openverse' });
        }
      }
    }

    if (wm.status === 'fulfilled' && wm.value?.query?.pages) {
      const pages = Object.values(wm.value.query.pages) as {
        title?: string;
        imageinfo?: { url?: string; thumburl?: string; mime?: string }[];
      }[];
      for (const p of pages) {
        const info = p.imageinfo?.[0];
        if (!info?.mime || !/^image\/(jpeg|png|webp)/.test(info.mime)) continue;
        const picked = info.thumburl && info.thumburl.length <= 500 ? info.thumburl : info.url;
        if (picked && info.thumburl) {
          push({
            title: (p.title ?? q).replace(/^File:/, '').slice(0, 80),
            thumbUrl: info.thumburl,
            url: picked,
            source: 'Wikimedia',
          });
        }
      }
    }

    return out.slice(0, 12);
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

  @Get('products/categories')
  categories() {
    return this.service.categories();
  }

  @AdminOnly()
  @Get('products/image-search')
  searchImages(@Query('q') q?: string) {
    return this.service.searchOnlineImages(q);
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
}

@Module({
  imports: [TypeOrmModule.forFeature([Warehouse, Product])],
  controllers: [CatalogController],
  providers: [CatalogService],
})
export class CatalogModule {}
