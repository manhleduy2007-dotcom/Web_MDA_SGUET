import { BellOutlined, CalendarOutlined, FormOutlined } from '@ant-design/icons';
import { useQueryClient } from '@tanstack/react-query';
import { App, Badge, Button, Drawer, Empty, Grid, Popover, Segmented, Space, Tag } from 'antd';
import dayjs from 'dayjs';
import { useEffect, useMemo, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { post } from '../api/client';
import type { AppNotification, ScheduleView } from '../api/types';
import { useAuth } from '../hooks/auth';
import { useMySchedules, useNotifications, useRounds } from '../hooks/queries';
import { vnToday } from '../utils/format';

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
  const todayStr = vnToday();
  const d = dayjs(date);
  if (date === todayStr) return 'Hôm nay';
  if (d.isSame(dayjs(todayStr).add(1, 'day'), 'day')) return 'Ngày mai';
  return d.format('dddd DD/MM').replace(/^./, (c) => c.toUpperCase());
};

function ShiftLine({ s, userId }: { s: ScheduleView; userId?: number }) {
  const isLead = s.lead?.id === userId;
  return (
    <div style={{ padding: '10px 0', borderTop: '1px solid var(--border-rule)' }}>
      <Space size={6} wrap>
        <b>{dayLabel(s.date)}</b>
        <span className="num">
          {s.label} · {s.startTime}–{s.endTime}
        </span>
        {isLead && (
          <Tag color="gold" style={{ marginInlineEnd: 0 }}>
            Trưởng ca
          </Tag>
        )}
        {s.shift?.status === 'OPEN' && (
          <Tag color="green" style={{ marginInlineEnd: 0 }}>
            Đang trực
          </Tag>
        )}
      </Space>
      <div style={{ color: 'var(--text-muted)', fontSize: 13, marginTop: 2 }}>{s.warehouseName}</div>
    </div>
  );
}

function NoticeLine({ n, onOpen }: { n: AppNotification; onOpen: () => void }) {
  return (
    <button
      type="button"
      onClick={onOpen}
      style={{
        width: '100%',
        textAlign: 'left',
        font: 'inherit',
        border: 0,
        borderTop: '1px solid var(--border-rule)',
        padding: '10px 8px',
        cursor: 'pointer',
        background: n.readAt ? 'transparent' : 'var(--brand-soft)',
        color: 'var(--text)',
        display: 'block',
      }}
    >
      <div style={{ display: 'flex', gap: 6, alignItems: 'center' }}>
        {!n.readAt && (
          <span
            aria-hidden="true"
            style={{ width: 7, height: 7, borderRadius: '50%', background: 'var(--brand)', flexShrink: 0 }}
          />
        )}
        <b style={{ fontSize: 13 }}>{n.title}</b>
      </div>
      {n.body && <div style={{ fontSize: 12, color: 'var(--text-muted)', marginTop: 2 }}>{n.body}</div>}
      <div className="num" style={{ fontSize: 11, color: 'var(--text-faint)', marginTop: 2 }}>
        {dayjs(n.createdAt).format('HH:mm DD/MM')}
      </div>
    </button>
  );
}

/**
 * Chuông thông báo ca trực + popup nhắc khi mở web lần đầu trong ngày
 */
export default function MyShiftsBell() {
  const { user } = useAuth();
  const { notification } = App.useApp();
  const navigate = useNavigate();
  const { data = [], refetch } = useMySchedules(!!user);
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

  useEffect(() => {
    if (!user || !pendingRound) return;
    const key = `mda_avail_notice:${user.id}:${pendingRound.id}:${vnToday()}`;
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
  }, [pendingRound, user, notification, navigate]);

  const todayStr = vnToday();
  const upcoming = useMemo(
    () => data.filter((s) => s.shift?.status !== 'CLOSED' && dayjs(`${s.date} ${s.endTime}`).isAfter(dayjs())),
    [data],
  );
  const today = useMemo(() => upcoming.filter((s) => s.date === todayStr), [upcoming, todayStr]);

  useEffect(() => {
    if (!user || !today.length) return;
    const key = `${SEEN_KEY}:${user.id}:${todayStr}`;
    const seen = new Set((storage.get(key) ?? '').split(',').filter(Boolean));
    for (const s of today) {
      const start = dayjs(`${s.date} ${s.startTime}`);
      const soon = !s.shift && dayjs().isAfter(start.subtract(15, 'minute'));
      const id = `${s.id}${soon ? ':soon' : ''}`;
      if (seen.has(id)) continue;
      seen.add(id);
      const isLead = s.lead?.id === user.id;
      notification.open({
        key: `shift-${id}`,
        duration: 0,
        icon: <CalendarOutlined style={{ color: 'var(--brand)' }} />,
        message: soon ? `Đến giờ nhận ${s.label}` : 'Hôm nay bạn có ca trực',
        description: (
          <>
            <b>
              {s.label} · {s.startTime}–{s.endTime}
            </b>{' '}
            tại <b>{s.warehouseName}</b>
            {isLead && (
              <>
                <br />
                <b>Trưởng ca:</b> nhớ kiểm hàng, nhận tiền bàn giao khi nhận ca.
              </>
            )}
            {!!s.members.length && (
              <div style={{ color: 'var(--text-muted)', marginTop: 4, fontSize: 13 }}>
                Cùng ca:{' '}
                {[s.lead?.fullName, ...s.members.map((m) => m.fullName)]
                  .filter((n) => n && n !== user.fullName)
                  .join(', ')}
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
  }, [today, todayStr, user, notification, navigate]);

  useEffect(() => {
    const t = setInterval(() => refetch(), 60_000);
    return () => clearInterval(t);
  }, [refetch]);

  const go = (path: string) => {
    setOpen(false);
    navigate(path);
  };

  const content = (
    <div style={{ width: screens.sm ? 320 : '100%' }}>
      <Segmented
        block
        value={tab}
        onChange={(v) => setTab(v as typeof tab)}
        options={[
          { value: 'notices', label: `Thông báo${unread ? ` (${unread})` : ''}` },
          { value: 'shifts', label: `Ca sắp tới${upcoming.length ? ` (${upcoming.length})` : ''}` },
        ]}
        style={{ marginBottom: 10 }}
      />
      {pendingRound && (
        <Button block type="primary" style={{ marginBottom: 10 }} onClick={() => go('/availability')}>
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
          <Button block style={{ marginTop: 10 }} onClick={() => go('/my-shifts')}>
            Ca của tôi · đổi ca
          </Button>
        </>
      )}
    </div>
  );

  const bell = (
    <Badge count={unread + (pendingRound ? 1 : 0)} size="small" color="var(--brand)">
      <Button
        type="text"
        icon={<BellOutlined style={{ fontSize: 16 }} />}
        aria-label="Thông báo"
        onClick={() => !screens.sm && setOpen(true)}
        style={{ width: 36, height: 36, padding: 0 }}
      />
    </Badge>
  );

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
          styles={{ body: { padding: 12, maxHeight: '75vh', overflowY: 'auto' }, header: { padding: '12px 16px' } }}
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
