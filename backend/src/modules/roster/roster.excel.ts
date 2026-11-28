import ExcelJS from 'exceljs';
import type { SlotDef } from '../schedules/slots';

interface SummaryUser {
  fullName: string;
  cohort: string | null;
  submittedAt: string | null;
  entries: string[];
  assigned: number;
}

const ddmm = (d: string) => d.split('-').reverse().slice(0, 2).join('/');
const fill = (argb: string): ExcelJS.Fill => ({ type: 'pattern', pattern: 'solid', fgColor: { argb } });
const thin: Partial<ExcelJS.Borders> = {
  top: { style: 'thin', color: { argb: 'FFD9D9D9' } },
  left: { style: 'thin', color: { argb: 'FFD9D9D9' } },
  bottom: { style: 'thin', color: { argb: 'FFD9D9D9' } },
  right: { style: 'thin', color: { argb: 'FFD9D9D9' } },
};

/** Bảng lịch rảnh giống sheet khảo sát: hàng = người, cột = ngày × khung giờ, ✓ = rảnh */
export async function buildAvailabilityWorkbook(input: {
  title: string;
  dates: string[];
  slots: SlotDef[];
  users: SummaryUser[];
  counts: Record<string, number>;
}) {
  const wb = new ExcelJS.Workbook();
  const ws = wb.addWorksheet('Lịch rảnh', { views: [{ state: 'frozen', xSplit: 4, ySplit: 4 }] });
  const { dates, slots } = input;
  const fixed = ['Họ tên', 'Khoá', 'Đã báo', 'SL rảnh'];
  ws.columns = [{ width: 26 }, { width: 7 }, { width: 8 }, { width: 8 }, ...dates.flatMap(() => slots.map(() => ({ width: 9 })))];

  ws.mergeCells(1, 1, 1, fixed.length + dates.length * slots.length);
  ws.getCell(1, 1).value = `LỊCH RẢNH – ${input.title}`;
  ws.getCell(1, 1).font = { bold: true, size: 14, color: { argb: 'FFB5203A' } };

  // Dòng 2: ngày; dòng 3: khung giờ; dòng 4: số người rảnh
  fixed.forEach((h, i) => {
    ws.mergeCells(2, i + 1, 3, i + 1);
    const c = ws.getCell(2, i + 1);
    c.value = h;
    c.font = { bold: true, color: { argb: 'FFFFFFFF' } };
    c.fill = fill('FFB5203A');
    c.alignment = { vertical: 'middle', horizontal: 'center' };
    ws.getCell(4, i + 1).fill = fill('FFFBE3E6');
  });
  ws.getCell(4, 1).value = 'Số người rảnh';
  ws.getCell(4, 1).font = { bold: true };
  dates.forEach((d, di) => {
    const start = fixed.length + 1 + di * slots.length;
    ws.mergeCells(2, start, 2, start + slots.length - 1);
    const dc = ws.getCell(2, start);
    dc.value = ddmm(d);
    dc.font = { bold: true, color: { argb: 'FFFFFFFF' } };
    dc.fill = fill(di % 2 ? 'FF4E7D5B' : 'FF4A6E8A');
    dc.alignment = { horizontal: 'center' };
    slots.forEach((s, si) => {
      const c = ws.getCell(3, start + si);
      c.value = `${s.label}\n${s.startTime}-${s.endTime}`;
      c.font = { bold: true, size: 9 };
      c.alignment = { horizontal: 'center', vertical: 'middle', wrapText: true };
      c.fill = fill(s.kind === 'SUPPORT' ? 'FFE2EFDA' : 'FFDDEBF7');
      const n = ws.getCell(4, start + si);
      n.value = input.counts[`${d}|${s.key}`] ?? 0;
      n.font = { bold: true, color: { argb: 'FFB5203A' } };
      n.alignment = { horizontal: 'center' };
      n.fill = fill('FFFBE3E6');
    });
  });
  ws.getRow(3).height = 30;

  input.users.forEach((u, ui) => {
    const r = 5 + ui;
    const set = new Set(u.entries);
    ws.getCell(r, 1).value = u.fullName;
    ws.getCell(r, 2).value = u.cohort ?? '';
    ws.getCell(r, 3).value = u.submittedAt ? '✓' : 'Chưa';
    ws.getCell(r, 3).font = { color: { argb: u.submittedAt ? 'FF389E0D' : 'FFCF1322' } };
    ws.getCell(r, 4).value = u.entries.length;
    dates.forEach((d, di) =>
      slots.forEach((s, si) => {
        const c = ws.getCell(r, fixed.length + 1 + di * slots.length + si);
        if (set.has(`${d}|${s.key}`)) {
          c.value = '✓';
          c.fill = fill('FFC6EFCE');
          c.font = { color: { argb: 'FF006100' }, bold: true };
        }
        c.alignment = { horizontal: 'center' };
      }),
    );
  });
  ws.eachRow((row, n) => n >= 2 && row.eachCell({ includeEmpty: true }, (c) => (c.border = thin)));
  ws.autoFilter = { from: { row: 3, column: 1 }, to: { row: 4 + input.users.length, column: fixed.length } };
  return Buffer.from(await wb.xlsx.writeBuffer());
}
