import { CheckCircleFilled, DeleteOutlined, DownOutlined, LockOutlined, SaveOutlined, StarFilled } from '@ant-design/icons';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { App, Button, DatePicker, Empty, Popconfirm, Segmented, Skeleton, Tag, Typography } from 'antd';
import { useEffect, useMemo, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { del, errorMessage, get, post, put } from '../api/client';
import { useAuth } from '../hooks/auth';
import { SELL_WH_KEY } from '../hooks/duty';
import { useMyDuty, useWarehouses } from '../hooks/queries';
import dayjs from '../utils/dayjs';
import { time } from '../utils/format';
import { DEFAULT_SLOTS } from '../components/RosterSheet';

type Num = Record<number, number>;
interface Fill {
  id: number;
  productId: number;
  qty: number;
  by: string | null;
  at: string;
  canDelete: boolean;
}
interface ShiftBlock {
  scheduleId: number;
  label: string;
  startTime: string;
  endTime: string;
  /** Giờ được bày / fill / bán (ca đầu tiên = giờ Setup) */
  openTime?: string;
  leadName: string | null;
  memberNames: string[];
  status: 'past' | 'now' | 'future';
  isFirst: boolean;
  hasStart: boolean;
  mine: boolean;
  canEdit: boolean;
  before: Num;
  fill: Num;
  total: Num;
  sold: Num;
  after: Num;
  fills: Fill[];
}
interface DayCheck {
  date: string;
  today: string;
  warehouse: { id: number; code: string; name: string };
  canEditDay: boolean;
  products: { id: number; name: string; unit: string }[];
  support: { label: string; startTime: string; endTime: string; names: string[] }[];
  day: { prev: Num; received: Num; system: Num };
  now: { onTable: Num; inBox: Num };
  shifts: ShiftBlock[];
}

const has = (m: Num) => Object.values(m).some((v) => v);
const n = (m: Num, id: number) => m[id] ?? 0;

type Tab = 'start' | 'fill' | 'end';

/** Hôm nay điểm này chưa có ca trong lịch → hiện Ca 1–5 trống để xem trước (không ghi được) */
const PREVIEW_SHIFTS: ShiftBlock[] = DEFAULT_SLOTS.filter((sl) => sl.kind === 'SHIFT').map((sl, i) => ({
  scheduleId: -(i + 1),
  label: sl.label,
  startTime: sl.startTime,
  endTime: sl.endTime,
  leadName: null,
  memberNames: [],
  status: 'future',
  isFirst: i === 0,
  hasStart: false,
  mine: false,
  canEdit: false,
  before: {},
  fill: {},
  total: {},
  sold: {},
  after: {},
  fills: [],
}));

/** Ô số to có nút − / + */
function Stepper({ value, onChange, label, max }: { value?: number; onChange: (v: number | undefined) => void; label: string; max?: number }) {
  const v = value ?? 0;
  return (
    <span className="dc-stepper">
      <button type="button" aria-label={`Bớt ${label}`} disabled={v <= 0} onClick={() => onChange(v - 1 > 0 ? v - 1 : undefined)}>
        −
      </button>
      <input
        type="number"
        inputMode="numeric"
        min={0}
        aria-label={label}
        placeholder="0"
        value={value ?? ''}
        onChange={(e) => {
          const x = e.target.value === '' ? 0 : Math.max(0, Math.floor(Number(e.target.value)));
          onChange(x || undefined);
        }}
        onFocus={(e) => e.target.select()}
      />
      <button type="button" aria-label={`Thêm ${label}`} disabled={max !== undefined && v >= max} onClick={() => onChange(v + 1)}>
        +
      </button>
    </span>
  );
}

/**
 * KIỂM HÀNG – nhân sự chỉ ghi số hàng đưa lên bàn, web tự tính phần còn lại:
 *   đầu ca (= còn lại ca trước) + mang lên − đã bán (theo đơn) = còn trên bàn → sang ca sau.
 */
export default function StockCheckPage() {
  const { isAdmin } = useAuth();
  const { message } = App.useApp();
  const qc = useQueryClient();
  const [params, setParams] = useSearchParams();
  const { data: warehouses = [] } = useWarehouses();
  const points = warehouses.filter((w) => w.isSalesPoint);
  const { data: duty = [] } = useMyDuty(!isAdmin);
  const [date, setDate] = useState<string | undefined>(undefined);

  const wParam = Number(params.get('w')) || undefined;
  const fallback = useMemo(() => {
    const mine = duty.find((d) => d.selling) ?? duty.find((d) => d.canCheckIn) ?? duty[0];
    if (mine) return mine.warehouse.id;
    try {
      const saved = Number(localStorage.getItem(SELL_WH_KEY));
      if (points.some((p) => p.id === saved)) return saved;
    } catch {
      /* ignore */
    }
    return points[0]?.id;
  }, [duty, points]);
  const warehouseId = wParam ?? fallback;

  const key = ['stocks', 'day-check', warehouseId, date ?? 'today'];
  const { data: raw, isLoading } = useQuery({
    queryKey: key,
    queryFn: () => get<DayCheck>('/day-check', { warehouseId, date }),
    enabled: !!warehouseId,
  });
  const preview = !!raw && !raw.shifts.length;
  const data = useMemo(() => (raw && !raw.shifts.length ? { ...raw, canEditDay: false, shifts: PREVIEW_SHIFTS } : raw), [raw]);

  const [recv, setRecv] = useState<Num>({});
  const [startDr, setStartDr] = useState<Record<number, Num>>({});
  const [fillDr, setFillDr] = useState<Record<number, Num>>({});
  const [tabs, setTabs] = useState<Record<number, Tab>>({});
  const [dayOpen, setDayOpen] = useState<boolean | undefined>(undefined);
  // Chế độ xem: từng ca (để ghi) hoặc bảng tổng (như sheet, để xem nhanh)
  const [view, setViewState] = useState<'cards' | 'table'>(() => {
    try {
      const v = localStorage.getItem('dc-view');
      if (v === 'cards' || v === 'table') return v;
    } catch {
      /* ignore */
    }
    return isAdmin ? 'table' : 'cards';
  });
  const setView = (v: 'cards' | 'table') => {
    setViewState(v);
    try {
      localStorage.setItem('dc-view', v);
    } catch {
      /* ignore */
    }
  };
  const [saving, setSaving] = useState<string | null>(null);

  // Link từ thẻ "trên bàn không đủ": ?s=<ca>&tab=fill → mở đúng ca, đúng bước, cuộn tới
  const sParam = Number(params.get('s')) || undefined;
  const tabParam = params.get('tab') as Tab | null;
  useEffect(() => {
    if (!data || !sParam) return;
    if (tabParam) setTabs((t) => ({ ...t, [sParam]: tabParam }));
    setViewState('cards');
    setTimeout(() => document.getElementById(`dc-s${sParam}`)?.scrollIntoView({ behavior: 'smooth', block: 'start' }), 150);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [!!data, sParam, tabParam]);

  useEffect(() => {
    setRecv({});
    setStartDr({});
    setFillDr({});
    setTabs({});
    setDayOpen(undefined);
  }, [warehouseId, date]);

  const run = async (what: string, fn: () => Promise<DayCheck>, done: () => void, ok = 'Đã lưu') => {
    setSaving(what);
    try {
      qc.setQueryData(key, await fn());
      done();
      message.success(ok);
    } catch (e) {
      message.error(errorMessage(e));
    } finally {
      setSaving(null);
    }
  };

  if (!points.length || !warehouseId) return <Skeleton active />;

  const header = (
    <>
      <Typography.Title level={4} style={{ margin: 0 }}>
        Kiểm hàng {data && data.date !== data.today ? `ngày ${dayjs(data.date).format('DD/MM')}` : 'hôm nay'}
      </Typography.Title>
      <Typography.Text type="secondary" style={{ fontSize: 12, display: 'block', marginBottom: 12 }}>
        Mỗi ca chỉ cần ghi hàng bày lên bàn và hàng fill thêm – còn lại web tự tính.
      </Typography.Text>
      <div className="dc-toolbar">
        <Segmented
          value={warehouseId}
          onChange={(v) => setParams({ w: String(v) }, { replace: true })}
          options={points.map((p) => ({ value: p.id, label: p.code === 'HL' ? 'Hoà Lạc' : p.code }))}
        />
        {isAdmin && (
          <DatePicker
            allowClear={false}
            value={dayjs(date ?? data?.today)}
            format="DD/MM/YYYY"
            onChange={(d) => setDate(d && d.format('YYYY-MM-DD') !== data?.today ? d.format('YYYY-MM-DD') : undefined)}
          />
        )}
      </div>
    </>
  );

  if (isLoading || !data)
    return (
      <>
        {header}
        <Skeleton active />
      </>
    );

  const P = data.products;
  const d = data.day;
  const totalStart = (pid: number) => n(d.prev, pid) + (recv[pid] ?? n(d.received, pid));
  const isToday = data.date === data.today;

  // ---------- ① Đầu ngày ----------
  // Có món nào khác số đã lưu (kể cả sửa về 0) thì cho lưu
  const recvDirty = Object.entries(recv).some(([pid, q]) => q !== n(d.received, +pid));
  const dayIsOpen = dayOpen ?? (data.canEditDay && isToday && !has(d.received) && !data.shifts.some((x) => x.fills.length || x.hasStart));
  const dayCard = (
    <section id="dc-day" className="dc-card day">
      <button type="button" className="dc-head btn" aria-expanded={dayIsOpen} onClick={() => setDayOpen(!dayIsOpen)}>
        <span className="dc-step">1</span>
        <div className="dc-title">
          <b>Đầu ngày · hàng mang tới điểm</b>
          <small>
            {data.support.length
              ? `Đội setup: ${data.support.map((s) => `${s.names.join(', ')} (${s.startTime})`).join(' · ')}`
              : 'Đội setup ghi số lượng từng món mang tới hôm nay.'}
          </small>
        </div>
        <span className={`dc-badge ${has(d.received) ? 'ok' : ''}`}>
          {has(d.received) ? `Tổng ${P.reduce((s, p) => s + totalStart(p.id), 0)} món` : 'Chưa ghi'}
        </span>
        <DownOutlined className="dc-caret" />
      </button>
      {dayIsOpen && (
        <>
          <div className="dc-ask">
            Mỗi món mang tới bao nhiêu?
            {!data.canEditDay && <span className="dc-lock">Chỉ xem – chỉ ghi được cho hôm nay</span>}
          </div>
          <div className="dc-rows">
            {P.map((p) => (
              <div key={p.id} className="dc-row">
                <div className="dc-row-main">
                  <div className="dc-row-name">
                    {p.name} <small>{p.unit}</small>
                  </div>
                  <div className="dc-row-meta stack">
                    <span>
                      Tồn hôm qua: <b>{n(d.prev, p.id)}</b>
                    </span>
                    <span>
                      Số lượng đầu ngày: <b>{totalStart(p.id)}</b>
                    </span>
                  </div>
                </div>
                {data.canEditDay ? (
                  <Stepper label={p.name} value={recv[p.id] ?? (d.received[p.id] || undefined)} onChange={(v) => setRecv((r) => ({ ...r, [p.id]: v ?? 0 }))} />
                ) : (
                  <span className="dc-val">{n(d.received, p.id)}</span>
                )}
              </div>
            ))}
          </div>
          {data.canEditDay && (
            <footer className="dc-foot">
              <span>{recvDirty ? 'Chưa lưu' : ''}</span>
              <Button
                type="primary"
                icon={<SaveOutlined />}
                disabled={!recvDirty}
                loading={saving === 'recv'}
                onClick={() =>
                  run(
                    'recv',
                    () =>
                      put<DayCheck>(`/day-check/${warehouseId}/received`, {
                        items: Object.entries(recv).map(([pid, q]) => ({ productId: +pid, quantity: q })),
                        date,
                      }),
                    () => setRecv({}),
                  )
                }
              >
                Lưu hàng đầu ngày
              </Button>
            </footer>
          )}
        </>
      )}
    </section>
  );

  // ---------- Từng ca: ① Đầu ca · ② Fill thêm · ③ Cuối ca (web tự tính) ----------
  const names = Object.fromEntries(P.map((p) => [p.id, p.name]));
  const shiftCard = (s: ShiftBlock, idx: number) => {
    const sd = startDr[s.scheduleId] ?? {};
    const fd = fillDr[s.scheduleId] ?? {};
    const prev = data.shifts[idx - 1];
    const startOf = (pid: number) => (s.isFirst ? sd[pid] ?? n(s.before, pid) : n(s.before, pid));
    const fillOf = (pid: number) => n(s.fill, pid) + (fd[pid] ?? 0);
    const endOf = (pid: number) => startOf(pid) + fillOf(pid) - n(s.sold, pid);
    const startDirty = Object.entries(sd).some(([pid, q]) => q !== n(s.before, +pid));
    const fillDirty = has(fd);
    const soldTotal = Object.values(s.sold).reduce((a, b) => a + b, 0);
    const autoTab: Tab = s.status === 'past' ? 'end' : s.isFirst && !s.hasStart ? 'start' : s.status === 'now' ? 'fill' : 'start';
    const tab = tabs[s.scheduleId] ?? autoTab;
    // Fill tối đa = trong thùng (ca đang diễn ra) – ca khác không giới hạn ở giao diện, server vẫn kiểm
    const boxOf = (pid: number) => n(data.now.inBox, pid) - (fd[pid] ?? 0);
    const neg = P.some((p) => s.status !== 'future' && endOf(p.id) < 0);

    const ASK: Record<Tab, string> = {
      start: s.isFirst ? 'Bày hàng ra bàn lúc mở bàn – mỗi món bao nhiêu?' : `Đầu ca tự nhận từ còn lại của ${prev?.label ?? 'ca trước'} – không cần ghi.`,
      fill: 'Mang thêm hàng từ thùng lên bàn thì ghi vào đây (cộng dồn cả ca).',
      end: 'Còn trên bàn cuối ca – web tự tính, bạn không cần đếm.',
    };

    return (
      <section key={s.scheduleId} id={`dc-s${s.scheduleId}`} className={`dc-card shift dcs-${s.status}${s.mine ? ' mine' : ''}`}>
        <header className="dc-head">
          <span className="dc-step">{idx + 2}</span>
          <div className="dc-title">
            <b>
              {s.label} · {s.startTime}–{s.endTime}
              {s.openTime && s.openTime < s.startTime && <span className="dc-open"> (bán từ {s.openTime})</span>}
              {s.status === 'now' && <Tag color="green">Đang trực</Tag>}
              {s.status === 'future' && <Tag>Sắp tới</Tag>}
              {s.status === 'past' && <Tag>Đã xong</Tag>}
              {s.mine && <Tag color="magenta">Ca của bạn</Tag>}
            </b>
            <small>
              <StarFilled style={{ color: '#d4a106' }} /> {s.leadName ?? 'Chưa có TC'}
              {s.memberNames.length > 0 && ` · ${s.memberNames.join(', ')}`}
              {soldTotal > 0 && ` · đã bán ${soldTotal} món`}
            </small>
          </div>
        </header>
        <div className="dc-tabs" role="tablist">
          {(
            [
              ['start', '① Đầu ca', s.isFirst ? s.hasStart : idx > 0],
              ['fill', '② Fill thêm', has(s.fill)],
              ['end', '③ Cuối ca', s.status === 'past'],
            ] as [Tab, string, boolean][]
          ).map(([k, label, done]) => (
            <button
              key={k}
              type="button"
              role="tab"
              aria-selected={tab === k}
              className={tab === k ? 'on' : ''}
              onClick={() => setTabs((t) => ({ ...t, [s.scheduleId]: k }))}
            >
              {label}
              {done && <CheckCircleFilled className="tick" />}
            </button>
          ))}
        </div>
        <div className="dc-ask">
          {ASK[tab]}
          {tab !== 'end' && !(tab === 'start' && !s.isFirst) && !s.canEdit && <span className="dc-lock">Chỉ xem – chỉ ghi được cho ca hôm nay</span>}
        </div>
        <div className="dc-rows">
          {P.map((p) => {
            const st = startOf(p.id);
            const fl = fillOf(p.id);
            const sold = n(s.sold, p.id);
            const end = endOf(p.id);
            let meta: React.ReactNode;
            let right: React.ReactNode;
            if (tab === 'start') {
              meta = s.isFirst ? (
                <>Cả điểm có {n(d.system, p.id)}</>
              ) : (
                <>
                  <LockOutlined /> Tự lấy từ {prev?.label ?? 'ca trước'}
                </>
              );
              right =
                s.isFirst && s.canEdit ? (
                  <Stepper
                    label={`Bày đầu ca ${p.name}`}
                    value={st || undefined}
                    onChange={(v) => setStartDr((x) => ({ ...x, [s.scheduleId]: { ...(x[s.scheduleId] ?? {}), [p.id]: v ?? 0 } }))}
                  />
                ) : (
                  <span className="dc-val">{st}</span>
                );
            } else if (tab === 'fill') {
              meta = (
                <>
                  Đầu ca {st}
                  {n(s.fill, p.id) ? ` · đã fill ${n(s.fill, p.id)}` : ''}
                  {fd[p.id] ? <span className="dc-plus"> (+{fd[p.id]} chưa lưu)</span> : ''}
                  {s.status === 'now' && ` · trong thùng ${boxOf(p.id)}`}
                </>
              );
              right = s.canEdit ? (
                <Stepper
                  label={`Fill ${p.name}`}
                  value={fd[p.id]}
                  max={s.status === 'now' ? n(data.now.inBox, p.id) : undefined}
                  onChange={(v) => setFillDr((x) => ({ ...x, [s.scheduleId]: { ...(x[s.scheduleId] ?? {}), [p.id]: v ?? 0 } }))}
                />
              ) : (
                <span className="dc-val">{fl}</span>
              );
            } else {
              meta = (
                <>
                  Đã bán <b>{sold}</b>
                </>
              );
              right = <span className={`dc-val auto${end < 0 ? ' neg' : ''}`}>{s.status === 'future' ? '–' : end}</span>;
            }
            return (
              <div key={p.id} className={`dc-row${tab === 'end' && end < 0 && s.status !== 'future' ? ' bad' : ''}`}>
                <div className="dc-row-main">
                  <div className="dc-row-name">
                    {p.name} <small>{p.unit}</small>
                  </div>
                  <div className="dc-row-meta">{meta}</div>
                </div>
                {right}
              </div>
            );
          })}
        </div>
        {tab === 'end' && neg && <p className="dc-warn">Có món bán nhiều hơn số đang trên bàn – nhớ ghi “Đầu ca” / “Fill thêm” mỗi khi mang hàng lên bàn.</p>}
        {tab === 'end' && s.status !== 'future' && (
          <p className="dc-hint-end">Số này tự chuyển thành “Đầu ca” của ca sau.</p>
        )}
        {tab === 'fill' && s.fills.length > 0 && (
          <details className="dc-log">
            <summary>Đã ghi fill {s.fills.length} lần</summary>
            <ul>
              {s.fills.map((f) => (
                <li key={f.id}>
                  <span>
                    {time(f.at)} · {f.by ?? '—'}: <b>{names[f.productId] ?? `#${f.productId}`} +{f.qty}</b>
                  </span>
                  {f.canDelete && (
                    <Popconfirm
                      title="Xoá lần ghi này?"
                      description="Dùng khi ghi nhầm số."
                      okText="Xoá"
                      cancelText="Thôi"
                      onConfirm={() => run(`del${f.id}`, () => del<DayCheck>(`/day-check/fills/${f.id}`), () => undefined, 'Đã xoá')}
                    >
                      <Button size="small" type="text" danger icon={<DeleteOutlined />} loading={saving === `del${f.id}`} aria-label="Xoá lần ghi" />
                    </Popconfirm>
                  )}
                </li>
              ))}
            </ul>
          </details>
        )}
        {s.canEdit && tab === 'start' && s.isFirst && (
          <footer className="dc-foot">
            <span>{startDirty ? 'Chưa lưu' : ''}</span>
            <Button
              type="primary"
              icon={<SaveOutlined />}
              disabled={!startDirty}
              loading={saving === `st${s.scheduleId}`}
              onClick={() =>
                run(
                  `st${s.scheduleId}`,
                  () =>
                    put<DayCheck>(`/day-check/shift/${s.scheduleId}/start`, {
                      items: Object.entries(sd).map(([pid, q]) => ({ productId: +pid, quantity: q })),
                    }),
                  () => setStartDr((x) => ({ ...x, [s.scheduleId]: {} })),
                )
              }
            >
              Lưu đầu ca
            </Button>
          </footer>
        )}
        {s.canEdit && tab === 'fill' && (
          <footer className="dc-foot">
            <span>{fillDirty ? `Sẽ ghi thêm ${Object.values(fd).reduce((a, b) => a + b, 0)} món lên bàn` : ''}</span>
            <Button
              type="primary"
              icon={<SaveOutlined />}
              disabled={!fillDirty}
              loading={saving === `fl${s.scheduleId}`}
              onClick={() =>
                run(
                  `fl${s.scheduleId}`,
                  () =>
                    post<DayCheck>(`/day-check/shift/${s.scheduleId}/fills`, {
                      items: Object.entries(fd)
                        .filter(([, q]) => q > 0)
                        .map(([pid, q]) => ({ productId: +pid, quantity: q })),
                    }),
                  () => setFillDr((x) => ({ ...x, [s.scheduleId]: {} })),
                  'Đã ghi fill',
                )
              }
            >
              Lưu fill
            </Button>
          </footer>
        )}
      </section>
    );
  };

  // ---------- Việc tiếp theo: nhân sự nhìn là biết làm gì ----------
  const goto = (id: string, sid?: number, t?: Tab) => {
    setView('cards');
    if (sid && t) setTabs((x) => ({ ...x, [sid]: t }));
    if (id === 'dc-day') setDayOpen(true);
    setTimeout(() => document.getElementById(id)?.scrollIntoView({ behavior: 'smooth', block: 'start' }), 80);
  };
  const minsTo = (hm: string) => dayjs(`${data.date} ${hm}`).diff(dayjs(), 'minute');
  const mineToday = isToday ? data.shifts.filter((x) => x.mine) : [];
  const myCur = mineToday.find((x) => x.status === 'now') ?? mineToday.find((x) => x.status === 'future' && minsTo(x.startTime) <= 15);
  const myNext = mineToday.find((x) => x.status === 'future' && x !== myCur);
  const myDone = [...mineToday].reverse().find((x) => x.status === 'past');
  const iAmSetup =
    isToday && data.canEditDay && data.support.length > 0 && !has(d.received) && !data.shifts.some((x) => x.hasStart || x.fills.length);
  const lowOnTable = myCur && myCur.status === 'now' ? P.filter((p) => n(myCur.after, p.id) <= 2 && n(data.now.inBox, p.id) > 0) : [];

  type Next = { tone: 'do' | 'ok' | 'idle'; title: string; text: React.ReactNode; action?: { label: string; go: () => void } };
  let next: Next | null = null;
  if (isAdmin) next = null;
  else if (!isToday) next = null;
  else if (iAmSetup)
    next = {
      tone: 'do',
      title: 'Ghi hàng mang tới điểm',
      text: 'Đội setup mang hàng tới thì ghi số lượng từng món. Ca bán sẽ lấy hàng từ đây.',
      action: { label: 'Ghi hàng đầu ngày', go: () => goto('dc-day') },
    };
  else if (myCur && myCur.isFirst && !myCur.hasStart)
    next = {
      tone: 'do',
      title: `${myCur.label}: bày hàng ra bàn`,
      text: 'Bày hàng ra bàn xong, ghi mỗi món bày bao nhiêu. Từ đó web tự trừ khi bán.',
      action: { label: '① Ghi đầu ca', go: () => goto(`dc-s${myCur.scheduleId}`, myCur.scheduleId, 'start') },
    };
  else if (myCur)
    next = {
      tone: lowOnTable.length ? 'do' : 'ok',
      title: lowOnTable.length ? `Trên bàn sắp hết: ${lowOnTable.map((p) => `${p.name} (${n(myCur.after, p.id)})`).join(', ')}` : `${myCur.label}: cứ bán thôi`,
      text: lowOnTable.length
        ? 'Lấy thêm hàng trong thùng lên bàn rồi ghi “Fill thêm”.'
        : `Đầu ca đã có. Mang thêm hàng lên bàn thì ghi “Fill thêm”. Hết ca (${myCur.endTime}) web tự tính, bạn không cần đếm.`,
      action: { label: '② Ghi fill thêm', go: () => goto(`dc-s${myCur.scheduleId}`, myCur.scheduleId, 'fill') },
    };
  else if (myNext)
    next = {
      tone: 'idle',
      title: `Ca tiếp theo của bạn: ${myNext.label} lúc ${myNext.startTime}`,
      text: myDone ? `${myDone.label} đã xong, web đã tự tính cuối ca. Tới giờ sẽ có thông báo Vào ca.` : 'Tới giờ sẽ có thông báo Vào ca. Bây giờ chưa cần làm gì.',
    };
  else if (myDone)
    next = {
      tone: 'ok',
      title: `${myDone.label} đã xong – không cần làm gì thêm`,
      text: 'Web đã tự tính cuối ca và chuyển hàng trên bàn sang ca sau.',
      action: { label: 'Xem cuối ca', go: () => goto(`dc-s${myDone.scheduleId}`, myDone.scheduleId, 'end') },
    };
  else next = { tone: 'idle', title: 'Hôm nay bạn không có ca ở điểm này', text: 'Bạn xem được tình hình hàng hoá, nhưng không ghi được.' };

  const nextCard = next && (
    <section className={`dc-next ${next.tone}`} aria-live="polite">
      <div>
        <small>Việc tiếp theo của bạn</small>
        <b>{next.title}</b>
        <p>{next.text}</p>
      </div>
      {next.action && (
        <Button type="primary" size="large" onClick={next.action.go}>
          {next.action.label}
        </Button>
      )}
    </section>
  );

  // ---------- dòng thời gian trong ngày ----------
  const timeline = (
    <nav className="dc-steps" aria-label="Tiến độ trong ngày">
      <button type="button" className={has(d.received) ? 'done' : ''} onClick={() => goto('dc-day')}>
        <i>{has(d.received) ? '✓' : '1'}</i>Đầu ngày
      </button>
      {data.shifts.map((s, i) => (
        <button
          key={s.scheduleId}
          type="button"
          className={`${s.status === 'past' ? 'done' : ''}${s.status === 'now' ? ' now' : ''}${s.mine ? ' me' : ''}`}
          onClick={() => goto(`dc-s${s.scheduleId}`)}
        >
          <i>{s.status === 'past' ? '✓' : i + 2}</i>
          {s.label}
          {s.status === 'now' && <em>đang trực</em>}
          {s.mine && <em className="me">bạn</em>}
        </button>
      ))}
      <button type="button" className={data.shifts.length && data.shifts.every((s) => s.status === 'past') ? 'done' : ''} onClick={() => goto('dc-total')}>
        <i>Σ</i>Cuối ngày
      </button>
    </nav>
  );

  // ---------- Bảng tổng: như sheet, web tự điền ----------
  const sumOf = (m: Num) => P.reduce((a, p) => a + n(m, p.id), 0);
  const cells = (get: (pid: number) => number | null, cls = '') => (
    <>
      {P.map((p) => {
        const v = get(p.id);
        return (
          <td key={p.id} className={`${cls}${v !== null && v < 0 ? ' neg' : ''}`}>
            {v === null ? '–' : v}
          </td>
        );
      })}
      <td className={`sum ${cls}`}>{P.some((p) => get(p.id) !== null) ? P.reduce((a, p) => a + (get(p.id) ?? 0), 0) : '–'}</td>
    </>
  );
  const overview = (
    <div className="ov-wrap">
      <table className="ov-table">
        <thead>
          <tr>
            <th className="g">Ca</th>
            <th className="l">Dòng</th>
            {P.map((p) => (
              <th key={p.id}>{p.name}</th>
            ))}
            <th className="sum">Tổng</th>
          </tr>
        </thead>
        <tbody className="ov-day">
          <tr>
            <th className="g" rowSpan={3}>
              Đầu ngày
            </th>
            <td className="l">Tồn hôm qua</td>
            {cells((pid) => n(d.prev, pid))}
          </tr>
          <tr>
            <td className="l">Mang tới</td>
            {cells((pid) => n(d.received, pid))}
          </tr>
          <tr className="res">
            <td className="l">Đầu ngày</td>
            {cells((pid) => n(d.prev, pid) + n(d.received, pid))}
          </tr>
        </tbody>
        {data.shifts.map((s) => {
          const fut = s.status === 'future';
          return (
            <tbody key={s.scheduleId} className={`ov-shift ${s.status}${s.mine ? ' me' : ''}`}>
              <tr>
                <th className="g" rowSpan={4}>
                  <b>{s.label}</b>
                  <small>
                    {s.startTime}–{s.endTime}
                  </small>
                  {s.status === 'now' && <span className="tag now">Đang trực</span>}
                  {s.status === 'past' && <span className="tag">Xong</span>}
                  {fut && <span className="tag">Sắp tới</span>}
                  {s.mine && <span className="tag me">Ca bạn</span>}
                </th>
                <td className="l">Đầu ca{!s.isFirst && <small> (ca trước)</small>}</td>
                {cells((pid) => n(s.before, pid))}
              </tr>
              <tr>
                <td className="l">Fill thêm</td>
                {cells((pid) => (fut ? null : n(s.fill, pid)))}
              </tr>
              <tr>
                <td className="l">Đã bán</td>
                {cells((pid) => (fut ? null : n(s.sold, pid)), 'sold')}
              </tr>
              <tr className="res">
                <td className="l">Còn trên bàn</td>
                {cells((pid) => (fut ? null : n(s.after, pid)))}
              </tr>
            </tbody>
          );
        })}
        <tbody className="ov-end">
          <tr className="res">
            <th className="g">{isToday ? 'Bây giờ' : 'Cuối ngày'}</th>
            <td className="l">Còn tại điểm</td>
            {cells((pid) => n(d.system, pid))}
          </tr>
        </tbody>
      </table>
      <p className="ov-note">
        Ô đỏ: bán nhiều hơn số đã ghi lên bàn (quên ghi đầu ca / fill). Tổng bán hôm nay: {data.shifts.reduce((a, s) => a + sumOf(s.sold), 0)} món.
      </p>
    </div>
  );

  return (
    <>
      {header}
      {nextCard}
      {timeline}
      <div className="dc-viewbar">
        <Segmented
          value={view}
          onChange={(v) => setView(v as 'cards' | 'table')}
          options={[
            { value: 'cards', label: 'Từng ca (để ghi)' },
            { value: 'table', label: 'Bảng tổng (xem nhanh)' },
          ]}
        />
      </div>
      {preview && (
        <div className="rs-preview-note" role="note">
          <LockOutlined aria-hidden />
          <span>Hôm nay điểm này chưa có ca nào trong lịch – các bảng dưới chỉ để xem trước, không ghi được.</span>
        </div>
      )}
      <div className={preview ? 'dc-preview' : undefined}>
      {view === 'table' ? (
        data.shifts.length ? overview : <Empty className="dc-card" description="Hôm nay điểm này chưa có ca bán nào trong lịch" />
      ) : (
        <>
      {dayCard}
      {data.shifts.length ? data.shifts.map(shiftCard) : <Empty className="dc-card" description="Hôm nay điểm này chưa có ca bán nào trong lịch" />}
      <section id="dc-total" className="dc-card total">
        <header className="dc-head">
          <span className="dc-step">Σ</span>
          <div className="dc-title">
            <b>Cuối ngày · web tự tính</b>
            <small>Hàng còn tại điểm {isToday ? 'lúc này' : 'cuối ngày'}</small>
          </div>
        </header>
        <ul className="dc-left">
          {P.map((p) => (
            <li key={p.id} className={n(d.system, p.id) ? undefined : 'zero'}>
              <span className="nm">
                {p.name} <small>{p.unit}</small>
              </span>
              <b>{n(d.system, p.id)}</b>
            </li>
          ))}
        </ul>
      </section>
        </>
      )}
      </div>
    </>
  );
}
