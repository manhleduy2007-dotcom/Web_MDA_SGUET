import ScheduleTabs from "../components/ScheduleTabs";
import {
  CheckCircleFilled,
  ClockCircleOutlined,
  LockOutlined,
  SendOutlined,
} from "@ant-design/icons";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import {
  Alert,
  App,
  Button,
  Card,
  Empty,
  Input,
  Segmented,
  Space,
  Spin,
  Tag,
  Typography,
} from "antd";
import dayjs from "../utils/dayjs";
import { useEffect, useMemo, useState } from "react";
import { Link } from "react-router-dom";
import { errorMessage, get, put } from "../api/client";
import type { MyAvailability, Round, SlotDef } from "../api/types";
import { useRounds } from "../hooks/queries";

const BRAND = "var(--brand)";

export const ZONE_LABEL: Record<string, string> = {
  CITY: "Nội thành (G3 · GD4)",
  HOA_LAC: "Hoà Lạc",
};

/** "Còn 1 ngày 3 giờ" / "Còn 45 phút" */
export function timeLeft(deadline: string) {
  const ms = dayjs(deadline).diff(dayjs());
  if (ms <= 0) return "Đã hết hạn";
  const h = Math.floor(ms / 3_600_000);
  const m = Math.floor((ms % 3_600_000) / 60_000);
  if (h >= 24) return `Còn ${Math.floor(h / 24)} ngày ${h % 24} giờ`;
  if (h > 0) return `Còn ${h} giờ ${m} phút`;
  return `Còn ${m} phút`;
}

export const dayTitle = (d: string) =>
  dayjs(d)
    .format("dddd · DD/MM")
    .replace(/^./, (c) => c.toUpperCase());
const hm = (t: string) => t.replace(":00", "h").replace(":", "h");

function RoundStatusTag({ r }: { r: Round }) {
  if (r.locked) return <Tag icon={<LockOutlined />}>Đã khoá</Tag>;
  if (r.mySubmittedAt)
    return (
      <Tag color="green" icon={<CheckCircleFilled />}>
        Đã gửi
      </Tag>
    );
  return (
    <Tag color="gold" icon={<ClockCircleOutlined />}>
      Chưa gửi
    </Tag>
  );
}

/** Ô chọn 1 khung giờ */
function SlotChip({
  slot,
  on,
  disabled,
  onClick,
}: {
  slot: SlotDef;
  on: boolean;
  disabled: boolean;
  onClick: () => void;
}) {
  const support = slot.kind === "SUPPORT";
  return (
    <button
      type="button"
      className={`slot-chip${on ? " on" : ""}${support ? " support" : ""}`}
      aria-pressed={on}
      disabled={disabled}
      onClick={onClick}
    >
      <span className="slot-chip-label">{slot.label}</span>
      <span className="slot-chip-time">
        {hm(slot.startTime)}–{hm(slot.endTime)}
      </span>
      {on && <CheckCircleFilled className="slot-chip-check" />}
    </button>
  );
}

