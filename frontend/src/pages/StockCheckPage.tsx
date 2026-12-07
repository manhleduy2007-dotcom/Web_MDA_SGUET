import { CheckCircleFilled, DeleteOutlined, DownOutlined, LockOutlined, SaveOutlined, StarFilled } from '@ant-design/icons';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { Alert, App, Button, DatePicker, Empty, Popconfirm, Segmented, Skeleton, Tag, Typography } from 'antd';
import { useEffect, useMemo, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { del, errorMessage, get, post, put } from '../api/client';
import { useAuth } from '../hooks/auth';
import { SELL_WH_KEY } from '../hooks/duty';
import { useMyDuty, useWarehouses } from '../hooks/queries';
import dayjs from '../utils/dayjs';
import { time } from '../utils/format';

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
  const { data, isLoading } = useQuery({
    queryKey: key,
    queryFn: () => get<DayCheck>('/day-check', { warehouseId, date }),
    enabled: !!warehouseId,
    refetchInterval: 20_000,
  });

  const [recv, setRecv] = useState<Num>({});
  const [startDr, setStartDr] = useState<Record<number, Num>>({});
  const [fillDr, setFillDr] = useState<Record<number, Num>>({});
  const [tabs, setTabs] = useState<Record<number, Tab>>({});
  const [dayOpen, setDayOpen] = useState<boolean | undefined>(undefined);
  const [saving, setSaving] = useState<string | null>(null);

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
        Mỗi ca 3 bước: ① Đầu ca (ca đầu tiên ghi số bày ra bàn, ca sau tự nhận) · ② Fill thêm · ③ Cuối ca web tự tính – bán đơn nào tự trừ đơn đó.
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

  const myNow = isToday ? data.shifts.find((x) => x.mine && x.canEdit && x.status === 'now') : undefined;
  let todo: string | null = null;
  if (isToday && data.canEditDay && !has(d.received) && !data.shifts.some((x) => x.fills.length || x.hasStart) && data.support.length)
    todo = 'Đội setup: ghi số hàng mang tới điểm hôm nay ở mục “Đầu ngày”.';
  else if (myNow?.isFirst && !myNow.hasStart) todo = `${myNow.label}: bày hàng ra bàn rồi ghi số lượng ở bước “① Đầu ca”.`;
  else if (myNow) todo = `${myNow.label}: mang thêm hàng lên bàn thì ghi ở “② Fill thêm”. Cuối ca web tự tính, bạn không cần đếm.`;

  // ---------- ① Đầu ngày ----------
  const recvDirty = has(recv);
  const dayIsOpen = dayOpen ?? (data.canEditDay && isToday && !has(d.received) && !data.shifts.some((x) => x.fills.length || x.hasStart));
  const dayCard = (
    <section className="dc-card day">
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
            {!data.canEditDay && <span className="dc-lock">Chỉ xem – người có lịch trực ở điểm này hôm nay mới ghi được</span>}
          </div>
          <div className="dc-rows">
            {P.map((p) => (
              <div key={p.id} className="dc-row">
                <div className="dc-row-main">
                  <div className="dc-row-name">
                    {p.name} <small>{p.unit}</small>
                  </div>
                  <div className="dc-row-meta">
                    Tồn hôm qua <b>{n(d.prev, p.id)}</b> → đầu ngày <b>{totalStart(p.id)}</b>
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
    const startDirty = Object.keys(sd).length > 0;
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
      end: 'Cuối ca web tự tính: đầu ca + fill − đã bán. Bạn không cần đếm.',
    };

    return (
      <section key={s.scheduleId} className={`dc-card shift dcs-${s.status}${s.mine ? ' mine' : ''}`}>
        <header className="dc-head">
          <span className="dc-step">{idx + 2}</span>
          <div className="dc-title">
            <b>
              {s.label} · {s.startTime}–{s.endTime}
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
          {tab !== 'end' && !(tab === 'start' && !s.isFirst) && !s.canEdit && <span className="dc-lock">Chỉ xem – người trong {s.label} mới ghi được</span>}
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
                <span className="dc-calc">
                  {st} + fill {fl} − bán {sold}
                </span>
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

  return (
    <>
      {header}
      {todo && <Alert className="dc-todo" type="info" showIcon message={<b>Việc của bạn bây giờ</b>} description={todo} />}
      {!isAdmin && !data.canEditDay && (
        <Alert type="warning" showIcon style={{ marginBottom: 12 }} message="Hôm nay bạn không có lịch trực ở điểm này – chỉ xem được." />
      )}
      {dayCard}
      {data.shifts.length ? data.shifts.map(shiftCard) : <Empty className="dc-card" description="Hôm nay điểm này chưa có ca bán nào trong lịch" />}
      <section className="dc-card total">
        <header className="dc-head">
          <span className="dc-step">Σ</span>
          <div className="dc-title">
            <b>Cuối ngày · web tự tính</b>
            <small>Hàng còn tại điểm {isToday ? 'lúc này' : 'cuối ngày'}: trên bàn + trong thùng = tổng còn</small>
          </div>
        </header>
        <ul className="dc-flow">
          {P.filter((p) => n(d.system, p.id) || n(data.now.onTable, p.id)).map((p) => (
            <li key={p.id}>
              <span className="nm">{p.name}</span>
              <span className="fx">
                {n(data.now.onTable, p.id)} <i>+</i> {n(data.now.inBox, p.id)} <i>=</i> <b>{n(d.system, p.id)}</b>
              </span>
            </li>
          ))}
        </ul>
      </section>
    </>
  );
}
