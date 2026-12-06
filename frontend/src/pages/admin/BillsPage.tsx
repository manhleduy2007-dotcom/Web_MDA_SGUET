import {
  CalendarOutlined,
  DownloadOutlined,
  DownOutlined,
  FileImageOutlined,
  RightOutlined,
  StarFilled,
  TeamOutlined,
  WarningFilled,
} from '@ant-design/icons';
import { useQuery } from '@tanstack/react-query';
import { Alert, App, Button, Card, DatePicker, Empty, Row, Segmented, Space, Spin, Table, Tag, Typography } from 'antd';
import dayjs, { type Dayjs } from '../../utils/dayjs';
import { useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { errorMessage, get } from '../../api/client';
import type { BillDayGroup, BillRow, BillShiftGroup } from '../../api/types';
import BillImage from '../../components/BillImage';
import LocationBlocks, { type LocationKey } from '../../components/LocationBlocks';
import { useOverview } from '../../hooks/queries';
import { downloadFile } from '../../utils/files';
import { money, time } from '../../utils/format';

const BRAND = 'var(--brand)';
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
    <div style={{ display: 'flex', gap: 12, border: '1px solid #f0e6e6', borderRadius: 12, padding: 10, background: '#fff', height: '100%' }}>
      <BillImage billId={b.billId} size={84} />
      <div style={{ flex: 1, minWidth: 0 }}>
        <div style={{ fontWeight: 600 }}>
          {b.sellerName}
          <Typography.Text type="secondary" style={{ fontWeight: 400 }}>
            {' '}
            · {b.kind === 'ORDER' ? 'bán cho' : 'nhận từ'} {b.customerName}
          </Typography.Text>
        </div>
        <div style={{ fontSize: 13, color: '#444' }}>{b.itemsSummary}</div>
        <div style={{ fontWeight: 700, color: BRAND }}>{money(b.amount)}</div>
        <Space size={4} wrap style={{ fontSize: 12, color: 'var(--text-muted)' }}>
          <span>Bill lúc {time(b.billAt)}</span>
          <Typography.Text code style={{ fontSize: 11 }}>
            {b.code}
          </Typography.Text>
          {b.kind === 'DONATION' && <Tag color="purple">Quyên góp</Tag>}
          {showLocation && b.warehouseName && <Tag>{b.warehouseName}</Tag>}
          {b.status !== 'PAID' && b.status !== 'CONFIRMED' && <Tag color={STATUS[b.status]?.color}>{STATUS[b.status]?.label}</Tag>}
        </Space>
      </div>
    </div>
  );
}

