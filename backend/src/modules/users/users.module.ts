import {
  BadRequestException,
  Body,
  Controller,
  Get,
  HttpCode,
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
import { Transform, Type } from 'class-transformer';
import {
  ArrayMaxSize,
  ArrayMinSize,
  IsBoolean,
  IsEnum,
  IsOptional,
  IsString,
  Matches,
  MaxLength,
  MinLength,
  ValidateNested,
  IsEmail,
  ValidateIf,
} from 'class-validator';
import { In, Repository } from 'typeorm';
import { AdminOnly, AuthUser, CurrentUser } from '../../common/auth';
import { likePattern, paginate, PaginationQueryDto } from '../../common/http';
import { Role, User, Zone } from '../../database/entities';
import { hashPassword } from '../auth/auth.module';

const COHORT = /^S\d{1,2}$/;
const cohortTransform = ({ value }: { value: unknown }) =>
  typeof value === 'string' ? (value.trim() ? value.trim().toUpperCase().replace(/^K?(\d)/, 'S$1') : null) : value;

/** Khoá từ S15 trở đi trực ở Hoà Lạc (đổi bằng biến môi trường HOA_LAC_FROM_COHORT) */
export const zoneForCohort = (cohort: string | null | undefined): Zone | null => {
  const n = cohort ? Number(cohort.replace(/\D/g, '')) : NaN;
  if (!Number.isFinite(n)) return null;
  return n >= Number(process.env.HOA_LAC_FROM_COHORT ?? 15) ? Zone.HOA_LAC : Zone.CITY;
};

const toLowerTrim = ({ value }: { value: unknown }) =>
  typeof value === 'string' ? value.trim().toLowerCase() : value;

class CreateUserDto {
  @Transform(toLowerTrim)
  @Matches(/^[a-z0-9._-]{3,50}$/, {
    message: 'Tên đăng nhập 3-50 ký tự: chữ thường, số, dấu . _ -',
  })
  username: string;

  @IsString()
  @MinLength(2)
  @MaxLength(120)
  fullName: string;

  @IsOptional()
  @IsString()
  @MaxLength(20)
  phone?: string;

  @IsString()
  @MinLength(6, { message: 'Mật khẩu tối thiểu 6 ký tự' })
  @MaxLength(100)
  password: string;

  @IsOptional()
  @IsEnum(Role)
  role?: Role;

  @IsOptional()
  @Transform(({ value }) => (typeof value === 'string' ? value.trim() || null : value))
  @MaxLength(60)
  department?: string | null;

  @IsOptional()
  @Transform(({ value }) => (typeof value === 'string' ? value.trim().toLowerCase() || null : value))
  @ValidateIf((_, v) => v !== null)
  @IsEmail({}, { message: 'Email không hợp lệ' })
  @MaxLength(120)
  email?: string | null;

  /** Khoá, VD "S14". Bỏ trống nếu không thuộc khoá nào */
  @IsOptional()
  @Transform(cohortTransform)
  @Matches(COHORT, { message: 'Thế hệ dạng S14, S15…' })
  cohort?: string | null;

  /** Bỏ trống → tự suy ra từ khoá */
  @IsOptional()
  @IsEnum(Zone)
  zone?: Zone | null;
}

class UpdateUserDto {
  @IsOptional()
  @IsString()
  @MinLength(2)
  @MaxLength(120)
  fullName?: string;

  @IsOptional()
  @IsString()
  @MaxLength(20)
  phone?: string;

  @IsOptional()
  @IsEnum(Role)
  role?: Role;

  @IsOptional()
  @IsBoolean()
  isActive?: boolean;

  @IsOptional()
  @Transform(({ value }) => (typeof value === 'string' ? value.trim() || null : value))
  @ValidateIf((_, v) => v !== null)
  @MaxLength(60)
  department?: string | null;

  @IsOptional()
  @Transform(({ value }) => (typeof value === 'string' ? value.trim().toLowerCase() || null : value))
  @ValidateIf((_, v) => v !== null)
  @IsEmail({}, { message: 'Email không hợp lệ' })
  @MaxLength(120)
  email?: string | null;

  @IsOptional()
  @Transform(cohortTransform)
  @Matches(COHORT, { message: 'Thế hệ dạng S14, S15…' })
  cohort?: string | null;

  /** null = trực được mọi nơi */
  @IsOptional()
  @Transform(({ value }) => (value === '' ? null : value))
  @IsEnum(Zone)
  zone?: Zone | null;
}

class ResetPasswordDto {
  @IsString()
  @MinLength(6)
  @MaxLength(100)
  password: string;
}

class BulkCreateUsersDto {
  @ValidateNested({ each: true })
  @Type(() => CreateUserDto)
  @ArrayMinSize(1)
  @ArrayMaxSize(500)
  users: CreateUserDto[];
}

class UserQueryDto extends PaginationQueryDto {
  @IsOptional()
  @IsEnum(Role)
  role?: Role;
}

@Injectable()
export class UsersService {
  constructor(@InjectRepository(User) private readonly users: Repository<User>) {}

  async list(q: UserQueryDto) {
    const qb = this.users.createQueryBuilder('u').orderBy('u.role', 'ASC').addOrderBy('u.fullName', 'ASC');
    if (q.role) qb.andWhere('u.role = :role', { role: q.role });
    if (q.search) {
      qb.andWhere('(u.username ILIKE :s OR u.fullName ILIKE :s OR u.phone ILIKE :s)', {
        s: likePattern(q.search),
      });
    }
    const [items, total] = await qb
      .skip((q.page - 1) * q.pageSize)
      .take(q.pageSize)
      .getManyAndCount();
    return paginate(items, total, q);
  }

  /** Danh sách rút gọn để chọn thành viên ca trực */
  options() {
    return this.users.find({
      where: { isActive: true },
      select: ['id', 'username', 'fullName', 'cohort', 'zone'],
      order: { fullName: 'ASC' },
    });
  }

  async create(dto: CreateUserDto) {
    const user = this.users.create({
      username: dto.username,
      fullName: dto.fullName.trim(),
      phone: dto.phone?.trim() || null,
      role: dto.role ?? Role.MEMBER,
      cohort: dto.cohort ?? null,
      department: dto.department ?? null,
      email: dto.email ?? null,
      zone: dto.zone ?? zoneForCohort(dto.cohort),
      passwordHash: await hashPassword(dto.password),
    });
    const saved = await this.users.save(user);
    return this.findOne(saved.id);
  }

  /** Tạo hàng loạt; bỏ qua username đã tồn tại và báo lại */
  async bulkCreate(dto: BulkCreateUsersDto) {
    const usernames = dto.users.map((u) => u.username);
    if (new Set(usernames).size !== usernames.length) {
      throw new BadRequestException('Danh sách có tên đăng nhập bị trùng');
    }
    const existing = await this.users.find({ where: { username: In(usernames) }, select: ['username'] });
    const existingSet = new Set(existing.map((u) => u.username));
    const toCreate = dto.users.filter((u) => !existingSet.has(u.username));

    const entities = await Promise.all(
      toCreate.map(async (u) =>
        this.users.create({
          username: u.username,
          fullName: u.fullName.trim(),
          phone: u.phone?.trim() || null,
          role: u.role ?? Role.MEMBER,
          cohort: u.cohort ?? null,
          department: u.department ?? null,
          email: u.email ?? null,
          zone: u.zone ?? zoneForCohort(u.cohort),
          passwordHash: await hashPassword(u.password),
        }),
      ),
    );
    await this.users.save(entities, { chunk: 100 });
    return { created: entities.length, skipped: [...existingSet] };
  }

  async findOne(id: number) {
    const user = await this.users.findOne({ where: { id } });
    if (!user) throw new NotFoundException('Không tìm thấy người dùng');
    return user;
  }

  async update(id: number, dto: UpdateUserDto, actor: AuthUser) {
    const user = await this.findOne(id);
    if (id === actor.id && (dto.isActive === false || (dto.role && dto.role !== Role.ADMIN))) {
      throw new BadRequestException('Không thể tự khoá hoặc tự hạ quyền tài khoản của mình');
    }
    const revoke = (dto.isActive === false && user.isActive) || (dto.role && dto.role !== user.role);
    Object.assign(user, {
      ...(dto.fullName !== undefined && { fullName: dto.fullName.trim() }),
      ...(dto.phone !== undefined && { phone: dto.phone.trim() || null }),
      ...(dto.role !== undefined && { role: dto.role }),
      ...(dto.isActive !== undefined && { isActive: dto.isActive }),
      ...(dto.cohort !== undefined && { cohort: dto.cohort }),
      ...(dto.department !== undefined && { department: dto.department }),
      ...(dto.email !== undefined && { email: dto.email }),
      // Đổi khoá mà không chọn khu vực → khu vực đi theo khoá
      ...(dto.zone !== undefined
        ? { zone: dto.zone }
        : dto.cohort !== undefined && { zone: zoneForCohort(dto.cohort) }),
    });
    await this.users.save(user);
    if (revoke) await this.users.increment({ id }, 'tokenVersion', 1);
    return this.findOne(id);
  }

  async resetPassword(id: number, dto: ResetPasswordDto) {
    await this.findOne(id);
    await this.users.update(id, { passwordHash: await hashPassword(dto.password) });
    await this.users.increment({ id }, 'tokenVersion', 1);
    return { success: true };
  }
}

@Controller('users')
export class UsersController {
  constructor(private readonly service: UsersService) {}

  @Get('options')
  options() {
    return this.service.options();
  }

  @AdminOnly()
  @Get()
  list(@Query() q: UserQueryDto) {
    return this.service.list(q);
  }

  @AdminOnly()
  @Post()
  create(@Body() dto: CreateUserDto) {
    return this.service.create(dto);
  }

  @AdminOnly()
  @Post('bulk')
  bulkCreate(@Body() dto: BulkCreateUsersDto) {
    return this.service.bulkCreate(dto);
  }

  @AdminOnly()
  @Patch(':id')
  update(@Param('id', ParseIntPipe) id: number, @Body() dto: UpdateUserDto, @CurrentUser() actor: AuthUser) {
    return this.service.update(id, dto, actor);
  }

  @AdminOnly()
  @Post(':id/reset-password')
  @HttpCode(200)
  resetPassword(@Param('id', ParseIntPipe) id: number, @Body() dto: ResetPasswordDto) {
    return this.service.resetPassword(id, dto);
  }
}

@Module({
  imports: [TypeOrmModule.forFeature([User])],
  controllers: [UsersController],
  providers: [UsersService],
})
export class UsersModule {}