function RoundForm({ roundId }: { roundId: number }) {
  const { message, modal } = App.useApp();
  const qc = useQueryClient();
  const { data, isLoading } = useQuery({
    queryKey: ["roster", "me", roundId],
    queryFn: () => get<MyAvailability>(`/roster/rounds/${roundId}/me`),
  });
  const [picked, setPicked] = useState<Set<string>>(new Set());
  const [note, setNote] = useState("");
  const [dirty, setDirty] = useState(false);
  const [saving, setSaving] = useState(false);

  // Nạp lựa chọn đã lưu (không ghi đè khi đang sửa dở)
  useEffect(() => {
    if (!data || dirty) return;
    setPicked(new Set(data.entries.map((e) => `${e.date}|${e.slot}`)));
    setNote(data.note ?? "");
  }, [data, dirty]);

  const toggle = (key: string) => {
    setDirty(true);
    setPicked((p) => {
      const n = new Set(p);
      if (n.has(key)) n.delete(key);
      else n.add(key);
      return n;
    });
  };
  const setDay = (date: string, all: boolean) => {
    setDirty(true);
    setPicked((p) => {
      const n = new Set(p);
      for (const s of data!.slots) {
        const k = `${date}|${s.key}`;
        if (all) n.add(k);
        else n.delete(k);
      }
      return n;
    });
  };

  const submit = async () => {
    const doSave = async () => {
      setSaving(true);
      try {
        await put(`/roster/rounds/${roundId}/me`, {
          entries: [...picked].map((k) => {
            const [date, slot] = k.split("|");
            return { date, slot };
          }),
          note: note.trim() || undefined,
        });
        message.success(
          picked.size
            ? `Đã gửi lịch rảnh: ${picked.size} ca`
            : "Đã báo: không rảnh ca nào",
        );
        setDirty(false);
        qc.invalidateQueries({ queryKey: ["roster"] });
      } catch (e) {
        message.error(errorMessage(e));
      } finally {
        setSaving(false);
      }
    };
    if (!picked.size) {
      modal.confirm({
        title: "Bạn không rảnh ca nào?",
        content: "Admin sẽ biết bạn đã báo nhưng tuần này không đi trực được.",
        okText: "Đúng, gửi",
        cancelText: "Chọn lại",
        onOk: doSave,
      });
      return;
    }
    await doSave();
  };

  if (isLoading || !data)
    return <Spin style={{ display: "block", margin: 40 }} />;
  const { round, slots } = data;
  const locked = round.locked;

  return (
    <>
      <Card styles={{ body: { padding: 16 } }} style={{ marginBottom: 12 }}>
        <Space direction="vertical" size={4} style={{ width: "100%" }}>
          <Space wrap size={6}>
            <Typography.Text strong style={{ fontSize: 16 }}>
              {round.title}
            </Typography.Text>
            {round.zone && <Tag>{ZONE_LABEL[round.zone]}</Tag>}
          </Space>
          <Typography.Text type={locked ? "secondary" : undefined}>
            <ClockCircleOutlined /> Hạn chót{" "}
            {dayjs(round.deadline).format("HH:mm dddd DD/MM")} ·{" "}
            <b style={{ color: locked ? undefined : BRAND }}>
              {timeLeft(round.deadline)}
            </b>
          </Typography.Text>
          {data.submittedAt && (
            <Typography.Text type="success">
              <CheckCircleFilled /> Đã gửi lúc{" "}
              {dayjs(data.submittedAt).format("HH:mm DD/MM")}
              {!locked && " – vẫn sửa được tới hạn chót"}
            </Typography.Text>
          )}
        </Space>
      </Card>

      {locked ? (
        <Alert
          type="info"
          showIcon
          style={{ marginBottom: 12 }}
          message={
            round.publishedAt
              ? "Lịch trực đã được công bố"
              : "Đã hết hạn báo lịch rảnh"
          }
          description={
            round.publishedAt ? (
              <>
                Xem các ca của bạn ở <Link to="/my-shifts">Ca của tôi</Link>.
                Không đi được thì đổi ca với người khác ở đó.
              </>
            ) : (
              "Admin đang xếp ca. Cần sửa lịch rảnh thì nhắn admin."
            )
          }
        />
      ) : (
        <Typography.Paragraph
          type="secondary"
          style={{ fontSize: 13, marginBottom: 12 }}
        >
          Chạm vào các ca bạn <b>rảnh</b> (đỏ = đã chọn). Khung{" "}
          <b>Hỗ trợ</b> riêng bên dưới: Setup sáng (7h–8h) dựng bàn, Thu dọn tối
          (18h–18h30) dọn bàn.
        </Typography.Paragraph>
      )}

      <Space direction="vertical" size={12} style={{ width: "100%" }}>
        {round.dates.map((date) => {
          const n = slots.filter((s) => picked.has(`${date}|${s.key}`)).length;
          return (
            <Card
              key={date}
              size="small"
              title={
                <Space size={8}>
                  <span>{dayTitle(date)}</span>
                  {n > 0 && <Tag color="red">{n} ca</Tag>}
                </Space>
              }
              extra={
                !locked && (
                  <Button
                    type="link"
                    size="small"
                    style={{ padding: 0 }}
                    onClick={() => setDay(date, n < slots.length)}
                  >
                    {n < slots.length ? "Rảnh cả ngày" : "Bỏ hết"}
                  </Button>
                )
              }
            >
              <div className="slot-group-label">Ca bán hàng</div>
              <div className="slot-grid sell">
                {slots
                  .filter((s) => s.kind !== "SUPPORT")
                  .map((s) => (
                    <SlotChip
                      key={s.key}
                      slot={s}
                      on={picked.has(`${date}|${s.key}`)}
                      disabled={locked}
                      onClick={() => toggle(`${date}|${s.key}`)}
                    />
                  ))}
              </div>
              {slots.some((s) => s.kind === "SUPPORT") && (
                <div className="slot-support-box">
                  <div className="slot-group-label">
                    Hỗ trợ <span>dựng bàn sáng · thu dọn tối</span>
                  </div>
                  <div className="slot-grid support">
                    {slots
                      .filter((s) => s.kind === "SUPPORT")
                      .map((s) => (
                        <SlotChip
                          key={s.key}
                          slot={{
                            ...s,
                            label:
                              s.startTime < "12:00"
                                ? "Setup sáng"
                                : "Thu dọn tối",
                          }}
                          on={picked.has(`${date}|${s.key}`)}
                          disabled={locked}
                          onClick={() => toggle(`${date}|${s.key}`)}
                        />
                      ))}
                  </div>
                </div>
              )}
            </Card>
          );
        })}
        {!locked && (
          <div>
            <Typography.Text
              strong
              style={{ display: "block", marginBottom: 6 }}
            >
              Ghi chú cho admin{" "}
              <Typography.Text type="secondary">
                (không bắt buộc)
              </Typography.Text>
            </Typography.Text>
            <Input.TextArea
              aria-label="Ghi chú cho admin"
              placeholder="VD: chiều 30/12 có thể đến muộn 15 phút"
              value={note}
              maxLength={300}
              autoSize={{ minRows: 2, maxRows: 4 }}
              onChange={(e) => {
                setNote(e.target.value);
                setDirty(true);
              }}
            />
          </div>
        )}
      </Space>

      {!locked && (
        <div className="sticky-action">
          <span>
            Đã chọn <b>{picked.size}</b> ca
            {dirty && (
              <Typography.Text type="warning"> · chưa gửi</Typography.Text>
            )}
          </span>
          <Button
            type="primary"
            size="large"
            icon={<SendOutlined />}
            loading={saving}
            onClick={submit}
            disabled={!dirty && !!data.submittedAt}
          >
            {data.submittedAt ? "Cập nhật" : "Gửi lịch rảnh"}
          </Button>
        </div>
      )}
    </>
  );
}

