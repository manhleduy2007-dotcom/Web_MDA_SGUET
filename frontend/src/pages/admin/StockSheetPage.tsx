/**
 * THỐNG KÊ HÀNG HOÁ – trình bày giống sheet năm trước.
 * 30 ngày trải sẵn; mỗi ngày 3 dòng: Hàng nhập (gõ tay, tự lưu khi rời ô) · Hàng bán · Hàng tồn (tự tính).
 */
import { CheckOutlined, LoadingOutlined } from '@ant-design/icons';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { Alert, App, DatePicker, Segmented, Space, Spin, Typography } from 'antd';
import { useMemo, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { errorMessage, get, put } from '../../api/client';
import { useWarehouses } from '../../hooks/queries';
import dayjs from '../../utils/dayjs';
import { money } from '../../utils/format';

interface SheetRow {
  date: string;
  future: boolean;
  received: Record<number, number>;
  sold: Record<number, number>;
  stock: Record<number, number>;
  receiptCost: number;
  note: string;
}
interface Sheet {
  startDate: string;
  today: string;
  days: number;
  products: { id: number; name: string; costPrice: number; unit: string }[];
  rows: SheetRow[];
}

const num = (n: number | undefined) => (n ? new Intl.NumberFormat('vi-VN').format(n) : '');

export default function StockSheetPage() {
  const { message } = App.useApp();
  const qc = useQueryClient();
  const { data: warehouses = [] } = useWarehouses();
  const points = warehouses.filter((w) => w.isSalesPoint);
  const [wid, setWid] = useState<number | 'all'>();
  const current = wid ?? points[0]?.id;
  const key = ['inventory', 'daily-sheet', current];
  const { data, isLoading } = useQuery({
    queryKey: key,
    queryFn: () => get<Sheet>('/inventory/daily-sheet', current === 'all' ? {} : { warehouseId: current }),
    enabled: current !== undefined,
  });

  // Bản nháp ô đang gõ: date → productId → chuỗi ; ghi chú: date → chuỗi
  const [draft, setDraft] = useState<Record<string, Record<number, string>>>({});
  const [noteDraft, setNoteDraft] = useState<Record<string, string>>({});
  const [saving, setSaving] = useState<string>();
  const [saved, setSaved] = useState<string>();
  const editable = current !== 'all';

  // Lưu nối tiếp từng ngày (gõ ô này rồi chuyển ô kia không bị khoá / mất số đang gõ)
  const draftRef = useRef(draft);
  draftRef.current = draft;
  const noteRef = useRef(noteDraft);
  noteRef.current = noteDraft;
  const queue = useRef<Record<string, Promise<void>>>({});

  const save = (row: SheetRow) => {
    const run = async () => {
      const sheet = qc.getQueryData<Sheet>(key);
      if (!sheet || current === 'all' || current === undefined) return;
      const fresh = sheet.rows.find((x) => x.date === row.date) ?? row;
      const d = draftRef.current[row.date] ?? {};
      const note = noteRef.current[row.date];
      const changed = Object.entries(d).some(([pid, v]) => (Number(v) || 0) !== (fresh.received[+pid] ?? 0));
      const noteChanged = note !== undefined && note !== fresh.note;
      if (!changed && !noteChanged) {
        setDraft(({ [row.date]: _, ...rest }) => rest);
        return;
      }
      const sent = { ...d };
      setSaving(row.date);
      try {
        const next = await put<Sheet>(`/inventory/daily-sheet/${current}/${row.date}`, {
          items: sheet.products.map((p) => ({ productId: p.id, quantity: Number(d[p.id] ?? fresh.received[p.id] ?? 0) || 0 })),
          ...(noteChanged ? { note } : {}),
        });
        qc.setQueryData(key, next);
        qc.invalidateQueries({ queryKey: ['stocks'] });
        setSaved(row.date);
        setTimeout(() => setSaved((x) => (x === row.date ? undefined : x)), 1500);
      } catch (e) {
        message.error(errorMessage(e));
      } finally {
        // Chỉ bỏ những ô đã gửi đi (ô đang gõ dở giữ nguyên)
        setDraft((all) => {
          const rowDraft = { ...all[row.date] };
          for (const [pid, v] of Object.entries(sent)) if (rowDraft[+pid] === v) delete rowDraft[+pid];
          const { [row.date]: _, ...rest } = all;
          return Object.keys(rowDraft).length ? { ...rest, [row.date]: rowDraft } : rest;
        });
        if (noteChanged) setNoteDraft(({ [row.date]: _, ...rest }) => rest);
        setSaving((x) => (x === row.date ? undefined : x));
      }
    };
    queue.current[row.date] = (queue.current[row.date] ?? Promise.resolve()).then(run, run);
  };

  const changeStart = async (d: string) => {
    try {
      await put('/inventory/daily-sheet/start', { startDate: d });
      qc.invalidateQueries({ queryKey: ['inventory', 'daily-sheet'] });
      message.success(`Ngày bắt đầu: ${dayjs(d).format('DD/MM/YYYY')}`);
    } catch (e) {
      message.error(errorMessage(e));
    }
  };

  const totals = useMemo(() => {
    if (!data) return null;
    const t = { received: {} as Record<number, number>, sold: {} as Record<number, number>, cost: 0 };
    for (const r of data.rows) {
      for (const p of data.products) {
        t.received[p.id] = (t.received[p.id] ?? 0) + (r.received[p.id] ?? 0);
        t.sold[p.id] = (t.sold[p.id] ?? 0) + (r.sold[p.id] ?? 0);
      }
      t.cost += r.receiptCost;
    }
    return t;
  }, [data]);

  const lastPast = data ? [...data.rows].reverse().find((r) => !r.future) : undefined;

  const noCost = data?.products.filter((p) => !p.costPrice) ?? [];
  const cols = data ? `132px 84px repeat(${data.products.length}, minmax(76px, 1fr)) 116px minmax(150px, 1.1fr)` : '';
  const minW = data ? 132 + 84 + data.products.length * 84 + 116 + 160 : 900;
  const stockCls = (q: number) => (q <= 0 ? 'sk-chip sk-chip-out' : q < 5 ? 'sk-chip sk-chip-low' : '');

  return (
    <Space direction="vertical" size={14} style={{ width: '100%' }}>
      <div>
        <Typography.Title level={3} style={{ margin: 0 }}>
          Thống kê hàng hoá
        </Typography.Title>
        <Typography.Text type="secondary">
          Gõ số vào dòng <b>Nhập</b> – rời ô là tự lưu. <b>Bán</b> lấy từ đơn đã bán, <b>Tồn</b> tự tính cuối ngày.
        </Typography.Text>
      </div>
      <Space wrap size={12} style={{ justifyContent: 'space-between', width: '100%' }}>
        <Segmented
          size="large"
          value={current}
          onChange={(v) => setWid(v as number | 'all')}
          options={[...points.map((w) => ({ label: w.code === 'HL' ? 'Hoà Lạc' : w.code, value: w.id })), { label: 'Tổng các điểm', value: 'all' }]}
        />
        <Space>
          <Typography.Text type="secondary">Ngày bắt đầu sự kiện</Typography.Text>
          <DatePicker
            format="DD/MM/YYYY"
            allowClear={false}
            value={data ? dayjs(data.startDate) : undefined}
            onChange={(d) => d && changeStart(d.format('YYYY-MM-DD'))}
          />
        </Space>
      </Space>

      {noCost.length > 0 && (
        <Alert
          type="warning"
          showIcon
          message={
            <span>
              Chưa khai giá vốn cho {noCost.map((p) => p.name).join(', ')} nên cột Tiền nhập chưa tính được ·{' '}
              <Link to="/admin/products">Khai ở Mặt hàng</Link>
            </span>
          }
        />
      )}

      {isLoading || !data ? (
        <Spin style={{ display: 'block', margin: 48 }} />
      ) : (
        <div className="sk-wrap">
          <div className="sk" style={{ ['--sk-cols' as string]: cols, ['--sk-min' as string]: `${minW}px` }}>
            <div className="sk-head">
              <div>Ngày</div>
              <div />
              {data.products.map((p) => (
                <div key={p.id} className="sk-prod">
                  <b>{p.name}</b>
                  {p.costPrice ? (
                    <span>
                      vốn <strong className="sk-cost">{money(p.costPrice)}</strong>
                    </span>
                  ) : (
                    <span className="sk-nocost">chưa có giá vốn</span>
                  )}
                </div>
              ))}
              <div className="sk-r">Tiền nhập</div>
              <div>Ghi chú</div>
            </div>

            {data.rows.map((r, i) => {
              const isToday = r.date === data.today;
              const canEdit = editable && !r.future;
              const d = dayjs(r.date);
              return (
                <div key={r.date} className={`sk-day${isToday ? ' is-today' : ''}${r.future ? ' is-future' : ''}`}>
                  <div className="sk-date">
                    <span className="sk-dow">{d.format('dddd')}</span>
                    <span className="sk-dm">{d.format('DD/MM')}</span>
                    <span className="sk-no">{isToday ? <em>Hôm nay</em> : `Ngày ${i + 1}`}</span>
                  </div>

                  <div className="sk-kind k-in">
                    Nhập
                    {saving === r.date && <LoadingOutlined />}
                    {saved === r.date && <CheckOutlined style={{ color: 'var(--ok)' }} />}
                  </div>
                  {data.products.map((p) => {
                    const v = draft[r.date]?.[p.id] ?? (r.received[p.id] ? String(r.received[p.id]) : '');
                    return (
                      <div key={p.id} className="sk-cell">
                        {canEdit ? (
                          <input
                            className="sk-input"
                            size={3}
                            inputMode="numeric"
                            placeholder="–"
                            aria-label={`Nhập ${p.name} ngày ${d.format('DD/MM')}`}
                            value={v}
                            onFocus={(e) => e.currentTarget.select()}
                            onChange={(e) =>
                              setDraft((x) => ({ ...x, [r.date]: { ...x[r.date], [p.id]: e.target.value.replace(/\D/g, '') } }))
                            }
                            onBlur={() => save(r)}
                            onKeyDown={(e) => e.key === 'Enter' && e.currentTarget.blur()}
                          />
                        ) : (
                          <span className="sk-val">{num(r.received[p.id]) || <i>–</i>}</span>
                        )}
                      </div>
                    );
                  })}
                  <div className="sk-cell sk-r sk-money">{r.receiptCost ? money(r.receiptCost) : <i>–</i>}</div>
                  <div className="sk-note">
                    {canEdit ? (
                      <textarea
                        placeholder="Ghi chú…"
                        aria-label={`Ghi chú ngày ${d.format('DD/MM')}`}
                        value={noteDraft[r.date] ?? r.note}
                        maxLength={300}
                        onChange={(e) => setNoteDraft((x) => ({ ...x, [r.date]: e.target.value }))}
                        onBlur={() => save(r)}
                      />
                    ) : (
                      <span>{r.note}</span>
                    )}
                  </div>

                  {!r.future && (
                    <>
                      <div className="sk-kind k-sold">Bán</div>
                      {data.products.map((p) => (
                        <div key={p.id} className="sk-cell sk-sold">
                          {r.sold[p.id] ? num(r.sold[p.id]) : <i>–</i>}
                        </div>
                      ))}
                      <div className="sk-cell" />
                      <div className="sk-kind k-stock">Tồn</div>
                      {data.products.map((p) => {
                        const q = r.stock[p.id] ?? 0;
                        return (
                          <div key={p.id} className="sk-cell sk-stock">
                            <span className={stockCls(q)}>{q}</span>
                          </div>
                        );
                      })}
                      <div className="sk-cell" />
                    </>
                  )}
                </div>
              );
            })}

            {totals && (
              <div className="sk-day sk-total">
                <div className="sk-date">
                  <span className="sk-dm">Cả mùa</span>
                  <span className="sk-no">{data.days} ngày</span>
                </div>
                <div className="sk-kind k-in">Tổng nhập</div>
                {data.products.map((p) => (
                  <div key={p.id} className="sk-cell">
                    <b>{num(totals.received[p.id]) || '–'}</b>
                  </div>
                ))}
                <div className="sk-cell sk-r sk-money">{money(totals.cost)}</div>
                <div className="sk-note" />
                <div className="sk-kind k-sold">Tổng bán</div>
                {data.products.map((p) => (
                  <div key={p.id} className="sk-cell">
                    <b>{num(totals.sold[p.id]) || '–'}</b>
                  </div>
                ))}
                <div className="sk-cell" />
                <div className="sk-kind k-stock">Còn tồn</div>
                {data.products.map((p) => {
                  const q = lastPast?.stock[p.id] ?? 0;
                  return (
                    <div key={p.id} className="sk-cell sk-stock">
                      <span className={stockCls(q)}>{q}</span>
                    </div>
                  );
                })}
                <div className="sk-cell" />
              </div>
            )}
          </div>
        </div>
      )}
    </Space>
  );
}
