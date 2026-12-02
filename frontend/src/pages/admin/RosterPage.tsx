import { PlusOutlined, SearchOutlined, StarFilled, StarOutlined } from '@ant-design/icons';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import {
  Alert,
  App,
  Button,
  Card,
  Checkbox,
  Col,
  DatePicker,
  Empty,
  Form,
  Grid,
  Input,
  Modal,
  Popover,
  Progress,
  Row,
  Segmented,
  Select,
  Space,
  Spin,
  Switch,
  Tabs,
  Tag,
} from 'antd';
import dayjs, { type Dayjs } from 'dayjs';
import { useEffect, useMemo, useState } from 'react';
import { del, errorMessage, get, patch, post } from '../../api/client';
import type { Round, RoundBoard, RoundSummary, ScheduleView, SlotDef } from '../../api/types';
import ResponsiveTable from '../../components/ResponsiveTable';
import { useRounds } from '../../hooks/queries';
import { downloadFile } from '../../utils/files';
import { locDisplayCode } from '../../utils/format';
import { dayTitle, timeLeft, ZONE_LABEL } from '../AvailabilityPage';

const BRAND = 'var(--brand)';
const dd = (d: string) => dayjs(d).format('DD/MM');
const wd = (d: string) => dayjs(d).format('dd DD/MM');

// =================== Tạo đợt ===================

/** Thứ 7 tuần này 23:59 (hoặc tuần sau nếu đã qua) */
const nextSaturdayNight = () => {
  let d = dayjs().day(6).hour(23).minute(59).second(0);
  if (d.isBefore(dayjs())) d = d.add(7, 'day');
  return d;
};

function CreateRoundModal({ open, onClose, onCreated }: { open: boolean; onClose: () => void; onCreated: (id: number) => void }) {
  const { message } = App.useApp();
  const qc = useQueryClient();
  const [form] = Form.useForm();
  const [busy, setBusy] = useState(false);
  const dates: Dayjs[] | undefined = Form.useWatch('dates', form);

  // Gợi ý tên đợt theo ngày đã chọn
  useEffect(() => {
    if (!dates?.length || form.isFieldTouched('title')) return;
    const sorted = [...dates].sort((a, b) => a.valueOf() - b.valueOf());
    form.setFieldValue('title', `Tuần ${sorted[0].format('DD/MM')} – ${sorted[sorted.length - 1].format('DD/MM')}`);
  }, [dates, form]);

  const submit = async () => {
    const v = await form.validateFields();
    setBusy(true);
    try {
      const r = await post<Round>('/roster/rounds', {
        title: v.title,
        dates: (v.dates as Dayjs[]).map((d) => d.format('YYYY-MM-DD')),
        deadline: (v.deadline as Dayjs).toISOString(),
        zone: v.zone || null,
      });
      message.success('Đã mở đợt báo lịch rảnh – nhân sự đã nhận thông báo');
      qc.invalidateQueries({ queryKey: ['roster'] });
      form.resetFields();
      onCreated(r.id);
      onClose();
    } catch (e) {
      message.error(errorMessage(e));
    } finally {
      setBusy(false);
    }
  };

  return (
    <Modal open={open} onCancel={onClose} onOk={submit} confirmLoading={busy} okText="Mở đợt & thông báo" title="Mở đợt báo lịch rảnh" destroyOnHidden>
      <Form form={form} layout="vertical" initialValues={{ deadline: nextSaturdayNight(), zone: '' }} preserve={false}>
        <Form.Item
          name="dates"
          label="Các ngày có sự kiện"
          rules={[{ required: true, message: 'Chọn ít nhất 1 ngày' }]}
          extra="Chọn nhiều ngày, không cần liền nhau (VD 29/12, 30/12, 31/12, 5/1)"
        >
          <DatePicker multiple format="DD/MM" style={{ width: '100%' }} minDate={dayjs().startOf('day')} maxTagCount="responsive" />
        </Form.Item>
        <Form.Item name="title" label="Tên đợt" rules={[{ required: true, min: 2 }]}>
          <Input placeholder="VD: Tuần 29/12 – 05/01" maxLength={120} />
        </Form.Item>
        <Form.Item name="deadline" label="Hạn chót báo lịch" rules={[{ required: true }]}>
          <DatePicker showTime={{ format: 'HH:mm' }} format="HH:mm dddd DD/MM" style={{ width: '100%' }} />
        </Form.Item>
        <Form.Item name="zone" label="Dành cho" extra="Khoá S14 trở xuống trực nội thành, S15 trực Hoà Lạc (theo khoá trong tài khoản)">
          <Select
            options={[
              { value: '', label: 'Tất cả nhân sự' },
              { value: 'CITY', label: ZONE_LABEL.CITY },
              { value: 'HOA_LAC', label: ZONE_LABEL.HOA_LAC },
            ]}
          />
        </Form.Item>
      </Form>
    </Modal>
  );
}

