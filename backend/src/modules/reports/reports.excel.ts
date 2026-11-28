import ExcelJS from 'exceljs';
import type { BillDayGroup, BillRow } from '../bills/bills.module';
import { DailyRow, ShiftRow } from './reports.service';

const MONEY = '#,##0';
const BRAND = 'FFB5203A';
const HEADER_FONT: Partial<ExcelJS.Font> = { bold: true, color: { argb: 'FFFFFFFF' } };
const VN_OFFSET_MS = 7 * 60 * 60 * 1000;

const METHOD: Record<string, string> = { CASH: 'Tiền mặt', TRANSFER: 'Chuyển khoản' };
const STATUS: Record<string, string> = {
  PAID: 'Đã thanh toán',
  PENDING_PAYMENT: 'Chờ thanh toán',
  CANCELLED: 'Đã huỷ',
  CONFIRMED: 'Đã xác nhận',
  OPEN: 'Đang mở',
  CLOSED: 'Đã kết',
};

/** Excel không có múi giờ: dịch sang giờ Việt Nam để hiển thị đúng */
const vnDate = (v: string | Date | null) => (v ? new Date(new Date(v).getTime() + VN_OFFSET_MS) : null);
const ddmm = (iso: string) => {
  const [y, m, d] = iso.split('-');
  return `${d}/${m}/${y}`;
};

interface Col {
  header: string;
  key: string;
  width: number;
  money?: boolean;
  date?: boolean;
  /** Cộng tổng ở dòng cuối */
  sum?: boolean;
}

function addTable(wb: ExcelJS.Workbook, name: string, cols: Col[], rows: Record<string, unknown>[], title?: string) {
  const ws = wb.addWorksheet(name, { views: [{ state: 'frozen', ySplit: title ? 2 : 1 }] });
  ws.columns = cols.map((c) => ({ key: c.key, width: c.width }));

  if (title) {
    ws.mergeCells(1, 1, 1, cols.length);
    const t = ws.getCell(1, 1);
    t.value = title;
    t.font = { bold: true, size: 13, color: { argb: BRAND } };
    ws.getRow(1).height = 22;
  }
  const headerRowNo = title ? 2 : 1;
  const header = ws.getRow(headerRowNo);
  cols.forEach((c, i) => {
    const cell = header.getCell(i + 1);
    cell.value = c.header;
    cell.font = HEADER_FONT;
    cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: BRAND } };
    cell.alignment = { vertical: 'middle', horizontal: 'center', wrapText: true };
  });
  header.height = 30;

  for (const r of rows) ws.addRow(cols.map((c) => r[c.key] ?? null));
  const first = headerRowNo + 1;
  const last = headerRowNo + rows.length;

  cols.forEach((c, i) => {
    const col = ws.getColumn(i + 1);
    if (c.money) col.numFmt = MONEY;
    if (c.date) col.numFmt = 'dd/mm/yyyy hh:mm';
  });

  if (rows.length && cols.some((c) => c.sum)) {
    const total = ws.addRow(cols.map((_, i) => (i === 0 ? 'TỔNG' : null)));
    cols.forEach((c, i) => {
      if (!c.sum) return;
      const letter = ws.getColumn(i + 1).letter;
      total.getCell(i + 1).value = { formula: `SUBTOTAL(9,${letter}${first}:${letter}${last})` };
    });
    total.font = { bold: true };
    total.eachCell((cell) => {
      cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FFF6E3E6' } };
      cell.border = { top: { style: 'thin', color: { argb: BRAND } } };
    });
  }
  if (rows.length) ws.autoFilter = { from: { row: headerRowNo, column: 1 }, to: { row: last, column: cols.length } };
  return ws;
}

export interface ExportData {
  rangeLabel: string;
  daily: DailyRow[];
  shifts: ShiftRow[];
  orderLines: Record<string, unknown>[];
  donations: Record<string, unknown>[];
  bills: BillRow[];
}

