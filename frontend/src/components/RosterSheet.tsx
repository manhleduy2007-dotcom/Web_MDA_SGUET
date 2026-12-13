import dayjs from '../utils/dayjs';
import type { ScheduleView, SlotDef } from '../api/types';
import type { KeyboardEvent, ReactNode } from 'react';

/**
 * Bảng lịch trực 1 ngày – theo sheet chia ca của CLB:
 *   ngày (đỏ đậm) · Ca 1–5 (xanh lá) · cột nâu "G3 - GD4" · mỗi ca mỗi điểm 1 tên / dòng, trưởng ca ô vàng
 *   cột HỖ TRỢ: Setup ở 2 dòng Ca 1, Thu dọn ở 2 dòng Ca 5 (ô hồng "Tên (G3)"), giữa để trống liền 1 khối
 * Dùng chung cho admin xếp lịch (bấm ô để chọn người) và nhân sự xem lịch trực mọi người.
 */

export const DEFAULT_SLOTS: SlotDef[] = [
  { key: 'SETUP', label: 'Setup', startTime: '07:00', endTime: '08:00', kind: 'SUPPORT' },
  { key: 'CA1', label: 'Ca 1', startTime: '08:00', endTime: '10:00', kind: 'SHIFT' },
  { key: 'CA2', label: 'Ca 2', startTime: '10:00', endTime: '12:00', kind: 'SHIFT' },
  { key: 'CA3', label: 'Ca 3', startTime: '12:00', endTime: '14:00', kind: 'SHIFT' },
  { key: 'CA4', label: 'Ca 4', startTime: '14:00', endTime: '16:00', kind: 'SHIFT' },
  { key: 'CA5', label: 'Ca 5', startTime: '16:00', endTime: '18:00', kind: 'SHIFT' },
  { key: 'CLEANUP', label: 'Thu dọn', startTime: '18:00', endTime: '18:30', kind: 'SUPPORT' },
];

/** "08:00" → "8h", "18:30" → "18h30" */
const h = (t: string) => {
  const [hh, mm] = t.split(':');
  return `${Number(hh)}h${mm === '00' ? '' : mm}`;
};
const people = (s?: ScheduleView) => (s ? [...(s.lead ? [{ ...s.lead, lead: true }] : []), ...s.members.map((m) => ({ ...m, lead: false }))] : []);

/** Tên đầy đủ trên máy tính, 2 chữ cuối (VD "Thu Hà") trên điện thoại cho khỏi bị cắt */
const Name = ({ full }: { full: string }) => {
  const short = full.trim().split(/\s+/).slice(-2).join(' ');
  return (
    <>
      <span className="rs-full">{full}</span>
      <span className="rs-short">{short}</span>
    </>
  );
};

type Wh = { id: number; code: string; name?: string };

