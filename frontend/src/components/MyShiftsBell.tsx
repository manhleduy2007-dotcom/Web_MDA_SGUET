import { BellOutlined, CalendarOutlined, FormOutlined, StarFilled } from '@ant-design/icons';
import { useQueryClient } from '@tanstack/react-query';
import { App, Badge, Button, Drawer, Empty, Grid, Popover, Segmented, Space, Tag } from 'antd';
import dayjs from '../utils/dayjs';
import { useEffect, useMemo, useState } from 'react';
import { post } from '../api/client';
import { useNavigate, useLocation } from 'react-router-dom';
import type { AppNotification, ScheduleView } from '../api/types';
import { useAuth } from '../hooks/auth';
import { useMySchedules, useNotifications, useRounds } from '../hooks/queries';

const SEEN_KEY = 'mda_shift_notice';

const storage = {
  get: (k: string) => {
    try {
      return localStorage.getItem(k);
    } catch {
      return null;
    }
  },
  set: (k: string, v: string) => {
    try {
      localStorage.setItem(k, v);
    } catch {
      /* ignore */
    }
  },
};

const dayLabel = (date: string) => {
  const d = dayjs(date);
  if (d.isSame(dayjs(), 'day')) return 'Hôm nay';
  if (d.isSame(dayjs().add(1, 'day'), 'day')) return 'Ngày mai';
  return d.format('dddd DD/MM').replace(/^./, (c) => c.toUpperCase());
};

function ShiftLine({ s, userId }: { s: ScheduleView; userId?: number }) {
  const isLead = s.lead?.id === userId;
  return (
    <div style={{ padding: '8px 0', borderTop: '1px solid #f3f3f3' }}>
      <Space size={6} wrap>
        <b>{dayLabel(s.date)}</b>
        <span>
          {s.label} · {s.startTime}–{s.endTime}
        </span>
        {isLead && (
          <Tag color="gold" icon={<StarFilled />} style={{ marginInlineEnd: 0 }}>
            Trưởng ca
          </Tag>
        )}
        {s.shift?.status === 'OPEN' && <Tag color="green">Đang trực</Tag>}
      </Space>
      <div style={{ color: '#666', fontSize: 13 }}>{s.warehouseName}</div>
    </div>
  );
}

function NoticeLine({ n, onOpen }: { n: AppNotification; onOpen: () => void }) {
  return (
    <div
      role="button"
      tabIndex={0}
      onClick={onOpen}
      onKeyDown={(e) => e.key === 'Enter' && onOpen()}
      style={{ padding: '8px 6px', borderTop: '1px solid #f3f3f3', cursor: 'pointer', background: n.readAt ? undefined : '#fff0f5', borderRadius: 6 }}
    >
      <div style={{ display: 'flex', gap: 6, alignItems: 'baseline' }}>
        {!n.readAt && <span style={{ width: 7, height: 7, borderRadius: 4, background: 'var(--brand)', flexShrink: 0 }} />}
        <b style={{ fontSize: 13 }}>{n.title}</b>
      </div>
      {n.body && <div style={{ fontSize: 12, color: '#666', marginTop: 2 }}>{n.body}</div>}
      <div style={{ fontSize: 11, color: 'var(--text-faint)', marginTop: 2 }}>{dayjs(n.createdAt).format('HH:mm DD/MM')}</div>
    </div>
  );
}

/**
 * Chuông thông báo ca trực của tôi + popup nhắc khi mở web lần đầu trong ngày
 * ("Hôm nay bạn có ca trực Ca 2 lúc 10:00–12:00 tại GD4").
 */