export async function buildReportWorkbook(d: ExportData): Promise<Buffer> {
  const wb = new ExcelJS.Workbook();
  wb.creator = 'Mùa Đông Ấm SGUET';
  wb.created = new Date();

  // 1. Tổng hợp theo ngày
  addTable(
    wb,
    'Theo ngày',
    [
      { header: 'Ngày', key: 'date', width: 12 },
      { header: 'Số đơn', key: 'orders', width: 9, sum: true },
      { header: 'Tiền mặt', key: 'cash', width: 14, money: true, sum: true },
      { header: 'Chuyển khoản', key: 'transfer', width: 14, money: true, sum: true },
      { header: 'Doanh thu', key: 'revenue', width: 14, money: true, sum: true },
      { header: 'Lãi bán hàng', key: 'profit', width: 14, money: true, sum: true },
      { header: 'Quyên góp tiền mặt', key: 'donationCash', width: 16, money: true, sum: true },
      { header: 'Quyên góp CK', key: 'donationTransfer', width: 14, money: true, sum: true },
      { header: 'Tổng gây quỹ (lãi + QG)', key: 'raised', width: 18, money: true, sum: true },
    ],
    d.daily.map((r) => ({ ...r, date: ddmm(r.date), raised: r.profit + r.donationCash + r.donationTransfer })),
    `Báo cáo bán hàng ${d.rangeLabel}`,
  );

  // 2. Số lượng từng món theo ngày (bảng chéo)
  const products = new Map<number, { name: string; unit: string }>();
  for (const day of d.daily) for (const it of day.items) products.set(it.productId, { name: it.name, unit: it.unit });
  const dayCols: Col[] = d.daily.map((day) => ({ header: ddmm(day.date), key: day.date, width: 11, sum: true }));
  const pivotRows = [...products.entries()].map(([id, p]) => {
    const row: Record<string, unknown> = { name: p.name, unit: p.unit };
    let qty = 0;
    let revenue = 0;
    for (const day of d.daily) {
      const it = day.items.find((i) => i.productId === id);
      row[day.date] = it?.quantity ?? 0;
      qty += it?.quantity ?? 0;
      revenue += it?.revenue ?? 0;
    }
    return { ...row, qty, revenue };
  });
  pivotRows.sort((a, b) => (b.qty as number) - (a.qty as number));
  addTable(
    wb,
    'SL theo ngày',
    [
      { header: 'Mặt hàng', key: 'name', width: 24 },
      { header: 'ĐVT', key: 'unit', width: 8 },
      ...dayCols,
      { header: 'Tổng SL', key: 'qty', width: 10, sum: true },
      { header: 'Doanh thu', key: 'revenue', width: 14, money: true, sum: true },
    ],
    pivotRows,
    'Số lượng bán từng mặt hàng theo ngày',
  );

  // 3. Theo ca
  addTable(
    wb,
    'Theo ca',
    [
      { header: 'Ca', key: 'shiftId', width: 6 },
      { header: 'Ngày', key: 'day', width: 11 },
      { header: 'Điểm bán', key: 'warehouseName', width: 22 },
      { header: 'Trưởng ca', key: 'leadName', width: 20 },
      { header: 'Mở ca', key: 'openedAt', width: 16, date: true },
      { header: 'Kết ca', key: 'closedAt', width: 16, date: true },
      { header: 'Trạng thái', key: 'statusLabel', width: 11 },
      { header: 'Số đơn', key: 'orders', width: 8, sum: true },
      { header: 'Đơn huỷ', key: 'cancelledOrders', width: 8, sum: true },
      { header: 'Tiền mặt', key: 'cash', width: 13, money: true, sum: true },
      { header: 'Chuyển khoản', key: 'transfer', width: 13, money: true, sum: true },
      { header: 'Doanh thu', key: 'revenue', width: 13, money: true, sum: true },
      { header: 'QG tiền mặt', key: 'donationCash', width: 12, money: true, sum: true },
      { header: 'QG CK', key: 'donationTransfer', width: 12, money: true, sum: true },
      { header: 'Tiền đầu ca', key: 'openingCash', width: 13, money: true },
      { header: 'TM dự kiến', key: 'expectedCash', width: 13, money: true },
      { header: 'TM đếm được', key: 'closingCashCounted', width: 13, money: true },
      { header: 'Lệch TM', key: 'cashDifference', width: 11, money: true, sum: true },
      { header: 'CK thấy trên quỹ', key: 'closingTransferCounted', width: 14, money: true },
      { header: 'Lệch CK', key: 'transferDifference', width: 11, money: true, sum: true },
      { header: 'Đơn CK thiếu bill', key: 'transferMissingBills', width: 11, sum: true },
      { header: 'Mặt hàng đã bán', key: 'itemsText', width: 50 },
    ],
    d.shifts.map((s) => ({
      ...s,
      day: ddmm(s.date),
      openedAt: vnDate(s.openedAt),
      closedAt: vnDate(s.closedAt),
      statusLabel: STATUS[s.status],
      itemsText: s.items.map((i) => `${i.name} x${i.quantity}`).join(', '),
    })),
    `Đối soát theo ca ${d.rangeLabel}`,
  );

  // 4. Chi tiết đơn
  addTable(
    wb,
    'Chi tiết đơn',
    [
      { header: 'Thời gian', key: 'createdAt', width: 16, date: true },
      { header: 'Mã đơn', key: 'code', width: 12 },
      { header: 'Điểm bán', key: 'warehouseName', width: 20 },
      { header: 'Ca', key: 'shiftId', width: 6 },
      { header: 'Người bán', key: 'sellerName', width: 20 },
      { header: 'Người mua', key: 'buyerName', width: 20 },
      { header: 'SĐT', key: 'buyerPhone', width: 12 },
      { header: 'Mặt hàng', key: 'productName', width: 22 },
      { header: 'SL', key: 'quantity', width: 6, sum: true },
      { header: 'Đơn giá', key: 'unitPrice', width: 11, money: true },
      { header: 'Thành tiền', key: 'lineTotal', width: 12, money: true, sum: true },
      { header: 'Hình thức', key: 'method', width: 13 },
      { header: 'Trạng thái', key: 'statusLabel', width: 14 },
      { header: 'Người xác nhận', key: 'confirmedByName', width: 18 },
      { header: 'Có bill', key: 'bill', width: 8 },
    ],
    d.orderLines.map((r) => ({
      ...r,
      createdAt: vnDate(r.createdAt as string),
      method: METHOD[r.paymentMethod as string],
      statusLabel: STATUS[r.status as string],
      bill: r.paymentMethod === 'TRANSFER' ? (r.hasBill ? 'Có' : 'Chưa') : '',
    })),
  );

  // 5. Quyên góp
  addTable(
    wb,
    'Quyên góp',
    [
      { header: 'Thời gian', key: 'createdAt', width: 16, date: true },
      { header: 'Mã', key: 'code', width: 12 },
      { header: 'Người quyên góp', key: 'donorName', width: 22 },
      { header: 'SĐT', key: 'donorPhone', width: 12 },
      { header: 'Số tiền', key: 'amount', width: 13, money: true, sum: true },
      { header: 'Hình thức', key: 'method', width: 13 },
      { header: 'Trạng thái', key: 'statusLabel', width: 14 },
      { header: 'Ca', key: 'shiftId', width: 6 },
      { header: 'Người ghi nhận', key: 'createdByName', width: 20 },
      { header: 'Có bill', key: 'bill', width: 8 },
    ],
    d.donations.map((r) => ({
      ...r,
      createdAt: vnDate(r.createdAt as string),
      method: METHOD[r.paymentMethod as string],
      statusLabel: STATUS[r.status as string],
      bill: r.paymentMethod === 'TRANSFER' ? (r.hasBill ? 'Có' : 'Chưa') : '',
    })),
  );

  // 6. Bill chuyển khoản
  addTable(
    wb,
    'Bill chuyển khoản',
    [
      { header: 'Giờ chụp bill', key: 'billAt', width: 16, date: true },
      { header: 'Loại', key: 'kindLabel', width: 10 },
      { header: 'Mã', key: 'code', width: 12 },
      { header: 'Khách', key: 'customerName', width: 20 },
      { header: 'Nội dung', key: 'itemsSummary', width: 36 },
      { header: 'Số tiền', key: 'amount', width: 13, money: true, sum: true },
      { header: 'Trạng thái', key: 'statusLabel', width: 14 },
      { header: 'Người bán', key: 'sellerName', width: 20 },
      { header: 'Người chụp bill', key: 'uploadedByName', width: 20 },
      { header: 'Ca', key: 'shiftId', width: 6 },
      { header: 'Điểm', key: 'warehouseName', width: 20 },
    ],
    d.bills.map((b) => ({
      ...b,
      billAt: vnDate(b.billAt),
      kindLabel: b.kind === 'ORDER' ? 'Đơn hàng' : 'Quyên góp',
      statusLabel: STATUS[b.status] ?? b.status,
    })),
  );

  return Buffer.from(await wb.xlsx.writeBuffer());
}

