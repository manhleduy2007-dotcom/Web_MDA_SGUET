import { CheckOutlined, CloseOutlined, StarFilled, SwapOutlined, TeamOutlined, UserSwitchOutlined } from '@ant-design/icons';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { Alert, App, Button, Card, Empty, Input, Modal, Radio, Select, Space, Spin, Tag, Typography } from 'antd';
import dayjs from 'dayjs';
import { useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { errorMessage, get, post } from '../api/client';
import type { MyShift, SwapCandidate, SwapRow } from '../api/types';
import { useAuth } from '../hooks/auth';
import { useMyShifts, useRounds, useSwaps } from '../hooks/queries';

const BRAND = 'var(--brand)';

const dayLabel = (date: string) => {
  const d = dayjs(date);
  const base = d.format('dddd DD/MM').replace(/^./, (c) => c.toUpperCase());
  if (d.isSame(dayjs(), 'day')) return `Hôm nay · ${base}`;
  if (d.isSame(dayjs().add(1, 'day'), 'day')) return `Ngày mai · ${base}`;
  return base;
};
const shortDay = (date: string) => dayjs(date).format('DD/MM');

// ---------------- Gửi yêu cầu đổi ca ----------------

function SwapModal({ shift, onClose }: { shift: MyShift | null; onClose: () => void }) {
  const { message } = App.useApp();
  const qc = useQueryClient();
  const [mode, setMode] = useState<'direct' | 'open'>('direct');
  const [toUserId, setToUserId] = useState<number>();
  const [note, setNote] = useState('');
  const [busy, setBusy] = useState(false);
  const { data: candidates = [], isLoading } = useQuery({
    queryKey: ['roster', 'candidates', shift?.id],
    queryFn: () => get<SwapCandidate[]>('/roster/swap-candidates', { scheduleId: shift!.id }),
    enabled: !!shift,
  });
  const freeCount = candidates.filter((c) => c.free).length;

  const submit = async () => {
    if (mode === 'direct' && !toUserId) return message.warning('Chọn người nhận ca');
    setBusy(true);
    try {
      await post('/roster/swaps', { scheduleId: shift!.id, toUserId: mode === 'direct' ? toUserId : undefined, note: note.trim() || undefined });
      message.success(mode === 'direct' ? 'Đã gửi – chờ người đó bấm Nhận' : 'Đã đăng – ai rảnh bấm Nhận là xong');
      qc.invalidateQueries({ queryKey: ['schedules'] });
      setToUserId(undefined);
      setNote('');
      onClose();
    } catch (e) {
      message.error(errorMessage(e));
    } finally {
      setBusy(false);
    }
  };

  return (
    <Modal
      open={!!shift}
      onCancel={onClose}
      onOk={submit}
      confirmLoading={busy}
      okText="Gửi yêu cầu"
      title={shift && `Đổi ${shift.label} · ${shortDay(shift.date)} (${shift.startTime}–${shift.endTime})`}
      destroyOnHidden
    >
      {shift && (
        <Space direction="vertical" size={12} style={{ width: '100%' }}>
          <Typography.Text type="secondary" style={{ fontSize: 13 }}>
            {shift.warehouseName}
            {shift.isLead && ' · Bạn là trưởng ca – người nhận sẽ làm trưởng ca thay bạn'}
          </Typography.Text>
          <Radio.Group value={mode} onChange={(e) => setMode(e.target.value)} optionType="button" buttonStyle="solid" style={{ display: 'flex' }}>
            <Radio.Button value="direct" style={{ flex: 1, textAlign: 'center' }}>
              Nhờ 1 người
            </Radio.Button>
            <Radio.Button value="open" style={{ flex: 1, textAlign: 'center' }}>
              Ai rảnh cũng được
            </Radio.Button>
          </Radio.Group>
          {mode === 'direct' ? (
            <Select
              showSearch
              size="large"
              loading={isLoading}
              placeholder="Chọn người đã đồng ý nhận ca (trong nhóm trực)"
              value={toUserId}
              onChange={setToUserId}
              optionFilterProp="search"
              style={{ width: '100%' }}
              options={candidates.map((c) => ({
                value: c.id,
                search: `${c.fullName} ${c.cohort ?? ''}`,
                label: (
                  <Space size={6}>
                    {c.fullName}
                    {c.cohort && <Typography.Text type="secondary">{c.cohort}</Typography.Text>}
                    {c.free && <Tag color="green">đã tick rảnh</Tag>}
                    {c.shifts > 0 && <Typography.Text type="secondary">· {c.shifts} ca</Typography.Text>}
                  </Space>
                ),
              }))}
              notFoundContent="Không có ai nhận được ca này (khác khu vực hoặc trùng giờ)"
            />
          ) : (
            <Alert
              type="info"
              showIcon
              message={`Yêu cầu sẽ hiện cho mọi người cùng khu vực, không trùng giờ. ${freeCount} người đã tick rảnh ca này sẽ nhận thông báo.`}
            />
          )}
          <Input.TextArea placeholder="Lời nhắn (không bắt buộc)" value={note} onChange={(e) => setNote(e.target.value)} maxLength={300} autoSize={{ minRows: 2 }} />
          <Typography.Text type="secondary" style={{ fontSize: 12 }}>
            Bạn vẫn có tên trong ca cho tới khi có người bấm Nhận.
          </Typography.Text>
        </Space>
      )}
    </Modal>
  );
}

// ---------------- Thẻ yêu cầu đổi ca ----------------

function SwapCard({ r, kind }: { r: SwapRow; kind: 'incoming' | 'open' }) {
  const { message, modal } = App.useApp();
  const qc = useQueryClient();
  const [busy, setBusy] = useState<string | null>(null);
  const act = async (action: 'accept' | 'decline') => {
    setBusy(action);
    try {
      await post(`/roster/swaps/${r.id}/${action}`);
      message.success(action === 'accept' ? `Đã nhận ${r.label} ngày ${shortDay(r.date)}` : 'Đã từ chối');
      qc.invalidateQueries({ queryKey: ['schedules'] });
    } catch (e) {
      message.error(errorMessage(e));
      qc.invalidateQueries({ queryKey: ['schedules'] });
    } finally {
      setBusy(null);
    }
  };
  return (
    <div className="m-card" style={{ borderColor: kind === 'incoming' ? '#ffd591' : undefined, background: kind === 'incoming' ? '#fffbf2' : undefined }}>
      <div className="m-card-head">
        <div>
          <b>{r.fromName}</b> {kind === 'incoming' ? 'nhờ bạn nhận ca' : 'cần người nhận ca'}
          <div style={{ marginTop: 4 }}>
            <Tag color="blue">
              {r.label} · {r.startTime}–{r.endTime}
            </Tag>
            <Tag>{dayLabel(r.date)}</Tag>
            {r.isLead && (
              <Tag color="gold" icon={<StarFilled />}>
                Trưởng ca
              </Tag>
            )}
          </div>
          <div style={{ fontSize: 12, color: 'var(--text-muted)' }}>{r.warehouseName}</div>
          {r.note && <div style={{ fontSize: 13, marginTop: 4 }}>“{r.note}”</div>}
        </div>
      </div>
      <div className="m-card-actions">
        <Button
          type="primary"
          icon={<CheckOutlined />}
          loading={busy === 'accept'}
          onClick={() =>
            modal.confirm({
              title: `Nhận ${r.label} ngày ${shortDay(r.date)}?`,
              content: `${r.startTime}–${r.endTime} tại ${r.warehouseName}${r.isLead ? '. Bạn sẽ là trưởng ca.' : '.'}`,
              okText: 'Nhận ca',
              cancelText: 'Thôi',
              onOk: () => act('accept'),
            })
          }
        >
          Nhận ca
        </Button>
        {kind === 'incoming' && (
          <Button icon={<CloseOutlined />} loading={busy === 'decline'} onClick={() => act('decline')}>
            Không nhận được
          </Button>
        )}
      </div>
    </div>
  );
}

// ---------------- Trang ----------------

const SWAP_STATUS: Record<SwapRow['status'], { text: string; color: string }> = {
  PENDING: { text: 'Đang chờ', color: 'gold' },
  ACCEPTED: { text: 'Đã có người nhận', color: 'green' },
  DECLINED: { text: 'Bị từ chối', color: 'red' },
  CANCELLED: { text: 'Đã huỷ', color: 'default' },
};

export default function MyShiftsPage() {
  const { user } = useAuth();
  const { message } = App.useApp();
  const qc = useQueryClient();
  const { data: shifts = [], isLoading } = useMyShifts();
  const { data: swaps } = useSwaps();
  const { data: rounds = [] } = useRounds();
  const [swapping, setSwapping] = useState<MyShift | null>(null);

  const pendingRound = rounds.find((r) => !r.locked && !r.mySubmittedAt);
  const upcoming = useMemo(() => shifts.filter((s) => dayjs(`${s.date} ${s.endTime}`).isAfter(dayjs())), [shifts]);
  const byDate = useMemo(() => {
    const m = new Map<string, MyShift[]>();
    for (const s of upcoming) m.set(s.date, [...(m.get(s.date) ?? []), s]);
    return [...m.entries()];
  }, [upcoming]);

  const cancelSwap = async (id: number) => {
    try {
      await post(`/roster/swaps/${id}/cancel`);
      message.success('Đã huỷ yêu cầu đổi ca');
      qc.invalidateQueries({ queryKey: ['schedules'] });
    } catch (e) {
      message.error(errorMessage(e));
    }
  };

  const incoming = swaps?.incoming ?? [];
  const open = swaps?.open ?? [];
  const history = (swaps?.outgoing ?? []).filter((r) => r.status !== 'PENDING').slice(0, 8);

  return (
    <div style={{ maxWidth: 760, margin: '0 auto' }}>
      <Typography.Title level={4} style={{ margin: 0 }}>
        Ca của tôi
      </Typography.Title>
      <Typography.Text type="secondary" style={{ fontSize: 12, display: 'block', marginBottom: 12 }}>
        Không đi được? Nhắn nhóm trực, rồi bấm “Đổi ca” – người kia bấm Nhận là xong, không cần admin duyệt.
      </Typography.Text>

      {pendingRound && (
        <Alert
          type="warning"
          showIcon
          style={{ marginBottom: 12 }}
          message={`Bạn chưa báo lịch rảnh "${pendingRound.title}"`}
          action={
            <Link to="/availability">
              <Button size="small" type="primary">
                Báo ngay
              </Button>
            </Link>
          }
        />
      )}

      {(incoming.length > 0 || open.length > 0) && (
        <Card
          size="small"
          style={{ marginBottom: 12 }}
          title={
            <Space>
              <UserSwitchOutlined style={{ color: BRAND }} /> Đang cần người nhận ca
            </Space>
          }
        >
          <Space direction="vertical" size={10} style={{ width: '100%' }}>
            {incoming.map((r) => (
              <SwapCard key={r.id} r={r} kind="incoming" />
            ))}
            {open.map((r) => (
              <SwapCard key={r.id} r={r} kind="open" />
            ))}
          </Space>
        </Card>
      )}

      <Card size="small" title="Ca sắp tới" style={{ marginBottom: 12 }}>
        {isLoading ? (
          <Spin style={{ display: 'block', margin: 24 }} />
        ) : !byDate.length ? (
          <Empty image={Empty.PRESENTED_IMAGE_SIMPLE} description="Bạn chưa có ca nào sắp tới" />
        ) : (
          <Space direction="vertical" size={14} style={{ width: '100%' }}>
            {byDate.map(([date, list]) => (
              <div key={date}>
                <div style={{ fontWeight: 700, marginBottom: 6, color: dayjs(date).isSame(dayjs(), 'day') ? BRAND : undefined }}>{dayLabel(date)}</div>
                <Space direction="vertical" size={8} style={{ width: '100%' }}>
                  {list.map((s) => {
                    const mates = [s.lead, ...s.members].filter((m) => m && m.id !== user?.id);
                    return (
                      <div key={s.id} className="m-card" style={{ borderColor: s.isLead ? '#ffe58f' : undefined }}>
                        <div className="m-card-head">
                          <div>
                            <span style={{ fontWeight: 700, fontSize: 16 }}>{s.label}</span>{' '}
                            <span style={{ color: '#666' }}>
                              {s.startTime}–{s.endTime}
                            </span>
                            <div style={{ fontSize: 13, color: '#555' }}>{s.warehouseName}</div>
                          </div>
                          <Space size={4} direction="vertical" align="end">
                            {s.isLead && (
                              <Tag color="gold" icon={<StarFilled />} style={{ marginInlineEnd: 0 }}>
                                Trưởng ca
                              </Tag>
                            )}
                            {s.kind === 'SUPPORT' && (
                              <Tag color="green" style={{ marginInlineEnd: 0 }}>
                                Hỗ trợ
                              </Tag>
                            )}
                            {s.shift?.status === 'OPEN' && (
                              <Tag color="green" style={{ marginInlineEnd: 0 }}>
                                Đang trực
                              </Tag>
                            )}
                          </Space>
                        </div>
                        {mates.length > 0 && (
                          <div style={{ fontSize: 13, color: '#666' }}>
                            <TeamOutlined /> Cùng ca: {mates.map((m) => `${m!.fullName}${m!.id === s.lead?.id ? ' ★' : ''}`).join(', ')}
                          </div>
                        )}
                        {s.pendingSwap ? (
                          <div className="m-card-actions" style={{ alignItems: 'center' }}>
                            <Tag color="gold" style={{ flex: 1, textAlign: 'center', padding: '5px 8px', margin: 0 }}>
                              Đang nhờ {s.pendingSwap.toName ?? 'mọi người'} nhận
                            </Tag>
                            <Button onClick={() => cancelSwap(s.pendingSwap!.id)}>Huỷ yêu cầu</Button>
                          </div>
                        ) : (
                          s.canSwap && (
                            <div className="m-card-actions">
                              <Button icon={<SwapOutlined />} onClick={() => setSwapping(s)}>
                                Đổi ca
                              </Button>
                            </div>
                          )
                        )}
                      </div>
                    );
                  })}
                </Space>
              </div>
            ))}
          </Space>
        )}
      </Card>

      {history.length > 0 && (
        <Card size="small" title="Yêu cầu đổi ca gần đây">
          <Space direction="vertical" size={6} style={{ width: '100%' }}>
            {history.map((r) => (
              <div key={r.id} style={{ display: 'flex', justifyContent: 'space-between', gap: 8, fontSize: 13 }}>
                <span>
                  {r.label} {shortDay(r.date)} · {r.warehouseName.split(' – ')[0]}
                  {r.acceptedByName && <Typography.Text type="secondary"> → {r.acceptedByName}</Typography.Text>}
                </span>
                <Tag color={SWAP_STATUS[r.status].color} style={{ marginInlineEnd: 0 }}>
                  {SWAP_STATUS[r.status].text}
                </Tag>
              </div>
            ))}
          </Space>
        </Card>
      )}

      <SwapModal shift={swapping} onClose={() => setSwapping(null)} />
    </div>
  );
}
