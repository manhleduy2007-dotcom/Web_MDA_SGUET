import {
  CanActivate,
  createParamDecorator,
  ExecutionContext,
  ForbiddenException,
  Injectable,
  SetMetadata,
} from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { AuthGuard } from '@nestjs/passport';
import { Role } from '../database/entities';

export interface AuthUser {
  id: number;
  username: string;
  fullName: string;
  role: Role;
}

export const IS_PUBLIC_KEY = 'isPublic';
/** Bỏ qua xác thực JWT (login, webhook...) */
export const Public = () => SetMetadata(IS_PUBLIC_KEY, true);

export const ROLES_KEY = 'roles';
export const Roles = (...roles: Role[]) => SetMetadata(ROLES_KEY, roles);
export const AdminOnly = () => Roles(Role.ADMIN);

export const CurrentUser = createParamDecorator(
  (_: unknown, ctx: ExecutionContext): AuthUser => ctx.switchToHttp().getRequest().user,
);

@Injectable()
export class JwtAuthGuard extends AuthGuard('jwt') {
  constructor(private readonly reflector: Reflector) {
    super();
  }

  canActivate(ctx: ExecutionContext) {
    const isPublic = this.reflector.getAllAndOverride<boolean>(IS_PUBLIC_KEY, [
      ctx.getHandler(),
      ctx.getClass(),
    ]);
    return isPublic ? true : super.canActivate(ctx);
  }
}

@Injectable()
export class RolesGuard implements CanActivate {
  constructor(private readonly reflector: Reflector) {}

  canActivate(ctx: ExecutionContext): boolean {
    const roles = this.reflector.getAllAndOverride<Role[]>(ROLES_KEY, [
      ctx.getHandler(),
      ctx.getClass(),
    ]);
    if (!roles?.length) return true;
    const user: AuthUser | undefined = ctx.switchToHttp().getRequest().user;
    if (!user || !roles.includes(user.role)) {
      throw new ForbiddenException('Bạn không có quyền thực hiện thao tác này');
    }
    return true;
  }
}

export const isAdmin = (u: AuthUser) => u.role === Role.ADMIN;

/**
 * Cache ngắn thông tin người dùng cho bước kiểm tra JWT (mỗi request trước đây đều SELECT users → truy vấn
 * nhiều nhất của cả hệ thống, tốn băng thông Supabase). Mỗi instance giữ tối đa AUTH_CACHE_MS;
 * khoá tài khoản / đổi mật khẩu / đổi quyền xoá cache ngay trên instance xử lý, instance khác chậm tối đa AUTH_CACHE_MS.
 */
const AUTH_CACHE_MS = Number(process.env.AUTH_CACHE_MS ?? 15_000);
type CachedAuth = { id: number; username: string; fullName: string; role: Role; isActive: boolean; tokenVersion: number };
const authCache = new Map<number, { at: number; user: CachedAuth }>();

export async function cachedAuthUser(id: number, load: () => Promise<CachedAuth | null>): Promise<CachedAuth | null> {
  const now = Date.now();
  const hit = authCache.get(id);
  if (hit && now - hit.at < AUTH_CACHE_MS) return hit.user;
  const user = await load();
  if (authCache.size > 500) authCache.clear();
  if (user) authCache.set(id, { at: now, user });
  else authCache.delete(id);
  return user;
}

export function forgetAuthUser(id?: number) {
  if (id === undefined) authCache.clear();
  else authCache.delete(id);
}
