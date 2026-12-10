/**
 * VietQR (chuẩn EMVCo / Napas) – đọc mã QR tĩnh có sẵn (VD "QR góp quỹ" MoMo) rồi tạo mã động
 * cho từng đơn: giữ nguyên tài khoản nhận + mã định danh quỹ, chỉ thêm số tiền (tag 54) và
 * nội dung chuyển khoản (tag 62-08), tính lại mã kiểm tra CRC (tag 63).
 */

type Tlv = [tag: string, value: string];

/** Napas – định danh VietQR trong tag 38 */
const NAPAS_GUID = 'A000000727';

function parse(s: string): Tlv[] {
  const out: Tlv[] = [];
  let i = 0;
  while (i < s.length) {
    if (i + 4 > s.length) throw new Error('Mã QR không đúng định dạng');
    const tag = s.slice(i, i + 2);
    const len = Number(s.slice(i + 2, i + 4));
    if (!/^\d{2}$/.test(tag) || !Number.isInteger(len)) throw new Error('Mã QR không đúng định dạng');
    const value = s.slice(i + 4, i + 4 + len);
    if (value.length !== len) throw new Error('Mã QR không đúng định dạng');
    out.push([tag, value]);
    i += 4 + len;
  }
  return out;
}

function build(items: Tlv[]) {
  return items.map(([t, v]) => `${t}${String(v.length).padStart(2, '0')}${v}`).join('');
}

/** CRC-16/CCITT-FALSE như chuẩn EMVCo yêu cầu */
export function crc16(s: string) {
  let crc = 0xffff;
  for (const byte of Buffer.from(s, 'utf8')) {
    crc ^= byte << 8;
    for (let k = 0; k < 8; k++) crc = crc & 0x8000 ? ((crc << 1) ^ 0x1021) & 0xffff : (crc << 1) & 0xffff;
  }
  return crc.toString(16).toUpperCase().padStart(4, '0');
}

export interface VietQrInfo {
  bankBin: string;
  accountNo: string;
}

/** Kiểm tra 1 chuỗi có phải mã VietQR hợp lệ (đúng CRC, có tài khoản nhận) – trả về ngân hàng + số TK */
export function inspectVietQr(payload: string): VietQrInfo {
  const p = payload.trim();
  if (!p.startsWith('000201')) throw new Error('Không phải mã QR thanh toán VietQR');
  if (p.slice(-8, -4) !== '6304' || crc16(p.slice(0, -4)) !== p.slice(-4).toUpperCase()) {
    throw new Error('Mã QR bị lỗi (sai mã kiểm tra) – chụp / tải lại ảnh rõ hơn');
  }
  const top = parse(p.slice(0, -8));
  const merchant = top.find(([t]) => t === '38')?.[1];
  if (!merchant) throw new Error('Mã QR không có tài khoản nhận tiền');
  const m = parse(merchant);
  if (m.find(([t]) => t === '00')?.[1] !== NAPAS_GUID) throw new Error('Không phải mã VietQR (Napas)');
  const acc = parse(m.find(([t]) => t === '01')?.[1] ?? '');
  const bankBin = acc.find(([t]) => t === '00')?.[1] ?? '';
  const accountNo = acc.find(([t]) => t === '01')?.[1] ?? '';
  if (!bankBin || !accountNo) throw new Error('Mã QR không có số tài khoản nhận');
  return { bankBin, accountNo };
}

/** Nội dung CK an toàn cho mọi app ngân hàng: chữ không dấu, số, khoảng trắng; tối đa 25 ký tự */
function cleanPurpose(s: string) {
  return s
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .replace(/[đĐ]/g, 'D')
    .replace(/[^0-9A-Za-z ]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .toUpperCase()
    .slice(0, 25);
}

/** Tạo mã VietQR "động" từ mã tĩnh: thêm số tiền + nội dung, giữ nguyên các thông tin khác */
/** amount = null → không cài số tiền (khách tự nhập), vẫn cài nội dung chuyển khoản */
export function vietQrWithAmount(staticPayload: string, amount: number | null, purpose: string) {
  inspectVietQr(staticPayload);
  const p = staticPayload.trim();
  const top = parse(p.slice(0, -8)).filter(([t]) => t !== '54');
  const items: Tlv[] = top.map(([t, v]): Tlv => {
    if (t === '01') return [t, '12']; // 12 = QR động (dùng cho 1 giao dịch)
    if (t === '62') {
      const sub = parse(v).filter(([st]) => st !== '08');
      sub.push(['08', cleanPurpose(purpose)]);
      sub.sort((a, b) => a[0].localeCompare(b[0]));
      return [t, build(sub)];
    }
    return [t, v];
  });
  if (!items.some(([t]) => t === '62')) items.push(['62', build([['08', cleanPurpose(purpose)]])]);
  if (amount != null) items.push(['54', String(Math.round(amount))]);
  items.sort((a, b) => a[0].localeCompare(b[0]));
  const body = `${build(items)}6304`;
  const out = body + crc16(body);
  inspectVietQr(out); // tự kiểm tra lại trước khi trả về
  return out;
}