export default function AvailabilityPage() {
  const { data: rounds = [], isLoading } = useRounds();
  // Ưu tiên đợt đang mở; rồi tới đợt mới nhất
  const ordered = useMemo(
    () => [...rounds].sort((a, b) => Number(a.locked) - Number(b.locked)),
    [rounds],
  );
  const [selected, setSelected] = useState<number>();
  const current = selected ?? ordered[0]?.id;

  return (
    <div className="sched-page" style={{ paddingBottom: 80 }}>
      <ScheduleTabs />
      <section className="kids-banner" aria-label="Lịch rảnh">
        <div className="member-hero-eyebrow">Lịch rảnh</div>
        <p className="kids-banner-text">Mỗi ca bạn nhận là thêm một chiếc khăn ấm cho các em vùng cao.</p>
      </section>
      <Typography.Text type="secondary" style={{ fontSize: 13, display: "block", margin: "12px 2px" }}>
        Mỗi thứ 7 báo lịch rảnh tuần sau · Chủ nhật admin chia ca và gửi thông báo cho bạn
      </Typography.Text>
      {isLoading ? (
        <Spin style={{ display: "block", margin: 40 }} />
      ) : !ordered.length ? (
        <Card>
          <Empty description="Chưa có đợt báo lịch rảnh nào. Khi admin mở đợt mới, bạn sẽ nhận được thông báo." />
        </Card>
      ) : (
        <>
          {ordered.length > 1 && (
            <div style={{ overflowX: "auto", marginBottom: 12 }}>
              <Segmented
                value={current}
                onChange={(v) => setSelected(v as number)}
                options={ordered.slice(0, 6).map((r) => ({
                  value: r.id,
                  label: (
                    <Space size={4}>
                      {r.title}
                      <RoundStatusTag r={r} />
                    </Space>
                  ),
                }))}
              />
            </div>
          )}
          {current && <RoundForm key={current} roundId={current} />}
        </>
      )}
    </div>
  );
}
