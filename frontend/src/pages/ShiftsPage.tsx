import { LoginOutlined, PlusOutlined, TeamOutlined, UserOutlined } from '@ant-design/icons';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import {
  Alert,
  App,
  Button,
  Card,
  Col,
  Divider,
  Empty,
  Form,
  Input,
  InputNumber,
  Modal,
  Row,
  Select,
  Space,
  Table,
  Tag,
  Typography,
} from 'antd';
import { useEffect, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { errorMessage, get, post } from '../api/client';
import type { Discrepancy, Paginated, Shift, ShiftStatus } from '../api/types';
import StockCheckTable, { checksPayload, type CheckValues } from '../components/StockCheckTable';
import { useAuth } from '../hooks/auth';
import { useCurrentShifts, useStocks, useUserOptions, useWarehouses } from '../hooks/queries';
import { dateTime, money, moneyInput } from '../utils/format';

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

function OpenShiftModal({ open, onClose }: { open: boolean; onClose: () => void }) {
  const { message, modal } = App.useApp();
  const qc = useQueryClient();
  const navigate = useNavigate();
  const { user } = useAuth();
  const [form] = Form.useForm();
  const [submitting, setSubmitting] = useState(false);
  const warehouseId: number | undefined = Form.useWatch('warehouseId', form);
  const { data: warehouses = [] } = useWarehouses();
  const { data: users = [] } = useUserOptions();
  const { data: stocks = [] } = useStocks(warehouseId);
  const [checks, setChecks] = useState<CheckValues>({});

  const { data: handover } = useQuery({
    queryKey: ['shift-handover', warehouseId],
    queryFn: () =>
      get<{ openShiftId: number | null; previousShift: Shift | null; suggestedOpeningCash: number }>('/shifts/handover', { warehouseId }),
    enabled: !!warehouseId && open,
  });

  useEffect(() => {
    if (handover) form.setFieldValue('openingCash', handover.suggestedOpeningCash);
  }, [handover, form]);

  // Mặc định "thực tế = hệ thống", người trực chỉ sửa dòng bị lệch
  useEffect(() => {
    setChecks(Object.fromEntries(stocks.map((s) => [s.productId, s.quantity])));
  }, [stocks]);

  const submit = async () => {
    const v = await form.validateFields();
    setSubmitting(true);
    try {
      const res = await post<{ id: number; discrepancies: Discrepancy[] }>('/shifts', {
        warehouseId: v.warehouseId,
        openingCash: v.openingCash ?? 0,
        openingNote: v.openingNote?.trim() || undefined,
        memberIds: v.memberIds ?? [],
        stockChecks: checksPayload(checks),
      });
      qc.invalidateQueries({ queryKey: ['shifts'] });
      onClose();
      form.resetFields();
      if (res.discrepancies.length) {
        modal.warning({
          title: 'Có chênh lệch hàng tồn đầu ca',
          content: (
            <>
              <DiscrepancyAlert items={res.discrepancies} title="Đã ghi nhận chênh lệch" />
              <p style={{ marginTop: 12 }}>
                <b>Hãy báo ngay lên group nhân sự</b> để xử lý.
              </p>
            </>
          ),
        });
      } else {
        message.success('Đã mở ca');
      }
      navigate(`/shifts/${res.id}`);
    } catch (e) {
      message.error(errorMessage(e));
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <Modal title="Mở ca trực" open={open} onCancel={onClose} onOk={submit} okText="Mở ca" confirmLoading={submitting} width={640} destroyOnHidden>
      <Form form={form} layout="vertical">
        <Form.Item name="warehouseId" label="Điểm bán" rules={[{ required: true, message: 'Chọn điểm bán' }]}>
          <Select options={warehouses.filter((w) => w.isSalesPoint).map((w) => ({ value: w.id, label: w.name }))} />
        </Form.Item>
        {handover?.openShiftId && (
          <Alert type="error" showIcon style={{ marginBottom: 16 }} message={`Điểm này đang có ca #${handover.openShiftId} chưa kết thúc.`} />
        )}
        {handover?.previousShift && (
          <Typography.Paragraph type="secondary">
            Ca trước: #{handover.previousShift.id} – trưởng ca {handover.previousShift.lead.fullName}, kết lúc{' '}
            {dateTime(handover.previousShift.closedAt)}, tiền mặt bàn giao <b>{money(handover.previousShift.closingCashCounted)}</b>
            {handover.previousShift.closingNote && <> – “{handover.previousShift.closingNote}”</>}
          </Typography.Paragraph>
        )}
        <Form.Item name="openingCash" label="Tiền mặt nhận bàn giao (đếm thực tế)" rules={[{ required: true }]}>
          <InputNumber style={{ width: '100%' }} min={0} step={10000} inputMode="numeric" {...moneyInput} addonAfter="đ" />
        </Form.Item>
        <Form.Item name="memberIds" label={<><TeamOutlined />&nbsp;Thành viên trong ca (ngoài bạn – trưởng ca)</>}>
          <Select
            mode="multiple"
            showSearch
            optionFilterProp="label"
            options={users.filter((u) => u.id !== user?.id).map((u) => ({ value: u.id, label: `${u.fullName} (${u.username})` }))}
          />
        </Form.Item>
        <Form.Item name="openingNote" label="Ghi chú bàn giao">
          <Input.TextArea autoSize={{ minRows: 1, maxRows: 4 }} maxLength={1000} />
        </Form.Item>
      </Form>
      {warehouseId && (
        <>
          <Divider orientation="left" plain>
            Kiểm đếm hàng đầu ca
          </Divider>
          <Typography.Paragraph type="secondary" style={{ fontSize: 12 }}>
            Đếm thực tế và sửa số nếu khác hệ thống. Chênh lệch sẽ được ghi nhận để admin xử lý.
          </Typography.Paragraph>
          <StockCheckTable rows={stocks} values={checks} onChange={setChecks} />
        </>
      )}
    </Modal>
  );
}

export default function ShiftsPage() {
  const { user } = useAuth();
  const { message } = App.useApp();
  const qc = useQueryClient();
  const [joining, setJoining] = useState<number | null>(null);
  const join = async (id: number) => {
    setJoining(id);
    try {
      await post(`/shifts/${id}/join`);
      message.success(`Đã vào ca #${id}`);
      qc.invalidateQueries({ queryKey: ['shifts'] });
    } catch (e) {
      message.error(errorMessage(e));
    } finally {
      setJoining(null);
    }
  };
  const { data: current = [], isLoading } = useCurrentShifts();
  const { data: warehouses = [] } = useWarehouses();
  const [openModal, setOpenModal] = useState(false);
  const [page, setPage] = useState(1);
  const [warehouseId, setWarehouseId] = useState<number>();
  const [status, setStatus] = useState<ShiftStatus>();

  const params = { page, pageSize: 15, warehouseId, status };
  const { data: history, isFetching } = useQuery({
    queryKey: ['shifts', 'list', params],
    queryFn: () => get<Paginated<Shift>>('/shifts', params),
    placeholderData: (p) => p,
  });

  return (
    <>
      <Row justify="space-between" align="middle" style={{ marginBottom: 16 }}>
        <Typography.Title level={4} style={{ margin: 0 }}>
          Ca trực
        </Typography.Title>
        <Button type="primary" icon={<PlusOutlined />} onClick={() => setOpenModal(true)}>
          Mở ca
        </Button>
      </Row>

      <Typography.Title level={5}>Đang mở</Typography.Title>
      {isLoading ? (
        <Card loading />
      ) : current.length === 0 ? (
        <Card>
          <Empty description="Chưa có ca nào đang mở" />
        </Card>
      ) : (
        <Row gutter={[16, 16]}>
          {current.map((s) => {
            const mine = s.members.some((m) => m.userId === user?.id);
            return (
              <Col xs={24} md={12} xl={8} key={s.id}>
                <Card
                  title={s.warehouse.name}
                  extra={<Link to={`/shifts/${s.id}`}>Chi tiết</Link>}
                  style={mine ? { borderColor: '#b5203a' } : undefined}
                >
                  <Space direction="vertical" size={4}>
                    <span>
                      <UserOutlined /> Trưởng ca: <b>{s.lead.fullName}</b>
                    </span>
                    <span>Mở lúc {dateTime(s.openedAt)}</span>
                    <div>
                      {s.members.map((m) => (
                        <Tag key={m.userId} color={m.userId === user?.id ? 'red' : undefined}>
                          {m.user.fullName}
                        </Tag>
                      ))}
                    </div>
                    {!mine && (
                      <Button type="primary" icon={<LoginOutlined />} loading={joining === s.id} onClick={() => join(s.id)}>
                        Vào ca
                      </Button>
                    )}
                  </Space>
                </Card>
              </Col>
            );
          })}
        </Row>
      )}

      <Typography.Title level={5} style={{ marginTop: 24 }}>
        Lịch sử ca
      </Typography.Title>
      <Card>
        <Space wrap style={{ marginBottom: 12 }}>
          <Select
            allowClear
            placeholder="Điểm bán"
            style={{ width: 220 }}
            value={warehouseId}
            onChange={(v) => {
              setWarehouseId(v);
              setPage(1);
            }}
            options={warehouses.filter((w) => w.isSalesPoint).map((w) => ({ value: w.id, label: w.name }))}
          />
          <Select
            allowClear
            placeholder="Trạng thái"
            style={{ width: 140 }}
            value={status}
            onChange={(v) => {
              setStatus(v);
              setPage(1);
            }}
            options={[
              { value: 'OPEN', label: 'Đang mở' },
              { value: 'CLOSED', label: 'Đã kết' },
            ]}
          />
        </Space>
        <Table<Shift>
          rowKey="id"
          size="middle"
          loading={isFetching}
          dataSource={history?.items}
          scroll={{ x: 700 }}
          pagination={{ current: page, pageSize: 15, total: history?.total, onChange: setPage }}
          columns={[
            { title: '#', dataIndex: 'id', render: (id) => <Link to={`/shifts/${id}`}>#{id}</Link> },
            { title: 'Điểm bán', dataIndex: ['warehouse', 'name'] },
            { title: 'Trưởng ca', dataIndex: ['lead', 'fullName'] },
            { title: 'Mở', dataIndex: 'openedAt', render: dateTime },
            { title: 'Kết', dataIndex: 'closedAt', render: dateTime },
            {
              title: 'Trạng thái',
              dataIndex: 'status',
              render: (v: ShiftStatus) => (v === 'OPEN' ? <Tag color="processing">Đang mở</Tag> : <Tag>Đã kết</Tag>),
            },
            { title: 'Tiền mặt bàn giao', dataIndex: 'closingCashCounted', align: 'right', render: (v) => (v === null ? '—' : money(v)) },
          ]}
        />
      </Card>

      <OpenShiftModal open={openModal} onClose={() => setOpenModal(false)} />
    </>
  );
}
