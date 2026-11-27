import { useQuery } from '@tanstack/react-query';
import { Card, Col, DatePicker, Empty, Pagination, Row, Segmented, Select, Space, Spin, Tag, Typography } from 'antd';
import type { Dayjs } from 'dayjs';
import { useState } from 'react';
import { Link } from 'react-router-dom';
import { get } from '../../api/client';
import type { BillRow, Paginated } from '../../api/types';
import BillImage from '../../components/BillImage';
import { useUserOptions } from '../../hooks/queries';
import { dateTime, money } from '../../utils/format';

const STATUS: Record<string, { label: string; color: string }> = {
  PAID: { label: 'Đã thanh toán', color: 'green' },
  CONFIRMED: { label: 'Đã nhận', color: 'green' },
  PENDING_PAYMENT: { label: 'Chờ xác nhận', color: 'gold' },
  CANCELLED: { label: 'Đã huỷ', color: 'default' },
};

export default function BillsPage() {
  const [page, setPage] = useState(1);
  const [range, setRange] = useState<[Dayjs, Dayjs] | null>(null);
  const [kind, setKind] = useState<'ALL' | 'ORDER' | 'DONATION'>('ALL');
  const [userId, setUserId] = useState<number>();
  const { data: users = [] } = useUserOptions();

  const params = {
    page,
    pageSize: 24,
    kind: kind === 'ALL' ? undefined : kind,
    userId,
    from: range?.[0].startOf('day').toISOString(),
    to: range?.[1].endOf('day').toISOString(),
  };
  const { data, isFetching } = useQuery({
    queryKey: ['bills', params],
    queryFn: () => get<Paginated<BillRow>>('/bills', params),
    placeholderData: (p) => p,
  });
  const reset = <T,>(fn: (v: T) => void) => (v: T) => {
    fn(v);
    setPage(1);
  };

  return (
    <>
      <Typography.Title level={4} className="page-title">
        Bill chuyển khoản
      </Typography.Title>
      <Card>
        <Space wrap style={{ marginBottom: 16 }}>
          <Segmented
            value={kind}
            onChange={(v) => reset(setKind)(v as typeof kind)}
            options={[
              { label: 'Tất cả', value: 'ALL' },
              { label: 'Đơn hàng', value: 'ORDER' },
              { label: 'Quyên góp', value: 'DONATION' },
            ]}
          />
          <DatePicker.RangePicker value={range} onChange={(v) => reset(setRange)(v as [Dayjs, Dayjs] | null)} format="DD/MM/YYYY" />
          <Select
            allowClear
            showSearch
            optionFilterProp="label"
            placeholder="Người bán"
            style={{ width: 220 }}
            value={userId}
            onChange={reset(setUserId)}
            options={users.map((u) => ({ value: u.id, label: u.fullName }))}
          />
          <Typography.Text type="secondary">{data?.total ?? 0} bill · Xuất Excel ở trang Báo cáo</Typography.Text>
        </Space>

        <Spin spinning={isFetching}>
          {!data?.items.length ? (
            <Empty description="Chưa có bill nào" />
          ) : (
            <Row gutter={[12, 12]}>
              {data.items.map((b) => (
                <Col xs={24} sm={12} lg={8} xxl={6} key={b.billId}>
                  <div style={{ display: 'flex', gap: 12, border: '1px solid #f0e6e6', borderRadius: 12, padding: 10, background: '#fff', height: '100%' }}>
                    <BillImage billId={b.billId} size={96} />
                    <div style={{ flex: 1, minWidth: 0 }}>
                      <div style={{ fontWeight: 600 }}>
                        {b.sellerName}
                        <Typography.Text type="secondary" style={{ fontWeight: 400 }}>
                          {' '}
                          · {b.kind === 'ORDER' ? 'bán cho' : 'nhận từ'} {b.customerName}
                        </Typography.Text>
                      </div>
                      <div style={{ fontSize: 13 }}>{b.itemsSummary}</div>
                      <div style={{ fontWeight: 700, color: '#b5203a' }}>{money(b.amount)}</div>
                      <Typography.Text type="secondary" style={{ fontSize: 12 }}>
                        Bill lúc {dateTime(b.billAt)} · <Typography.Text code style={{ fontSize: 11 }}>{b.code}</Typography.Text>
                        {b.shiftId && (
                          <>
                            {' '}
                            · <Link to={`/shifts/${b.shiftId}`}>Ca #{b.shiftId}</Link>
                          </>
                        )}
                      </Typography.Text>
                      <div style={{ marginTop: 4 }}>
                        <Tag color={STATUS[b.status]?.color}>{STATUS[b.status]?.label ?? b.status}</Tag>
                        {b.kind === 'DONATION' && <Tag color="purple">Quyên góp</Tag>}
                      </div>
                    </div>
                  </div>
                </Col>
              ))}
            </Row>
          )}
        </Spin>
        {(data?.total ?? 0) > 24 && (
          <Pagination style={{ marginTop: 16, textAlign: 'right' }} current={page} pageSize={24} total={data?.total} onChange={setPage} showSizeChanger={false} />
        )}
      </Card>
    </>
  );
}
