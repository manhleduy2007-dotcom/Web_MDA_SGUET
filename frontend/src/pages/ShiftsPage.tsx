import { DeleteOutlined, EditOutlined, LeftOutlined, PlusOutlined, RightOutlined } from '@ant-design/icons';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import {
  App,
  Button,
  Card,
  DatePicker,
  Empty,
  Form,
  Input,
  Modal,
  Popconfirm,
  Row,
  Select,
  Space,
  Tag,
  TimePicker,
  Typography,
} from 'antd';
import dayjs, { type Dayjs } from 'dayjs';
import { useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { del, errorMessage, get, patch, post } from '../api/client';
import type { LocationOverview, Paginated, ScheduleView, Shift, ShiftStatus } from '../api/types';
import LocationBlocks, { type LocationKey } from '../components/LocationBlocks';
import OpenShiftModal, { DiscrepancyAlert, type OpenShiftTarget } from '../components/OpenShiftModal';
import ResponsiveTable from '../components/ResponsiveTable';
import { useAuth } from '../hooks/auth';
import { useOverview, useUserOptions } from '../hooks/queries';
import { dateTime, locDisplayName, locToneOf, money, SHIFT_STATUS, vnNowHm, vnToday } from '../utils/format';

export { DiscrepancyAlert };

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
        <Form.Item name="leadId" label="Trưởng ca (kiểm đầu ca, chốt cuối ca)">
          <Select allowClear showSearch optionFilterProp="label" options={userOptions} placeholder="Chọn trưởng ca" />
        </Form.Item>
        <Form.Item name="memberIds" label="Thành viên">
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

function slotState(s: ScheduleView, today: string, nowHm: string): SlotState {
  if (s.shift?.status === 'OPEN') return 'running';
  if (s.shift?.status === 'CLOSED') return 'done';
  if (s.date > today) return 'upcoming';
  if (s.date < today) return s.kind === 'SUPPORT' ? 'done' : 'missed';
  // Cùng ngày (Hôm nay)
  if (s.kind === 'SUPPORT') return nowHm > s.endTime ? 'done' : nowHm >= s.startTime ? 'running' : 'upcoming';
  if (nowHm > s.endTime) return 'missed';
  const openFrom = dayjs(`${s.date} ${s.startTime}`).subtract(15, 'minute').format('HH:mm');
  if (nowHm >= openFrom) return 'now';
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
  today,
  nowHm,
  canOpen,
  isMine,
  isAdmin,
  showLocation,
  onOpen,
  onEdit,
  onDelete,
}: {
  s: ScheduleView;
  today: string;
  nowHm: string;
  canOpen: boolean;
  isMine: boolean;
  isAdmin: boolean;
  showLocation: boolean;
  onOpen: () => void;
  onEdit: () => void;
  onDelete: () => void;
}) {
  const state = slotState(s, today, nowHm);
  const tag = STATE_TAG[state];
  return (
    <div
      style={{
        display: 'flex',
        flexWrap: 'wrap',
        gap: 14,
        alignItems: 'center',
        padding: '12px 14px',
        borderRadius: 'var(--radius)',
        border: '1px solid var(--border-subtle)',
        borderLeft:
          state === 'running' ? '4px solid var(--ok)' : isMine ? '4px solid var(--brand)' : '4px solid var(--cyan)',
        background: state === 'running' ? 'var(--ok-bg)' : isMine ? 'var(--brand-soft)' : 'var(--surface)',
      }}
    >
      <div style={{ width: 96, flexShrink: 0 }}>
        <div className="font-display" style={{ fontWeight: 700, fontSize: 15 }}>
          {s.label}
        </div>
        <div className="num" style={{ color: 'var(--text-muted)', fontSize: 13 }}>
          {s.startTime}–{s.endTime}
        </div>
      </div>
      <div style={{ flex: '1 1 260px', minWidth: 0 }}>
        <Space size={6} wrap style={{ marginBottom: 6 }}>
          <Tag color={tag.color} style={{ marginInlineEnd: 0 }}>
            {tag.text}
          </Tag>
          {s.kind === 'SUPPORT' && (
            <Tag color="cyan" style={{ marginInlineEnd: 0 }}>
              Hỗ trợ
            </Tag>
          )}
          {showLocation && <Tag style={{ marginInlineEnd: 0 }}>{s.warehouseName}</Tag>}
          {isMine && (
            <Tag color="blue" style={{ marginInlineEnd: 0 }}>
              Ca của bạn
            </Tag>
          )}
        </Space>
        <div style={{ display: 'flex', flexWrap: 'wrap', gap: 4, alignItems: 'center' }}>
          {s.lead ? (
            <Tag color="gold" style={{ fontWeight: 700, marginInlineEnd: 0 }}>
              Trưởng ca: {s.lead.fullName}
            </Tag>
          ) : (
            <Typography.Text type="secondary" style={{ marginRight: 6, fontSize: 13 }}>
              Chưa có trưởng ca
            </Typography.Text>
          )}
          {s.members.map((m) => (
            <Tag key={m.id} style={{ marginInlineEnd: 0 }}>
              {m.fullName}
            </Tag>
          ))}
          {!s.lead && !s.members.length && (
            <Typography.Text type="secondary" style={{ fontSize: 13 }}>
              · chưa xếp người
            </Typography.Text>
          )}
        </div>
        {s.note && (
          <div style={{ fontSize: 12, color: 'var(--text-muted)', marginTop: 4 }}>
            Ghi chú: {s.note}
          </div>
        )}
      </div>
      <Space wrap>
        {s.shift ? (
          <Link to={`/shifts/${s.shift.id}`}>
            <Button>
              Xem ca <span className="num">#{s.shift.id}</span>
            </Button>
          </Link>
        ) : (
          canOpen && (
            <Button type="primary" className="cta-accent" onClick={onOpen}>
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
  const todayStr = vnToday();
  const nowHm = vnNowHm();
  const [date, setDate] = useState<Dayjs>(() => dayjs(vnToday()));
  const dateStr = date.format('YYYY-MM-DD');
  const isToday = dateStr === todayStr;
  const [selected, setSelected] = useState<LocationKey>('ALL');
  const [openTarget, setOpenTarget] = useState<OpenShiftTarget | null>(null);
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
      const next = o.schedules.find(
        (s) => !s.shift && (s.date > todayStr || (s.date === todayStr && s.endTime > nowHm)),
      );
      return {
        key: o.warehouseId,
        title: locDisplayName(o),
        subtitle: o.address,
        tone: locToneOf(o),
        badge: o.openShift ? <Tag color="green">Đang trực</Tag> : undefined,
        lines: [
          o.openShift ? (
            <>
              {o.openShift.scheduleLabel ?? 'Ca'} · trưởng ca <b>{o.openShift.leadName}</b> · {o.openShift.members.length} người
            </>
          ) : next ? (
            <>
              Ca tiếp theo: <b>{next.label}</b> lúc {next.startTime}
            </>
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
      <div className="page-header">
        <div>
          <h1 className="page-title">Ca trực</h1>
          <Typography.Text type="secondary" style={{ fontSize: 13 }}>
            Chọn một điểm để xem lịch trực trong ngày: ai trực, ca nào đang mở
          </Typography.Text>
        </div>
        <Space wrap>
          <Space.Compact>
            <Button icon={<LeftOutlined />} onClick={() => setDate((d) => d.subtract(1, 'day'))} aria-label="Ngày trước" />
            <DatePicker value={date} onChange={(d) => d && setDate(d)} format="dddd DD/MM" allowClear={false} />
            <Button icon={<RightOutlined />} onClick={() => setDate((d) => d.add(1, 'day'))} aria-label="Ngày sau" />
          </Space.Compact>
          {!isToday && <Button onClick={() => setDate(dayjs(todayStr))}>Hôm nay</Button>}
          {isAdmin && (
            <Button icon={<PlusOutlined />} onClick={() => setOpenTarget({ warehouseId })}>
              Mở ca ngoài lịch
            </Button>
          )}
          {!isAdmin && (
            <Link to="/my-shifts">
              <Button>Ca của tôi / đổi ca</Button>
            </Link>
          )}
        </Space>
      </div>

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
        <div className="shift-strip tone-ok" style={{ marginTop: 16, marginBottom: 0 }}>
          <div style={{ minWidth: 0 }}>
            <div style={{ fontWeight: 800, fontSize: 15 }}>
              Đang trực tại {locDisplayName(current)}
              {current.openShift.scheduleLabel && ` · ${current.openShift.scheduleLabel}`}
            </div>
            <div style={{ marginTop: 6, display: 'flex', flexWrap: 'wrap', gap: 4 }}>
              <Tag color="gold" style={{ marginInlineEnd: 0 }}>
                Trưởng ca: {current.openShift.leadName}
              </Tag>
              {current.openShift.members
                .filter((m) => m.fullName !== current.openShift!.leadName)
                .map((m) => (
                  <Tag key={m.id} color={m.id === user?.id ? 'blue' : undefined} style={{ marginInlineEnd: 0 }}>
                    {m.fullName}
                  </Tag>
                ))}
            </div>
            <div className="num" style={{ fontSize: 12, color: 'var(--text-muted)', marginTop: 6 }}>
              Mở lúc {dateTime(current.openShift.openedAt)} · hôm nay {current.stats.orders} đơn · {money(current.stats.revenue)}
            </div>
          </div>
          <Space>
            {!current.openShift.members.some((m) => m.id === user?.id) &&
              (isAdmin || current.schedules.some((sc) => sc.shift?.id === current.openShift!.id && inSchedule(sc))) && (
                <Button type="primary" className="cta-accent" loading={joining === current.openShift.id} onClick={() => join(current.openShift!.id)}>
                  Vào ca
                </Button>
              )}
            <Link to={`/shifts/${current.openShift.id}`}>
              <Button>Chi tiết ca</Button>
            </Link>
          </Space>
        </div>
      )}

      {/* Lịch trực */}
      <Card
        style={{ marginTop: 16 }}
        title={`Lịch trực ${isToday ? 'hôm nay' : date.format('dddd DD/MM')}${current ? ` · ${locDisplayName(current)}` : ''}`}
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
                today={todayStr}
                nowHm={nowHm}
                showLocation={selected === 'ALL'}
                isMine={inSchedule(s)}
                isAdmin={isAdmin}
                canOpen={
                  s.kind !== 'SUPPORT' &&
                  isToday &&
                  !openShiftAt(s.warehouseId) &&
                  (isAdmin || inSchedule(s)) &&
                  slotState(s, todayStr, nowHm) !== 'missed'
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
      <Card title={`Lịch sử ca${current ? ` · ${locDisplayName(current)}` : ''}`} style={{ marginTop: 16 }}>
        <ResponsiveTable<Shift>
          renderCard={(s) => (
            <Link to={`/shifts/${s.id}`} style={{ color: 'inherit', display: 'block' }}>
              <div className="m-card-head">
                <div>
                  <b className="num">#{s.id}</b> ·{' '}
                  <span className="num">{s.schedule ? `${s.schedule.label} (${s.schedule.startTime}–${s.schedule.endTime})` : 'Ngoài lịch'}</span>
                  <div style={{ fontSize: 12, color: 'var(--text-muted)' }}>
                    {selected === 'ALL' && s.warehouse ? `${locDisplayName(s.warehouse)} · ` : ''}Trưởng ca: {s.lead?.fullName ?? '—'}
                  </div>
                </div>
                <Tag color={SHIFT_STATUS[s.status].color} style={{ marginInlineEnd: 0 }}>
                  {SHIFT_STATUS[s.status].label}
                </Tag>
              </div>
              <div className="num" style={{ fontSize: 12, color: 'var(--text-muted)' }}>
                {dateTime(s.openedAt)}
                {s.closedAt ? ` → ${dateTime(s.closedAt)}` : ''}
              </div>
              {s.closingCashCounted !== null && (
                <div className="num" style={{ marginTop: 4, fontSize: 13 }}>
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
            {
              title: '#',
              dataIndex: 'id',
              render: (id) => (
                <Link to={`/shifts/${id}`} className="num">
                  #{id}
                </Link>
              ),
            },
            {
              title: 'Ca',
              key: 'sc',
              render: (_, s) => (
                <span className="num">{s.schedule ? `${s.schedule.label} (${s.schedule.startTime}–${s.schedule.endTime})` : 'Ngoài lịch'}</span>
              ),
            },
            ...(selected === 'ALL' ? [{ title: 'Điểm bán', dataIndex: ['warehouse', 'name'] }] : []),
            { title: 'Trưởng ca', dataIndex: ['lead', 'fullName'] },
            { title: 'Mở', dataIndex: 'openedAt', render: (v) => <span className="num">{dateTime(v)}</span> },
            { title: 'Kết', dataIndex: 'closedAt', render: (v) => <span className="num">{dateTime(v)}</span> },
            {
              title: 'Trạng thái',
              dataIndex: 'status',
              render: (v: ShiftStatus) => <Tag color={SHIFT_STATUS[v].color}>{SHIFT_STATUS[v].label}</Tag>,
            },
            {
              title: 'Tiền mặt bàn giao',
              dataIndex: 'closingCashCounted',
              align: 'right',
              render: (v) => <span className="num">{v === null ? '—' : money(v)}</span>,
            },
          ]}
        />
      </Card>

      <OpenShiftModal target={openTarget} onClose={() => setOpenTarget(null)} />
      {current && <ScheduleModal value={editing} date={dateStr} warehouseId={current.warehouseId} onClose={() => setEditing(null)} />}
    </>
  );
}