export default function MyShiftsBell() {
  const { user } = useAuth();
  const { notification } = App.useApp();
  const navigate = useNavigate();
  const { pathname } = useLocation();
  const { data = [] } = useMySchedules(!!user);
  const { data: notices } = useNotifications(!!user);
  const { data: rounds = [] } = useRounds(!!user);
  const qc = useQueryClient();
  const [tab, setTab] = useState<'notices' | 'shifts'>('notices');
  const [open, setOpen] = useState(false);
  const screens = Grid.useBreakpoint();
  const unread = notices?.unread ?? 0;
  const pendingRound = user?.role === 'MEMBER' ? rounds.find((r) => !r.locked && !r.mySubmittedAt) : undefined;

  const markRead = async (id?: number) => {
    try {
      await post(id ? `/notifications/${id}/read` : '/notifications/read-all');
      qc.invalidateQueries({ queryKey: ['notifications'] });
    } catch {
      /* không quan trọng */
    }
  };

  // Nhắc báo lịch rảnh: hiện 1 lần mỗi ngày khi mở web
  useEffect(() => {
    // Đang đọc Hướng dẫn → chưa nhắc, sang trang khác mới nhắc
    if (!user || !pendingRound || pathname === '/huong-dan') return;
    const key = `mda_avail_notice:${user.id}:${pendingRound.id}:${dayjs().format('YYYY-MM-DD')}`;
    if (storage.get(key)) return;
    storage.set(key, '1');
    notification.open({
      key: `avail-${pendingRound.id}`,
      duration: 0,
      icon: <FormOutlined style={{ color: 'var(--brand)' }} />,
      message: 'Bạn chưa báo lịch rảnh',
      description: (
        <>
          <b>{pendingRound.title}</b> – hạn chót {dayjs(pendingRound.deadline).format('HH:mm dddd DD/MM')}
        </>
      ),
      btn: (
        <Button
          type="primary"
          size="small"
          onClick={() => {
            notification.destroy(`avail-${pendingRound.id}`);
            navigate('/availability');
          }}
        >
          Báo ngay
        </Button>
      ),
    });
  }, [pendingRound, user, notification, navigate, pathname]);

  const upcoming = useMemo(
    () => data.filter((s) => s.shift?.status !== 'CLOSED' && dayjs(`${s.date} ${s.endTime}`).isAfter(dayjs())),
    [data],
  );
  const today = upcoming.filter((s) => dayjs(s.date).isSame(dayjs(), 'day'));

  // Popup nhắc ca hôm nay (mỗi ca 1 lần/ngày) — chỉ cho ca CHƯA tới giờ.
  // Tới giờ (10 phút trước ca) thì thẻ to "Đã đến ca trực của bạn" (DutyGate) lo phần "Vào ca".
  useEffect(() => {
    if (!user || !today.length) return;
    const key = `${SEEN_KEY}:${user.id}:${dayjs().format('YYYY-MM-DD')}`;
    const seen = new Set((storage.get(key) ?? '').split(',').filter(Boolean));
    for (const s of today) {
      const start = dayjs(`${s.date} ${s.startTime}`);
      if (s.kind === 'SHIFT' && dayjs().isAfter(start.subtract(10, 'minute'))) continue;
      const id = String(s.id);
      if (seen.has(id)) continue;
      seen.add(id);
      const isLead = s.lead?.id === user.id;
      notification.open({
        key: `shift-${id}`,
        duration: 0,
        icon: <CalendarOutlined style={{ color: 'var(--brand)' }} />,
        message: 'Hôm nay bạn có ca trực',
        description: (
          <>
            <b>
              {s.label} · {s.startTime}–{s.endTime}
            </b>{' '}
            tại <b>{s.warehouseName}</b>
            {isLead && (
              <>
                <br />
                ⭐ Bạn là <b>trưởng ca</b>.
              </>
            )}
            {s.kind === 'SHIFT' && (
              <div style={{ marginTop: 4, fontSize: 13 }}>Tới giờ sẽ hiện nút “Vào ca” — vào ca xong mới bán được.</div>
            )}
            {!!s.members.length && (
              <div style={{ color: '#666', marginTop: 4, fontSize: 13 }}>
                Cùng ca: {[s.lead?.fullName, ...s.members.map((m) => m.fullName)].filter((n) => n && n !== user.fullName).join(', ')}
              </div>
            )}
          </>
        ),
        btn: (
          <Button type="primary" size="small" onClick={() => navigate('/my-shifts')}>
            Xem ca của tôi
          </Button>
        ),
      });
    }
    storage.set(key, [...seen].join(','));
  }, [today, user, notification, navigate]);

  // Lịch tự làm mới khi có thay đổi (hooks/live.ts) và ở mỗi mốc 15 phút – không cần hỏi riêng mỗi phút
  const go = (path: string) => {
    setOpen(false);
    navigate(path);
  };

  const content = (
    <div style={{ width: screens.sm ? 320 : '100%' }}>
      {user?.role !== 'ADMIN' && <Segmented
        block
        value={tab}
        onChange={(v) => setTab(v as typeof tab)}
        options={[
          { value: 'notices', label: `Thông báo${unread ? ` (${unread})` : ''}` },
          { value: 'shifts', label: `Ca sắp tới${upcoming.length ? ` (${upcoming.length})` : ''}` },
        ]}
        style={{ marginBottom: 8 }}
      />}
      {pendingRound && (
        <Button block type="primary" icon={<FormOutlined />} style={{ marginBottom: 8 }} onClick={() => go('/availability')}>
          Báo lịch rảnh: {pendingRound.title}
        </Button>
      )}
      {tab === 'notices' ? (
        <>
          <div style={{ maxHeight: 360, overflowY: 'auto' }}>
            {notices?.items.length ? (
              notices.items.slice(0, 20).map((n) => (
                <NoticeLine
                  key={n.id}
                  n={n}
                  onOpen={() => {
                    if (!n.readAt) void markRead(n.id);
                    if (n.link) go(n.link);
                  }}
                />
              ))
            ) : (
              <Empty image={Empty.PRESENTED_IMAGE_SIMPLE} description="Chưa có thông báo" />
            )}
          </div>
          {unread > 0 && (
            <Button block type="link" onClick={() => markRead()}>
              Đánh dấu đã đọc hết
            </Button>
          )}
        </>
      ) : (
        <>
          {upcoming.length ? (
            upcoming.slice(0, 6).map((s) => <ShiftLine key={s.id} s={s} userId={user?.id} />)
          ) : (
            <Empty image={Empty.PRESENTED_IMAGE_SIMPLE} description="Chưa có ca nào sắp tới" />
          )}
          <Button block style={{ marginTop: 8 }} onClick={() => go('/my-shifts')}>
            Ca của tôi · đổi ca
          </Button>
        </>
      )}
    </div>
  );

  const bell = (
    <Badge count={unread + (pendingRound ? 1 : 0)} size="small" color="var(--brand)">
      <Button type="text" shape="circle" icon={<BellOutlined style={{ fontSize: 18 }} />} aria-label="Thông báo" onClick={() => !screens.sm && setOpen(true)} />
    </Badge>
  );

  // Điện thoại: ngăn trượt từ dưới lên, rộng hết màn hình (popover bị tràn mép)
  if (!screens.sm) {
    return (
      <>
        {bell}
        <Drawer
          placement="bottom"
          open={open}
          onClose={() => setOpen(false)}
          height="auto"
          title="Thông báo"
          styles={{ body: { padding: 12, maxHeight: '75vh', overflowY: 'auto' }, header: { padding: '10px 16px' } }}
        >
          {content}
        </Drawer>
      </>
    );
  }

  return (
    <Popover content={content} trigger="click" placement="bottomRight" open={open} onOpenChange={setOpen}>
      {bell}
    </Popover>
  );
}
