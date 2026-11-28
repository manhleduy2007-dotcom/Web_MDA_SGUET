import { BellOutlined, CalendarOutlined, StarFilled } from '@ant-design/icons';
import { App, Badge, Button, Empty, Popover, Space, Tag, Typography } from 'antd';
import dayjs from 'dayjs';
import { useEffect, useMemo } from 'react';
import { useNavigate } from 'react-router-dom';
import type { ScheduleView } from '../api/types';
import { useAuth } from '../hooks/auth';
import { useMySchedules } from '../hooks/queries';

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

/**
 * Chuông thông báo ca trực của tôi + popup nhắc khi mở web lần đầu trong ngày
 * ("Hôm nay bạn có ca trực Ca 2 lúc 10:00–12:00 tại GD4").
 */
export default function MyShiftsBell() {
  const { user } = useAuth();
  const { notification } = App.useApp();
  const navigate = useNavigate();
  const { data = [], refetch } = useMySchedules(!!user);

  const upcoming = useMemo(
    () => data.filter((s) => s.shift?.status !== 'CLOSED' && dayjs(`${s.date} ${s.endTime}`).isAfter(dayjs())),
    [data],
  );
  const today = upcoming.filter((s) => dayjs(s.date).isSame(dayjs(), 'day'));

  // Popup nhắc ca hôm nay: mỗi ngày 1 lần, và nhắc thêm khi sắp tới giờ nhận ca
  useEffect(() => {
    if (!user || !today.length) return;
    const key = `${SEEN_KEY}:${user.id}:${dayjs().format('YYYY-MM-DD')}`;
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
        icon: <CalendarOutlined style={{ color: '#b5203a' }} />,
        message: soon ? `Đến giờ nhận ${s.label}!` : `Hôm nay bạn có ca trực`,
        description: (
          <>
            <b>
              {s.label} · {s.startTime}–{s.endTime}
            </b>{' '}
            tại <b>{s.warehouseName}</b>
            {isLead && (
              <>
                <br />
                ⭐ Bạn là <b>trưởng ca</b> – nhớ kiểm hàng, nhận tiền bàn giao khi nhận ca.
              </>
            )}
            {!!s.members.length && (
              <div style={{ color: '#666', marginTop: 4, fontSize: 13 }}>
                Cùng ca: {[s.lead?.fullName, ...s.members.map((m) => m.fullName)].filter((n) => n && n !== user.fullName).join(', ')}
              </div>
            )}
          </>
        ),
        btn: (
          <Button type="primary" size="small" onClick={() => navigate('/shifts')}>
            Xem lịch
          </Button>
        ),
      });
    }
    storage.set(key, [...seen].join(','));
  }, [today, user, notification, navigate]);

  // Kiểm tra lại mỗi phút để nhắc "đến giờ nhận ca"
  useEffect(() => {
    const t = setInterval(() => refetch(), 60_000);
    return () => clearInterval(t);
  }, [refetch]);

  const content = (
    <div style={{ width: 300 }}>
      <Typography.Text strong>Ca trực của bạn</Typography.Text>
      {upcoming.length ? (
        upcoming.slice(0, 6).map((s) => <ShiftLine key={s.id} s={s} userId={user?.id} />)
      ) : (
        <Empty image={Empty.PRESENTED_IMAGE_SIMPLE} description="Chưa có ca nào sắp tới" />
      )}
      <Button block style={{ marginTop: 8 }} onClick={() => navigate('/shifts')}>
        Xem lịch trực
      </Button>
    </div>
  );

  return (
    <Popover content={content} trigger="click" placement="bottomRight">
      <Badge count={today.length} size="small" color="#b5203a">
        <Button type="text" shape="circle" icon={<BellOutlined style={{ fontSize: 18 }} />} aria-label="Ca trực của bạn" />
      </Badge>
    </Popover>
  );
}