export default function RosterSheet({
  date,
  warehouses,
  schedules,
  slots = DEFAULT_SLOTS,
  meId,
  editable,
  onCellClick,
  clickable,
  cellClass,
}: {
  date: string;
  warehouses: Wh[];
  /** lịch của ngày này (mọi điểm) */
  schedules: ScheduleView[];
  slots?: SlotDef[];
  /** tô đậm tên của mình */
  meId?: number;
  /** admin: ô trống vẫn bấm được để xếp người */
  editable?: boolean;
  onCellClick?: (s: ScheduleView) => void;
  /** ô nào bấm được (mặc định: admin mọi ô, nhân sự ô đã có người) */
  clickable?: (s: ScheduleView) => boolean;
  /** class thêm cho ô (vd. ca đang diễn ra) */
  cellClass?: (s: ScheduleView) => string | undefined;
}) {
  const shifts = slots.filter((s) => s.kind === 'SHIFT');
  const supports = slots.filter((s) => s.kind === 'SUPPORT');
  const setup = supports.find((s) => s.startTime < '12:00');
  const cleanup = supports.find((s) => s.startTime >= '12:00');
  const at = (wid: number, slot?: string) => (slot ? schedules.find((x) => x.warehouseId === wid && x.slot === slot) : undefined);
  // Hỗ trợ: GD4 dòng trên, G3 dòng dưới (như sheet)
  const supportOrder = [...warehouses].reverse();
  const supRows = Math.max(1, supportOrder.length);
  const rowsOf = (slot: string, i: number) =>
    Math.max(2, ...warehouses.map((w) => people(at(w.id, slot)).length), i === 0 || i === shifts.length - 1 ? supRows : 0);
  const rowCount = shifts.map((s, i) => rowsOf(s.key, i));
  const totalRows = rowCount.reduce((a, b) => a + b, 0);
  // Khối trống giữa cột hỗ trợ: từ sau dòng Setup tới trước dòng Thu dọn → 1 ô gộp, không kẻ dòng
  const lastStart = totalRows - (rowCount[shifts.length - 1] ?? 0);
  const multi = shifts.length > 1;
  const click = (s?: ScheduleView) => s && onCellClick?.(s);
  const canClick = (s?: ScheduleView) => !!s && !!onCellClick && (editable || (clickable ? clickable(s) : people(s).length > 0));
  const span = 2 + warehouses.length;

  const act = (sc: ScheduleView | undefined, ok: boolean) =>
    ok
      ? {
          role: 'button' as const,
          tabIndex: 0,
          onClick: () => click(sc),
          onKeyDown: (e: KeyboardEvent) => (e.key === 'Enter' || e.key === ' ') && click(sc),
        }
      : {};

  const supportCell = (slot: SlotDef | undefined, r: number) => {
    const w = supportOrder[r];
    const sc = w ? at(w.id, slot?.key) : undefined;
    if (!sc || !w) return <td key="sup" className="rs-sup" />;
    const ps = people(sc);
    const ok = canClick(sc);
    const cls = ['rs-sup on', ps.some((p) => p.id === meId) && 'me', ps.length && !sc.published && 'draft', ok && 'click', cellClass?.(sc)]
      .filter(Boolean)
      .join(' ');
    return (
      <td key="sup" className={cls} title={`${slot!.label} ${h(slot!.startTime)}–${h(slot!.endTime)} · ${w.code}${ps.length ? ': ' + ps.map((p) => p.fullName).join(', ') : ''}`} {...act(sc, ok)}>
        {ps.length ? (
          <div className="rs-supin">
            {/* Mỗi người 1 dòng, không cắt tên – nhân sự nhìn là biết có mình hay không */}
            <span className="rs-names">
              {ps.map((p) => (
                <span key={p.id} className={p.id === meId ? 'rs-person me' : 'rs-person'}>
                  <Name full={p.fullName} />
                </span>
              ))}
            </span>
            <span className="rs-code">{w.code}</span>
          </div>
        ) : editable ? (
          <span className="rs-plus">+ {w.code}</span>
        ) : null}
      </td>
    );
  };

  let row = 0; // dòng thứ mấy (tính từ Ca 1) – để biết ô hỗ trợ nào nằm ở đâu
  return (
    <table className="rs">
      <colgroup>
        <col className="rs-col-ca" />
        <col className="rs-col-brown" />
        {warehouses.map((w) => (
          <col key={w.id} />
        ))}
        <col className="rs-col-sup" />
      </colgroup>
      {/* 1 tbody: cột nâu rowSpan chạy từ dòng tiêu đề xuống hết bảng */}
      <tbody>
        <tr className="rs-head1">
          <th className="rs-date" colSpan={span}>
            <b>{dayjs(date).format('D/M')}</b>
            <span>{dayjs(date).format('dddd')}</span>
          </th>
          <th className="rs-sup-h" rowSpan={2}>
            <b>HỖ TRỢ</b>
            <span>
              {setup ? `${h(setup.startTime)}-${h(setup.endTime)}` : ''}
              {setup && cleanup ? ' / ' : ''}
              {cleanup ? `${h(cleanup.startTime)}-${h(cleanup.endTime)}` : ''}
            </span>
          </th>
        </tr>
        <tr className="rs-head2">
          <th className="rs-ca-h" />
          <th className="rs-brown" rowSpan={totalRows + 1}>
            <span>{warehouses.map((w) => w.code).join(' - ')}</span>
          </th>
          {warehouses.map((w) => (
            <th key={w.id} className="rs-wh" title={w.name}>
              {w.code}
            </th>
          ))}
        </tr>
        {shifts.map((sl, i) => {
          const rows = rowCount[i];
          return Array.from({ length: rows }, (_, r) => {
            const idx = row++;
            let sup: ReactNode;
            if (i === 0 && r < supRows) sup = supportCell(setup, r);
            else if (multi && idx >= lastStart && idx < lastStart + supRows) sup = supportCell(cleanup, idx - lastStart);
            else if (multi && idx >= supRows && idx < lastStart) sup = idx === supRows ? <td key="sup" className="rs-sup-gap" rowSpan={lastStart - supRows} /> : null;
            else sup = <td key="sup" className="rs-sup" />;
            return (
              <tr key={`${sl.key}-${r}`} className={r === 0 ? 'rs-start' : undefined}>
                {r === 0 && (
                  <th className="rs-ca" rowSpan={rows}>
                    <b>{sl.label}</b>
                    <span>
                      {h(sl.startTime)} - {h(sl.endTime)}
                    </span>
                  </th>
                )}
                {warehouses.map((w) => {
                  const sc = at(w.id, sl.key);
                  const p = people(sc)[r];
                  const ok = canClick(sc);
                  const cls = [
                    'rs-cell',
                    p?.lead && 'lead',
                    p && p.id === meId && 'me',
                    p && sc && !sc.published && 'draft',
                    ok && 'click',
                    !sc && 'none',
                    sc && cellClass?.(sc),
                  ]
                    .filter(Boolean)
                    .join(' ');
                  return (
                    <td key={w.id} className={cls} title={p ? `${p.fullName}${p.lead ? ' · trưởng ca' : ''}` : undefined} {...act(sc, ok)}>
                      {p ? <Name full={p.fullName} /> : null}
                    </td>
                  );
                })}
                {sup}
              </tr>
            );
          });
        })}
      </tbody>
    </table>
  );
}