function ShiftSection({ g, showLocation, defaultOpen }: { g: BillShiftGroup; showLocation: boolean; defaultOpen: boolean }) {
  const [open, setOpen] = useState(defaultOpen);
  const st = g.stats;
  return (
    <div style={{ border: '1px solid #f0f0f0', borderRadius: 12, overflow: 'hidden', background: '#fcfbfb' }}>
      <div
        role="button"
        tabIndex={0}
        onClick={() => setOpen((o) => !o)}
        onKeyDown={(e) => (e.key === 'Enter' || e.key === ' ') && setOpen((o) => !o)}
        style={{ display: 'flex', flexWrap: 'wrap', gap: 12, alignItems: 'center', padding: '12px 14px', cursor: 'pointer', background: '#fff' }}
      >
        {open ? <DownOutlined style={{ color: 'var(--text-muted)' }} /> : <RightOutlined style={{ color: 'var(--text-muted)' }} />}
        <div style={{ flex: '1 1 240px', minWidth: 0 }}>
          <div style={{ fontWeight: 700 }}>
            {g.label}
            {showLocation && g.warehouseName && <Tag style={{ marginLeft: 8 }}>{g.warehouseName}</Tag>}
            {g.status === 'OPEN' && <Tag color="green">Đang trực</Tag>}
          </div>
          <div style={{ fontSize: 13, color: '#666' }}>
            {g.leadName && (
              <>
                <StarFilled style={{ color: '#faad14' }} /> {g.leadName}
              </>
            )}
            {g.members.length > 1 && (
              <>
                {' '}
                · <TeamOutlined /> {g.members.filter((m) => m !== g.leadName).join(', ')}
              </>
            )}
            {g.shiftId && (
              <>
                {' '}
                ·{' '}
                <Link to={`/shifts/${g.shiftId}`} onClick={(e) => e.stopPropagation()}>
                  Chi tiết ca
                </Link>
              </>
            )}
          </div>
        </div>
        <Space size={6} wrap>
          <Tag icon={<FileImageOutlined />} color="blue">
            {st.bills} bill · {money(st.billAmount)}
          </Tag>
          {g.shiftId && (
            <Tag>
              {st.transferOrders} đơn CK · {money(st.transferAmount)}
            </Tag>
          )}
          {st.missingBills > 0 ? (
            <Tag icon={<WarningFilled />} color="orange">
              {st.missingBills} đơn thiếu bill
            </Tag>
          ) : (
            g.shiftId && st.transferOrders > 0 && <Tag color="green">Đủ bill ✓</Tag>
          )}
        </Space>
      </div>
      {open && (
        <div style={{ padding: 12 }}>
          {g.bills.length ? (
            <Row gutter={[10, 10]}>
              {g.bills.map((b) => (
                <div key={b.billId} style={{ width: '100%', maxWidth: 420, padding: 5, flex: '1 1 320px' }}>
                  <BillCard b={b} showLocation={showLocation && !g.warehouseName} />
                </div>
              ))}
            </Row>
          ) : (
            <Typography.Text type="secondary">Ca này chưa có bill nào</Typography.Text>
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
      const name = location === 'ALL' ? 'tat-ca' : (overview.find((o) => o.warehouseId === location)?.code ?? 'diem').toLowerCase();
      await downloadFile('/bills/export.xlsx', params, `bill-${name}-${range[0].format('DDMM')}-${range[1].format('DDMM')}.xlsx`);
    } catch (e) {
      message.error(errorMessage(e));
    } finally {
      setExporting(false);
    }
  };

  const locName = location === 'ALL' ? 'tất cả điểm' : overview.find((o) => o.warehouseId === location)?.name;

  return (
    <>
      <Typography.Title level={4} style={{ margin: 0 }}>
        Bill chuyển khoản
      </Typography.Title>
      <Typography.Text type="secondary" style={{ fontSize: 12, display: 'block', marginBottom: 12 }}>
        Chọn điểm bán → xem theo từng ngày → từng ca trực → từng bill. Số trên block là của hôm nay.
      </Typography.Text>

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
            title: o.name,
            subtitle: o.address,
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
            <Typography.Text>
              <b>{totals.bills}</b> bill · <b style={{ color: BRAND }}>{money(totals.amount)}</b>
              {missing > 0 && <Typography.Text type="warning"> · {missing} đơn CK thiếu bill</Typography.Text>}
            </Typography.Text>
            <Button icon={<DownloadOutlined />} loading={exporting} onClick={exportExcel}>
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
                  styles={{ body: { padding: open ? 16 : 0 }, header: { cursor: 'pointer' } }}
                  title={
                    <div onClick={() => setOpenDays((s) => ({ ...s, [d.date]: !open }))} style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
                      {open ? <DownOutlined /> : <RightOutlined />}
                      <CalendarOutlined style={{ color: BRAND }} />
                      {dayTitle(d.date)}
                    </div>
                  }
                  extra={
                    <Typography.Text type="secondary">
                      {d.shifts.filter((s) => s.shiftId).length} ca · {d.bills} bill · <b style={{ color: BRAND }}>{money(d.amount)}</b>
                    </Typography.Text>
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
                { title: 'Ngày', dataIndex: 'day', render: (v) => dayjs(v).format('DD/MM'), width: 70 },
                { title: 'Ca', dataIndex: 'shiftLabel', width: 170 },
                ...(location === 'ALL' ? [{ title: 'Điểm', dataIndex: 'warehouseName', width: 150 }] : []),
                { title: 'Ảnh', dataIndex: 'billId', render: (id: number) => <BillImage billId={id} size={40} />, width: 60 },
                { title: 'Giờ bill', dataIndex: 'billAt', render: time, width: 70 },
                { title: 'Người bán', dataIndex: 'sellerName', width: 150 },
                { title: 'Khách', dataIndex: 'customerName', width: 140 },
                { title: 'Nội dung', dataIndex: 'itemsSummary' },
                { title: 'Số tiền', dataIndex: 'amount', align: 'right' as const, render: (v: number) => <b>{money(v)}</b>, width: 110 },
                { title: 'Mã', dataIndex: 'code', render: (v: string) => <Typography.Text code>{v}</Typography.Text>, width: 110 },
              ]}
            />
          </Card>
        )}
      </Spin>
    </>
  );
}
