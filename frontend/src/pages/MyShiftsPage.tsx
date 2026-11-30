import { useQuery, useQueryClient } from '@tanstack/react-query';
import { Alert, App, Button, Card, Empty, Input, Modal, Radio, Select, Space, Spin, Tag, Typography } from 'antd';
import dayjs from 'dayjs';
import { useMemo, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { errorMessage, get, post } from '../api/client';
import type { MyShift, SwapCandidate, SwapRow } from '../api/types';
import OpenShiftModal, { type OpenShiftTarget } from '../components/OpenShiftModal';
import { useAuth } from '../hooks/auth';
import { useCurrentShifts, useMyShifts, useRounds, useSwaps } from '../hooks/queries';
import { vnNowHm, vnToday } from '../utils/format';

const dayLabel = (date: string, today: string) => {
  const d = dayjs(date);
  const base = d.format('dddd DD/MM').replace(/^./, (c) => c.toUpperCase());
  if (date === today) return `Hôm nay · ${base}`;
  if (d.isSame(dayjs(today).add(1, 'day'), 'day')) return `Ngày mai · ${base}`;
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
                    {c.shifts > 0 && (
                      <Typography.Text type="secondary" className="num">
                        · {c.shifts} ca
                      </Typography.Text>
                    )}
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

function SwapCard({ r, kind, today }: { r: SwapRow; kind: 'incoming' | 'open'; today: string }) {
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
    <div
      className="m-card"
      style={{
        borderLeft: kind === 'incoming' ? '5px solid var(--warn)' : undefined,
        background: kind === 'incoming' ? 'var(--warn-bg)' : undefined,
      }}
    >
      <div className="m-card-head">
        <div>
          <b>{r.fromName}</b> {kind === 'incoming' ? 'nhờ bạn nhận ca' : 'cần người nhận ca'}
          <div style={{ marginTop: 4, display: 'flex', flexWrap: 'wrap', gap: 4 }}>
            <Tag color="blue" className="num" style={{ marginInlineEnd: 0 }}>
              {r.label} · {r.startTime}–{r.endTime}
            </Tag>
            <Tag className="num" style={{ marginInlineEnd: 0 }}>
              {dayLabel(r.date, today)}
            </Tag>
            {r.isLead && (
              <Tag color="gold" style={{ marginInlineEnd: 0 }}>
                Trưởng ca
              </Tag>
            )}
          </div>
          <div style={{ fontSize: 12, color: 'var(--text-muted)', marginTop: 4 }}>{r.warehouseName}</div>
          {r.note && <div style={{ fontSize: 13, marginTop: 4 }}>“{r.note}”</div>}
        </div>
      </div>
      <div className="m-card-actions">
        <Button
          type="primary"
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
          <Button loading={busy === 'decline'} onClick={() => act('decline')}>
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
  const navigate = useNavigate();
  const { data: shifts = [], isLoading } = useMyShifts();
  const { data: currentShifts = [] } = useCurrentShifts();
  const { data: swaps } = useSwaps();
  const { data: rounds = [] } = useRounds();
  const [swapping, setSwapping] = useState<MyShift | null>(null);
  const [openTarget, setOpenTarget] = useState<OpenShiftTarget | null>(null);
  const [joiningId, setJoiningId] = useState<number | null>(null);

  const today = vnToday();
  const nowHm = vnNowHm();

  const currentShiftById = useMemo(() => new Map(currentShifts.map((cs) => [cs.id, cs])), [currentShifts]);
  const openShiftAtWarehouse = (warehouseId: number) => currentShifts.find((cs) => cs.warehouseId === warehouseId);

  const pendingRound = rounds.find((r) => !r.locked && !r.mySubmittedAt);
  const upcoming = useMemo(
    () => shifts.filter((s) => s.shift?.status === 'OPEN' || s.date > today || (s.date === today && s.endTime > nowHm)),
    [shifts, today, nowHm],
  );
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

  const joinShift = async (shiftId: number) => {
    setJoiningId(shiftId);
    try {
      await post(`/shifts/${shiftId}/join`);
      message.success(`Đã vào ca #${shiftId}`);
      qc.invalidateQueries({ queryKey: ['shifts'] });
      qc.invalidateQueries({ queryKey: ['overview'] });
      qc.invalidateQueries({ queryKey: ['schedules'] });
      navigate(`/shifts/${shiftId}`);
    } catch (e) {
      message.error(errorMessage(e));
    } finally {
      setJoiningId(null);
    }
  };

  const incoming = swaps?.incoming ?? [];
  const open = swaps?.open ?? [];
  const history = (swaps?.outgoing ?? []).filter((r) => r.status !== 'PENDING').slice(0, 8);

  return (
    <div style={{ maxWidth: 760, margin: '0 auto' }}>
      <h1 className="page-title" style={{ marginBottom: 4 }}>
        Ca của tôi
      </h1>
      <Typography.Text type="secondary" style={{ fontSize: 13, display: 'block', marginBottom: 14 }}>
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
        <Card size="small" style={{ marginBottom: 12 }} title="Đang cần người nhận ca">
          <Space direction="vertical" size={10} style={{ width: '100%' }}>
            {incoming.map((r) => (
              <SwapCard key={r.id} r={r} kind="incoming" today={today} />
            ))}
            {open.map((r) => (
              <SwapCard key={r.id} r={r} kind="open" today={today} />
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
                <div
                  className="sec-label num"
                  style={{
                    marginBottom: 8,
                    color: date === today ? 'var(--brand)' : 'var(--text-muted)',
                  }}
                >
                  {dayLabel(date, today)}
                </div>
                <Space direction="vertical" size={8} style={{ width: '100%' }}>
                  {list.map((s) => {
                    const mates = [s.lead, ...s.members].filter((m) => m && m.id !== user?.id);
                    const liveShift = s.shift?.status === 'OPEN' ? currentShiftById.get(s.shift.id) : undefined;
                    const inLiveShift = liveShift
                      ? liveShift.leadId === user?.id || liveShift.members.some((m) => m.userId === user?.id)
                      : false;
                    const canReceiveShift = s.date === today && s.kind === 'SHIFT' && !s.shift && !openShiftAtWarehouse(s.warehouseId);
                    const canJoinOpenShift = s.shift?.status === 'OPEN' && !!liveShift && !inLiveShift;
                    const hasShiftActions = canReceiveShift || canJoinOpenShift || !!s.shift;
                    const showActions = hasShiftActions || !!s.pendingSwap || s.canSwap;

                    return (
                      <div
                        key={s.id}
                        className="m-card"
                        style={{
                          borderLeft:
                            s.shift?.status === 'OPEN'
                              ? '4px solid var(--ok)'
                              : s.isLead
                                ? '4px solid var(--brand)'
                                : '4px solid var(--cyan)',
                        }}
                      >
                        <div className="m-card-head">
                          <div>
                            <span className="font-display" style={{ fontWeight: 700, fontSize: 16 }}>
                              {s.label}
                            </span>{' '}
                            <span className="num" style={{ color: 'var(--text-muted)' }}>
                              {s.startTime}–{s.endTime}
                            </span>
                            <div style={{ fontSize: 13, color: 'var(--text-muted)', marginTop: 2 }}>{s.warehouseName}</div>
                          </div>
                          <Space size={4} direction="vertical" align="end">
                            {s.isLead && (
                              <Tag color="gold" style={{ marginInlineEnd: 0 }}>
                                Trưởng ca
                              </Tag>
                            )}
                            {s.kind === 'SUPPORT' && (
                              <Tag color="cyan" style={{ marginInlineEnd: 0 }}>
                                Hỗ trợ
                              </Tag>
                            )}
                            {s.shift?.status === 'OPEN' && (
                              <Tag color="green" style={{ marginInlineEnd: 0 }}>
                                Đang trực
                              </Tag>
                            )}
                            {s.shift?.status === 'CLOSED' && (
                              <Tag style={{ marginInlineEnd: 0 }}>Đã kết ca</Tag>
                            )}
                          </Space>
                        </div>
                        {mates.length > 0 && (
                          <div style={{ fontSize: 13, color: 'var(--text-muted)' }}>
                            Cùng ca: {mates.map((m) => `${m!.fullName}${m!.id === s.lead?.id ? ' (Trưởng ca)' : ''}`).join(', ')}
                          </div>
                        )}
                        {showActions && (
                          <div className="m-card-actions" style={{ flexWrap: 'wrap', alignItems: 'center' }}>
                            {canJoinOpenShift && s.shift && (
                              <Button type="primary" className="cta-accent" loading={joiningId === s.shift.id} onClick={() => joinShift(s.shift!.id)}>
                                Vào ca
                              </Button>
                            )}
                            {canReceiveShift && (
                              <Button type="primary" className="cta-accent" onClick={() => setOpenTarget({ schedule: s })}>
                                Nhận ca
                              </Button>
                            )}
                            {s.shift && (
                              <Button onClick={() => navigate(`/shifts/${s.shift!.id}`)}>Xem ca</Button>
                            )}
                            {s.pendingSwap ? (
                              <>
                                <Tag color="gold" style={{ textAlign: 'center', padding: '5px 8px', margin: 0 }}>
                                  Đang nhờ {s.pendingSwap.toName ?? 'mọi người'} nhận
                                </Tag>
                                <Button onClick={() => cancelSwap(s.pendingSwap!.id)}>Huỷ yêu cầu</Button>
                              </>
                            ) : (
                              s.canSwap && <Button onClick={() => setSwapping(s)}>Đổi ca</Button>
                            )}
                          </div>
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
                <span className="num">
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
      <OpenShiftModal target={openTarget} onClose={() => setOpenTarget(null)} />
    </div>
  );
}
