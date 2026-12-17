import { BankOutlined, CheckCircleFilled, LeftOutlined, LinkOutlined, ReloadOutlined, RightOutlined, WarningFilled } from '@ant-design/icons';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { Alert, App, Button, Card, DatePicker, Empty, Input, Modal, Segmented, Space, Table, Tag, Typography } from 'antd';
import { useMemo, useState } from 'react';
import { errorMessage, get, post } from '../../api/client';
import dayjs, { type Dayjs } from '../../utils/dayjs';
import { money, time } from '../../utils/format';

interface BankTx {
  id: number;
  provider: string;
  amount: number;
  content: string;
  code: string | null;
  result: string | null;
  bankRef: string | null;
  at: string;
  orderId: number | null;
  orderTotal: number | null;
  orderStatus: string | null;
  sellerName: string | null;
}
interface BankDay {
  items: BankTx[];
  total: number;
  count: number;
  matched: number;
  matchedAmount: number;
  /** Đã giao hàng / xác nhận theo bill nhưng ngân hàng chưa báo tiền về */
  awaiting?: AwaitingItem[];
}
interface AwaitingItem {
  kind: 'ORDER' | 'DONATION';
  id: number;
  code: string;
  amount: number;
  at: string;
  name: string;
  sellerName: string;
}

type Kind = 'matched' | 'unmatched' | 'test';
const kindOf = (t: BankTx): Kind => (t.result?.startsWith('MATCHED') ? 'matched' : t.result === 'SIMULATED' ? 'test' : 'unmatched');

/** Lý do "chưa khớp" bằng lời */
function reason(t: BankTx) {
  const r = t.result ?? '';
  if (r.startsWith('UNDERPAID')) {
    const [got, need] = r.split(':')[1]?.split('/') ?? [];
    return `Chuyển thiếu: ${money(Number(got))} / đơn ${money(Number(need))}`;
  }
  if (r === 'NO_CODE') return 'Nội dung không có mã đơn';
  if (r === 'ORDER_NOT_FOUND' || r === 'DONATION_NOT_FOUND') return `Không có đơn ${t.code} (có thể đã bị bỏ)`;
  if (r.startsWith('ORDER_PAID') || r.startsWith('DONATION_CONFIRMED')) return 'Đơn đã nhận đủ tiền trước đó – khách chuyển 2 lần, cần hoàn lại';
  if (r.startsWith('ORDER_CANCELLED')) return 'Đơn đã huỷ – cần hoàn tiền / chuyển quỹ';
  if (r === 'ORDER_NOT_TRANSFER') return 'Đơn tiền mặt nhưng khách lại chuyển khoản';
  return r || '—';
}

/**
 * Tiền về tài khoản ngân hàng của CLB (GPM Pay báo về): lead tài chính xem qua tài khoản admin,
 * không ai phải đăng nhập app ngân hàng. Khoản chưa khớp → khớp tay vào đơn đang chờ.
 */
