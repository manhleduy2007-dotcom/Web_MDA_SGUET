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
  const supports = (before: boolean) => schedules.filter((s) => s.kind === 'SUPPORT' && (before ? s.startTime < '12:00' : s.startTime >= '12:00'));
  const nowHm = now.format('HH:mm');
  // Người thu dọn (18h–18h30) đặt ngang hàng ca kết thúc lúc 18h (Ca 5), như sheet
  const cleanupRow = (() => {
    const k = rows.findIndex(([, r]) => r.end === '18:00');
    return k >= 0 ? k : rows.length - 1;
  })();
  const rowState = (start: string, end: string) => (!isToday ? (date.isBefore(now, 'day') ? 'past' : 'future') : nowHm >= end ? 'past' : nowHm >= start ? 'now' : 'future');
  const currentRow = isToday ? rows.find(([, r]) => nowHm >= r.start && nowHm < r.end) : undefined;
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
    <>
      <ScheduleTabs />
      <Row justify="space-between" align="middle" style={{ marginBottom: 14, gap: 12 }}>
        <div>
          <Typography.Title level={3} style={{ margin: 0 }}>
            Lịch trực {isToday ? 'hôm nay' : date.format('dddd DD/MM')}
          </Typography.Title>
          <Typography.Text type="secondary">Ai đang trực ở đâu. Ca tự chuyển theo giờ — tới ca của bạn thì bấm “Vào ca” để bán.</Typography.Text>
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

      {/* Bây giờ: ca nào đang diễn ra, mỗi điểm ai đang trực */}
      {isToday && (
        <div className="duty-now">
          <div className="duty-now-time">
            <span>Bây giờ</span>
            <b>{now.format('HH:mm')}</b>
            <em>{currentRow ? `${currentRow[1].label} · ${hShort(currentRow[1].start)}–${hShort(currentRow[1].end)}` : 'Ngoài giờ bán'}</em>
          </div>
          {points.map((w) => {
            const sc = currentAt(w.id);
            const on = sc?.shift?.status === 'OPEN';
            const pending = sc ? myPending(sc.id) : undefined;
            const others = sc ? sc.members.filter((m) => m.id !== sc.lead?.id).map((m) => m.fullName) : [];
            return (
              <div key={w.id} className={`duty-now-pt${on ? ' on' : ''}`}>
                <div className="duty-now-name">
                  {w.code === 'HL' ? 'Hoà Lạc' : w.code}
                  <i className={on ? 'dot on' : 'dot'} />
                </div>
                {sc ? (
                  <>
                    <div className="duty-now-lead">
                      <StarFilled style={{ color: '#d4a106' }} /> {sc.lead?.fullName ?? '(chưa có TC)'}
                    </div>
                    <div className="duty-now-mem">{others.join(', ') || '—'}</div>
                    <div className="duty-now-mem" style={{ marginTop: 2 }}>
                      {sc.label} · {sc.startTime}–{sc.endTime} · {on ? 'đã vào ca' : 'chưa ai vào ca'}
                    </div>
                    <Space size={6} style={{ marginTop: 6 }}>
                      {sc.shift && (
                        <Link to={`/shifts/${sc.shift.id}`}>
                          <Button size="small">Chi tiết</Button>
                        </Link>
                      )}
                      {pending && (
                        <Button size="small" type="primary" loading={busyId === sc.id} icon={<LoginOutlined />} onClick={() => goCheckIn(sc.id)}>
                          Vào ca
                        </Button>
                      )}
                    </Space>
                  </>
                ) : (
                  <div className="duty-now-mem">Không có ca lúc này</div>
                )}
              </div>
            );
          })}
        </div>
      )}

      {/* Bảng lịch trực trong ngày – cùng kiểu bảng Xếp lịch trực */}
      {isLoading ? (
        <Card loading />
      ) : !rows.length ? (
        <Card>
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
        <div className="sheet-day" style={{ marginTop: 14 }}>
          <table className="sheet duty">
            <colgroup>
              <col style={{ width: 124 }} />
              {points.map((w) => (
                <col key={w.id} />
              ))}
              <col style={{ width: '24%' }} />
            </colgroup>
            <thead>
              <tr>
                <th className="sheet-date" colSpan={1 + points.length}>
                  {date.format('dddd · DD/MM')}
                </th>
                <th className="sheet-support-h" rowSpan={2}>
                  HỖ TRỢ
                  <br />
                  <span>(7h–8h / 18h–18h30)</span>
                </th>
              </tr>
              <tr>
                <th className="sheet-ca-h" />
                {points.map((w) => (
                  <th key={w.id} className="sheet-wh" title={w.name}>
                    {w.code === 'HL' ? 'Hoà Lạc' : w.code}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {rows.map(([k, r], i) => {
                const rs = rowState(r.start, r.end);
                const n = Math.max(2, ...points.map((w) => (at(w.id, r.start, r.end) ? people(at(w.id, r.start, r.end)!).length : 0)));
                return Array.from({ length: n }, (_, j) => (
                  <tr key={`${k}-${j}`} className={`${j === n - 1 ? 'sheet-ca-end' : ''} drow-${rs}`}>
                    {j === 0 && (
                      <th className="sheet-ca" rowSpan={n}>
                        {r.label}
                        <span>
                          {hShort(r.start)} – {hShort(r.end)}
                        </span>
                        {rs === 'now' && <em className="duty-live">ĐANG DIỄN RA</em>}
                      </th>
                    )}
                    {points.map((w) => {
                      const s = at(w.id, r.start, r.end);
                      if (!s) return <td key={w.id} className="sheet-cell none" />;
                      const p = people(s)[j];
                      const st = slotState(s, now);
                      const tag = st === 'now' && isToday && myPending(s.id) ? { cls: 'st-now', text: 'Bấm vào ca' } : CELL_TAG[st];
                      const me = p && p.id === user?.id;
                      return (
                        <td
                          key={w.id}
                          className={`sheet-cell${p?.lead ? ' lead' : ''}${me ? ' me' : ''}`}
                          role="button"
                          tabIndex={0}
                          title={p?.fullName}
                          onClick={() => clickCell(s)}
                          onKeyDown={(e) => e.key === 'Enter' && clickCell(s)}
                        >
                          {p ? p.fullName : j === 0 ? <span className="sheet-add">Chưa xếp người</span> : ''}
                          {j === 0 && tag.text && <span className={`duty-st ${tag.cls}`}>{tag.text}</span>}
                        </td>
                      );
                    })}
                    {j === 0 && (
                      <td className="sheet-support" rowSpan={n}>
                        {(i === 0 || i === cleanupRow) && (
                          <div className="sheet-support-list">
                            {supports(i === 0)
                              .filter((sp) => people(sp).length)
                              .map((sp) => (
                                <div key={sp.id} className="sheet-support-item filled" title={people(sp).map((x) => x.fullName).join(', ')}>
                                  {people(sp).map((x) => x.fullName).join(', ')} ({points.find((w) => w.id === sp.warehouseId)?.code ?? ''})
                                </div>
                              ))}
                          </div>
                        )}
                      </td>
                    )}
                  </tr>
                ));
              })}
            </tbody>
          </table>
        </div>
      )}

    </>
  );
}
