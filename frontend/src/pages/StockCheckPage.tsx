import { CheckCircleFilled, DownOutlined, ExclamationCircleFilled, SaveOutlined, StarFilled } from '@ant-design/icons';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { Alert, App, Button, DatePicker, Empty, Input, Segmented, Skeleton, Tag, Typography } from 'antd';
import { useEffect, useMemo, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { errorMessage, get, put } from '../api/client';
import { useAuth } from '../hooks/auth';
import { SELL_WH_KEY } from '../hooks/duty';
import { useMyDuty, useWarehouses } from '../hooks/queries';
import dayjs from '../utils/dayjs';
import { time } from '../utils/format';

type Num = Record<number, number>;
interface ShiftBlock {
  scheduleId: number;
  label: string;
  startTime: string;
  endTime: string;
  leadName: string | null;
  memberNames: string[];
  shiftId: number | null;
  status: 'past' | 'now' | 'future';
  mine: boolean;
  canEdit: boolean;
  start: Num;
  fill: Num;
  end: Num;
  suggestedStart: Num;
  sold: Num;
  note: string;
  updatedBy: string | null;
  updatedAt: string | null;
}
interface DayCheck {
  date: string;
  today: string;
  warehouse: { id: number; code: string; name: string };
  canEditDay: boolean;
  products: { id: number; name: string; unit: string }[];
  support: { label: string; startTime: string; endTime: string; names: string[] }[];
  day: { prev: Num; received: Num; sold: Num; other: Num; system: Num; endCount: Num; endBy: string | null; endAt: string | null };
  shifts: ShiftBlock[];
}
interface Draft {
  start: Num;
  fill: Num;
  end: Num;
  note?: string;
}
const EMPTY: Draft = { start: {}, fill: {}, end: {} };

type Tab = 'start' | 'fill' | 'end';

/** Ô số to có nút − / +, gõ được trên điện thoại */
function Stepper({ value, onChange, disabled, suggested, label, plus }: { value?: number; onChange: (v: number | undefined) => void; disabled?: boolean; suggested?: boolean; label: string; plus?: boolean }) {
  if (disabled)
    return value === undefined ? (
      <span className="dc-val empty">chưa ghi</span>
    ) : (
      <span className="dc-val">
        {value}
        <small>đã ghi</small>
      </span>
    );
  const v = value ?? 0;
  return (
    <span className="dc-stepper">
      <button type="button" aria-label={`Bớt ${label}`} disabled={v <= 0} onClick={() => onChange(Math.max(0, v - 1))}>
        −
      </button>
      <input
        className={suggested ? 'sugg' : ''}
        type="number"
        inputMode="numeric"
        min={0}
        aria-label={label}
        placeholder={plus ? '0' : ''}
        value={value ?? ''}
        onChange={(e) => onChange(e.target.value === '' ? undefined : Math.max(0, Math.floor(Number(e.target.value))))}
        onFocus={(e) => e.target.select()}
      />
      <button type="button" aria-label={`Thêm ${label}`} onClick={() => onChange(v + 1)}>
        +
      </button>
    </span>
  );
}

/** Một món = một dòng: tên + dòng số tính sẵn bên dưới, ô nhập bên phải, nhãn lệch nếu có */
function CountRow(props: {
  name: string;
  unit: string;
  meta?: React.ReactNode;
  value?: number;
  diff?: number;
  suggested?: boolean;
  disabled?: boolean;
  plus?: boolean;
  onChange: (v: number | undefined) => void;
}) {
  const { name, unit, meta, value, diff, suggested, disabled, plus, onChange } = props;
  return (
    <div className={`dc-row${diff ? ' bad' : diff === 0 ? ' ok' : ''}`}>
      <div className="dc-row-main">
        <div className="dc-row-name">
          {name} <small>{unit}</small>
        </div>
        {meta && <div className="dc-row-meta">{meta}</div>}
        {diff !== undefined && (
          <div className={`dc-row-diff ${diff ? 'bad' : 'ok'}`}>
            {diff === 0 ? (
              <>
                <CheckCircleFilled /> Khớp
              </>
            ) : (
              <>
                <ExclamationCircleFilled /> {diff > 0 ? `Dư ${diff}` : `Thiếu ${-diff}`}
              </>
            )}
          </div>
        )}
      </div>
      <Stepper label={name} value={value} suggested={suggested} disabled={disabled} plus={plus} onChange={onChange} />
    </div>
  );
}

const has = (m: Num) => Object.keys(m).length > 0;

/**
 * KIỂM HÀNG TRONG NGÀY – giống sheet năm trước:
 * ① Đầu ngày (đội setup ghi hàng mang tới) → ② mỗi ca: bày đầu ca, fill thêm, đếm cuối ca → ⑤ cuối ngày đếm tổng.
 * Web tự tính "phải còn" theo đơn đã bán; ô lệch tô đỏ.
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

  // Điểm mặc định: ?w= → điểm ca của tôi hôm nay → điểm đang bán gần nhất → điểm đầu tiên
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
    refetchInterval: 30_000,
  });

  const [recv, setRecv] = useState<Num>({});
  const [drafts, setDrafts] = useState<Record<number, Draft>>({});
  const [dayEnd, setDayEnd] = useState<Num>({});
  const [open, setOpen] = useState<Record<number, boolean>>({});
  const [tabs, setTabs] = useState<Record<number, Tab>>({});
  const [saving, setSaving] = useState<string | null>(null);

  // Đổi điểm / ngày → bỏ nháp
  useEffect(() => {
    setRecv({});
    setDrafts({});
    setDayEnd({});
    setOpen({});
    setTabs({});
  }, [warehouseId, date]);

  const save = async (what: string, url: string, body: object, clear: () => void) => {
    setSaving(what);
    try {
      const fresh = await put<DayCheck>(url, body);
      qc.setQueryData(key, fresh);
      clear();
      message.success('Đã lưu');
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
        Làm lần lượt từ trên xuống. Web tự tính số “phải còn” theo đơn đã bán – bạn chỉ cần đếm và nhập.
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

  if (isLoading || !data) return (
    <>
      {header}
      <Skeleton active />
    </>
  );

  const P = data.products;
  const d = data.day;
  const totalStart = (pid: number) => (d.prev[pid] ?? 0) + (recv[pid] ?? d.received[pid] ?? 0);

  // ---------- việc cần làm bây giờ ----------
  const myNow = data.shifts.find((s) => s.mine && s.status === 'now') ?? data.shifts.find((s) => s.mine && s.status === 'past' && !has(s.end));
  const lastShift = data.shifts[data.shifts.length - 1];
  let todo: { text: string; target: string } | null = null;
  if (data.date === data.today && data.canEditDay) {
    if (!has(d.received) && !data.shifts.some((s) => has(s.start))) todo = { text: 'Đầu ngày: ghi số hàng đội setup mang tới (bảng ①).', target: 'dc-day' };
    else if (myNow && !has(myNow.start)) todo = { text: `${myNow.label}: đếm hàng bày lên bàn rồi ghi cột “Bày đầu ca”, bấm Lưu.`, target: `dc-s${myNow.scheduleId}` };
    else if (myNow && !has(myNow.end))
      todo = { text: `${myNow.label}: mang thêm hàng lên bàn thì ghi “Fill”. Hết ca đếm hàng còn trên bàn, ghi “Đếm cuối ca”.`, target: `dc-s${myNow.scheduleId}` };
    else if (lastShift && lastShift.status === 'past' && !has(d.endCount)) todo = { text: 'Cuối ngày: đếm tổng hàng còn lại ở điểm, ghi bảng “Cuối ngày”.', target: 'dc-end' };
  }
  const goto = (id: string, sid?: number) => {
    if (sid) setOpen((o) => ({ ...o, [sid]: true }));
    setTimeout(() => document.getElementById(id)?.scrollIntoView({ behavior: 'smooth', block: 'start' }), 50);
  };

  // ---------- ① Đầu ngày ----------
  const recvDirty = has(recv);
  const dayCard = (
    <section id="dc-day" className="dc-card day">
      <header className="dc-head">
        <span className="dc-step">1</span>
        <div className="dc-title">
          <b>Đầu ngày · hàng mang tới</b>
          <small>
            {data.support.length
              ? `Đội setup: ${data.support.map((s) => `${s.names.join(', ')} (${s.startTime})`).join(' · ')}`
              : 'Đội setup / người trực ca đầu ghi số lượng từng món mang tới hôm nay.'}
          </small>
        </div>
      </header>
      <div className="dc-ask">
        Mỗi món mang tới bao nhiêu?
        {!data.canEditDay && <span className="dc-lock">Chỉ xem – người có lịch trực ở điểm này hôm nay mới điền được</span>}
      </div>
      <div className="dc-rows">
        {P.map((p) => (
          <CountRow
            key={p.id}
            name={p.name}
            unit={p.unit}
            meta={
              <>
                Tồn hôm qua <b>{d.prev[p.id] ?? 0}</b> → đầu ngày <b>{totalStart(p.id)}</b>
              </>
            }
            value={recv[p.id] ?? d.received[p.id]}
            disabled={!data.canEditDay}
            onChange={(v) => setRecv((r) => ({ ...r, [p.id]: v ?? 0 }))}
          />
        ))}
      </div>
      <footer className="dc-foot">
        <span>
          Tổng đầu ngày <b>{P.reduce((s, p) => s + totalStart(p.id), 0)}</b> món{recvDirty ? ' · chưa lưu' : ''}
        </span>
        {data.canEditDay && (
          <Button
            type="primary"
            icon={<SaveOutlined />}
            disabled={!recvDirty}
            loading={saving === 'recv'}
            onClick={() =>
              save(
                'recv',
                `/day-check/${warehouseId}/received`,
                { items: Object.entries(recv).map(([pid, q]) => ({ productId: +pid, quantity: q })), date: date },
                () => setRecv({}),
              )
            }
          >
            Lưu
          </Button>
        )}
      </footer>
    </section>
  );

  // ---------- ② ③ ④ từng ca: 3 bước, mỗi bước chỉ hỏi 1 con số ----------
  const shiftCard = (s: ShiftBlock, idx: number) => {
    const dr = drafts[s.scheduleId] ?? EMPTY;
    const setDr = (f: (x: Draft) => Draft) => setDrafts((all) => ({ ...all, [s.scheduleId]: f(all[s.scheduleId] ?? EMPTY) }));
    const startOf = (pid: number) => dr.start[pid] ?? s.start[pid] ?? s.suggestedStart[pid];
    const isSugg = (pid: number) => dr.start[pid] === undefined && s.start[pid] === undefined && s.suggestedStart[pid] !== undefined;
    const fillOf = (pid: number) => dr.fill[pid] ?? s.fill[pid];
    const endOf = (pid: number) => dr.end[pid] ?? s.end[pid];
    const expectOf = (pid: number) => {
      const st = startOf(pid);
      return st === undefined ? undefined : st + (fillOf(pid) ?? 0) - (s.sold[pid] ?? 0);
    };
    const diffOf = (pid: number) => {
      const e = endOf(pid);
      const x = expectOf(pid);
      return e === undefined || x === undefined ? undefined : e - x;
    };
    const dirty = has(dr.start) || has(dr.fill) || has(dr.end) || dr.note !== undefined;
    const savedBad = P.filter((p) => {
      const st = s.start[p.id] ?? s.suggestedStart[p.id];
      return s.end[p.id] !== undefined && st !== undefined && s.end[p.id] !== st + (s.fill[p.id] ?? 0) - (s.sold[p.id] ?? 0);
    }).length;
    const state = !has(s.start) && !has(s.end) ? 'none' : !has(s.end) ? 'started' : savedBad ? 'bad' : 'ok';
    const isOpen = open[s.scheduleId] ?? (s.status === 'now' || (s.mine && s.status === 'past' && !has(s.end)));
    const soldTotal = Object.values(s.sold).reduce((a, b) => a + b, 0);
    const endsSoon = s.status === 'now' && dayjs(`${data.date} ${s.endTime}`).diff(dayjs(), 'minute') <= 15;
    const autoTab: Tab = !has(s.start) && s.status !== 'past' ? 'start' : s.status === 'past' || endsSoon || has(s.end) ? 'end' : 'fill';
    const tab = tabs[s.scheduleId] ?? autoTab;

    const doSave = () =>
      save(
        `s${s.scheduleId}`,
        `/day-check/shift/${s.scheduleId}`,
        {
          items: P.map((p) => ({
            productId: p.id,
            ...(dr.start[p.id] !== undefined || isSugg(p.id) ? { start: startOf(p.id) } : {}),
            ...(dr.fill[p.id] !== undefined ? { fill: dr.fill[p.id] } : {}),
            ...(dr.end[p.id] !== undefined ? { end: dr.end[p.id] } : {}),
          })).filter((x) => Object.keys(x).length > 1),
          ...(dr.note !== undefined ? { note: dr.note } : {}),
        },
        () => setDrafts((all) => ({ ...all, [s.scheduleId]: EMPTY })),
      );

    const ASK: Record<Tab, string> = {
      start: 'Đếm hàng bày lên bàn lúc vào ca – mỗi món bao nhiêu?',
      fill: 'Mang thêm hàng từ thùng lên bàn thì ghi vào đây (cộng dồn cả ca).',
      end: 'Hết ca: đếm hàng còn trên bàn – mỗi món còn bao nhiêu?',
    };

    return (
      <section key={s.scheduleId} id={`dc-s${s.scheduleId}`} className={`dc-card shift dcs-${s.status}${s.mine ? ' mine' : ''}`}>
        <button type="button" className="dc-head btn" aria-expanded={isOpen} onClick={() => setOpen((o) => ({ ...o, [s.scheduleId]: !isOpen }))}>
          <span className="dc-step">{idx + 2}</span>
          <div className="dc-title">
            <b>
              {s.label} · {s.startTime}–{s.endTime}
              {s.status === 'now' && <Tag color="green">Đang trực</Tag>}
              {s.status === 'future' && <Tag>Sắp tới</Tag>}
              {s.mine && <Tag color="magenta">Ca của bạn</Tag>}
            </b>
            <small>
              <StarFilled style={{ color: '#d4a106' }} /> {s.leadName ?? 'Chưa có TC'}
              {s.memberNames.length > 0 && ` · ${s.memberNames.join(', ')}`}
              {soldTotal > 0 && ` · đã bán ${soldTotal} món`}
            </small>
          </div>
          <span className={`dc-badge ${state}`}>
            {state === 'ok' ? (
              <>
                <CheckCircleFilled /> Khớp
              </>
            ) : state === 'bad' ? (
              <>
                <ExclamationCircleFilled /> Lệch {savedBad} món
              </>
            ) : state === 'started' ? (
              'Chưa đếm cuối ca'
            ) : (
              'Chưa đếm'
            )}
          </span>
          <DownOutlined className="dc-caret" />
        </button>
        {isOpen && (
          <>
            <div className="dc-tabs" role="tablist">
              {(
                [
                  ['start', '① Đầu ca', has(s.start)],
                  ['fill', '② Fill thêm', has(s.fill)],
                  ['end', '③ Cuối ca', has(s.end)],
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
              {!s.canEdit && <span className="dc-lock">Chỉ xem – người trong {s.label} mới điền được</span>}
            </div>
            <div className="dc-rows">
              {P.map((p) => {
                const st = startOf(p.id);
                const fl = fillOf(p.id) ?? 0;
                const sold = s.sold[p.id] ?? 0;
                const exp = expectOf(p.id);
                if (tab === 'start')
                  return (
                    <CountRow
                      key={p.id}
                      name={p.name}
                      unit={p.unit}
                      meta={isSugg(p.id) ? <>Ca trước còn <b>{s.suggestedStart[p.id]}</b> – đếm lại, đúng thì giữ</> : sold ? <>Đã bán {sold}</> : null}
                      value={st}
                      suggested={isSugg(p.id)}
                      disabled={!s.canEdit}
                      onChange={(v) => setDr((x) => ({ ...x, start: { ...x.start, [p.id]: v ?? 0 } }))}
                    />
                  );
                if (tab === 'fill')
                  return (
                    <CountRow
                      key={p.id}
                      name={p.name}
                      unit={p.unit}
                      meta={
                        st === undefined ? (
                          <>Chưa ghi đầu ca</>
                        ) : (
                          <>
                            Bày {st}
                            {fl ? ` + fill ${fl}` : ''} · đã bán {sold} · <b>trên bàn còn {exp}</b>
                          </>
                        )
                      }
                      value={fillOf(p.id)}
                      plus
                      disabled={!s.canEdit}
                      onChange={(v) => setDr((x) => ({ ...x, fill: { ...x.fill, [p.id]: v ?? 0 } }))}
                    />
                  );
                return (
                  <CountRow
                    key={p.id}
                    name={p.name}
                    unit={p.unit}
                    meta={
                      exp === undefined ? (
                        <>Chưa ghi đầu ca</>
                      ) : (
                        <>
                          Phải còn <b>{exp}</b> <span className="dc-calc">({st}{fl ? ` + ${fl}` : ''} − bán {sold})</span>
                        </>
                      )
                    }
                    value={endOf(p.id)}
                    diff={diffOf(p.id)}
                    disabled={!s.canEdit}
                    onChange={(v) => setDr((x) => ({ ...x, end: { ...x.end, [p.id]: v ?? 0 } }))}
                  />
                );
              })}
            </div>
            {(tab === 'end' || s.note || dr.note !== undefined) && (
              <div className="dc-note">
                <Input.TextArea
                  placeholder={s.canEdit ? 'Ghi chú nếu lệch (lý do…) – không bắt buộc' : 'Không có ghi chú'}
                  value={dr.note ?? s.note}
                  disabled={!s.canEdit}
                  autoSize={{ minRows: 1, maxRows: 3 }}
                  maxLength={300}
                  onChange={(e) => setDr((x) => ({ ...x, note: e.target.value }))}
                />
              </div>
            )}
            <footer className="dc-foot">
              <span>{dirty ? 'Chưa lưu' : s.updatedAt ? `Lưu lúc ${time(s.updatedAt)}${s.updatedBy ? ` · ${s.updatedBy}` : ''}` : ''}</span>
              {s.canEdit && (
                <Button
                  type="primary"
                  icon={<SaveOutlined />}
                  disabled={!dirty && !P.some((p) => isSugg(p.id))}
                  loading={saving === `s${s.scheduleId}`}
                  onClick={doSave}
                >
                  Lưu
                </Button>
              )}
            </footer>
          </>
        )}
      </section>
    );
  };

  // ---------- ⑤ Cuối ngày ----------
  const endDirty = has(dayEnd);
  const endOf = (pid: number) => dayEnd[pid] ?? d.endCount[pid];
  const endCard = (
    <section id="dc-end" className="dc-card dayend">
      <header className="dc-head">
        <span className="dc-step">{data.shifts.length + 2}</span>
        <div className="dc-title">
          <b>Cuối ngày · đếm tổng hàng còn</b>
          <small>Ca cuối đếm tất cả hàng còn ở điểm (trên bàn + trong thùng).</small>
        </div>
      </header>
      <div className="dc-ask">
        Mỗi món còn tổng cộng bao nhiêu?
        {!data.canEditDay && <span className="dc-lock">Chỉ xem – người có lịch trực ở điểm này hôm nay mới điền được</span>}
      </div>
      <div className="dc-rows">
        {P.map((p) => {
          const c = endOf(p.id);
          const other = d.other[p.id] ?? 0;
          return (
            <CountRow
              key={p.id}
              name={p.name}
              unit={p.unit}
              meta={
                <>
                  Phải còn <b>{d.system[p.id] ?? 0}</b>{' '}
                  <span className="dc-calc">
                    (đầu ngày {(d.prev[p.id] ?? 0) + (d.received[p.id] ?? 0)} − bán {d.sold[p.id] ?? 0}
                    {other ? ` ${other > 0 ? '+' : '−'} chuyển ${Math.abs(other)}` : ''})
                  </span>
                </>
              }
              value={c}
              diff={c === undefined ? undefined : c - (d.system[p.id] ?? 0)}
              disabled={!data.canEditDay}
              onChange={(v) => setDayEnd((x) => ({ ...x, [p.id]: v ?? 0 }))}
            />
          );
        })}
      </div>
      <footer className="dc-foot">
        <span>{endDirty ? 'Chưa lưu' : d.endAt ? `Lưu lúc ${time(d.endAt)}${d.endBy ? ` · ${d.endBy}` : ''}` : ''}</span>
        {data.canEditDay && (
          <Button
            type="primary"
            icon={<SaveOutlined />}
            disabled={!endDirty}
            loading={saving === 'end'}
            onClick={() =>
              save(
                'end',
                `/day-check/${warehouseId}/day-end`,
                { items: Object.entries(dayEnd).map(([pid, q]) => ({ productId: +pid, quantity: q })), date },
                () => setDayEnd({}),
              )
            }
          >
            Lưu
          </Button>
        )}
      </footer>
    </section>
  );

  // ---------- thanh các bước ----------
  const steps = [
    { id: 'dc-day', n: 1, label: 'Đầu ngày', done: has(d.received) },
    ...data.shifts.map((s, i) => ({ id: `dc-s${s.scheduleId}`, sid: s.scheduleId, n: i + 2, label: s.label, done: has(s.end), now: s.status === 'now' })),
    { id: 'dc-end', n: data.shifts.length + 2, label: 'Cuối ngày', done: has(d.endCount) },
  ];

  return (
    <>
      {header}
      <nav className="dc-steps" aria-label="Các bước kiểm hàng">
        {steps.map((st) => (
          <button
            key={st.id}
            type="button"
            className={`${st.done ? 'done' : ''}${'now' in st && st.now ? ' now' : ''}`}
            onClick={() => goto(st.id, 'sid' in st ? st.sid : undefined)}
          >
            <i>{st.done ? '✓' : st.n}</i>
            {st.label}
          </button>
        ))}
      </nav>

      {todo ? (
        <Alert
          className="dc-todo"
          type="info"
          showIcon
          message={<b>Việc của bạn bây giờ</b>}
          description={todo.text}
          action={
            <Button type="primary" size="small" onClick={() => goto(todo.target, Number(todo.target.replace('dc-s', '')) || undefined)}>
              Tới đó
            </Button>
          }
        />
      ) : (
        !data.canEditDay &&
        !isAdmin && <Alert type="warning" showIcon style={{ marginBottom: 12 }} message="Hôm nay bạn không có lịch trực ở điểm này – chỉ xem được, không ghi được." />
      )}

      {dayCard}
      {data.shifts.length ? data.shifts.map(shiftCard) : <Empty className="dc-card" description="Hôm nay điểm này chưa có ca bán nào trong lịch" />}
      {endCard}
    </>
  );
}