export default function BankPage() {
  const { message } = App.useApp();
  const qc = useQueryClient();
  const [day, setDay] = useState<Dayjs>(() => dayjs());
  const [filter, setFilter] = useState<'ALL' | Kind>('ALL');
  const [matching, setMatching] = useState<BankTx | null>(null);
  const [code, setCode] = useState('');
  const [busy, setBusy] = useState(false);
  const date = day.format('YYYY-MM-DD');
  const isToday = day.isSame(dayjs(), 'day');

  const { data, isLoading } = useQuery({
    queryKey: ['bank', date],
    queryFn: () => get<BankDay>(`/payments/bank?date=${date}`),
  });
  const items = useMemo(() => (data?.items ?? []).filter((t) => filter === 'ALL' || kindOf(t) === filter), [data, filter]);
  const unmatched = (data?.items ?? []).filter((t) => kindOf(t) === 'unmatched');
  const awaiting = data?.awaiting ?? [];

  const doMatch = async () => {
    if (!matching) return;
    setBusy(true);
    try {
      await post(`/payments/bank/${matching.id}/match`, { code });
      message.success(`Đã khớp ${money(matching.amount)} vào ${code.toUpperCase()}`);
      setMatching(null);
      qc.invalidateQueries({ queryKey: ['bank'] });
      qc.invalidateQueries({ queryKey: ['orders'] });
    } catch (e) {
      message.error(errorMessage(e));
    } finally {
      setBusy(false);
    }
  };

  return (
    <>
      <Typography.Title level={4} className="page-title">
        <BankOutlined /> Tiền về tài khoản
      </Typography.Title>
      <Typography.Paragraph type="secondary" style={{ marginTop: -8 }}>
        Mọi khoản tiền vào tài khoản ngân hàng của CLB (BIDV / MB – GPM Pay báo về theo thời gian thực). Khớp mã đơn + đủ tiền thì đơn tự chuyển “Đã nhận”.
      </Typography.Paragraph>

      <Card styles={{ body: { padding: 12 } }} style={{ marginBottom: 12 }}>
        <Space wrap>
          <Space.Compact>
            <Button icon={<LeftOutlined />} onClick={() => setDay((d) => d.subtract(1, 'day'))} aria-label="Ngày trước" />
            <DatePicker value={day} onChange={(v) => v && setDay(v)} format="dd DD/MM/YYYY" allowClear={false} style={{ width: 160 }} />
            <Button icon={<RightOutlined />} onClick={() => setDay((d) => d.add(1, 'day'))} aria-label="Ngày sau" />
          </Space.Compact>
          {!isToday && <Button onClick={() => setDay(dayjs())}>Hôm nay</Button>}
          <Button icon={<ReloadOutlined />} onClick={() => qc.invalidateQueries({ queryKey: ['bank'] })} aria-label="Tải lại" />
        </Space>
        <div className="bank-sum">
          <div>
            <span>Tiền vào</span>
            <b>{money(data?.total)}</b>
            <small>{data?.count ?? 0} giao dịch</small>
          </div>
          <div className="ok">
            <span>
              <CheckCircleFilled /> Đã khớp đơn
            </span>
            <b>{money(data?.matchedAmount)}</b>
            <small>{data?.matched ?? 0} giao dịch</small>
          </div>
          <div className={unmatched.length ? 'bad' : ''}>
            <span>
              <WarningFilled /> Chưa khớp
            </span>
            <b>{money(unmatched.reduce((a, t) => a + t.amount, 0))}</b>
            <small>{unmatched.length} giao dịch</small>
          </div>
        </div>
      </Card>

      {awaiting.length > 0 && (
        <Card
          size="small"
          className="bank-await"
          title={
            <span style={{ color: 'var(--danger)' }}>
              <WarningFilled /> Đã giao theo bill – chưa thấy tiền về ({awaiting.length} khoản · {money(awaiting.reduce((a, x) => a + x.amount, 0))})
            </span>
          }
        >
          <Typography.Paragraph type="secondary" style={{ fontSize: 12, marginBottom: 8 }}>
            Đơn bán hàng nhân sự chụp bill vì tiền về chậm. Tiền về sau sẽ tự khớp và biến khỏi danh sách này (không tính 2 lần). Cuối ngày vẫn còn ở đây → xem lại bill, liên hệ khách. Quyên góp (quỹ MoMo riêng) không hiện ở đây.
          </Typography.Paragraph>
          <Table<AwaitingItem>
            rowKey={(x) => `${x.kind}${x.id}`}
            size="small"
            dataSource={awaiting}
            pagination={false}
            scroll={{ x: 560 }}
            columns={[
              { title: 'Giờ', dataIndex: 'at', width: 70, render: (v) => time(v) },
              { title: 'Mã', dataIndex: 'code', width: 130, render: (v, x) => <Tag>{x.kind === 'DONATION' ? 'QG ' : ''}{v}</Tag> },
              { title: 'Số tiền', dataIndex: 'amount', align: 'right', width: 110, render: (v) => <b>{money(v)}</b> },
              { title: 'Khách', dataIndex: 'name' },
              { title: 'Người bán', dataIndex: 'sellerName' },
            ]}
          />
        </Card>
      )}

      {unmatched.length > 0 && (
        <Alert
          type="warning"
          showIcon
          style={{ marginBottom: 12 }}
          message={`${unmatched.length} khoản tiền chưa khớp đơn nào`}
          description="Thường do khách ghi sai / thiếu nội dung. Tìm đơn đang “Chờ thanh toán” cùng số tiền, giờ gần nhau rồi bấm “Khớp tay”."
        />
      )}

      <Card styles={{ body: { padding: 0 } }}>
        <div style={{ padding: 12 }}>
          <Segmented
            value={filter}
            onChange={(v) => setFilter(v as typeof filter)}
            options={[
              { label: 'Tất cả', value: 'ALL' },
              { label: 'Đã khớp', value: 'matched' },
              { label: 'Chưa khớp', value: 'unmatched' },
              { label: 'Giao dịch thử', value: 'test' },
            ]}
          />
        </div>
        <Table<BankTx>
          rowKey="id"
          size="middle"
          loading={isLoading}
          dataSource={items}
          pagination={false}
          scroll={{ x: 760 }}
          locale={{ emptyText: <Empty description="Chưa có tiền về trong ngày" /> }}
          columns={[
            { title: 'Giờ', dataIndex: 'at', width: 70, render: (v) => time(v) },
            { title: 'Số tiền', dataIndex: 'amount', align: 'right', width: 120, render: (v) => <b style={{ color: 'var(--ok)' }}>+{money(v)}</b> },
            {
              title: 'Nội dung chuyển khoản',
              dataIndex: 'content',
              render: (v, t) => (
                <>
                  <div style={{ wordBreak: 'break-word' }}>{v}</div>
                  {t.bankRef && <Typography.Text type="secondary" style={{ fontSize: 12 }}>Mã NH: {t.bankRef}</Typography.Text>}
                </>
              ),
            },
            {
              title: 'Khớp',
              width: 260,
              render: (_, t) => {
                const k = kindOf(t);
                if (k === 'matched')
                  return (
                    <>
                      <Tag color="green" icon={<CheckCircleFilled />}>
                        {t.code}
                      </Tag>
                      {t.orderTotal != null && (
                        <div style={{ fontSize: 12 }}>
                          Đơn {money(t.orderTotal)}
                          {t.amount > t.orderTotal && <b style={{ color: 'var(--danger)' }}> · dư {money(t.amount - t.orderTotal)} quyên góp</b>}
                          {t.sellerName && <> · {t.sellerName}</>}
                        </div>
                      )}
                      {t.result?.startsWith('MATCHED_LATE') && (
                        <div style={{ fontSize: 12, color: 'var(--text-muted)' }}>Tiền về sau – đã giao trước theo bill</div>
                      )}
                      {t.result?.includes('khớp tay') && (
                        <Typography.Text type="secondary" style={{ fontSize: 12 }}>{t.result.replace(/^MATCHED(_LATE)? /, '')}</Typography.Text>
                      )}
                    </>
                  );
                if (k === 'test') return <Tag>Giao dịch thử – không tính</Tag>;
                return (
                  <>
                    <Tag color="red">Chưa khớp</Tag>
                    <div style={{ fontSize: 12, color: 'var(--danger)' }}>{reason(t)}</div>
                  </>
                );
              },
            },
            {
              width: 110,
              render: (_, t) =>
                kindOf(t) === 'unmatched' ? (
                  <Button
                    size="small"
                    icon={<LinkOutlined />}
                    onClick={() => {
                      setCode(t.code ?? '');
                      setMatching(t);
                    }}
                  >
                    Khớp tay
                  </Button>
                ) : null,
            },
          ]}
        />
      </Card>

      <Modal
        open={!!matching}
        title={matching ? `Khớp tay ${money(matching.amount)}` : ''}
        okText="Khớp & xác nhận đơn"
        onOk={doMatch}
        confirmLoading={busy}
        okButtonProps={{ disabled: !/MD[AQ][A-Z0-9]{6}/i.test(code.replace(/\s+/g, '')) }}
        onCancel={() => setMatching(null)}
        destroyOnHidden
      >
        {matching && (
          <Space direction="vertical" style={{ width: '100%' }}>
            <Typography.Text type="secondary">Nội dung khách ghi: “{matching.content}”</Typography.Text>
            <Input size="large" placeholder="Mã đơn, vd. MDA4QPMGQ" value={code} onChange={(e) => setCode(e.target.value)} maxLength={20} />
            <Typography.Text type="secondary" style={{ fontSize: 12 }}>
              Đơn đang “Chờ thanh toán”, hoặc đã giao theo bill mà chưa có tiền về; số tiền ≥ tiền đơn. Người bán sẽ nhận thông báo đã nhận tiền.
            </Typography.Text>
          </Space>
        )}
      </Modal>
    </>
  );
}
