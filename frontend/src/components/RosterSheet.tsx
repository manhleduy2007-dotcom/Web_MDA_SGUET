import dayjs from '../utils/dayjs';
import type { ScheduleView, SlotDef } from '../api/types';

/**
 * Bảng lịch trực 1 ngày – y như sheet chia ca của CLB:
 *   ngày (đỏ đậm) · Ca 1–5 (xanh lá) · cột nâu "G3 - GD4" · mỗi ca mỗi điểm 1 tên / dòng, trưởng ca ô vàng
 *   cột HỖ TRỢ: Setup ở 2 dòng Ca 1, Thu dọn ở 2 dòng Ca 5 – mỗi dòng 1 điểm, ô hồng "Tên (G3)"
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
  const setupKey = supports.find((s) => s.startTime < '12:00')?.key;
  const cleanupKey = supports.find((s) => s.startTime >= '12:00')?.key;
  const at = (wid: number, slot?: string) =>
    slot ? schedules.find((x) => x.warehouseId === wid && x.slot === slot) : undefined;
  const rowsOf = (slot: string) => Math.max(2, ...warehouses.map((w) => people(at(w.id, slot)).length));
  const totalRows = shifts.reduce((n, s) => n + rowsOf(s.key), 0);
  // Như sheet: hỗ trợ GD4 ở dòng trên, G3 ở dòng dưới
  const supportOrder = [...warehouses].reverse();
  const click = (s?: ScheduleView) => s && onCellClick?.(s);
  const canClick = (s?: ScheduleView) => !!s && !!onCellClick && (editable || (clickable ? clickable(s) : people(s).length > 0));

  const supportCell = (slotKey: string | undefined, r: number) => {
    const w = supportOrder[r];
    const sc = w ? at(w.id, slotKey) : undefined;
    if (!sc) return <td className="rs-sup" />;
    const ps = people(sc);
    const text = ps.length ? `${ps.map((p) => p.fullName).join(', ')} (${w!.code})` : '';
    const ok = canClick(sc);
    return (
      <td
        className={`rs-sup on${ps.some((p) => p.id === meId) ? ' me' : ''}${ps.length && !sc.published ? ' draft' : ''}${ok ? ' click' : ''}`}
        title={text || (editable ? `Xếp hỗ trợ ${w!.code}` : undefined)}
        role={ok ? 'button' : undefined}
        tabIndex={ok ? 0 : undefined}
        onClick={() => ok && click(sc)}
        onKeyDown={(e) => ok && e.key === 'Enter' && click(sc)}
      >
        {text || (editable ? <span className="rs-plus">+ {w!.code}</span> : '')}
      </td>
    );
  };

  return (
    <table className="rs">
      <colgroup>
        <col style={{ width: 64 }} />
        <col style={{ width: 50 }} />
        {warehouses.map((w) => (
          <col key={w.id} />
        ))}
        <col style={{ width: '32%' }} />
      </colgroup>
      {/* 1 tbody: cột nâu rowSpan chạy từ dòng tiêu đề xuống hết bảng */}
      <tbody>
        <tr>
          <th className="rs-date" colSpan={2 + warehouses.length}>
            {dayjs(date).format('D/M')}
            <span>{dayjs(date).format('dddd')}</span>
          </th>
          <th className="rs-sup-h" rowSpan={2}>
            HỖ TRỢ
            <br />
            (7h-8h / 18h-18h30)
          </th>
        </tr>
        <tr>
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
          const rows = rowsOf(sl.key);
          return Array.from({ length: rows }, (_, r) => (
            <tr key={`${sl.key}-${r}`} className={r === rows - 1 ? 'rs-end' : undefined}>
              {r === 0 && (
                <th className="rs-ca" rowSpan={rows}>
                  {sl.label}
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
                  <td
                    key={w.id}
                    className={cls}
                    title={p ? `${p.fullName}${p.lead ? ' · trưởng ca' : ''}` : undefined}
                    role={ok ? 'button' : undefined}
                    tabIndex={ok ? 0 : undefined}
                    onClick={() => ok && click(sc)}
                    onKeyDown={(e) => ok && e.key === 'Enter' && click(sc)}
                  >
                    {p?.fullName ?? ''}
                  </td>
                );
              })}
              {i === 0 && r < 2
                ? supportCell(setupKey, r)
                : i === shifts.length - 1 && r < 2
                  ? supportCell(cleanupKey, r)
                  : <td className="rs-sup" />}
            </tr>
          ));
        })}
      </tbody>
    </table>
  );
}
