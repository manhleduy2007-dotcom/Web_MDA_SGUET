import ScheduleTabs from '../components/ScheduleTabs';
import { CalendarOutlined, LeftOutlined, LoginOutlined, RightOutlined, StarFilled } from '@ant-design/icons';
import { useQuery } from '@tanstack/react-query';
import { Alert, Button, Card, DatePicker, Empty, Row, Space, Typography } from 'antd';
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

const CELL_TAG: Record<SlotState, { cls: string; text: string }> = {
  running: { cls: 'st-run', text: 'Đang trực' },
  done: { cls: 'st-done', text: 'Đã kết' },
  upcoming: { cls: 'st-up', text: '' },
  now: { cls: 'st-now', text: 'Chờ vào ca' },
  missed: { cls: 'st-miss', text: 'Không ai vào ca' },
};

// ---------------- Trang ----------------

export default function ShiftsPage() {
  const { user, isAdmin } = useAuth();
  const navigate = useNavigate();
  const [date, setDate] = useState<Dayjs>(dayjs());
  const [now, setNow] = useState(dayjs());
  useEffect(() => {
    const t = setInterval(() => setNow(dayjs()), 30_000);
    return () => clearInterval(t);
  }, []);
  const dateStr = date.format('YYYY-MM-DD');
  const isToday = date.isSame(now, 'day');
  const { data: duty = [] } = useMyDuty(!isAdmin);
  const { checkIn, busyId } = useCheckIn();
  /** Ca của mình đang trong khung "Vào ca" mà chưa vào */
  const myPending = (scheduleId: number) => duty.find((d) => d.scheduleId === scheduleId && d.canCheckIn && !d.checkedIn);

  const { data: warehouses = [] } = useWarehouses();
  const { data: schedules = [], isLoading } = useQuery({
    queryKey: ['schedules', dateStr],
    queryFn: () => get<ScheduleView[]>('/schedules', { from: dateStr, to: dateStr }),
  });

  const points = warehouses.filter((w) => w.isSalesPoint);

  // Hàng = các ca bán trong ngày (gộp theo giờ), sắp theo giờ bắt đầu
  const rows = useMemo(() => {
    const map = new Map<string, { label: string; start: string; end: string }>();
    for (const s of schedules.filter((x) => x.kind === 'SHIFT')) {
      const k = `${s.startTime}-${s.endTime}`;
      if (!map.has(k)) map.set(k, { label: s.label, start: s.startTime, end: s.endTime });
    }
    return [...map.entries()].sort((a, b) => a[1].start.localeCompare(b[1].start));
  }, [schedules]);
  const at = (wid: number, start: string, end: string) =>
    schedules.find((s) => s.kind === 'SHIFT' && s.warehouseId === wid && s.startTime === start && s.endTime === end);
  const nowHm = now.format('HH:mm');
  const rowState = (start: string, end: string) => (!isToday ? (date.isBefore(now, 'day') ? 'past' : 'future') : nowHm >= end ? 'past' : nowHm >= start ? 'now' : 'future');
  const currentRow = isToday ? rows.find(([, r]) => nowHm >= r.start && nowHm < r.end) : undefined;
  const graceRow = isToday && !currentRow ? rows.find(([, r]) => nowHm >= r.end && nowHm < dayjs(`${dateStr} ${r.end}`).add(15, 'minute').format('HH:mm')) : undefined;
  const people = (s: ScheduleView) => [...(s.lead ? [{ ...s.lead, lead: true }] : []), ...s.members.map((m) => ({ ...m, lead: false }))];

  const goCheckIn = async (scheduleId: number) => {
    const r = await checkIn(scheduleId);
    if (r) navigate('/sell');
  };

  /** Bấm vào ô: đã có người vào ca → xem ca; ca của mình tới giờ → vào ca */
  const clickCell = (s: ScheduleView) => {
    if (s.shift) return navigate(`/shifts/${s.shift.id}`);
    if (isToday && myPending(s.id)) goCheckIn(s.id);
  };

  /** Ca đang diễn ra ở từng điểm (ưu tiên ca trong giờ, sau đó ca vừa hết giờ còn bán nốt / ca sắp vào) */
  const currentAt = (wid: number) => {
    const list = schedules.filter((s) => s.kind === 'SHIFT' && s.warehouseId === wid);
    return (
      list.find((s) => nowHm >= s.startTime && nowHm < s.endTime) ??
      list.find((s) => s.shift?.status === 'OPEN') ??
      list.find((s) => slotState(s, now) === 'now')
    );
  };

  return (
    <div className={isAdmin ? undefined : 'sched-page'}>
      <ScheduleTabs />
      <Row justify="space-between" align="middle" style={{ marginBottom: 12, gap: 12 }}>
        <div>
          <Typography.Title level={4} style={{ margin: 0 }}>
            Lịch trực {isToday ? 'hôm nay' : date.format('dddd DD/MM')}
          </Typography.Title>
          <Typography.Text type="secondary" style={{ fontSize: 13 }}>
            Ca tự chuyển theo giờ — tới ca của bạn thì bấm “Vào ca” để bán.
          </Typography.Text>
        </div>
        <Space wrap>
          <Space.Compact>
            <Button icon={<LeftOutlined />} onClick={() => setDate((d) => d.subtract(1, 'day'))} aria-label="Ngày trước" />
            <DatePicker value={date} onChange={(d) => d && setDate(d)} format="dddd DD/MM" allowClear={false} suffixIcon={<CalendarOutlined />} />
            <Button icon={<RightOutlined />} onClick={() => setDate((d) => d.add(1, 'day'))} aria-label="Ngày sau" />
          </Space.Compact>
          {!isToday && <Button onClick={() => setDate(dayjs())}>Hôm nay</Button>}
        </Space>
      </Row>

      {/* Bây giờ: mỗi điểm 1 dòng – ai đang trực, đã vào ca chưa. Hôm nay không có lịch thì ẩn */}
      {isToday && rows.length > 0 && (
        <section className="dn-card">
          <header className="dn-head">
            <span className="dn-clock">{now.format('HH:mm')}</span>
            <span className="dn-what">
              {currentRow ? (
                <>
                  <b>{currentRow[1].label}</b> · {hShort(currentRow[1].start)}–{hShort(currentRow[1].end)}
                </>
              ) : graceRow ? (
                <>
                  <b>{graceRow[1].label}</b> · đang bán nốt (tới {dayjs(`${dateStr} ${graceRow[1].end}`).add(15, 'minute').format('HH:mm')})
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

      {/* Bảng lịch trực trong ngày – cùng kiểu bảng Xếp lịch trực */}
      {isLoading ? (
        <Card loading />
      ) : !rows.length ? (
        <Card styles={{ body: { padding: '28px 16px' } }}>
          <Empty
            image={Empty.PRESENTED_IMAGE_SIMPLE}
            description={isAdmin ? 'Ngày này chưa có lịch trực. Xếp ở mục “Xếp lịch trực”.' : 'Ngày này chưa có lịch trực.'}
          >
            {isAdmin && (
              <Link to="/admin/roster">
                <Button type="primary">Đi tới Xếp lịch trực</Button>
              </Link>
            )}
          </Empty>
        </Card>
      ) : (
        <div className="dl-list">
          {rows.map(([k, r]) => {
            const rs = rowState(r.start, r.end);
            return (
              <section key={k} className={`dl-shift ${rs}`}>
                <header>
                  <b>{r.label}</b>
                  <span>
                    {hShort(r.start)} – {hShort(r.end)}
                  </span>
                  {rs === 'now' && <em className="now">Đang diễn ra</em>}
                  {rs === 'past' && isToday && <em>Đã qua</em>}
                </header>
                {points.map((w) => {
                  const sc = at(w.id, r.start, r.end);
                  if (!sc) {
                    return (
                      <div key={w.id} className="dl-pt">
                        <span className="dn-pt">{w.code === 'HL' ? 'Hoà Lạc' : w.code}</span>
                        <span className="dn-none">Không có ca</span>
                      </div>
                    );
                  }
                  const ps = people(sc);
                  const st = slotState(sc, now);
                  const tag = st === 'now' && isToday && myPending(sc.id) ? { cls: 'st-now', text: 'Bấm vào ca' } : CELL_TAG[st];
                  const clickable = !!sc.shift || (isToday && !!myPending(sc.id));
                  return (
                    <div
                      key={w.id}
                      className={`dl-pt${clickable ? ' click' : ''}${ps.some((p) => p.id === user?.id) ? ' mine' : ''}`}
                      role={clickable ? 'button' : undefined}
                      tabIndex={clickable ? 0 : undefined}
                      onClick={() => clickable && clickCell(sc)}
                      onKeyDown={(e) => clickable && e.key === 'Enter' && clickCell(sc)}
                    >
                      <span className="dn-pt">{w.code === 'HL' ? 'Hoà Lạc' : w.code}</span>
                      <div className="dl-people">
                        {ps.length ? (
                          ps.map((p) => (
                            <span key={p.id} className={`dl-p${p.lead ? ' lead' : ''}${p.id === user?.id ? ' me' : ''}`}>
                              {p.lead && <StarFilled />}
                              {p.fullName}
                              {p.id === user?.id && ' (bạn)'}
                            </span>
                          ))
                        ) : (
                          <span className="dn-none">Chưa xếp người</span>
                        )}
                      </div>
                      {tag.text && <span className={`duty-st ${tag.cls}`}>{tag.text}</span>}
                    </div>
                  );
                })}
              </section>
            );
          })}
          {schedules.some((x) => x.kind === 'SUPPORT' && people(x).length) && (
            <section className="dl-shift support">
              <header>
                <b>Hỗ trợ</b>
                <span>Setup sáng · thu dọn cuối ngày</span>
              </header>
              {schedules
                .filter((x) => x.kind === 'SUPPORT' && people(x).length)
                .sort((a, b) => a.startTime.localeCompare(b.startTime))
                .map((sp) => (
                  <div key={sp.id} className={`dl-pt${people(sp).some((p) => p.id === user?.id) ? ' mine' : ''}`}>
                    <span className="dn-pt">{points.find((w) => w.id === sp.warehouseId)?.code ?? ''}</span>
                    <div className="dl-people">
                      <span className="dl-when">
                        {sp.label} · {hShort(sp.startTime)}–{hShort(sp.endTime)}
                      </span>
                      {people(sp).map((p) => (
                        <span key={p.id} className={`dl-p${p.id === user?.id ? ' me' : ''}`}>
                          {p.fullName}
                          {p.id === user?.id && ' (bạn)'}
                        </span>
                      ))}
                    </div>
                  </div>
                ))}
            </section>
          )}
        </div>
      )}

    </div>
  );
}
