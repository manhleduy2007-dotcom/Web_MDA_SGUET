import { Controller, Get, Global, HttpCode, Injectable, Module, Param, ParseIntPipe, Post } from '@nestjs/common';
import { InjectDataSource } from '@nestjs/typeorm';
import { DataSource, EntityManager } from 'typeorm';
import { Notification } from '../database/entities';
import { AuthUser, CurrentUser } from './auth';
import { EventsService } from './events';

export interface NotifyInput {
  type: string;
  title: string;
  body?: string | null;
  link?: string | null;
}

/** Thông báo trong app (chuông). Gửi theo danh sách người nhận, kèm tín hiệu real-time. */
@Injectable()
export class NotificationsService {
  constructor(
    @InjectDataSource() private readonly ds: DataSource,
    private readonly events: EventsService,
  ) {}

  /**
   * Ghi thông báo. Truyền `em` khi đang trong transaction để thông báo chỉ tồn tại nếu thao tác thành công;
   * khi đó gọi `flush(userIds)` sau commit để đẩy tín hiệu real-time.
   */
  async send(userIds: number[], n: NotifyInput, em?: EntityManager) {
    const ids = [...new Set(userIds)].filter(Boolean);
    if (!ids.length) return;
    await (em ?? this.ds.manager).insert(
      Notification,
      ids.map((userId) => ({
        userId,
        type: n.type,
        title: n.title.slice(0, 160),
        body: n.body?.slice(0, 500) ?? null,
        link: n.link ?? null,
      })),
    );
    if (!em) this.flush(ids);
  }

  /** Thông báo khác nhau cho từng người */
  async sendMany(items: { userId: number; n: NotifyInput }[], em?: EntityManager) {
    if (!items.length) return;
    await (em ?? this.ds.manager).insert(
      Notification,
      items.map(({ userId, n }) => ({
        userId,
        type: n.type,
        title: n.title.slice(0, 160),
        body: n.body?.slice(0, 500) ?? null,
        link: n.link ?? null,
      })),
    );
    if (!em) this.flush(items.map((i) => i.userId));
  }

  flush(userIds: number[]) {
    const ids = [...new Set(userIds)];
    if (ids.length) this.events.emit({ type: 'notification', userIds: ids });
  }

  async list(userId: number) {
    const [items, [{ unread }]] = await Promise.all([
      this.ds.getRepository(Notification).find({ where: { userId }, order: { createdAt: 'DESC', id: 'DESC' }, take: 40 }),
      this.ds.query(`SELECT COUNT(*)::int AS unread FROM notifications WHERE user_id = $1 AND read_at IS NULL`, [userId]),
    ]);
    return { unread, items };
  }

  async read(userId: number, id?: number) {
    await this.ds.query(
      `UPDATE notifications SET read_at = now() WHERE user_id = $1 AND read_at IS NULL AND ($2::int IS NULL OR id = $2)`,
      [userId, id ?? null],
    );
    return { success: true };
  }
}

@Controller('notifications')
export class NotificationsController {
  constructor(private readonly service: NotificationsService) {}

  @Get()
  list(@CurrentUser() user: AuthUser) {
    return this.service.list(user.id);
  }

  @Post('read-all')
  @HttpCode(200)
  readAll(@CurrentUser() user: AuthUser) {
    return this.service.read(user.id);
  }

  @Post(':id/read')
  @HttpCode(200)
  readOne(@CurrentUser() user: AuthUser, @Param('id', ParseIntPipe) id: number) {
    return this.service.read(user.id, id);
  }
}

@Global()
@Module({ controllers: [NotificationsController], providers: [NotificationsService], exports: [NotificationsService] })
export class NotificationsModule {}
