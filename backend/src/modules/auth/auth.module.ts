import {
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

@Injectable()
export class AuthService {
  constructor(
    @InjectRepository(User) private readonly users: Repository<User>,
    private readonly jwt: JwtService,
  ) {}

  async login(dto: LoginDto) {
    const user = await this.users.findOne({
      where: { username: dto.username.trim().toLowerCase() },
      select: ['id', 'username', 'fullName', 'role', 'isActive', 'passwordHash', 'tokenVersion'],
    });
    // Luôn chạy bcrypt để tránh lộ thông tin qua thời gian phản hồi
    const ok = await bcrypt.compare(dto.password, user?.passwordHash ?? DUMMY_HASH);
    if (!user || !ok) throw new UnauthorizedException('Sai tên đăng nhập hoặc mật khẩu');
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
}

@Controller('auth')
export class AuthController {
  constructor(private readonly auth: AuthService) {}

  @Public()
  @Throttle({ default: { limit: 10, ttl: 60_000 } })
  @Post('login')
  @HttpCode(200)
  login(@Body() dto: LoginDto) {
    return this.auth.login(dto);
  }

  @Get('me')
  me(@CurrentUser() user: AuthUser) {
    return user;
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
