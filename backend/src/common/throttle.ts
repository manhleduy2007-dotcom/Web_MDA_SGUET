import { Injectable } from '@nestjs/common';
import { ThrottlerGuard } from '@nestjs/throttler';

/**
 * Giới hạn tần suất theo TÀI KHOẢN thay vì theo IP: cả CLB thường dùng chung 1 Wi-Fi (chung IP),
 * nếu tính theo IP thì 30 người cùng mở web sẽ chặn lẫn nhau.
 * Chỉ đọc `sub` trong JWT để làm khoá đếm (không cần xác thực ở đây – token giả vẫn bị JwtAuthGuard chặn sau đó).
 */
@Injectable()
export class UserThrottlerGuard extends ThrottlerGuard {
  protected async getTracker(req: Record<string, any>): Promise<string> {
    const auth: string | undefined = req.headers?.authorization;
    if (auth?.startsWith('Bearer ')) {
      try {
        const payload = JSON.parse(Buffer.from(auth.split('.')[1] ?? '', 'base64url').toString('utf8'));
        if (Number.isInteger(payload?.sub)) return `u:${payload.sub}`;
      } catch {
        /* token hỏng → đếm theo IP */
      }
    }
    return `ip:${req.ips?.length ? req.ips[0] : req.ip}`;
  }
}
