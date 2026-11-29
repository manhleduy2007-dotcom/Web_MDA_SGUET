import {
  HttpException,
  Body,
  Controller,
  Get,
  HttpCode,
  Injectable,
  Module,
  Post,
  UnauthorizedException,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { JwtModule, JwtService } from '@nestjs/jwt';
import { PassportModule, PassportStrategy } from '@nestjs/passport';
import { Throttle } from '@nestjs/throttler';
import { InjectRepository, TypeOrmModule } from '@nestjs/typeorm';
import * as bcrypt from 'bcryptjs';
import { IsNotEmpty, IsString, MaxLength, MinLength } from 'class-validator';
import { ExtractJwt, Strategy } from 'passport-jwt';
import { Repository } from 'typeorm';
import { AuthUser, CurrentUser, Public } from '../../common/auth';
import { User } from '../../database/entities';

export const BCRYPT_ROUNDS = 10;
export const hashPassword = (plain: string) => bcrypt.hash(plain, BCRYPT_ROUNDS);
/** Hash giả để so sánh khi user không tồn tại (chống dò username qua thời gian phản hồi) */
const DUMMY_HASH = bcrypt.hashSync('not-a-real-password', BCRYPT_ROUNDS);

interface JwtPayload {
  sub: number;
  ver: number;
}

class LoginDto {
  @IsString()
  @IsNotEmpty()
  @MaxLength(50)
  username: string;

  @IsString()
  @IsNotEmpty()
  @MaxLength(100)
  password: string;
}

class ChangePasswordDto {
  @IsString()
  @IsNotEmpty()
  currentPassword: string;

  @IsString()
  @MinLength(6, { message: 'Mật khẩu mới tối thiểu 6 ký tự' })
  @MaxLength(100)
  newPassword: string;
}

@Injectable()
export class JwtStrategy extends PassportStrategy(Strategy) {
  constructor(
    config: ConfigService,
    @InjectRepository(User) private readonly users: Repository<User>,
  ) {
    super({
      jwtFromRequest: ExtractJwt.fromAuthHeaderAsBearerToken(),
      ignoreExpiration: false,
      secretOrKey: config.getOrThrow<string>('JWT_SECRET'),
    });
  }

  /** Kiểm tra lại DB mỗi request để khoá tài khoản / đổi mật khẩu có hiệu lực ngay */
  async validate(payload: JwtPayload): Promise<AuthUser> {
    const user = await this.users.findOne({
      where: { id: payload.sub },
      select: ['id', 'username', 'fullName', 'role', 'isActive', 'tokenVersion'],
    });
    if (!user || !user.isActive || user.tokenVersion !== payload.ver) {
      throw new UnauthorizedException('Phiên đăng nhập đã hết hạn');
    }
    return { id: user.id, username: user.username, fullName: user.fullName, role: user.role };
  }
}

/** Sai mật khẩu quá số lần này trong cửa sổ thời gian → tạm khoá đăng nhập tài khoản đó */
const MAX_FAILS = 8;
const FAIL_WINDOW_MS = 10 * 60_000;

@Injectable()
export class AuthService {
  /**
   * Đếm lần sai theo TỪNG tài khoản (không theo IP): cả CLB dùng chung Wi-Fi trường vẫn đăng nhập được cùng lúc,
   * còn dò mật khẩu 1 tài khoản thì bị chặn.
   */
  private readonly fails = new Map<string, { count: number; until: number }>();

  constructor(
    @InjectRepository(User) private readonly users: Repository<User>,
    private readonly jwt: JwtService,
  ) {}

  private checkLock(username: string) {
    const f = this.fails.get(username);
    if (f && f.count >= MAX_FAILS && f.until > Date.now()) {
      const min = Math.ceil((f.until - Date.now()) / 60_000);
      throw new HttpException(`Sai mật khẩu quá nhiều lần. Thử lại sau ${min} phút.`, 429);
    }
  }

  private recordFail(username: string) {
    const now = Date.now();
    const f = this.fails.get(username);
    const fresh = !f || f.until <= now;
    this.fails.set(username, { count: fresh ? 1 : f.count + 1, until: now + FAIL_WINDOW_MS });
    if (this.fails.size > 5000) for (const [k, v] of this.fails) if (v.until <= now) this.fails.delete(k);
  }

  async login(dto: LoginDto) {
    const username = dto.username.trim().toLowerCase();
    this.checkLock(username);
    const user = await this.users.findOne({
      where: { username },
      select: ['id', 'username', 'fullName', 'role', 'isActive', 'passwordHash', 'tokenVersion'],
    });
    // Luôn chạy bcrypt để tránh lộ thông tin qua thời gian phản hồi
    const ok = await bcrypt.compare(dto.password, user?.passwordHash ?? DUMMY_HASH);
    if (!user || !ok) {
      this.recordFail(username);
      throw new UnauthorizedException('Sai tên đăng nhập hoặc mật khẩu');
    }
    this.fails.delete(username);
    if (!user.isActive) throw new UnauthorizedException('Tài khoản đã bị khoá');

    const accessToken = await this.jwt.signAsync({ sub: user.id, ver: user.tokenVersion });
    return {
      accessToken,
      user: { id: user.id, username: user.username, fullName: user.fullName, role: user.role },
    };
  }

  async changePassword(userId: number, dto: ChangePasswordDto) {
    const user = await this.users.findOneOrFail({
      where: { id: userId },
      select: ['id', 'passwordHash', 'tokenVersion'],
    });
    if (!(await bcrypt.compare(dto.currentPassword, user.passwordHash))) {
      throw new UnauthorizedException('Mật khẩu hiện tại không đúng');
    }
    await this.users.update(userId, {
      passwordHash: await hashPassword(dto.newPassword),
      tokenVersion: user.tokenVersion + 1,
    });
    return { success: true };
  }

  /** Trang cá nhân: thông tin do admin nhập + vài con số của chính mình */
  async profile(userId: number) {
    const user = await this.users.findOneByOrFail({ id: userId });
    const today = new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Ho_Chi_Minh' }).format(new Date());
    const [[stats]] = await Promise.all([
      this.users.query(
        `WITH mine AS (
           SELECT sc.date, sc.kind FROM shift_schedules sc
           WHERE sc.published_at IS NOT NULL
             AND (sc.lead_id = $1 OR EXISTS (SELECT 1 FROM shift_schedule_members m WHERE m.schedule_id = sc.id AND m.user_id = $1))
         )
         SELECT
           (SELECT COUNT(*)::int FROM mine WHERE date >= $2) AS "upcomingShifts",
           (SELECT COUNT(*)::int FROM shift_members sm WHERE sm.user_id = $1) AS "shiftsWorked",
           (SELECT COUNT(*)::int FROM orders o WHERE o.created_by_id = $1 AND o.status = 'PAID') AS "ordersSold",
           (SELECT COALESCE(SUM(o.total_amount), 0)::bigint FROM orders o WHERE o.created_by_id = $1 AND o.status = 'PAID') AS "salesAmount",
           (SELECT COUNT(*)::int FROM donations d WHERE d.created_by_id = $1 AND d.status = 'CONFIRMED') AS "donationsReceived"`,
        [userId, today],
      ),
    ]);
    return {
      id: user.id,
      username: user.username,
      fullName: user.fullName,
      role: user.role,
      department: user.department,
      cohort: user.cohort,
      email: user.email,
      phone: user.phone,
      zone: user.zone,
      createdAt: user.createdAt,
      stats: { ...stats, salesAmount: Number(stats.salesAmount) },
    };
  }
}

@Controller('auth')
export class AuthController {
  constructor(private readonly auth: AuthService) {}

  @Public()
  // Theo IP: đủ rộng cho cả CLB chung 1 Wi-Fi; chống dò mật khẩu đã có khoá theo từng tài khoản
  @Throttle({ default: { limit: 120, ttl: 60_000 } })
  @Post('login')
  @HttpCode(200)
  login(@Body() dto: LoginDto) {
    return this.auth.login(dto);
  }

  @Get('me')
  me(@CurrentUser() user: AuthUser) {
    return user;
  }

  @Get('profile')
  profile(@CurrentUser() user: AuthUser) {
    return this.auth.profile(user.id);
  }

  @Post('change-password')
  @HttpCode(200)
  changePassword(@CurrentUser() user: AuthUser, @Body() dto: ChangePasswordDto) {
    return this.auth.changePassword(user.id, dto);
  }
}

@Module({
  imports: [
    TypeOrmModule.forFeature([User]),
    PassportModule,
    JwtModule.registerAsync({
      inject: [ConfigService],
      useFactory: (config: ConfigService) => ({
        secret: config.getOrThrow<string>('JWT_SECRET'),
        signOptions: { expiresIn: config.get('JWT_EXPIRES_IN', '12h') },
      }),
    }),
  ],
  controllers: [AuthController],
  providers: [AuthService, JwtStrategy],
})
export class AuthModule {}
