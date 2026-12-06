import {
  CalendarOutlined,
  DeleteOutlined,
  EditOutlined,
  LeftOutlined,
  LoginOutlined,
  PlusOutlined,
  RightOutlined,
  StarFilled,
  TeamOutlined,
  ThunderboltOutlined,
} from '@ant-design/icons';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import {
  Alert,
  App,
  Button,
  Card,
  DatePicker,
  Divider,
  Empty,
  Form,
  Input,
  InputNumber,
  Modal,
  Popconfirm,
  Row,
  Select,
  Space,
  Tag,
  TimePicker,
  Typography,
} from 'antd';
import dayjs, { type Dayjs } from '../utils/dayjs';
import { useEffect, useMemo, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { del, errorMessage, get, patch, post } from '../api/client';
import type { Discrepancy, LocationOverview, Paginated, ScheduleView, Shift, ShiftStatus } from '../api/types';
import LocationBlocks, { type LocationKey } from '../components/LocationBlocks';
import StockCheckTable, { checksPayload, type CheckValues } from '../components/StockCheckTable';
import { useAuth } from '../hooks/auth';
import { useOverview, useStocks, useUserOptions, useWarehouses } from '../hooks/queries';
import { dateTime, money, moneyInput } from '../utils/format';
import ResponsiveTable from '../components/ResponsiveTable';

const BRAND = 'var(--brand)';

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

// ---------------- Mở ca / nhận ca ----------------

interface OpenTarget {
  warehouseId?: number;
  schedule?: ScheduleView;
}

function OpenShiftModal({ target, onClose }: { target: OpenTarget | null; onClose: () => void }) {
  const { message, modal } = App.useApp();
  const qc = useQueryClient();
  const navigate = useNavigate();
  const { user } = useAuth();
  const [form] = Form.useForm();
  const [submitting, setSubmitting] = useState(false);
  const open = !!target;
  const schedule = target?.schedule;
  const watchedWh: number | undefined = Form.useWatch('warehouseId', form);
  const warehouseId = schedule?.warehouseId ?? target?.warehouseId ?? watchedWh;
  const { data: warehouses = [] } = useWarehouses();
  const { data: users = [] } = useUserOptions();
  const { data: allStocks = [] } = useStocks(open ? warehouseId : undefined);
  const stocks = useMemo(() => allStocks.filter((s) => s.stocked), [allStocks]);
  const [checks, setChecks] = useState<CheckValues>({});

  const { data: handover } = useQuery({
    queryKey: ['shift-handover', warehouseId],
    queryFn: () => get<{ openShiftId: number | null; previousShift: Shift | null; suggestedOpeningCash: number }>('/shifts/handover', { warehouseId }),
    enabled: !!warehouseId && open,
  });

  useEffect(() => {
    if (open) form.setFieldsValue({ warehouseId: target?.schedule?.warehouseId ?? target?.warehouseId, memberIds: [] });
  }, [open, target, form]);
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
        warehouseId,
        scheduleId: schedule?.id,
        openingCash: v.openingCash ?? 0,
        openingNote: v.openingNote?.trim() || undefined,
        memberIds: v.memberIds ?? [],
        stockChecks: checksPayload(checks),
      });
      qc.invalidateQueries({ queryKey: ['shifts'] });
      qc.invalidateQueries({ queryKey: ['overview'] });
      qc.invalidateQueries({ queryKey: ['schedules'] });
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
        message.success(schedule ? `Đã nhận ${schedule.label}` : 'Đã mở ca');
      }
      navigate(`/shifts/${res.id}`);
    } catch (e) {
      message.error(errorMessage(e));
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <Modal
      title={schedule ? `Nhận ${schedule.label} (${schedule.startTime}–${schedule.endTime}) · ${schedule.warehouseName}` : 'Mở ca ngoài lịch'}
      open={open}
      onCancel={onClose}
      onOk={submit}
      okText={schedule ? 'Nhận ca' : 'Mở ca'}
      confirmLoading={submitting}
      width={640}
      destroyOnHidden
    >
      <Form form={form} layout="vertical">
        {schedule ? (
          <div style={{ background: '#faf7f7', borderRadius: 10, padding: 12, marginBottom: 16 }}>
            <div>
              <StarFilled style={{ color: '#faad14' }} /> Trưởng ca: <b>{schedule.lead?.fullName ?? '(chưa xếp – bạn sẽ là trưởng ca)'}</b>
            </div>
            <div style={{ marginTop: 4 }}>
              <TeamOutlined /> Thành viên: {schedule.members.length ? schedule.members.map((m) => m.fullName).join(', ') : '(chưa xếp)'}
            </div>
            <Typography.Text type="secondary" style={{ fontSize: 12 }}>
              Mọi người trong lịch được tự động vào ca. Ai đến thay thì vào ca bằng nút “Vào ca”.
            </Typography.Text>
          </div>
        ) : (
          <Form.Item name="warehouseId" label="Điểm bán" rules={[{ required: true, message: 'Chọn điểm bán' }]}>
            <Select options={warehouses.filter((w) => w.isSalesPoint).map((w) => ({ value: w.id, label: w.name }))} />
          </Form.Item>
        )}
        {handover?.openShiftId && (
          <Alert type="error" showIcon style={{ marginBottom: 16 }} message={`Điểm này đang có ca #${handover.openShiftId} chưa kết thúc – ca trước phải kết ca trước.`} />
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
        {!schedule && (
          <Form.Item name="memberIds" label={<><TeamOutlined />&nbsp;Thành viên trong ca (ngoài bạn)</>}>
            <Select
              mode="multiple"
              showSearch
              optionFilterProp="label"
              options={users.filter((u) => u.id !== user?.id).map((u) => ({ value: u.id, label: `${u.fullName} (${u.username})` }))}
            />
          </Form.Item>
        )}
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

// ---------------- Xếp ca (admin) ----------------

function ScheduleModal({
  value,
  date,
  warehouseId,
  onClose,
}: {
  value: ScheduleView | 'new' | null;
  date: string;
  warehouseId: number;
  onClose: () => void;
}) {
  const { message } = App.useApp();
  const qc = useQueryClient();
  const { data: users = [] } = useUserOptions();
  const [form] = Form.useForm();
  const [busy, setBusy] = useState(false);
  const leadId: number | undefined = Form.useWatch('leadId', form);

  useEffect(() => {
    if (!value) return;
    if (value === 'new') form.setFieldsValue({ label: '', time: [dayjs('08:00', 'HH:mm'), dayjs('10:00', 'HH:mm')], leadId: undefined, memberIds: [], note: '' });
    else
      form.setFieldsValue({
        label: value.label,
        time: [dayjs(value.startTime, 'HH:mm'), dayjs(value.endTime, 'HH:mm')],
        leadId: value.lead?.id,
        memberIds: value.members.map((m) => m.id),
        note: value.note ?? '',
      });
  }, [value, form]);

  const save = async () => {
    const v = await form.validateFields();
    const body = {
      label: v.label.trim(),
      startTime: (v.time[0] as Dayjs).format('HH:mm'),
      endTime: (v.time[1] as Dayjs).format('HH:mm'),
      leadId: v.leadId ?? null,
      memberIds: v.memberIds ?? [],
      note: v.note ?? '',
    };
    setBusy(true);
    try {
      if (value === 'new') await post('/schedules', { ...body, date, warehouseId });
      else await patch(`/schedules/${(value as ScheduleView).id}`, body);
      message.success('Đã lưu lịch');
      qc.invalidateQueries({ queryKey: ['schedules'] });
      qc.invalidateQueries({ queryKey: ['overview'] });
      onClose();
    } catch (e) {
      message.error(errorMessage(e));
    } finally {
      setBusy(false);
    }
  };

  const userOptions = users.map((u) => ({ value: u.id, label: `${u.fullName} (${u.username})` }));
  return (
    <Modal
      title={value === 'new' ? 'Thêm ca vào lịch' : `Xếp người – ${(value as ScheduleView | null)?.label ?? ''}`}
      open={!!value}
      onCancel={onClose}
      onOk={save}
      okText="Lưu"
      confirmLoading={busy}
      forceRender
    >
      <Form form={form} layout="vertical">
        <Row gutter={12}>
          <Form.Item name="label" label="Tên ca" rules={[{ required: true, message: 'VD: Ca 1, Setup' }]} style={{ flex: 1, padding: '0 6px' }}>
            <Input maxLength={30} placeholder="Ca 1" />
          </Form.Item>
          <Form.Item name="time" label="Giờ" rules={[{ required: true }]} style={{ flex: 1, padding: '0 6px' }}>
            <TimePicker.RangePicker format="HH:mm" minuteStep={15} order style={{ width: '100%' }} />
          </Form.Item>
        </Row>
        <Form.Item name="leadId" label={<><StarFilled style={{ color: '#faad14' }} />&nbsp;Trưởng ca (kiểm đầu ca, chốt cuối ca)</>}>
          <Select allowClear showSearch optionFilterProp="label" options={userOptions} placeholder="Chọn trưởng ca" />
        </Form.Item>
        <Form.Item name="memberIds" label={<><TeamOutlined />&nbsp;Thành viên</>}>
          <Select mode="multiple" showSearch optionFilterProp="label" options={userOptions.filter((u) => u.value !== leadId)} placeholder="Chọn người trực" />
        </Form.Item>
        <Form.Item name="note" label="Ghi chú">
          <Input maxLength={300} placeholder="VD: nhớ lấy su kem ở GD4" />
        </Form.Item>
      </Form>
    </Modal>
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
  if (now.isAfter(end)) return 'missed';
  if (now.isAfter(start.subtract(15, 'minute'))) return 'now';
  return 'upcoming';
}

const STATE_TAG: Record<SlotState, { color: string; text: string }> = {
  running: { color: 'green', text: 'Đang trực' },
  done: { color: 'default', text: 'Đã kết ca' },
  upcoming: { color: 'blue', text: 'Sắp tới' },
  now: { color: 'orange', text: 'Đến giờ nhận ca' },
  missed: { color: 'red', text: 'Không ai nhận' },
};

function ScheduleRow({
  s,
  canOpen,
  isMine,
  isAdmin,
  showLocation,
  onOpen,
  onEdit,
  onDelete,
}: {
  s: ScheduleView;
  canOpen: boolean;
  isMine: boolean;
  isAdmin: boolean;
  showLocation: boolean;
  onOpen: () => void;
  onEdit: () => void;
  onDelete: () => void;
}) {
  const state = slotState(s, dayjs());
  const tag = STATE_TAG[state];
  return (
    <div
      style={{
        display: 'flex',
        flexWrap: 'wrap',
        gap: 14,
        alignItems: 'center',
        padding: '12px 14px',
        borderRadius: 12,
        border: `1px solid ${isMine ? '#ffccc7' : '#f0f0f0'}`,
        background: state === 'running' ? '#f6ffed' : isMine ? '#fff7f7' : '#fff',
      }}
    >
      <div style={{ width: 92, flexShrink: 0 }}>
        <div style={{ fontWeight: 700, fontSize: 15 }}>{s.label}</div>
        <div style={{ color: '#666', fontSize: 13 }}>
          {s.startTime}–{s.endTime}
        </div>
      </div>
      <div style={{ flex: '1 1 260px', minWidth: 0 }}>
        <Space size={6} wrap style={{ marginBottom: 4 }}>
          <Tag color={tag.color} style={{ marginInlineEnd: 0 }}>
            {tag.text}
          </Tag>
          {s.kind === 'SUPPORT' && (
            <Tag color="green" style={{ marginInlineEnd: 0 }}>
              Hỗ trợ
            </Tag>
          )}
          {showLocation && <Tag style={{ marginInlineEnd: 0 }}>{s.warehouseName}</Tag>}
          {isMine && (
            <Tag color="red" style={{ marginInlineEnd: 0 }}>
              Ca của bạn
            </Tag>
          )}
        </Space>
        <div>
          {s.lead ? (
            <Tag icon={<StarFilled style={{ color: '#faad14' }} />} color="gold" style={{ fontWeight: 600 }}>
              {s.lead.fullName}
            </Tag>
          ) : (
            <Typography.Text type="secondary" style={{ marginRight: 8 }}>
              Chưa có trưởng ca
            </Typography.Text>
          )}
          {s.members.map((m) => (
            <Tag key={m.id}>{m.fullName}</Tag>
          ))}
          {!s.lead && !s.members.length && <Typography.Text type="secondary">· chưa xếp người</Typography.Text>}
        </div>
        {s.note && <Typography.Text type="secondary" style={{ fontSize: 12 }}>📝 {s.note}</Typography.Text>}
      </div>
      <Space wrap>
        {s.shift ? (
          <Link to={`/shifts/${s.shift.id}`}>
            <Button>Xem ca #{s.shift.id}</Button>
          </Link>
        ) : (
          canOpen && (
            <Button type="primary" icon={<LoginOutlined />} onClick={onOpen}>
              Nhận ca
            </Button>
          )
        )}
        {isAdmin && (
          <>
            <Button icon={<EditOutlined />} onClick={onEdit} aria-label="Xếp người" />
            {!s.shift && (
              <Popconfirm title={`Xoá ${s.label} khỏi lịch?`} okText="Xoá" okButtonProps={{ danger: true }} onConfirm={onDelete}>
                <Button danger icon={<DeleteOutlined />} aria-label="Xoá" />
              </Popconfirm>
            )}
          </>
        )}
      </Space>
    </div>
  );
}

// ---------------- Trang ----------------

export default function ShiftsPage() {
  const { user, isAdmin } = useAuth();
  const { message } = App.useApp();
  const qc = useQueryClient();
  const [date, setDate] = useState<Dayjs>(dayjs());
  const dateStr = date.format('YYYY-MM-DD');
  const isToday = date.isSame(dayjs(), 'day');
  const [selected, setSelected] = useState<LocationKey>('ALL');
  const [openTarget, setOpenTarget] = useState<OpenTarget | null>(null);
  const [editing, setEditing] = useState<ScheduleView | 'new' | null>(null);
  const [joining, setJoining] = useState<number | null>(null);
  const [page, setPage] = useState(1);

  const { data: overview = [] } = useOverview(dateStr);
  const { data: schedules = [], isLoading: loadingSchedules } = useQuery({
    queryKey: ['schedules', dateStr],
    queryFn: () => get<ScheduleView[]>('/schedules', { from: dateStr, to: dateStr }),
  });
  const warehouseId = selected === 'ALL' ? undefined : selected;
  const { data: history, isFetching } = useQuery({
    queryKey: ['shifts', 'list', warehouseId, page],
    queryFn: () => get<Paginated<Shift>>('/shifts', { page, pageSize: 10, warehouseId }),
    placeholderData: (p) => p,
  });

  const current = overview.find((o) => o.warehouseId === selected);
  const visible = useMemo(
    () => (selected === 'ALL' ? schedules : schedules.filter((s) => s.warehouseId === selected)),
    [schedules, selected],
  );
  const inSchedule = (s: ScheduleView) => s.lead?.id === user?.id || s.members.some((m) => m.id === user?.id);
  const openShiftAt = (wid: number) => overview.find((o) => o.warehouseId === wid)?.openShift ?? null;

  const join = async (shiftId: number) => {
    setJoining(shiftId);
    try {
      await post(`/shifts/${shiftId}/join`);
      message.success(`Đã vào ca #${shiftId}`);
      qc.invalidateQueries({ queryKey: ['overview'] });
      qc.invalidateQueries({ queryKey: ['shifts'] });
    } catch (e) {
      message.error(errorMessage(e));
    } finally {
      setJoining(null);
    }
  };

  const createDefaults = async (wid: number) => {
    try {
      const r = await post<{ created: number }>('/schedules/defaults', { date: dateStr, warehouseId: wid });
      message.success(r.created ? `Đã tạo ${r.created} ca` : 'Ngày này đã có đủ 5 ca mặc định');
      qc.invalidateQueries({ queryKey: ['schedules'] });
      qc.invalidateQueries({ queryKey: ['overview'] });
    } catch (e) {
      message.error(errorMessage(e));
    }
  };

  const remove = async (id: number) => {
    try {
      await del(`/schedules/${id}`);
      message.success('Đã xoá');
      qc.invalidateQueries({ queryKey: ['schedules'] });
      qc.invalidateQueries({ queryKey: ['overview'] });
    } catch (e) {
      message.error(errorMessage(e));
    }
  };

  const blockItems = [
    {
      key: 'ALL' as const,
      title: 'Tất cả điểm',
      subtitle: isToday ? 'Hôm nay' : date.format('DD/MM/YYYY'),
      lines: [
        <>
          <b>{overview.filter((o) => o.openShift).length}</b> điểm đang có ca mở
        </>,
        <>
          <b>{schedules.length}</b> ca trong lịch
        </>,
      ],
    },
    ...overview.map((o: LocationOverview) => {
      const next = o.schedules.find((s) => !s.shift && dayjs(`${s.date} ${s.endTime}`).isAfter(dayjs()));
      return {
        key: o.warehouseId,
        title: o.name,
        subtitle: o.address,
        badge: o.openShift ? <Tag color="green">● Đang trực</Tag> : undefined,
        lines: [
          o.openShift ? (
            <>
              {o.openShift.scheduleLabel ?? 'Ca'} · trưởng ca <b>{o.openShift.leadName}</b> · {o.openShift.members.length} người
            </>
          ) : next ? (
            <>Ca tiếp theo: <b>{next.label}</b> lúc {next.startTime}</>
          ) : (
            <span style={{ color: 'var(--text-muted)' }}>Không có ca mở</span>
          ),
          <>
            <b>{o.schedules.length}</b> ca trong lịch · bán <b>{money(o.stats.revenue)}</b>
          </>,
        ],
      };
    }),
  ];

  return (
    <>
      <Row justify="space-between" align="middle" style={{ marginBottom: 16, gap: 12 }}>
        <div>
          <Typography.Title level={4} style={{ margin: 0 }}>
            Ca trực
          </Typography.Title>
          <Typography.Text type="secondary" style={{ fontSize: 12 }}>
            Chọn một điểm để xem lịch trực trong ngày: ai trực, ca nào đang mở
          </Typography.Text>
        </div>
        <Space wrap>
          <Space.Compact>
            <Button icon={<LeftOutlined />} onClick={() => setDate((d) => d.subtract(1, 'day'))} aria-label="Ngày trước" />
            <DatePicker value={date} onChange={(d) => d && setDate(d)} format="dddd DD/MM" allowClear={false} suffixIcon={<CalendarOutlined />} />
            <Button icon={<RightOutlined />} onClick={() => setDate((d) => d.add(1, 'day'))} aria-label="Ngày sau" />
          </Space.Compact>
          {!isToday && <Button onClick={() => setDate(dayjs())}>Hôm nay</Button>}
          {isAdmin && (
            <Button icon={<PlusOutlined />} onClick={() => setOpenTarget({ warehouseId: warehouseId })}>
              Mở ca ngoài lịch
            </Button>
          )}
          {!isAdmin && (
            <Link to="/my-shifts">
              <Button icon={<CalendarOutlined />}>Ca của tôi / đổi ca</Button>
            </Link>
          )}
        </Space>
      </Row>

      <LocationBlocks
        items={blockItems}
        selected={selected}
        onSelect={(k) => {
          setSelected(k);
          setPage(1);
        }}
      />

      {/* Ca đang mở tại điểm đã chọn */}
      {current?.openShift && (
        <Card style={{ marginTop: 16, borderColor: '#b7eb8f', background: '#f6ffed' }} styles={{ body: { padding: 16 } }}>
          <Row justify="space-between" align="middle" style={{ gap: 12 }}>
            <div>
              <div style={{ fontWeight: 700 }}>
                <ThunderboltOutlined style={{ color: '#389e0d' }} /> Đang trực tại {current.name}
                {current.openShift.scheduleLabel && ` · ${current.openShift.scheduleLabel}`}
              </div>
              <div style={{ marginTop: 6 }}>
                <Tag icon={<StarFilled style={{ color: '#faad14' }} />} color="gold">
                  {current.openShift.leadName}
                </Tag>
                {current.openShift.members
                  .filter((m) => m.fullName !== current.openShift!.leadName)
                  .map((m) => (
                    <Tag key={m.id} color={m.id === user?.id ? 'red' : undefined}>
                      {m.fullName}
                    </Tag>
                  ))}
              </div>
              <Typography.Text type="secondary" style={{ fontSize: 12 }}>
                Mở lúc {dateTime(current.openShift.openedAt)} · hôm nay {current.stats.orders} đơn · {money(current.stats.revenue)}
              </Typography.Text>
            </div>
            <Space>
              {!current.openShift.members.some((m) => m.id === user?.id) &&
                // Chỉ người có tên trong lịch của ca này (hoặc admin) mới vào được
                (isAdmin || current.schedules.some((sc) => sc.shift?.id === current.openShift!.id && inSchedule(sc))) && (
                <Button type="primary" icon={<LoginOutlined />} loading={joining === current.openShift.id} onClick={() => join(current.openShift!.id)}>
                  Vào ca
                </Button>
              )}
              <Link to={`/shifts/${current.openShift.id}`}>
                <Button>Chi tiết ca</Button>
              </Link>
            </Space>
          </Row>
        </Card>
      )}

      {/* Lịch trực */}
      <Card
        style={{ marginTop: 16 }}
        title={
          <Space>
            <CalendarOutlined style={{ color: BRAND }} />
            Lịch trực {isToday ? 'hôm nay' : date.format('dddd DD/MM')}
            {current && ` · ${current.name}`}
          </Space>
        }
        extra={
          isAdmin &&
          current && (
            <Space wrap>
              <Button onClick={() => createDefaults(current.warehouseId)}>Tạo 5 ca mặc định</Button>
              <Button type="primary" icon={<PlusOutlined />} onClick={() => setEditing('new')}>
                Thêm ca
              </Button>
            </Space>
          )
        }
      >
        {loadingSchedules ? (
          <Card loading bordered={false} />
        ) : !visible.length ? (
          <Empty
            image={Empty.PRESENTED_IMAGE_SIMPLE}
            description={
              isAdmin
                ? selected === 'ALL'
                  ? 'Chưa có lịch. Chọn một điểm bán để xếp ca.'
                  : 'Chưa có lịch cho ngày này. Bấm “Tạo 5 ca mặc định” (8h–18h) rồi xếp người.'
                : 'Chưa có lịch trực cho ngày này'
            }
          />
        ) : (
          <Space direction="vertical" style={{ width: '100%' }} size={10}>
            {visible.map((s) => (
              <ScheduleRow
                key={s.id}
                s={s}
                showLocation={selected === 'ALL'}
                isMine={inSchedule(s)}
                isAdmin={isAdmin}
                canOpen={
                  s.kind !== 'SUPPORT' && isToday && !openShiftAt(s.warehouseId) && (isAdmin || inSchedule(s)) && slotState(s, dayjs()) !== 'missed'
                }
                onOpen={() => setOpenTarget({ schedule: s })}
                onEdit={() => {
                  setSelected(s.warehouseId);
                  setEditing(s);
                }}
                onDelete={() => remove(s.id)}
              />
            ))}
          </Space>
        )}
      </Card>

      {/* Lịch sử */}
      <Card title={`Lịch sử ca${current ? ` · ${current.name}` : ''}`} style={{ marginTop: 16 }}>
        <ResponsiveTable<Shift>
          renderCard={(s) => (
            <Link to={`/shifts/${s.id}`} style={{ color: 'inherit', display: 'block' }}>
              <div className="m-card-head">
                <div>
                  <b>#{s.id}</b> · {s.schedule ? `${s.schedule.label} (${s.schedule.startTime}–${s.schedule.endTime})` : 'Ngoài lịch'}
                  <div style={{ fontSize: 12, color: 'var(--text-muted)' }}>
                    {selected === 'ALL' ? `${s.warehouse?.name} · ` : ''}Trưởng ca: {s.lead?.fullName ?? '—'}
                  </div>
                </div>
                {s.status === 'OPEN' ? <Tag color="green" style={{ marginInlineEnd: 0 }}>Đang mở</Tag> : <Tag style={{ marginInlineEnd: 0 }}>Đã kết</Tag>}
              </div>
              <div style={{ fontSize: 12, color: 'var(--text-muted)' }}>
                {dateTime(s.openedAt)}
                {s.closedAt ? ` → ${dateTime(s.closedAt)}` : ''}
              </div>
              {s.closingCashCounted !== null && (
                <div style={{ marginTop: 4, fontSize: 13 }}>
                  Tiền mặt bàn giao: <b>{money(s.closingCashCounted)}</b>
                </div>
              )}
            </Link>
          )}
          rowKey="id"
          size="middle"
          loading={isFetching}
          dataSource={history?.items}
          scroll={{ x: 760 }}
          pagination={{ current: page, pageSize: 10, total: history?.total, onChange: setPage, hideOnSinglePage: true }}
          columns={[
            { title: '#', dataIndex: 'id', render: (id) => <Link to={`/shifts/${id}`}>#{id}</Link> },
            { title: 'Ca', key: 'sc', render: (_, s) => (s.schedule ? `${s.schedule.label} (${s.schedule.startTime}–${s.schedule.endTime})` : 'Ngoài lịch') },
            ...(selected === 'ALL' ? [{ title: 'Điểm bán', dataIndex: ['warehouse', 'name'] }] : []),
            { title: 'Trưởng ca', dataIndex: ['lead', 'fullName'] },
            { title: 'Mở', dataIndex: 'openedAt', render: dateTime },
            { title: 'Kết', dataIndex: 'closedAt', render: dateTime },
            {
              title: 'Trạng thái',
              dataIndex: 'status',
              render: (v: ShiftStatus) => (v === 'OPEN' ? <Tag color="green">Đang mở</Tag> : <Tag>Đã kết</Tag>),
            },
            { title: 'Tiền mặt bàn giao', dataIndex: 'closingCashCounted', align: 'right', render: (v) => (v === null ? '—' : money(v)) },
          ]}
        />
      </Card>

      <OpenShiftModal target={openTarget} onClose={() => setOpenTarget(null)} />
      {current && <ScheduleModal value={editing} date={dateStr} warehouseId={current.warehouseId} onClose={() => setEditing(null)} />}
    </>
  );
}
