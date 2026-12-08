import {
  Controller,
  Global,
  HttpCode,
  Injectable,
  MessageEvent,
  Module,
  OnModuleDestroy,
  Post,
  Query,
  Sse,
  UnauthorizedException,
} from '@nestjs/common';
import { SkipThrottle } from '@nestjs/throttler';
import { randomBytes } from 'crypto';
import { filter, interval, map, merge, Observable, Subject } from 'rxjs';
import { AuthUser, CurrentUser, Public } from './auth';

/**
 * Sự kiện real-time gửi tới mọi máy đang mở web, để màn hình tự cập nhật
 * (tồn kho, trạng thái đơn, ca trực...) mà không cần tải lại.
 * Client nhận được sự kiện sẽ tự gọi lại API để lấy dữ liệu mới – sự kiện không chứa dữ liệu nhạy cảm.
 */
export type LiveEvent =
  | { type: 'stock'; warehouseIds: number[] }
  | { type: 'order'; id: number; status: string; shiftId: number | null }
  | { type: 'donation'; id: number; status: string; shiftId: number | null }
  | { type: 'shift'; id: number; warehouseId: number }
  | { type: 'catalog' }
  | { type: 'schedule' }
  /** Chỉ gửi tới đúng những người nhận */
  | { type: 'notification'; userIds: number[] }
  | { type: 'availability'; roundId: number };

const TICKET_TTL_MS = 60_000;

@Injectable()
export class EventsService implements OnModuleDestroy {
  private readonly subject = new Subject<LiveEvent>();
  /** Vé dùng 1 lần để mở luồng SSE (EventSource không gửi được header Authorization) */
  private readonly tickets = new Map<string, { userId: number; expiresAt: number }>();

  emit(event: LiveEvent) {
    this.subject.next(event);
  }

  stream(): Observable<LiveEvent> {
    return this.subject.asObservable();
  }

  issueTicket(userId: number) {
    this.sweep();
    const ticket = randomBytes(24).toString('base64url');
    this.tickets.set(ticket, { userId, expiresAt: Date.now() + TICKET_TTL_MS });
    return ticket;
  }

  consumeTicket(ticket: string | undefined) {
    if (!ticket) return null;
    const t = this.tickets.get(ticket);
    this.tickets.delete(ticket);
    return t && t.expiresAt > Date.now() ? t.userId : null;
  }

  private sweep() {
    const now = Date.now();
    for (const [k, v] of this.tickets) if (v.expiresAt <= now) this.tickets.delete(k);
  }

  onModuleDestroy() {
    this.subject.complete();
  }
}

@Controller('events')
export class EventsController {
  constructor(private readonly events: EventsService) {}

  @Post('ticket')
  @HttpCode(200)
  ticket(@CurrentUser() user: AuthUser) {
    // Serverless (Vercel) không giữ được kết nối SSE lâu dài → bảo trình duyệt tự làm mới định kỳ
    if (process.env.VERCEL || process.env.LIVE_MODE === 'poll') return { ticket: null, mode: 'poll' as const };
    return { ticket: this.events.issueTicket(user.id), mode: 'sse' as const };
  }

  @Public()
  @SkipThrottle()
  @Sse('stream')
  stream(@Query('ticket') ticket?: string): Observable<MessageEvent> {
    const userId = this.events.consumeTicket(ticket);
    if (!userId) throw new UnauthorizedException('Vé kết nối không hợp lệ');
    // Gửi "ping" định kỳ để proxy / mạng di động không cắt kết nối rảnh
    const heartbeat = interval(25_000).pipe(map(() => ({ type: 'ping', data: {} }) as MessageEvent));
    const events = this.events.stream().pipe(
      // Thông báo cá nhân chỉ đi tới người nhận, và không lộ danh sách người nhận
      filter((e) => e.type !== 'notification' || e.userIds.includes(userId)),
      map((e) => ({ type: 'message', data: e.type === 'notification' ? { type: 'notification' } : e }) as MessageEvent),
    );
    return merge(events, heartbeat);
  }
}

@Global()
@Module({ controllers: [EventsController], providers: [EventsService], exports: [EventsService] })
export class EventsModule {}