// =================== Tab: Lịch rảnh ===================

/** Màu nền theo số người rảnh (càng nhiều càng đậm, dùng CSS tokens) */
const heatRatio = (n: number, max: number) => (!n ? 0 : Math.min(1, n / Math.max(max, 1)));
const heat = (n: number, max: number) => {
  const t = heatRatio(n, max);
  if (!t) return 'var(--surface)';
  return `color-mix(in srgb, var(--brand) ${Math.round(14 + t * 72)}%, var(--surface))`;
};
const heatInk = (n: number) => (!n ? 'var(--text-faint)' : 'var(--text)');

function SummaryTab({ round, summary }: { round: Round; summary: RoundSummary }) {
  const [filter, setFilter] = useState<'all' | 'missing' | 'done'>('all');
  const [search, setSearch] = useState('');
  const { slots, counts, users } = summary;
  const max = Math.max(0, ...Object.values(counts));
  const namesAt = (key: string) => users.filter((u) => u.entries.includes(key)).map((u) => u.fullName);
  const missing = users.filter((u) => !u.submittedAt);

  const rows = users.filter(
    (u) =>
      (filter === 'all' || (filter === 'missing' ? !u.submittedAt : !!u.submittedAt)) &&
      (!search || u.fullName.toLowerCase().includes(search.toLowerCase())),
  );

  return (
    <Space direction="vertical" size={16} style={{ width: '100%' }}>
      <div>
        <div style={{ display: 'flex', alignItems: 'baseline', gap: 8, flexWrap: 'wrap', marginBottom: 8 }}>
          <span className="sec-label" style={{ margin: 0 }}>
            Số người rảnh từng ca
          </span>
          <span style={{ fontSize: 12, color: 'var(--text-muted)' }}>bấm vào ô để xem tên</span>
        </div>
        <div style={{ overflowX: 'auto' }}>
          <table className="heat-table">
            <thead>
              <tr>
                <th />
                {round.dates.map((d) => (
                  <th key={d} className="num">
                    {wd(d)}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {slots.map((s) => (
                <tr key={s.key}>
                  <th>
                    {s.label}
                    <div className="heat-time">
                      {s.startTime}–{s.endTime}
                    </div>
                  </th>
                  {round.dates.map((d) => {
                    const k = `${d}|${s.key}`;
                    const n = counts[k] ?? 0;
                    return (
                      <td key={d} style={{ background: heat(n, max) }}>
                        <Popover
                          trigger="click"
                          title={`${s.label} · ${dd(d)} – ${n} người rảnh`}
                          content={
                            <div style={{ maxWidth: 260, maxHeight: 260, overflow: 'auto' }}>
                              {n ? namesAt(k).join(', ') : 'Chưa ai tick'}
                            </div>
                          }
                        >
                          <button type="button" className="heat-cell" style={{ color: heatInk(n) }}>
                            {n || '–'}
                          </button>
                        </Popover>
                      </td>
                    );
                  })}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>

      <div>
        <Row gutter={[8, 8]} align="middle" style={{ marginBottom: 10 }}>
          <Col xs={24} md={10}>
            <Segmented
              block
              value={filter}
              onChange={(v) => setFilter(v as typeof filter)}
              options={[
                { value: 'all', label: `Tất cả (${users.length})` },
                { value: 'missing', label: `Chưa báo (${missing.length})` },
                { value: 'done', label: `Đã báo (${users.length - missing.length})` },
              ]}
            />
          </Col>
          <Col xs={24} md={8}>
            <Input allowClear prefix={<SearchOutlined />} placeholder="Tìm tên" value={search} onChange={(e) => setSearch(e.target.value)} />
          </Col>
        </Row>
        <ResponsiveTable
          rowKey="id"
          size="small"
          dataSource={rows}
          pagination={{ pageSize: 30, hideOnSinglePage: true }}
          scroll={{ x: 'max-content' }}
          renderCard={(u) => (
            <>
              <div className="m-card-head" style={{ marginBottom: 0 }}>
                <div>
                  <b>{u.fullName}</b> {u.cohort && <Tag style={{ marginLeft: 4 }}>{u.cohort}</Tag>}
                  {u.note && <div style={{ fontSize: 12, color: 'var(--text-muted)' }}>“{u.note}”</div>}
                </div>
                {u.submittedAt ? <Tag color="green">{u.entries.length} ca rảnh</Tag> : <Tag color="red">Chưa báo</Tag>}
              </div>
              {u.assigned > 0 && (
                <div className="num" style={{ fontSize: 12, color: 'var(--text-muted)', marginTop: 6 }}>
                  Đã xếp {u.assigned} ca
                </div>
              )}
            </>
          )}
          columns={[
            { title: 'Họ tên', dataIndex: 'fullName', render: (v: string) => <b>{v}</b> },
            { title: 'Khoá', dataIndex: 'cohort', render: (v: string | null) => v ?? '—' },
            {
              title: 'Trạng thái',
              dataIndex: 'submittedAt',
              render: (v: string | null) =>
                v ? <Tag color="green">Đã báo {dayjs(v).format('HH:mm DD/MM')}</Tag> : <Tag color="red">Chưa báo</Tag>,
            },
            {
              title: 'SL rảnh',
              key: 'n',
              align: 'right',
              render: (_, u) => <span className="num">{u.entries.length}</span>,
              sorter: (a, b) => a.entries.length - b.entries.length,
            },
            {
              title: 'Đã xếp',
              dataIndex: 'assigned',
              align: 'right',
              render: (v: number) => <span className="num">{v}</span>,
              sorter: (a, b) => a.assigned - b.assigned,
            },
            ...round.dates.map((d) => ({
              title: dd(d),
              key: d,
              render: (_: unknown, u: RoundSummary['users'][number]) => (
                <span style={{ fontFamily: 'monospace', letterSpacing: 1, whiteSpace: 'nowrap' }}>
                  {slots.map((s) =>
                    u.entries.includes(`${d}|${s.key}`) ? (
                      <span key={s.key} title={s.label} style={{ color: 'var(--brand)' }}>
                        ■
                      </span>
                    ) : (
                      <span key={s.key} style={{ color: 'var(--border-subtle)' }}>
                        ■
                      </span>
                    ),
                  )}
                </span>
              ),
            })),
            {
              title: 'Ghi chú',
              dataIndex: 'note',
              render: (v: string | null) => <span style={{ color: 'var(--text-muted)' }}>{v ?? ''}</span>,
            },
          ]}
        />
        <div style={{ fontSize: 12, color: 'var(--text-muted)', marginTop: 8 }}>
          Mỗi ô vuông = 1 khung giờ trong ngày (Setup, Ca 1 → Ca 5, Thu dọn), cam = rảnh.
        </div>
      </div>
    </Space>
  );
}

// =================== Tab: Xếp ca ===================

type Person = RoundSummary['users'][number];

const overlap = (a: ScheduleView, b: ScheduleView) => a.date === b.date && a.startTime < b.endTime && b.startTime < a.endTime;
const peopleIn = (s: ScheduleView) => [...(s.lead ? [s.lead.id] : []), ...s.members.map((m) => m.id)];

function AssignModal({
  schedule,
  board,
  people,
  onClose,
}: {
  schedule: ScheduleView | null;
  board: RoundBoard;
  people: Person[];
  onClose: () => void;
}) {
  const { message } = App.useApp();
  const qc = useQueryClient();
  const [lead, setLead] = useState<number | null>(null);
  const [members, setMembers] = useState<number[]>([]);
  const [onlyFree, setOnlyFree] = useState(true);
  const [search, setSearch] = useState('');
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (!schedule) return;
    setLead(schedule.lead?.id ?? null);
    setMembers(schedule.members.map((m) => m.id));
    setSearch('');
    setOnlyFree(true);
  }, [schedule]);

  const wh = board.warehouses.find((w) => w.id === schedule?.warehouseId);
  const key = schedule ? `${schedule.date}|${schedule.slot}` : '';
  const assignedCount = useMemo(() => {
    const m = new Map<number, number>();
    for (const s of board.schedules) for (const id of peopleIn(s)) m.set(id, (m.get(id) ?? 0) + 1);
    return m;
  }, [board.schedules]);

  const list = useMemo(() => {
    if (!schedule) return [];
    const chosen = new Set([...(lead ? [lead] : []), ...members]);
    return people
      .filter((p) => !p.zone || !wh || p.zone === wh.zone)
      .map((p) => {
        const clash = board.schedules.find((o) => o.id !== schedule.id && overlap(o, schedule) && peopleIn(o).includes(p.id));
        return { ...p, free: p.entries.includes(key), clash, chosen: chosen.has(p.id), count: assignedCount.get(p.id) ?? 0 };
      })
      .filter((p) => p.chosen || ((!onlyFree || p.free) && (!search || p.fullName.toLowerCase().includes(search.toLowerCase()))))
      .sort(
        (a, b) =>
          Number(b.chosen) - Number(a.chosen) ||
          Number(!!a.clash) - Number(!!b.clash) ||
          Number(b.free) - Number(a.free) ||
          a.count - b.count ||
          a.fullName.localeCompare(b.fullName),
      );
  }, [schedule, people, wh, board.schedules, key, lead, members, onlyFree, search, assignedCount]);

  const toggle = (id: number) => {
    if (id === lead) {
      setLead(null);
      return;
    }
    setMembers((m) => (m.includes(id) ? m.filter((x) => x !== id) : [...m, id]));
  };
  const makeLead = (id: number) => {
    if (lead === id) {
      setLead(null);
      setMembers((m) => [...m, id]);
      return;
    }
    setMembers((m) => [...m.filter((x) => x !== id), ...(lead ? [lead] : [])]);
    setLead(id);
  };

  const save = async () => {
    if (!schedule) return;
    setBusy(true);
    try {
      await patch(`/schedules/${schedule.id}`, { leadId: lead, memberIds: members });
      message.success('Đã lưu');
      qc.invalidateQueries({ queryKey: ['roster'] });
      onClose();
    } catch (e) {
      message.error(errorMessage(e));
    } finally {
      setBusy(false);
    }
  };

  const total = (lead ? 1 : 0) + members.length;
  return (
    <Modal
      open={!!schedule}
      onCancel={onClose}
      onOk={save}
      okText="Lưu"
      confirmLoading={busy}
      title={schedule && `${schedule.label} (${schedule.startTime}–${schedule.endTime}) · ${dd(schedule.date)} · ${wh ? locDisplayCode(wh) : ''}`}
      destroyOnHidden
      width={520}
    >
      {schedule && (
        <Space direction="vertical" size={10} style={{ width: '100%' }}>
          <div style={{ fontSize: 13, color: 'var(--text-muted)' }}>
            Đã chọn <b className="num">{total}</b> người{schedule.kind === 'SHIFT' ? ' (thường 2 người/ca)' : ''} · bấm ☆ để chọn trưởng ca
            {schedule.published && ' · ca đã công bố: người được thêm / rút sẽ nhận thông báo'}
          </div>
          <Row gutter={8} align="middle">
            <Col flex="auto">
              <Input allowClear prefix={<SearchOutlined />} placeholder="Tìm tên" value={search} onChange={(e) => setSearch(e.target.value)} />
            </Col>
            <Col>
              <label style={{ display: 'inline-flex', alignItems: 'center', gap: 6, cursor: 'pointer' }}>
                <Switch size="small" checked={onlyFree} onChange={setOnlyFree} />
                <span style={{ fontSize: 13 }}>Chỉ người rảnh</span>
              </label>
            </Col>
          </Row>
          <div style={{ maxHeight: 380, overflowY: 'auto', display: 'flex', flexDirection: 'column', gap: 6 }}>
            {!list.length && (
              <Empty
                image={Empty.PRESENTED_IMAGE_SIMPLE}
                description={onlyFree ? 'Chưa ai tick rảnh ca này – tắt “Chỉ người rảnh” để chọn người khác' : 'Không tìm thấy'}
              />
            )}
            {list.map((p) => {
              const isLead = p.id === lead;
              const disabled = !!p.clash && !p.chosen;
              return (
                <label key={p.id} className={`pick-row${p.chosen ? ' on' : ''}${disabled ? ' off' : ''}`}>
                  <Checkbox checked={p.chosen} disabled={disabled} onChange={() => !disabled && toggle(p.id)} />
                  <span style={{ flex: 1, minWidth: 0, display: 'block' }}>
                    <span style={{ display: 'block', fontWeight: p.chosen ? 700 : 500 }}>
                      {p.fullName}{' '}
                      {p.cohort && <span style={{ fontSize: 12, color: 'var(--text-muted)', fontWeight: 500 }}>{p.cohort}</span>}
                    </span>
                    <span className="num" style={{ display: 'block', fontSize: 12 }}>
                      {p.free ? (
                        <span style={{ color: 'var(--ok)' }}>● rảnh</span>
                      ) : (
                        <span style={{ color: 'var(--text-faint)' }}>○ không tick ca này</span>
                      )}
                      <span style={{ color: 'var(--text-muted)' }}> · {p.count} ca trong đợt</span>
                      {p.clash && (
                        <span style={{ color: 'var(--danger)' }}>
                          {' '}
                          · trùng {p.clash.label} {locDisplayCode(board.warehouses.find((w) => w.id === p.clash!.warehouseId))}
                        </span>
                      )}
                    </span>
                  </span>
                  <Button
                    type="text"
                    size="small"
                    aria-label={isLead ? 'Bỏ trưởng ca' : 'Chọn làm trưởng ca'}
                    aria-pressed={isLead}
                    disabled={disabled}
                    icon={isLead ? <StarFilled style={{ color: 'var(--warn)' }} /> : <StarOutlined style={{ color: 'var(--text-faint)' }} />}
                    onClick={(e) => {
                      e.preventDefault();
                      e.stopPropagation();
                      makeLead(p.id);
                    }}
                  />
                </label>
              );
            })}
          </div>
        </Space>
      )}
    </Modal>
  );
}

function BoardCell({ s, free, onClick }: { s: ScheduleView | undefined; free: number; onClick: () => void }) {
  if (!s) return <div className="board-cell empty">—</div>;
  const filled = !!s.lead || s.members.length > 0;
  return (
    <button type="button" className={`board-cell${filled ? ' filled' : ''}`} onClick={onClick}>
      {filled ? (
        <span style={{ display: 'block', minWidth: 0, width: '100%' }}>
          {s.lead && (
            <span className="board-name lead" style={{ display: 'block' }}>
              <StarFilled style={{ color: 'var(--warn)', fontSize: 11 }} /> {s.lead.fullName}
            </span>
          )}
          {s.members.map((m) => (
            <span key={m.id} className="board-name" style={{ display: 'block' }}>
              {m.fullName}
            </span>
          ))}
        </span>
      ) : (
        <span className="board-add" style={{ display: 'block' }}>
          + Xếp người
        </span>
      )}
      <span className="board-meta">
        <span style={{ color: free ? 'var(--ok)' : 'var(--text-faint)' }}>{free} rảnh</span>
        {filled && !s.published && <span className="board-draft">nháp</span>}
        {s.shift && <span style={{ color: 'var(--ok)' }}>đã nhận</span>}
      </span>
    </button>
  );
}

function BoardTab({ round, summary }: { round: Round; summary: RoundSummary }) {
  const { message, modal } = App.useApp();
  const qc = useQueryClient();
  const screens = Grid.useBreakpoint();
  const [date, setDate] = useState(round.dates[0]);
  const [whMobile, setWhMobile] = useState<number>();
  const [editing, setEditing] = useState<ScheduleView | null>(null);
  const [busy, setBusy] = useState(false);
  const { data: board, isLoading } = useQuery({
    queryKey: ['roster', 'board', round.id],
    queryFn: () => get<RoundBoard>(`/roster/rounds/${round.id}/board`),
  });

  useEffect(() => {
    if (!round.dates.includes(date)) setDate(round.dates[0]);
  }, [round.dates, date]);

  if (isLoading || !board) return <Spin style={{ display: 'block', margin: 40 }} />;

  const prepare = async () => {
    setBusy(true);
    try {
      const r = await post<{ created: number }>(`/roster/rounds/${round.id}/board`);
      message.success(`Đã tạo ${r.created} ô ca để xếp`);
      qc.invalidateQueries({ queryKey: ['roster'] });
    } catch (e) {
      message.error(errorMessage(e));
    } finally {
      setBusy(false);
    }
  };

  if (!board.schedules.length) {
    return (
      <Empty
        description={
          <>
            Chưa có bảng xếp ca cho đợt này.
            <br />
            Bảng gồm {round.dates.length} ngày × {board.warehouses.map((w) => locDisplayCode(w)).join(', ')} × 7 khung giờ (Setup, Ca 1–5, Thu dọn).
          </>
        }
      >
        <Button type="primary" loading={busy} onClick={prepare}>
          Tạo bảng xếp ca
        </Button>
      </Empty>
    );
  }

  const filled = board.schedules.filter((s) => s.lead || s.members.length);
  const drafts = filled.filter((s) => !s.published);
  const noLead = filled.filter((s) => s.kind === 'SHIFT' && !s.lead);
  const find = (d: string, wid: number, slot: string) => board.schedules.find((s) => s.date === d && s.warehouseId === wid && s.slot === slot);
  const freeAt = (d: string, slot: string, wid: number) => {
    const zone = board.warehouses.find((w) => w.id === wid)?.zone;
    return summary.users.filter((u) => u.entries.includes(`${d}|${slot}`) && (!u.zone || u.zone === zone)).length;
  };
  // Người tick rảnh nhưng chưa được xếp ca nào
  const idle = summary.users.filter((u) => u.entries.length > 0 && !board.schedules.some((s) => peopleIn(s).includes(u.id)));

  const publish = () =>
    modal.confirm({
      title: `Công bố ${drafts.length} ca?`,
      content: (
        <>
          Nhân sự sẽ thấy lịch và nhận thông báo các ca của mình.
          {noLead.length > 0 && (
            <div style={{ color: 'var(--warn)', fontWeight: 600, marginTop: 8 }}>Còn {noLead.length} ca bán chưa có trưởng ca.</div>
          )}
        </>
      ),
      okText: 'Công bố',
      onOk: async () => {
        try {
          const r = await post<{ notified: number }>(`/roster/rounds/${round.id}/publish`);
          message.success(`Đã công bố – ${r.notified} nhân sự nhận thông báo`);
          qc.invalidateQueries({ queryKey: ['roster'] });
        } catch (e) {
          message.error(errorMessage(e));
        }
      },
    });

  const whs = screens.md ? board.warehouses : board.warehouses.filter((w) => w.id === (whMobile ?? board.warehouses[0]?.id));

  return (
    <Space direction="vertical" size={12} style={{ width: '100%' }}>
      <Row gutter={[12, 8]} align="middle" justify="space-between">
        <Col>
          <Space wrap size={6}>
            <Tag color="blue" className="num">
              Đã xếp {filled.length}/{board.schedules.length} ô
            </Tag>
            {drafts.length > 0 ? (
              <Tag color="orange" className="num">
                {drafts.length} ô chưa công bố
              </Tag>
            ) : (
              filled.length > 0 && <Tag color="green">Đã công bố hết</Tag>
            )}
            {noLead.length > 0 && (
              <Tag color="gold" className="num">
                {noLead.length} ca chưa có trưởng ca
              </Tag>
            )}
          </Space>
        </Col>
        <Col>
          <Button type="primary" disabled={!drafts.length} onClick={publish}>
            Công bố lịch{drafts.length ? ` (${drafts.length})` : ''}
          </Button>
        </Col>
      </Row>

      {idle.length > 0 && (
        <Alert
          type="info"
          showIcon
          message={`${idle.length} người đã tick rảnh nhưng chưa được xếp ca nào`}
          description={<span style={{ fontSize: 12 }}>{idle.map((u) => u.fullName).join(', ')}</span>}
        />
      )}

      <div style={{ overflowX: 'auto' }}>
        <Segmented value={date} onChange={(v) => setDate(v as string)} options={round.dates.map((d) => ({ value: d, label: wd(d) }))} />
      </div>
      {!screens.md && (
        <Segmented
          block
          value={whMobile ?? board.warehouses[0]?.id}
          onChange={(v) => setWhMobile(v as number)}
          options={board.warehouses.map((w) => ({ value: w.id, label: locDisplayCode(w) }))}
        />
      )}

      <div style={{ overflowX: 'auto' }}>
        <table className="board-table">
          <thead>
            <tr>
              <th style={{ width: 92 }}>{dayTitle(date).split(' · ')[0]}</th>
              {whs.map((w) => (
                <th key={w.id}>{w.name}</th>
              ))}
            </tr>
          </thead>
          <tbody>
            {board.slots.map((sl: SlotDef) => (
              <tr key={sl.key} className={sl.kind === 'SUPPORT' ? 'support' : undefined}>
                <th>
                  <div style={{ fontWeight: 700 }}>{sl.label}</div>
                  <div className="heat-time">
                    {sl.startTime}–{sl.endTime}
                  </div>
                </th>
                {whs.map((w) => {
                  const s = find(date, w.id, sl.key);
                  return (
                    <td key={w.id}>
                      <BoardCell s={s} free={freeAt(date, sl.key, w.id)} onClick={() => s && setEditing(s)} />
                    </td>
                  );
                })}
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      <AssignModal schedule={editing} board={board} people={summary.users} onClose={() => setEditing(null)} />
    </Space>
  );
}

// =================== Trang ===================

function RoundDetail({ round, onDeleted }: { round: Round; onDeleted: () => void }) {
  const { message, modal } = App.useApp();
  const qc = useQueryClient();
  const [tab, setTab] = useState(round.locked ? 'board' : 'summary');
  const { data: summary, isLoading } = useQuery({
    queryKey: ['roster', 'summary', round.id],
    queryFn: () => get<RoundSummary>(`/roster/rounds/${round.id}/summary`),
  });

  const run = async (fn: () => Promise<unknown>, ok: string) => {
    try {
      await fn();
      message.success(ok);
      qc.invalidateQueries({ queryKey: ['roster'] });
    } catch (e) {
      message.error(errorMessage(e));
    }
  };

  const submitted = round.submitted ?? 0;
  const eligible = round.eligible ?? 0;

  return (
    <Card
      title={
        <Space wrap size={6}>
          <span>{round.title}</span>
          {round.zone && <Tag>{ZONE_LABEL[round.zone]}</Tag>}
          {round.publishedAt ? (
            <Tag color="green">Đã công bố</Tag>
          ) : round.locked ? (
            <Tag>Đã khoá</Tag>
          ) : (
            <Tag color="processing">Đang nhận lịch rảnh</Tag>
          )}
        </Space>
      }
      extra={
        <Space wrap>
          {!round.locked && (
            <Button
              onClick={() =>
                run(
                  () => post<{ reminded: number }>(`/roster/rounds/${round.id}/remind`).then((r) => message.info(`Đã nhắc ${r.reminded} người`)),
                  'Đã gửi nhắc',
                )
              }
            >
              Nhắc người chưa báo
            </Button>
          )}
          <Button onClick={() => downloadFile(`/roster/rounds/${round.id}/export.xlsx`, {}, `lich-ranh-${round.title}.xlsx`)}>
            Xuất Excel
          </Button>
          {round.status === 'OPEN' ? (
            <Button onClick={() => run(() => patch(`/roster/rounds/${round.id}`, { status: 'CLOSED' }), 'Đã khoá – nhân sự không sửa được nữa')}>
              Khoá
            </Button>
          ) : (
            !round.publishedAt && (
              <Button
                onClick={() =>
                  run(
                    () =>
                      patch(`/roster/rounds/${round.id}`, {
                        status: 'OPEN',
                        deadline: dayjs(round.deadline).isBefore(dayjs()) ? dayjs().add(1, 'day').toISOString() : undefined,
                      }),
                    'Đã mở lại',
                  )
                }
              >
                Mở lại
              </Button>
            )
          )}
          {!round.publishedAt && (
            <Button
              danger
              onClick={() =>
                modal.confirm({
                  title: `Xoá đợt "${round.title}"?`,
                  content: 'Mất toàn bộ lịch rảnh nhân sự đã báo và bảng xếp ca nháp.',
                  okText: 'Xoá',
                  okButtonProps: { danger: true },
                  onOk: () => run(() => del(`/roster/rounds/${round.id}`), 'Đã xoá').then(onDeleted),
                })
              }
            >
              Xoá đợt
            </Button>
          )}
        </Space>
      }
    >
      <Row gutter={[16, 8]} style={{ marginBottom: 12 }}>
        <Col xs={24} md={12}>
          <div className="sec-label" style={{ marginBottom: 4 }}>
            Đã báo lịch
          </div>
          <Progress
            percent={eligible ? Math.round((submitted / eligible) * 100) : 0}
            format={() => <span className="num">{`${submitted}/${eligible}`}</span>}
            strokeColor={BRAND}
            trailColor="var(--surface-subtle)"
          />
        </Col>
        <Col xs={24} md={12}>
          <div className="sec-label" style={{ marginBottom: 4 }}>
            Hạn chót
          </div>
          <div className="num">
            {dayjs(round.deadline).format('HH:mm dddd DD/MM')} · <b>{timeLeft(round.deadline)}</b>
          </div>
          <div className="num" style={{ fontSize: 12, color: 'var(--text-muted)' }}>
            Ngày sự kiện: {round.dates.map(dd).join(', ')}
          </div>
        </Col>
      </Row>
      {isLoading || !summary ? (
        <Spin style={{ display: 'block', margin: 40 }} />
      ) : (
        <Tabs
          activeKey={tab}
          onChange={setTab}
          items={[
            { key: 'summary', label: 'Lịch rảnh', children: <SummaryTab round={round} summary={summary} /> },
            { key: 'board', label: 'Xếp ca', children: <BoardTab round={round} summary={summary} /> },
          ]}
        />
      )}
    </Card>
  );
}

export default function RosterPage() {
  const { data: rounds = [], isLoading } = useRounds();
  const [selected, setSelected] = useState<number>();
  const [creating, setCreating] = useState(false);
  const current = rounds.find((r) => r.id === selected) ?? rounds[0];

  return (
    <>
      <div className="page-header">
        <div>
          <h1 className="page-title">Lịch rảnh &amp; xếp ca</h1>
          <div style={{ fontSize: 12, color: 'var(--text-muted)', marginTop: 2 }}>
            Thứ 7: mở đợt cho nhân sự tick · Chủ nhật: xếp ca theo lịch rảnh rồi công bố
          </div>
        </div>
        <Button type="primary" icon={<PlusOutlined />} onClick={() => setCreating(true)}>
          Mở đợt báo lịch
        </Button>
      </div>

      {isLoading ? (
        <Spin style={{ display: 'block', margin: 40 }} />
      ) : !rounds.length ? (
        <Card>
          <Empty description="Chưa có đợt nào. Bấm “Mở đợt báo lịch” để nhân sự bắt đầu tick lịch rảnh." />
        </Card>
      ) : (
        <>
          <div className="loc-strip" style={{ margin: '0 0 12px', padding: '2px 0 8px' }}>
            {rounds.map((r) => {
              const active = r.id === current?.id;
              return (
                <button
                  key={r.id}
                  type="button"
                  aria-pressed={active}
                  onClick={() => setSelected(r.id)}
                  style={{
                    flex: '0 0 auto',
                    minWidth: 200,
                    textAlign: 'left',
                    font: 'inherit',
                    color: 'var(--text)',
                    cursor: 'pointer',
                    padding: '10px 14px',
                    borderRadius: 'var(--radius-lg)',
                    border: active ? '1.5px solid var(--brand)' : '1px solid var(--border-subtle)',
                    background: active ? 'var(--brand-soft)' : 'var(--surface)',
                  }}
                >
                  <span style={{ display: 'block', fontWeight: 700 }}>{r.title}</span>
                  <span className="num" style={{ display: 'block', fontSize: 12, color: 'var(--text-muted)', marginTop: 2 }}>
                    {r.dates.length} ngày · {r.submitted ?? 0}/{r.eligible ?? 0} đã báo
                  </span>
                  <span style={{ display: 'block', marginTop: 6 }}>
                    {r.publishedAt ? (
                      <Tag color="green">Đã công bố</Tag>
                    ) : r.locked ? (
                      <Tag>Đã khoá</Tag>
                    ) : (
                      <Tag color="processing">{timeLeft(r.deadline)}</Tag>
                    )}
                  </span>
                </button>
              );
            })}
          </div>
          {current && <RoundDetail key={current.id} round={current} onDeleted={() => setSelected(undefined)} />}
        </>
      )}

      <CreateRoundModal open={creating} onClose={() => setCreating(false)} onCreated={setSelected} />
    </>
  );
}