/** Sheet bill chuyển khoản theo thứ tự Ngày → Ca trực → Bill */
export async function buildBillsWorkbook(days: BillDayGroup[]): Promise<Buffer> {
  const wb = new ExcelJS.Workbook();
  wb.creator = 'Mùa Đông Ấm SGUET';
  const rows: Record<string, unknown>[] = [];
  const chronological = [...days].sort((a, b) => a.date.localeCompare(b.date));
  for (const day of chronological) {
    for (const s of day.shifts) {
      for (const b of s.bills) {
        rows.push({
          day: ddmm(day.date),
          shift: s.label,
          warehouseName: s.warehouseName ?? b.warehouseName,
          leadName: s.leadName ?? '',
          billAt: vnDate(b.billAt),
          kindLabel: b.kind === 'ORDER' ? 'Đơn hàng' : 'Quyên góp',
          code: b.code,
          customerName: b.customerName,
          itemsSummary: b.itemsSummary,
          amount: b.amount,
          sellerName: b.sellerName,
          uploadedByName: b.uploadedByName,
          statusLabel: STATUS[b.status] ?? b.status,
        });
      }
    }
  }
  addTable(
    wb,
    'Bill theo ca',
    [
      { header: 'Ngày', key: 'day', width: 11 },
      { header: 'Ca trực', key: 'shift', width: 22 },
      { header: 'Điểm bán', key: 'warehouseName', width: 20 },
      { header: 'Trưởng ca', key: 'leadName', width: 18 },
      { header: 'Giờ chụp bill', key: 'billAt', width: 16, date: true },
      { header: 'Loại', key: 'kindLabel', width: 10 },
      { header: 'Mã', key: 'code', width: 12 },
      { header: 'Khách', key: 'customerName', width: 18 },
      { header: 'Nội dung', key: 'itemsSummary', width: 34 },
      { header: 'Số tiền', key: 'amount', width: 13, money: true, sum: true },
      { header: 'Người bán', key: 'sellerName', width: 18 },
      { header: 'Người chụp bill', key: 'uploadedByName', width: 18 },
      { header: 'Trạng thái', key: 'statusLabel', width: 14 },
    ],
    rows,
    'Bill chuyển khoản theo ngày → ca trực',
  );

  // Thống kê từng ca
  const shiftRows: Record<string, unknown>[] = [];
  for (const day of chronological)
    for (const s of day.shifts)
      shiftRows.push({
        day: ddmm(day.date),
        shift: s.label,
        warehouseName: s.warehouseName ?? '',
        leadName: s.leadName ?? '',
        members: s.members.join(', '),
        bills: s.stats.bills,
        billAmount: s.stats.billAmount,
        transferOrders: s.stats.transferOrders,
        transferAmount: s.stats.transferAmount,
        missingBills: s.stats.missingBills,
      });
  addTable(
    wb,
    'Thống kê từng ca',
    [
      { header: 'Ngày', key: 'day', width: 11 },
      { header: 'Ca trực', key: 'shift', width: 22 },
      { header: 'Điểm bán', key: 'warehouseName', width: 20 },
      { header: 'Trưởng ca', key: 'leadName', width: 18 },
      { header: 'Thành viên', key: 'members', width: 36 },
      { header: 'Số bill', key: 'bills', width: 9, sum: true },
      { header: 'Tiền trên bill', key: 'billAmount', width: 14, money: true, sum: true },
      { header: 'Đơn CK', key: 'transferOrders', width: 9, sum: true },
      { header: 'Tiền CK', key: 'transferAmount', width: 14, money: true, sum: true },
      { header: 'Đơn CK thiếu bill', key: 'missingBills', width: 12, sum: true },
    ],
    shiftRows,
  );
  return Buffer.from(await wb.xlsx.writeBuffer());
}
