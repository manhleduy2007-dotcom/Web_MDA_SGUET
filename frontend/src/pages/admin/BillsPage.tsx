import { DownOutlined, RightOutlined, StarFilled } from '@ant-design/icons';
import { useQuery } from '@tanstack/react-query';
import { Alert, App, Button, Card, DatePicker, Empty, Row, Segmented, Space, Spin, Table, Tag, Typography } from 'antd';
import dayjs, { type Dayjs } from 'dayjs';
import { useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { errorMessage, get } from '../../api/client';
import type { BillDayGroup, BillRow, BillShiftGroup } from '../../api/types';
import BillImage from '../../components/BillImage';
import LocationBlocks, { type LocationKey } from '../../components/LocationBlocks';
import { useOverview } from '../../hooks/queries';
import { downloadFile } from '../../utils/files';
import { locDisplayCode, locDisplayName, locToneOf, money, time } from '../../utils/format';

const BRAND_TEXT = 'var(--brand-dark)';
const STATUS: Record<string, { label: string; color: string }> = {
  PAID: { label: 'Đã thanh toán', color: 'green' },
  CONFIRMED: { label: 'Đã nhận', color: 'green' },
  PENDING_PAYMENT: { label: 'Chờ xác nhận', color: 'gold' },
  CANCELLED: { label: 'Đã huỷ', color: 'default' },
};

const dayTitle = (d: string) => {
  const x = dayjs(d);
  const base = x.format('dddd, DD/MM/YYYY').replace(/^./, (c) => c.toUpperCase());
  return x.isSame(dayjs(), 'day') ? `Hôm nay · ${base}` : base;
};

function BillCard({ b, showLocation }: { b: BillRow; showLocation: boolean }) {
  return (
    <div
      style={{
        display: 'flex',
        gap: 12,
        border: '1px solid var(--border-subtle)',
        borderRadius: 'var(--radius-lg)',
        padding: 12,
        background: 'var(--surface)',
        height: '100%',
      }}
    >
      <BillImage billId={b.billId} size={84} />
      <div style={{ flex: 1, minWidth: 0 }}>
        <div style={{ fontWeight: 700, color: 'var(--text)' }}>
          {b.sellerName}
          <span style={{ fontWeight: 400, color: 'var(--text-muted)' }}>
            {' '}
            · {b.kind === 'ORDER' ? 'bán cho' : 'nhận từ'} {b.customerName}
          </span>
        </div>
        <div style={{ fontSize: 13, color: 'var(--text-muted)', marginTop: 2 }}>{b.itemsSummary}</div>
        <div className="num font-display" style={{ fontWeight: 700, fontSize: 15.5, color: BRAND_TEXT, margin: '4px 0' }}>
          {money(b.amount)}
        </div>
        <Space size={4} wrap style={{ fontSize: 12, color: 'var(--text-muted)' }}>
          <span className="num">Bill lúc {time(b.billAt)}</span>
          <Typography.Text code className="num" style={{ fontSize: 11 }}>
            {b.code}
          </Typography.Text>
          {b.kind === 'DONATION' && <Tag color="purple">Quyên góp</Tag>}
          {showLocation && b.warehouseName && <Tag>{b.warehouseName}</Tag>}
          {b.status !== 'PAID' && b.status !== 'CONFIRMED' && (
            <Tag color={STATUS[b.status]?.color}>{STATUS[b.status]?.label}</Tag>
          )}
        </Space>
      </div>
    </div>
  );
}

function ShiftSection({ g, showLocation, defaultOpen }: { g: BillShiftGroup; showLocation: boolean; defaultOpen: boolean }) {
  const [open, setOpen] = useState(defaultOpen);
  const st = g.stats;
  return (
    <div
      style={{
        border: '1px solid var(--border-subtle)',
        borderRadius: 'var(--radius-lg)',
        overflow: 'hidden',
        background: 'var(--surface-tint)',
      }}
    >
      <button
        type="button"
        aria-expanded={open}
        onClick={() => setOpen((o) => !o)}
        style={{
          width: '100%',
          textAlign: 'left',
          font: 'inherit',
          color: 'var(--text)',
          border: 0,
          borderBottom: open ? '1px solid var(--border-rule)' : '0',
          display: 'flex',
          flexWrap: 'wrap',
          gap: 12,
          alignItems: 'center',
          padding: '12px 14px',
          cursor: 'pointer',
          background: 'var(--surface)',
        }}
      >
        {open ? (
          <DownOutlined style={{ color: 'var(--text-muted)', fontSize: 12 }} />
        ) : (
          <RightOutlined style={{ color: 'var(--text-muted)', fontSize: 12 }} />
        )}
        <span style={{ flex: '1 1 240px', minWidth: 0, display: 'block' }}>
          <span style={{ display: 'block', fontWeight: 700 }}>
            {g.label}
            {showLocation && g.warehouseName && <Tag style={{ marginLeft: 8 }}>{g.warehouseName}</Tag>}
            {g.status === 'OPEN' && <Tag color="green">Đang trực</Tag>}
          </span>
          <span style={{ display: 'block', fontSize: 13, color: 'var(--text-muted)', marginTop: 2 }}>
            {g.leadName && (
              <>
                <StarFilled style={{ color: 'var(--warn)', fontSize: 12 }} /> {g.leadName}
              </>
            )}
            {g.members.length > 1 && <> · {g.members.filter((m) => m !== g.leadName).join(', ')}</>}
          </span>
        </span>
        <Space size={6} wrap>
          <Tag color="blue" className="num">
            {st.bills} bill · {money(st.billAmount)}
          </Tag>
          {g.shiftId && (
            <Tag className="num">
              {st.transferOrders} đơn CK · {money(st.transferAmount)}
            </Tag>
          )}
          {st.missingBills > 0 ? (
            <Tag color="orange" className="num">
              {st.missingBills} đơn thiếu bill
            </Tag>
          ) : (
            g.shiftId && st.transferOrders > 0 && <Tag color="green">Đủ bill</Tag>
          )}
        </Space>
      </button>
      {open && (
        <div style={{ padding: 12 }}>
          {g.shiftId && (
            <div style={{ display: 'flex', justifyContent: 'flex-end', marginBottom: 10 }}>
              <Link to={`/shifts/${g.shiftId}`} style={{ fontSize: 13, fontWeight: 700 }}>
                Chi tiết ca →
              </Link>
            </div>
          )}
          {g.bills.length ? (
            <div
              style={{
                display: 'grid',
                gridTemplateColumns: 'repeat(auto-fill, minmax(300px, 1fr))',
                gap: 10,
              }}
            >
              {g.bills.map((b) => (
                <BillCard key={b.billId} b={b} showLocation={showLocation && !g.warehouseName} />
              ))}
            </div>
          ) : (
            <div style={{ color: 'var(--text-muted)', fontSize: 13 }}>Ca này chưa có bill nào</div>
          )}
        </div>
      )}
    </div>
  );
}

export default function BillsPage() {
  const { message } = App.useApp();
  const [location, setLocation] = useState<LocationKey>('ALL');
  const [range, setRange] = useState<[Dayjs, Dayjs]>(() => [dayjs().subtract(6, 'day'), dayjs()]);
  const [view, setView] = useState<'tree' | 'table'>('tree');
  const [exporting, setExporting] = useState(false);
  const { data: overview = [] } = useOverview();

  const warehouseId = location === 'ALL' ? undefined : location;
  const params = { warehouseId, from: range[0].startOf('day').toISOString(), to: range[1].endOf('day').toISOString() };
  const { data: days = [], isFetching, isError, error } = useQuery({
    queryKey: ['bills', 'tree', params],
    queryFn: () => get<BillDayGroup[]>('/bills/tree', params),
  });

  // Bảng tổng: Ngày → Ca → Bill
  const flat = useMemo(
    () =>
      days.flatMap((d) =>
        d.shifts.flatMap((s) => s.bills.map((b) => ({ ...b, day: d.date, shiftLabel: s.label, leadName: s.leadName }))),
      ),
    [days],
  );
  const totals = { bills: days.reduce((s, d) => s + d.bills, 0), amount: days.reduce((s, d) => s + d.amount, 0) };
  const missing = days.reduce((s, d) => s + d.shifts.reduce((x, g) => x + g.stats.missingBills, 0), 0);

  const [openDays, setOpenDays] = useState<Record<string, boolean>>({});
  useEffect(() => setOpenDays({}), [location]);
  const isDayOpen = (date: string, i: number) => openDays[date] ?? i === 0;

  const exportExcel = async () => {
    setExporting(true);
    try {
      const target = overview.find((o) => o.warehouseId === location);
      const name = location === 'ALL' ? 'tat-ca' : (locDisplayCode(target) || 'diem').toLowerCase();
      await downloadFile('/bills/export.xlsx', params, `bill-${name}-${range[0].format('DDMM')}-${range[1].format('DDMM')}.xlsx`);
    } catch (e) {
      message.error(errorMessage(e));
    } finally {
      setExporting(false);
    }
  };

  const activeLoc = location === 'ALL' ? undefined : overview.find((o) => o.warehouseId === location);
  const locName = location === 'ALL' ? 'tất cả điểm' : locDisplayName(activeLoc);

  return (
    <>
      <div className="page-header">
        <div>
          <h1 className="page-title">Bill chuyển khoản</h1>
          <div style={{ fontSize: 12, color: 'var(--text-muted)', marginTop: 2 }}>
            Chọn điểm bán → xem theo từng ngày → từng ca trực → từng bill. Số trên block là của hôm nay.
          </div>
        </div>
      </div>

      <LocationBlocks
        selected={location}
        onSelect={setLocation}
        items={[
          {
            key: 'ALL',
            title: 'Tất cả điểm',
            subtitle: 'Hôm nay',
            lines: [
              <>
                <b>{overview.reduce((s, o) => s + o.stats.bills, 0)}</b> bill · CK <b>{money(overview.reduce((s, o) => s + o.stats.transfer, 0))}</b>
              </>,
            ],
          },
          ...overview.map((o) => ({
            key: o.warehouseId,
            title: locDisplayName(o),
            subtitle: o.address,
            tone: locToneOf(o),
            badge: o.stats.transferMissingBills ? <Tag color="orange">{o.stats.transferMissingBills} thiếu bill</Tag> : undefined,
            lines: [
              <>
                <b>{o.stats.bills}</b> bill hôm nay
              </>,
              <>
                Chuyển khoản <b>{money(o.stats.transfer)}</b>
              </>,
            ],
          })),
        ]}
      />

      <Card style={{ marginTop: 16 }} styles={{ body: { padding: 16 } }}>
        <Row justify="space-between" align="middle" style={{ gap: 12 }}>
          <Space wrap>
            <DatePicker.RangePicker
              value={range}
              onChange={(v) => v?.[0] && v[1] && setRange([v[0], v[1]])}
              format="DD/MM/YYYY"
              allowClear={false}
              presets={[
                { label: 'Hôm nay', value: [dayjs(), dayjs()] },
                { label: '7 ngày', value: [dayjs().subtract(6, 'day'), dayjs()] },
                { label: '30 ngày', value: [dayjs().subtract(29, 'day'), dayjs()] },
              ]}
            />
            <Segmented
              value={view}
              onChange={(v) => setView(v as 'tree' | 'table')}
              options={[
                { label: 'Theo ngày & ca', value: 'tree' },
                { label: 'Bảng tổng', value: 'table' },
              ]}
            />
          </Space>
          <Space wrap>
            <span className="num">
              <b>{totals.bills}</b> bill · <b className="font-display" style={{ color: BRAND_TEXT }}>{money(totals.amount)}</b>
              {missing > 0 && <span style={{ color: 'var(--warn)', fontWeight: 600 }}> · {missing} đơn CK thiếu bill</span>}
            </span>
            <Button loading={exporting} onClick={exportExcel}>
              Xuất Excel
            </Button>
          </Space>
        </Row>
      </Card>

      <Spin spinning={isFetching}>
        {isError ? (
          <Alert style={{ marginTop: 16 }} type="error" showIcon message="Không tải được danh sách bill" description={errorMessage(error)} />
        ) : !days.length ? (
          <Card style={{ marginTop: 16 }}>
            <Empty description={`Chưa có bill nào tại ${locName} trong khoảng này`} />
          </Card>
        ) : view === 'tree' ? (
          <Space direction="vertical" size={16} style={{ width: '100%', marginTop: 16 }}>
            {days.map((d, i) => {
              const open = isDayOpen(d.date, i);
              return (
                <Card
                  key={d.date}
                  styles={{ body: { padding: open ? 16 : 0 } }}
                  title={
                    <button
                      type="button"
                      aria-expanded={open}
                      onClick={() => setOpenDays((s) => ({ ...s, [d.date]: !open }))}
                      style={{
                        display: 'inline-flex',
                        alignItems: 'center',
                        gap: 8,
                        background: 'none',
                        border: 0,
                        padding: 0,
                        font: 'inherit',
                        fontWeight: 700,
                        color: 'var(--text)',
                        cursor: 'pointer',
                      }}
                    >
                      {open ? (
                        <DownOutlined style={{ fontSize: 12, color: 'var(--text-muted)' }} />
                      ) : (
                        <RightOutlined style={{ fontSize: 12, color: 'var(--text-muted)' }} />
                      )}
                      <span>{dayTitle(d.date)}</span>
                    </button>
                  }
                  extra={
                    <span className="num" style={{ fontSize: 13, color: 'var(--text-muted)' }}>
                      {d.shifts.filter((s) => s.shiftId).length} ca · {d.bills} bill · <b className="font-display" style={{ color: BRAND_TEXT }}>{money(d.amount)}</b>
                    </span>
                  }
                >
                  {open && (
                    <Space direction="vertical" size={10} style={{ width: '100%' }}>
                      {d.shifts.map((g, gi) => (
                        <ShiftSection key={`${g.shiftId ?? 'none'}-${gi}`} g={g} showLocation={location === 'ALL'} defaultOpen={i === 0} />
                      ))}
                    </Space>
                  )}
                </Card>
              );
            })}
          </Space>
        ) : (
          <Card style={{ marginTop: 16 }}>
            <Table
              rowKey="billId"
              size="small"
              dataSource={flat}
              scroll={{ x: 1100 }}
              pagination={{ pageSize: 50, hideOnSinglePage: true }}
              columns={[
                { title: 'Ngày', dataIndex: 'day', render: (v) => <span className="num">{dayjs(v).format('DD/MM')}</span>, width: 70 },
                { title: 'Ca', dataIndex: 'shiftLabel', width: 170 },
                ...(location === 'ALL' ? [{ title: 'Điểm', dataIndex: 'warehouseName', width: 150 }] : []),
                { title: 'Ảnh', dataIndex: 'billId', render: (id: number) => <BillImage billId={id} size={40} />, width: 60 },
                { title: 'Giờ bill', dataIndex: 'billAt', render: (v: string) => <span className="num">{time(v)}</span>, width: 75 },
                { title: 'Người bán', dataIndex: 'sellerName', width: 150 },
                { title: 'Khách', dataIndex: 'customerName', width: 140 },
                { title: 'Nội dung', dataIndex: 'itemsSummary' },
                {
                  title: 'Số tiền',
                  dataIndex: 'amount',
                  align: 'right' as const,
                  render: (v: number) => <b className="num">{money(v)}</b>,
                  width: 115,
                },
                { title: 'Mã', dataIndex: 'code', render: (v: string) => <Typography.Text code className="num">{v}</Typography.Text>, width: 110 },
              ]}
            />
          </Card>
        )}
      </Spin>
    </>
  );
}
