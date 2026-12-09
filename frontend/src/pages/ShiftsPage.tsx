import ScheduleTabs from '../components/ScheduleTabs';
import RosterSheet from '../components/RosterSheet';
import { LoginOutlined, StarFilled } from '@ant-design/icons';
import { useQuery } from '@tanstack/react-query';
import { Alert, Button, Card, Empty, Row, Typography } from 'antd';
import dayjs, { type Dayjs } from '../utils/dayjs';
import { useEffect, useMemo, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { get } from '../api/client';
import type { Discrepancy, ScheduleView } from '../api/types';
import { useAuth } from '../hooks/auth';
import { useMyDuty, useWarehouses } from '../hooks/queries';
import { useCheckIn } from '../hooks/duty';

export function DiscrepancyAlert({ items, title }: { items: Discrepancy[]; title: string }) {
  if (!items.length) return null;
  return (
    <Alert
      type="error"
      showIcon
      message={title}
      description={
        <ul style={{ margin: 0, paddingLeft: 18 }}>
          {items.map((d) => (
            <li key={d.productId}>
              {d.productName}: hệ thống {d.expectedQty}, thực tế {d.actualQty} ({d.diff > 0 ? '+' : ''}
              {d.diff})
            </li>
          ))}
        </ul>
      }
    />
  );
}

// ---------------- Dòng lịch trực ----------------

type SlotState = 'running' | 'done' | 'upcoming' | 'missed' | 'now';

function slotState(s: ScheduleView, now: Dayjs): SlotState {
  if (s.shift?.status === 'OPEN') return 'running';
  if (s.shift?.status === 'CLOSED') return 'done';
  const start = dayjs(`${s.date} ${s.startTime}`);
  const end = dayjs(`${s.date} ${s.endTime}`);
  // Ca hỗ trợ (setup / thu dọn) không mở ca bán → chỉ theo giờ
  if (s.kind === 'SUPPORT') return now.isAfter(end) ? 'done' : now.isAfter(start) ? 'running' : 'upcoming';
  // Hết giờ + 15 phút bán nốt mà không ai vào ca
  if (now.isAfter(end.add(15, 'minute'))) return 'missed';
  if (now.isAfter(start.subtract(10, 'minute'))) return 'now';
  return 'upcoming';
}


const hShort = (t: string) => {
  const [h, m] = t.split(':');
  return `${Number(h)}h${m === '00' ? '' : m}`;
};

// ---------------- Trang ----------------

export default function ShiftsPage() {
  const { user, isAdmin } = useAuth();
  const navigate = useNavigate();
  const [now, setNow] = useState(dayjs());
  const [showPast, setShowPast] = useState(false);
  useEffect(() => {
    const t = setInterval(() => setNow(dayjs()), 30_000);
    return () => clearInterval(t);
  }, []);
  const today = now.format('YYYY-MM-DD');
  const { data: duty = [] } = useMyDuty(!isAdmin);
  const { checkIn, busyId } = useCheckIn();
  /** Ca của mình đang trong khung "Vào ca" mà chưa vào */
  const myPending = (scheduleId: number) => duty.find((d) => d.scheduleId === scheduleId && d.canCheckIn && !d.checkedIn);

  const { data: warehouses = [] } = useWarehouses();
  const from = dayjs().subtract(21, 'day').format('YYYY-MM-DD');
  const to = dayjs().add(28, 'day').format('YYYY-MM-DD');
  const { data: all = [], isLoading } = useQuery({
    queryKey: ['schedules', from, to],
    queryFn: () => get<ScheduleView[]>('/schedules', { from, to }),
  });
  const hasPeople = (s: ScheduleView) => !!s.lead || s.members.length > 0;

  // Chỉ những điểm có lịch (thường G3 · GD4)
  const points = useMemo(
    () => warehouses.filter((w) => w.isSalesPoint && all.some((s) => s.warehouseId === w.id && hasPeople(s))),
    [warehouses, all],
  );
  const days = useMemo(() => [...new Set(all.filter(hasPeople).map((s) => s.date))].sort(), [all]);
  const pastDays = days.filter((d) => d < today);
  const shownDays = showPast ? days : days.filter((d) => d >= today);

  // ----- Thẻ "Bây giờ" (hôm nay): ai đang trực, nút Vào ca -----
  const todaySch = all.filter((s) => s.date === today && s.kind === 'SHIFT');
  const nowHm = now.format('HH:mm');
  const currentAt = (wid: number) => {
    const list = todaySch.filter((s) => s.warehouseId === wid);
    return (
      list.find((s) => nowHm >= s.startTime && nowHm < s.endTime) ??
      list.find((s) => s.shift?.status === 'OPEN') ??
      list.find((s) => slotState(s, now) === 'now')
    );
  };
  const current = todaySch.find((s) => nowHm >= s.startTime && nowHm < s.endTime);

  const goCheckIn = async (scheduleId: number) => {
    const r = await checkIn(scheduleId);
    if (r) navigate('/sell');
  };
  /** Bấm vào ô: đã có người vào ca → xem ca; ca của mình tới giờ → vào ca */
  const clickCell = (s: ScheduleView) => {
    if (s.shift) return navigate(`/shifts/${s.shift.id}`);
    if (s.date === today && myPending(s.id)) goCheckIn(s.id);
  };

  return (
    <div className={isAdmin ? undefined : 'sched-page wide'}>
      <ScheduleTabs />
      <Row justify="space-between" align="middle" style={{ marginBottom: 12, gap: 12 }}>
        <div>
          <Typography.Title level={4} style={{ margin: 0 }}>
            Lịch trực
          </Typography.Title>
          <Typography.Text type="secondary" style={{ fontSize: 13 }}>
            Ô vàng = trưởng ca · tên đỏ = bạn · tới ca của bạn thì bấm “Vào ca” để bán.
          </Typography.Text>
        </div>
        {pastDays.length > 0 && (
          <Button onClick={() => setShowPast((v) => !v)}>{showPast ? 'Ẩn ngày đã qua' : `Xem ngày đã qua (${pastDays.length})`}</Button>
        )}
      </Row>

      {/* Bây giờ: mỗi điểm 1 dòng – ai đang trực, đã vào ca chưa */}
      {todaySch.length > 0 && (
        <section className="dn-card" style={{ marginBottom: 16 }}>
          <header className="dn-head">
            <span className="dn-clock">{now.format('HH:mm')}</span>
            <span className="dn-what">
              {current ? (
                <>
                  <b>{current.label}</b> · {hShort(current.startTime)}–{hShort(current.endTime)}
                </>
              ) : (
                'Ngoài giờ bán'
              )}
            </span>
          </header>
          {points.map((w) => {
            const sc = currentAt(w.id);
            const on = sc?.shift?.status === 'OPEN';
            const pending = sc ? myPending(sc.id) : undefined;
            const others = sc ? sc.members.filter((m) => m.id !== sc.lead?.id).map((m) => m.fullName) : [];
            return (
              <div key={w.id} className={`dn-row${on ? ' on' : ''}`}>
                <span className="dn-pt">{w.code === 'HL' ? 'Hoà Lạc' : w.code}</span>
                {sc ? (
                  <div className="dn-body">
                    <div className="dn-people">
                      <StarFilled style={{ color: '#d4a106' }} /> <b>{sc.lead?.fullName ?? 'Chưa có trưởng ca'}</b>
                      {others.length > 0 && <span> · {others.join(', ')}</span>}
                    </div>
                    <div className="dn-meta">
                      {sc.label} · {sc.startTime}–{sc.endTime}
                      <span className={`dn-st${on ? ' on' : ''}`}>{on ? 'Đã vào ca' : 'Chưa ai vào ca'}</span>
                    </div>
                  </div>
                ) : (
                  <div className="dn-body dn-none">Không có ca lúc này</div>
                )}
                {sc && (pending || sc.shift) && (
                  <div className="dn-act">
                    {pending ? (
                      <Button type="primary" loading={busyId === sc.id} icon={<LoginOutlined />} onClick={() => goCheckIn(sc.id)}>
                        Vào ca
                      </Button>
                    ) : (
                      sc.shift && (
                        <Link to={`/shifts/${sc.shift.id}`}>
                          <Button>Chi tiết</Button>
                        </Link>
                      )
                    )}
                  </div>
                )}
              </div>
            );
          })}
        </section>
      )}

      {/* Bảng lịch trực – y như sheet chia ca của CLB, mỗi ngày 1 bảng */}
      {isLoading ? (
        <Card loading />
      ) : !shownDays.length ? (
        <Card styles={{ body: { padding: '28px 16px' } }}>
          <Empty
            image={Empty.PRESENTED_IMAGE_SIMPLE}
            description={isAdmin ? 'Chưa có lịch trực sắp tới. Xếp ở mục “Xếp lịch trực”.' : 'Chưa có lịch trực sắp tới – admin công bố lịch thì sẽ hiện ở đây.'}
          >
            {isAdmin && (
              <Link to="/admin/roster">
                <Button type="primary">Đi tới Xếp lịch trực</Button>
              </Link>
            )}
          </Empty>
        </Card>
      ) : (
        <div className="rs-grid">
          {shownDays.map((d) => (
            <div key={d} className="rs-wrap">
              <RosterSheet
                date={d}
                warehouses={points}
                schedules={all.filter((s) => s.date === d)}
                meId={user?.id}
                onCellClick={clickCell}
                clickable={(s) => !!s.shift || (s.date === today && !!myPending(s.id))}
                cellClass={(s) => (s.shift?.status === 'OPEN' || (s.date === today && slotState(s, now) === 'now') ? 'now' : undefined)}
              />
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
