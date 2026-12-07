#!/usr/bin/env node
/**
 * KỊCH BẢN MÔ PHỎNG SỰ KIỆN "MÙA ĐÔNG ẤM" – tự đóng vai admin + ~30 nhân sự để test toàn bộ web.
 *
 * Phần A – Tuần sự kiện (theo ảnh "chia bàn" 29/12, 30/12, 31/12):
 *   tạo nhân sự → mở đợt báo lịch rảnh → nhân sự tick → admin xếp ca đúng như ảnh → công bố → đổi ca.
 * Phần B – Một ngày trực bàn (hôm nay, tại GD4 và G3):
 *   nhập hàng → trưởng ca nhận ca → thành viên vào ca → nhiều người bán cùng lúc → chuyển khoản + bill
 *   → quyên góp → huỷ đơn → kết ca → bàn giao ca sau → đổi ca giữa ngày → đối chiếu báo cáo & tồn kho.
 *
 * Chạy (backend phải đang chạy):
 *   cd backend && node scripts/simulate-event.mjs
 * Tuỳ chọn:
 *   --api http://localhost:3000/api   địa chỉ API
 *   --admin admin --password xxx      tài khoản admin (mặc định đọc SEED_ADMIN_PASSWORD trong .env)
 *   --force                           tự kết các ca đang mở ở G3/GD4 trước khi chạy phần B
 *
 * CHỈ CHẠY TRÊN DATABASE THỬ NGHIỆM – kịch bản tạo tài khoản, đơn hàng, ca trực thật trong DB.
 * Mật khẩu mọi nhân sự mô phỏng: 123456
 */
import { readFileSync } from 'node:fs';
import { randomUUID } from 'node:crypto';

// ---------------- Cấu hình ----------------
const args = process.argv.slice(2);
const arg = (k, d) => {
  const i = args.indexOf(`--${k}`);
  return i >= 0 ? args[i + 1] : d;
};
const env = (() => {
  try {
    return Object.fromEntries(
      readFileSync(new URL('../.env', import.meta.url), 'utf8')
        .split('\n')
        .map((l) => l.match(/^\s*([A-Z0-9_]+)\s*=\s*"?([^"\n]*)"?\s*$/))
        .filter(Boolean)
        .map((m) => [m[1], m[2]]),
    );
  } catch {
    return {};
  }
})();
const API = arg('api', `http://localhost:${env.PORT || 3000}/api`);
const ADMIN = arg('admin', env.SEED_ADMIN_USERNAME || 'admin');
const ADMIN_PW = arg('password', env.SEED_ADMIN_PASSWORD || 'Admin@123');
const FORCE = args.includes('--force');
const PW = '123456';

// ---------------- Tiện ích ----------------
const C = { g: '\x1b[32m', r: '\x1b[31m', y: '\x1b[33m', b: '\x1b[1m', d: '\x1b[2m', x: '\x1b[0m' };
const results = [];
let section = '';
const head = (t) => {
  section = t;
  console.log(`\n${C.b}━━ ${t} ━━${C.x}`);
};
const check = (name, ok, detail = '') => {
  results.push({ section, name, ok: !!ok, detail });
  console.log(`  ${ok ? `${C.g}✔` : `${C.r}✘`} ${name}${C.x}${detail ? ` ${C.d}${detail}${C.x}` : ''}`);
  return !!ok;
};
const info = (t) => console.log(`  ${C.d}· ${t}${C.x}`);
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

class ApiError extends Error {
  constructor(status, body) {
    super(`${status} ${typeof body?.message === 'string' ? body.message : JSON.stringify(body)}`);
    this.status = status;
    this.body = body;
  }
}
async function call(token, method, path, body, tries = 4) {
  const isForm = body instanceof FormData;
  const res = await fetch(API + path, {
    method,
    headers: { ...(token ? { Authorization: `Bearer ${token}` } : {}), ...(body && !isForm ? { 'Content-Type': 'application/json' } : {}) },
    body: body ? (isForm ? body : JSON.stringify(body)) : undefined,
  });
  if (res.status === 429 && tries > 0) {
    await sleep(3000);
    return call(token, method, path, body, tries - 1);
  }
  const text = await res.text();
  const data = text ? (() => { try { return JSON.parse(text); } catch { return text; } })() : null;
  if (!res.ok) throw new ApiError(res.status, data);
  return data;
}
const api = (t) => ({
  get: (p) => call(t, 'GET', p),
  post: (p, b) => call(t, 'POST', p, b),
  put: (p, b) => call(t, 'PUT', p, b),
  patch: (p, b) => call(t, 'PATCH', p, b),
});
/** Kỳ vọng thao tác bị từ chối */
async function rejects(name, fn, status) {
  try {
    await fn();
    return check(name, false, '→ đáng lẽ phải bị chặn nhưng lại thành công');
  } catch (e) {
    const ok = e instanceof ApiError && (!status || e.status === status || (Array.isArray(status) && status.includes(e.status)));
    return check(name, ok, e instanceof ApiError ? `→ ${e.status}: ${e.body?.message ?? ''}` : String(e));
  }
}
const login = async (username, password = PW) => (await call(null, 'POST', '/auth/login', { username, password })).accessToken;

const vnToday = (d = new Date()) => new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Ho_Chi_Minh' }).format(d);
const addDays = (iso, n) => {
  const d = new Date(`${iso}T12:00:00Z`);
  d.setUTCDate(d.getUTCDate() + n);
  return d.toISOString().slice(0, 10);
};
const slug = (s) =>
  s
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .replace(/đ/g, 'd')
    .replace(/Đ/g, 'D')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '');
const money = (n) => `${new Intl.NumberFormat('vi-VN').format(n)}đ`;
/** Ảnh PNG 1×1 hợp lệ – đóng vai ảnh chụp bill chuyển khoản */
const billPng = () =>
  new Blob([Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==', 'base64')], { type: 'image/png' });

// ---------------- Dữ liệu từ ảnh "chia bàn" ----------------
// Trưởng ca = ô được tô vàng trong ảnh. Ngày 29/12 chỉ trực GD4. Hỗ trợ 7h–8h = Setup, 18h–18h30 = Thu dọn.
const PEOPLE = [
  'Nguyễn Đức Mạnh', 'Phạm Ngọc Mai', 'Nguyễn Lê Dũng', 'Đỗ Hoàng Đạt', 'Nguyễn Thị Ngọc Linh', 'Trịnh Duy Lộc',
  'Hoàng Văn Thái', 'Phạm Lê Việt Đức', 'Ngô Thị Tâm', 'Nguyễn Mai Thanh Thư', 'Lê Khánh Chi', 'Nguyễn Đắc Mạnh',
  'Đỗ Lam Dung', 'Nguyễn Tiến Hoan', 'Nguyễn Xuân Mạnh', 'Phạm Thanh Hùng', 'Nguyễn Thị Lan Anh', 'Nguyễn Phương Linh',
  'Trần Thị Quyên', 'Trần Gia Khánh', 'Trần Tuấn Bình', 'Nguyễn Quốc Khánh', 'Nguyễn Thanh Hải', 'Lê Đức Lưu',
  'Nguyễn Thị Ngọc Yến', 'Nguyễn Hoàng Hà Anh', 'Hà Minh Thắng', 'Phạm Thị Ngọc Anh', 'Nguyễn Thảo Ngân',
  // có trong sheet khảo sát nhưng chưa được xếp ca
  'Nguyễn Diệu Mai Vy', 'Nguyễn Ngọc Khôi Nguyên', 'Nguyễn Phước Ngưỡng Long',
];
// S15 trực Hoà Lạc (tên giả lập – ảnh chưa có danh sách S15)
const HOA_LAC = ['S15 Thử nghiệm An', 'S15 Thử nghiệm Bình', 'S15 Thử nghiệm Chi'];
const NOT_SUBMITTED = ['Nguyễn Diệu Mai Vy', 'Nguyễn Phước Ngưỡng Long'];

// [ngày, kho, slot, trưởng ca | null, [thành viên]]
const LINEUP = [
  // 29/12 – GD4
  ['D1', 'GD4', 'SETUP', null, ['Lê Khánh Chi', 'Nguyễn Đắc Mạnh']],
  ['D1', 'GD4', 'CA1', 'Nguyễn Đức Mạnh', ['Phạm Ngọc Mai']],
  ['D1', 'GD4', 'CA2', 'Nguyễn Lê Dũng', ['Đỗ Hoàng Đạt']],
  ['D1', 'GD4', 'CA3', 'Trịnh Duy Lộc', ['Nguyễn Thị Ngọc Linh']],
  ['D1', 'GD4', 'CA4', 'Hoàng Văn Thái', ['Phạm Lê Việt Đức']],
  ['D1', 'GD4', 'CA5', 'Nguyễn Mai Thanh Thư', ['Ngô Thị Tâm']],
  ['D1', 'GD4', 'CLEANUP', null, ['Đỗ Lam Dung', 'Nguyễn Tiến Hoan']],
  // 30/12 – G3 & GD4
  ['D2', 'G3', 'SETUP', null, ['Đỗ Lam Dung', 'Nguyễn Quốc Khánh']],
  ['D2', 'GD4', 'SETUP', null, ['Lê Khánh Chi', 'Nguyễn Đức Mạnh']],
  ['D2', 'G3', 'CA1', 'Nguyễn Xuân Mạnh', ['Nguyễn Đắc Mạnh']],
  ['D2', 'GD4', 'CA1', 'Phạm Thanh Hùng', ['Nguyễn Thị Lan Anh']],
  ['D2', 'G3', 'CA2', 'Nguyễn Phương Linh', ['Trần Gia Khánh']],
  ['D2', 'GD4', 'CA2', 'Phạm Ngọc Mai', ['Trần Thị Quyên']],
  ['D2', 'G3', 'CA3', 'Trịnh Duy Lộc', ['Nguyễn Thị Ngọc Linh']],
  ['D2', 'GD4', 'CA3', 'Trần Tuấn Bình', ['Nguyễn Quốc Khánh']],
  ['D2', 'G3', 'CA4', 'Nguyễn Mai Thanh Thư', ['Hoàng Văn Thái']],
  ['D2', 'GD4', 'CA4', 'Nguyễn Thanh Hải', ['Nguyễn Xuân Mạnh']],
  ['D2', 'G3', 'CA5', 'Đỗ Lam Dung', []],
  ['D2', 'GD4', 'CA5', null, ['Lê Đức Lưu', 'Nguyễn Thị Ngọc Yến']], // ảnh không tô trưởng ca
  ['D2', 'G3', 'CLEANUP', null, ['Đỗ Lam Dung']],
  ['D2', 'GD4', 'CLEANUP', null, ['Lê Đức Lưu']],
  // 31/12 – G3 & GD4
  ['D3', 'G3', 'SETUP', null, ['Đỗ Lam Dung', 'Ngô Thị Tâm']],
  ['D3', 'GD4', 'SETUP', null, ['Nguyễn Lê Dũng', 'Lê Khánh Chi']],
  ['D3', 'G3', 'CA1', 'Nguyễn Hoàng Hà Anh', ['Nguyễn Xuân Mạnh']],
  ['D3', 'GD4', 'CA1', 'Nguyễn Lê Dũng', ['Hà Minh Thắng']],
  ['D3', 'G3', 'CA2', 'Nguyễn Đức Mạnh', ['Nguyễn Quốc Khánh']],
  ['D3', 'GD4', 'CA2', 'Nguyễn Thị Lan Anh', ['Phạm Thị Ngọc Anh']],
  ['D3', 'G3', 'CA3', 'Trịnh Duy Lộc', ['Hoàng Văn Thái']],
  ['D3', 'GD4', 'CA3', 'Phạm Lê Việt Đức', ['Nguyễn Thảo Ngân']],
];
const SLOTS = ['SETUP', 'CA1', 'CA2', 'CA3', 'CA4', 'CA5', 'CLEANUP'];

// ======================================================================

// Bày hết hàng của điểm lên bàn cho ca này (ca đầu tiên: ghi "bày đầu ca", ca sau: "fill") – để bán thử không bị chặn
async function putAllOnTable(client, warehouseId, scheduleId) {
  const dc = await client.get(`/day-check?warehouseId=${warehouseId}`);
  const b = dc.shifts.find((x) => x.scheduleId === scheduleId);
  if (!b) return;
  if (b.isFirst && !b.hasStart) {
    const items = dc.products.map((p) => ({ productId: p.id, quantity: Math.max(0, dc.day.system[p.id] ?? 0) })).filter((x) => x.quantity > 0);
    if (items.length) await client.put(`/day-check/shift/${scheduleId}/start`, { items });
  } else {
    const items = dc.products.map((p) => ({ productId: p.id, quantity: dc.now.inBox[p.id] ?? 0 })).filter((x) => x.quantity > 0);
    if (items.length) await client.post(`/day-check/shift/${scheduleId}/fills`, { items });
  }
}

async function main() {
  console.log(`${C.b}Mô phỏng sự kiện Mùa Đông Ấm${C.x}  ${C.d}API: ${API}${C.x}`);
  const started = Date.now();

  // ---------------------------------------------------------------- 0
  head('0. Chuẩn bị');
  let T;
  try {
    T = await login(ADMIN, ADMIN_PW);
  } catch (e) {
    console.error(`${C.r}Không đăng nhập được admin (${e.message}). Backend có đang chạy ở ${API} không? Dùng --password nếu đã đổi mật khẩu.${C.x}`);
    process.exit(1);
  }
  const A = api(T);
  check('Admin đăng nhập', true);
  const warehouses = await A.get('/warehouses');
  const WH = Object.fromEntries(warehouses.map((w) => [w.code, w]));
  for (const code of ['G3', 'GD4']) if (!WH[code]) throw new Error(`Thiếu điểm bán ${code} – hãy chạy seed`);
  const products = await A.get('/products');
  info(`Điểm bán: ${warehouses.filter((w) => w.isSalesPoint).map((w) => `${w.code}${w.zone === 'HOA_LAC' ? ' (Hoà Lạc)' : ''}`).join(', ')} · ${products.length} mặt hàng`);

  // Ngày sự kiện: 29/12, 30/12, 31/12, 05/01 – nếu đã qua thì dời sang tuần tới để còn đổi ca được
  const year = Number(vnToday().slice(0, 4));
  let D = { D1: `${year}-12-29`, D2: `${year}-12-30`, D3: `${year}-12-31`, D4: `${year + 1}-01-05` };
  if (D.D1 <= vnToday()) {
    const base = addDays(vnToday(), 2);
    D = { D1: base, D2: addDays(base, 1), D3: addDays(base, 2), D4: addDays(base, 7) };
    info(`29/12 đã qua → dùng các ngày ${Object.values(D).join(', ')}`);
  }
  const fmt = (iso) => iso.split('-').reverse().slice(0, 2).join('/');

  // ---------------------------------------------------------------- 1
  head('1. Tạo tài khoản nhân sự (tên theo ảnh chia bàn)');
  // Ban & email là dữ liệu giả lập (ảnh không có) – để trang cá nhân có nội dung khi xem thử
  const BANS = ['Ban Truyền thông', 'Ban Sự kiện', 'Ban Hậu cần', 'Ban Đối ngoại', 'Ban Tài chính'];
  const roster = [
    ...PEOPLE.map((fullName, i) => ({ fullName, username: slug(fullName), cohort: 'S14', department: BANS[i % BANS.length], email: `${slug(fullName)}@example.com` })),
    ...HOA_LAC.map((fullName, i) => ({ fullName, username: `s15.thu${i + 1}`, cohort: 'S15', department: BANS[i], email: `s15.thu${i + 1}@example.com` })),
  ];
  const bulk = await A.post('/users/bulk', { users: roster.map((u) => ({ ...u, password: PW })) });
  check(`Tạo ${roster.length} tài khoản`, bulk.created + bulk.skipped.length === roster.length, `${bulk.created} mới, ${bulk.skipped.length} đã có`);
  const options = await A.get('/users/options');
  const U = {}; // fullName → { id, username, zone }
  for (const r of roster) {
    const o = options.find((x) => x.username === r.username);
    U[r.fullName] = { ...r, id: o?.id, zone: o?.zone };
  }
  check('Khoá S14 → nội thành, S15 → Hoà Lạc', U['Nguyễn Đức Mạnh'].zone === 'CITY' && U[HOA_LAC[0]].zone === 'HOA_LAC');

  // đăng nhập tất cả (token dùng lại cho cả kịch bản)
  const TK = {};
  for (const r of roster) TK[r.fullName] = await login(r.username);
  check('Tất cả nhân sự đăng nhập được cùng lúc (chung 1 IP)', Object.keys(TK).length === roster.length, `${Object.keys(TK).length} người`);
  const as = (name) => api(TK[name]);

  // ---------------------------------------------------------------- 2
  head('2. Thứ 7: mở đợt báo lịch rảnh');
  const round = await A.post('/roster/rounds', {
    title: `Mô phỏng ${fmt(D.D1)} – ${fmt(D.D4)}`,
    dates: [D.D1, D.D2, D.D3, D.D4],
    deadline: new Date(Date.now() + 2 * 3600e3).toISOString(),
  });
  check('Tạo đợt báo lịch', round.id > 0, round.title);
  const n0 = await as('Phạm Ngọc Mai').get('/notifications');
  check('Nhân sự nhận thông báo "Báo lịch rảnh"', n0.items.some((n) => n.type === 'availability' && n.link === '/availability'));
  const visible = await as(HOA_LAC[0]).get('/roster/rounds');
  check('Nhân sự Hoà Lạc thấy đợt dành cho tất cả', visible.some((r) => r.id === round.id));

  // ---------------------------------------------------------------- 3
  head('3. Nhân sự tick lịch rảnh');
  // Rảnh ở mọi ca được xếp trong ảnh + một số ca khác (ngẫu nhiên cố định)
  const need = new Map();
  for (const [d, , slot, lead, mem] of LINEUP) for (const n of [lead, ...mem].filter(Boolean)) need.set(n, [...(need.get(n) ?? []), `${D[d]}|${slot}`]);
  let seed = 11;
  const rnd = () => (seed = (seed * 9301 + 49297) % 233280) / 233280;
  let submitted = 0;
  for (const r of roster) {
    if (NOT_SUBMITTED.includes(r.fullName)) continue;
    const set = new Set(need.get(r.fullName) ?? []);
    for (const d of Object.values(D)) for (const s of SLOTS) if (rnd() < (s === 'SETUP' || s === 'CLEANUP' ? 0.12 : 0.3)) set.add(`${d}|${s}`);
    await as(r.fullName).put(`/roster/rounds/${round.id}/me`, {
      entries: [...set].map((k) => ({ date: k.split('|')[0], slot: k.split('|')[1] })),
      note: r.fullName === 'Trịnh Duy Lộc' ? 'Chiều 30/12 có thể đến muộn 15 phút' : undefined,
    });
    submitted++;
  }
  check(`${submitted} người gửi lịch rảnh`, submitted === roster.length - NOT_SUBMITTED.length);
  const resend = await as('Phạm Ngọc Mai').put(`/roster/rounds/${round.id}/me`, {
    entries: [...need.get('Phạm Ngọc Mai')].map((k) => ({ date: k.split('|')[0], slot: k.split('|')[1] })),
  });
  check('Sửa lại lịch rảnh trước hạn chót', resend.success);
  await rejects('Tick ngày không thuộc đợt bị chặn', () => as('Phạm Ngọc Mai').put(`/roster/rounds/${round.id}/me`, { entries: [{ date: addDays(D.D4, 30), slot: 'CA1' }] }), 400);
  const sum = await A.get(`/roster/rounds/${round.id}/summary`);
  const missing = sum.users.filter((u) => !u.submittedAt && roster.some((r) => r.fullName === u.fullName)).map((u) => u.fullName);
  check('Admin thấy đúng người chưa báo', NOT_SUBMITTED.every((n) => missing.includes(n)), missing.join(', '));
  const remind = await A.post(`/roster/rounds/${round.id}/remind`);
  check('Nhắc người chưa báo', remind.reminded >= NOT_SUBMITTED.length, `${remind.reminded} người được nhắc`);

  // ---------------------------------------------------------------- 4
  head('4. Chủ nhật: admin xếp ca theo ảnh chia bàn');
  await A.post(`/roster/rounds/${round.id}/board`);
  let board = await A.get(`/roster/rounds/${round.id}/board`);
  const cityWh = board.warehouses.filter((w) => w.zone === 'CITY').length;
  check('Tạo bảng xếp ca', board.schedules.length >= 4 * 7 * cityWh, `${board.schedules.length} ô`);
  const cell = (d, code, slot) => board.schedules.find((s) => s.date === D[d] && s.warehouseId === WH[code].id && s.slot === slot);
  // Chạy lại nhiều lần: xoá người ở các ô cũ trước rồi xếp lại theo ảnh
  for (const s of board.schedules.filter((x) => (x.lead || x.members.length) && !x.shift)) await A.patch(`/schedules/${s.id}`, { leadId: null, memberIds: [] });
  let assigned = 0;
  for (const [d, code, slot, lead, mem] of LINEUP) {
    const s = cell(d, code, slot);
    await A.patch(`/schedules/${s.id}`, { leadId: lead ? U[lead].id : null, memberIds: mem.map((n) => U[n].id) });
    assigned++;
  }
  check(`Xếp ${assigned} ô đúng như ảnh`, assigned === LINEUP.length);
  await rejects(
    'Xếp 1 người vào 2 ca trùng giờ bị chặn (Xuân Mạnh: G3 Ca1 + GD4 Ca1 30/12)',
    () => A.patch(`/schedules/${cell('D2', 'GD4', 'CA1').id}`, { leadId: U['Phạm Thanh Hùng'].id, memberIds: [U['Nguyễn Thị Lan Anh'].id, U['Nguyễn Xuân Mạnh'].id] }),
    400,
  );
  const draftSeen = await as('Trịnh Duy Lộc').get(`/schedules?from=${D.D1}&to=${D.D4}`);
  const firstRun = !board.schedules.some((x) => x.published);
  if (firstRun) check('Bản nháp: nhân sự chưa thấy lịch', draftSeen.length === 0);
  else info('Lịch các ngày này đã công bố từ lần chạy trước – bỏ qua kiểm tra bản nháp');
  board = await A.get(`/roster/rounds/${round.id}/board`);
  const noLead = board.schedules.filter((s) => s.kind === 'SHIFT' && !s.lead && (s.members.length > 0));
  check('Phát hiện ca bán chưa có trưởng ca (GD4 Ca5 30/12)', noLead.length === 1, noLead.map((s) => `${s.label} ${fmt(s.date)}`).join(', '));
  const pub = await A.post(`/roster/rounds/${round.id}/publish`);
  check('Công bố lịch', pub.notified > 0, `${pub.notified} người nhận thông báo`);
  const locMine = await as('Trịnh Duy Lộc').get('/roster/my-shifts');
  check(
    'Trịnh Duy Lộc thấy đúng 3 ca trưởng (Ca 3 ba ngày)',
    locMine.filter((s) => s.isLead && s.slot === 'CA3').length === 3,
    locMine.map((s) => `${fmt(s.date)} ${s.label} ${s.warehouseName.split(' ')[0]}${s.isLead ? '★' : ''}`).join(' | '),
  );
  const nLoc = await as('Trịnh Duy Lộc').get('/notifications');
  check('Thông báo "Lịch trực đã có: bạn có N ca"', nLoc.items.some((n) => /bạn có \d+ ca/.test(n.title)), nLoc.items[0]?.title);

  // ---------------------------------------------------------------- 5
  head('5. Đổi ca (không cần admin duyệt)');
  // 5a. Trưởng ca nhờ 1 người cụ thể → người nhận thành trưởng ca
  const fromLead = 'Nguyễn Mai Thanh Thư';
  const sLead = (await as(fromLead).get('/roster/my-shifts')).find((s) => s.date === D.D2 && s.isLead);
  const cand = await as(fromLead).get(`/roster/swap-candidates?scheduleId=${sLead.id}`);
  check('Danh sách người nhận được ca (ưu tiên người đã tick rảnh)', cand.length > 0 && cand.every((c, i) => i === 0 || !c.free || cand[i - 1].free), `${cand.filter((c) => c.free).length} người rảnh`);
  const taker = cand.find((c) => c.free && roster.some((r) => r.fullName === c.fullName && r.cohort === 'S14'))?.fullName ?? cand[0].fullName;
  await rejects('Nhờ người khoá S15 (Hoà Lạc) nhận ca ở G3 bị chặn', () => as(fromLead).post('/roster/swaps', { scheduleId: sLead.id, toUserId: U[HOA_LAC[0]].id }), 400);
  const sw1 = await as(fromLead).post('/roster/swaps', { scheduleId: sLead.id, toUserId: U[taker].id, note: 'Mình bị trùng lịch thi, nhờ bạn nha' });
  await rejects('Gửi trùng yêu cầu cho cùng 1 ca bị chặn', () => as(fromLead).post('/roster/swaps', { scheduleId: sLead.id }), 409);
  await rejects('Người khác nhận hộ yêu cầu không gửi cho mình bị chặn', () => as('Nguyễn Tiến Hoan').post(`/roster/swaps/${sw1.id}/accept`), 403);
  const inbox = await as(taker).get('/roster/swaps');
  check(`${taker} thấy yêu cầu nhờ nhận ca`, inbox.incoming.some((r) => r.id === sw1.id));
  await as(taker).post(`/roster/swaps/${sw1.id}/accept`);
  const afterLead = (await A.get(`/schedules?from=${D.D2}&to=${D.D2}&warehouseId=${WH.G3.id}`)).find((s) => s.id === sLead.id);
  check(`Trưởng ca đổi → ${taker} thành trưởng ca`, afterLead.lead?.id === U[taker].id && !afterLead.members.some((m) => m.id === U[fromLead].id));
  const nFrom = await as(fromLead).get('/notifications');
  check('Người nhờ nhận thông báo "đã nhận ca của bạn"', nFrom.items.some((n) => n.title.includes('đã nhận ca của bạn')));

  // 5b. Nhờ chung "ai rảnh cũng được"
  const fromOpen = 'Trần Thị Quyên';
  const sOpen = (await as(fromOpen).get('/roster/my-shifts'))[0];
  const sw2 = await as(fromOpen).post('/roster/swaps', { scheduleId: sOpen.id, note: 'Ai rảnh nhận giúp mình với' });
  const opener = (await as(fromOpen).get(`/roster/swap-candidates?scheduleId=${sOpen.id}`)).find((c) => roster.some((r) => r.fullName === c.fullName && r.cohort === 'S14'))?.fullName;
  const seen = await as(opener).get('/roster/swaps');
  check(`Yêu cầu nhờ chung hiện cho ${opener}`, seen.open.some((r) => r.id === sw2.id));
  const hlSeen = await as(HOA_LAC[1]).get('/roster/swaps');
  check('Yêu cầu nhờ chung KHÔNG hiện cho nhân sự Hoà Lạc', !hlSeen.open.some((r) => r.id === sw2.id));
  await as(opener).post(`/roster/swaps/${sw2.id}/accept`);
  await rejects('Nhận lại yêu cầu đã có người nhận bị chặn', () => as('Nguyễn Tiến Hoan').post(`/roster/swaps/${sw2.id}/accept`), 409);
  check(`${opener} nhận ca thay ${fromOpen}`, true);

  // 5c. Từ chối
  const sDec = (await as('Hà Minh Thắng').get('/roster/my-shifts'))[0];
  const decTo = (await as('Hà Minh Thắng').get(`/roster/swap-candidates?scheduleId=${sDec.id}`)).find((c) => roster.some((r) => r.fullName === c.fullName && r.cohort === 'S14'))?.fullName;
  const sw3 = await as('Hà Minh Thắng').post('/roster/swaps', { scheduleId: sDec.id, toUserId: U[decTo].id });
  await as(decTo).post(`/roster/swaps/${sw3.id}/decline`);
  const stillIn = (await as('Hà Minh Thắng').get('/roster/my-shifts')).some((s) => s.id === sDec.id);
  check(`${decTo} từ chối → Hà Minh Thắng vẫn giữ ca`, stillIn);

  // ======================================================================
  // PHẦN B – 1 ngày trực bàn hôm nay
  const today = vnToday();
  head(`6. Ngày trực bàn hôm nay (${fmt(today)}) – chuẩn bị`);
  const current = await A.get('/shifts/current');
  const busy = current.filter((s) => [WH.G3.id, WH.GD4.id].includes(s.warehouseId));
  if (busy.length) {
    if (!FORCE) {
      console.log(`${C.y}  G3/GD4 đang có ca mở (#${busy.map((s) => s.id).join(', #')}). Kết các ca đó trên web, hoặc chạy lại với --force để kịch bản tự kết.${C.x}`);
      return summary(started);
    }
    for (const s of busy) {
      const orders = await A.get(`/orders?shiftId=${s.id}&status=PENDING_PAYMENT&pageSize=100`);
      for (const o of orders.items ?? []) await A.post(`/orders/${o.id}/cancel`, { reason: 'Kịch bản mô phỏng dọn ca cũ' });
      const d = await A.get(`/shifts/${s.id}`);
      await A.post(`/shifts/${s.id}/close`, { closingCashCounted: d.summary.expectedCash, closingNote: 'Kết bởi kịch bản mô phỏng (--force)' });
      info(`Đã kết ca cũ #${s.id}`);
    }
  }
  // Quỹ & cài đặt (tài khoản ngân hàng thử)
  await A.put('/settings/funds/SALES', { mode: 'VIETQR', displayName: 'Quỹ bán hàng (thử)', bankBin: '970422', bankName: 'MB Bank', accountNo: '0123456789', accountName: 'CLB SGUET TEST' });
  await A.put('/settings/funds/DONATION', { mode: 'VIETQR', displayName: 'Quỹ quyên góp (thử)', bankBin: '970422', bankName: 'MB Bank', accountNo: '0987654321', accountName: 'CLB SGUET QUYEN GOP' });
  await A.put('/settings/general', { requireBillForTransfer: true });
  check('Cấu hình 2 quỹ + bắt buộc bill khi chuyển khoản', true);

  // Nhập hàng
  const prod = (pattern) => products.find((p) => pattern.test(p.name)) ?? products[0];
  const KHAN = prod(/khăn/i);
  const others = products.filter((p) => p.id !== KHAN.id).slice(0, 3);
  for (const code of ['GD4', 'G3']) {
    await A.post('/inventory/receipts', {
      warehouseId: WH[code].id,
      supplier: 'Kịch bản mô phỏng',
      items: [{ productId: KHAN.id, quantity: 12 }, ...others.map((p) => ({ productId: p.id, quantity: 40 }))],
    });
  }
  const stockBefore = Object.fromEntries((await A.get(`/inventory/stocks?warehouseId=${WH.GD4.id}`)).map((r) => [r.productId, r.quantity]));
  check('Nhập hàng vào GD4 và G3', stockBefore[KHAN.id] >= 12, `GD4: ${KHAN.name} còn ${stockBefore[KHAN.id]}`);

  // Lịch hôm nay: GD4 Ca1 & Ca2 lấy đội hình 29/12, G3 Ca1 lấy đội hình 31/12
  // Ca tự chạy theo giờ thật: chỉ bán được trong giờ ca (+15 phút) → xếp ca thử quanh "bây giờ" (giờ VN).
  // Mỗi lần chạy lấy phút bắt đầu còn trống (chạy lại nhiều lần vẫn được).
  const vnMin = () => {
    const [h, m] = new Date().toLocaleTimeString('en-GB', { timeZone: 'Asia/Ho_Chi_Minh', hour12: false }).split(':').map(Number);
    return h * 60 + m;
  };
  const hhmm = (x) => `${String(Math.floor(x / 60)).padStart(2, '0')}:${String(x % 60).padStart(2, '0')}`;
  const used = {};
  for (const code of ['GD4', 'G3']) used[code] = new Set((await A.get(`/schedules?from=${today}&to=${today}&warehouseId=${WH[code].id}`)).map((s) => s.startTime));
  const NOW = vnMin();
  if (NOW > 22 * 60 + 30) throw new Error('Sau 22h30 không đủ chỗ xếp ca thử trong ngày – chạy lại vào sáng mai');
  const mk = async (code, lead, mem, offset = 0) => {
    let start = Math.max(0, NOW - 5 + offset);
    while (used[code].has(hhmm(start))) start--;
    used[code].add(hhmm(start));
    const end = Math.min(start + 40, 23 * 60 + 59);
    return A.post('/schedules', { date: today, warehouseId: WH[code].id, label: `Ca thử ${hhmm(start)}`, startTime: hhmm(start), endTime: hhmm(end), leadId: U[lead].id, memberIds: mem.map((n) => U[n].id) });
  };
  const scGD4a = await mk('GD4', 'Nguyễn Đức Mạnh', ['Phạm Ngọc Mai']);
  const scGD4b = await mk('GD4', 'Nguyễn Lê Dũng', ['Đỗ Hoàng Đạt'], 41);
  const scG3 = await mk('G3', 'Nguyễn Hoàng Hà Anh', ['Nguyễn Xuân Mạnh']);
  info(`GD4: ${scGD4a.startTime}, ${scGD4b.startTime} · G3: ${scG3.startTime}`);
  check('Xếp lịch hôm nay (GD4 2 ca liên tiếp · G3 1 ca)', scGD4a?.id && scGD4b?.id && scG3?.id);

  // ---------------------------------------------------------------- 7
  head('7. Nhận ca – khoá ca theo lịch');
  await rejects('Nhân sự không có tên mở ca ngoài lịch bị chặn', () => as('Trần Gia Khánh').post('/shifts', { warehouseId: WH.GD4.id, openingCash: 0 }), 403);
  await rejects('Nhân sự không có tên nhận ca của người khác bị chặn', () => as('Trần Gia Khánh').post('/shifts', { warehouseId: WH.GD4.id, scheduleId: scGD4a.id, openingCash: 0 }), 403);
  const OPEN_CASH = 500_000;
  const checks = Object.entries(stockBefore).map(([productId, q]) => ({ productId: Number(productId), actualQty: q }));
  const shiftA = await as('Phạm Ngọc Mai').post('/shifts', { warehouseId: WH.GD4.id, scheduleId: scGD4a.id, openingCash: OPEN_CASH, stockChecks: checks });
  const dA = await A.get(`/shifts/${shiftA.id}`);
  check('Thành viên mở hộ → trưởng ca vẫn là người theo lịch', dA.lead?.id === U['Nguyễn Đức Mạnh'].id, `trưởng ca: ${dA.lead?.fullName}`);
  check('Kiểm đếm đầu ca khớp, không lệch', !(shiftA.discrepancies ?? []).length);
  await rejects('Người ngoài lịch bấm "Vào ca" bị chặn', () => as('Trần Gia Khánh').post(`/shifts/${shiftA.id}/join`), 403);
  await rejects('Mở ca thứ 2 cùng lúc ở GD4 bị chặn', () => as('Nguyễn Lê Dũng').post('/shifts', { warehouseId: WH.GD4.id, scheduleId: scGD4b.id, openingCash: 0 }), 409);
  const shiftG3 = await as('Nguyễn Hoàng Hà Anh').post('/shifts', { warehouseId: WH.G3.id, scheduleId: scG3.id, openingCash: 300_000 });
  await putAllOnTable(as('Phạm Ngọc Mai'), WH.GD4.id, scGD4a.id);
  await putAllOnTable(as('Nguyễn Hoàng Hà Anh'), WH.G3.id, scG3.id);
  check('G3 mở ca song song với GD4', shiftG3.id > 0);

  // ---------------------------------------------------------------- 8
  head('8. Bán hàng: 2 người bán cùng lúc trên 2 máy');
  const sellers = ['Nguyễn Đức Mạnh', 'Phạm Ngọc Mai'];
  const ATTEMPTS = 20;
  const jobs = [];
  for (let i = 0; i < ATTEMPTS; i++) {
    for (const s of sellers) {
      jobs.push(
        as(s)
          .post('/orders', { warehouseId: WH.GD4.id, buyerName: `Khách ${s.split(' ').pop()} ${i + 1}`, paymentMethod: 'CASH', clientRequestId: randomUUID(), items: [{ productId: KHAN.id, quantity: 1 }] })
          .then((o) => ({ ok: true, o }))
          .catch((e) => ({ ok: false, e })),
      );
    }
  }
  const raced = await Promise.all(jobs);
  const sold = raced.filter((r) => r.ok);
  const oversell = raced.filter((r) => !r.ok && r.e.status !== 400 && r.e.status !== 409);
  check(
    `${jobs.length} lượt bán "${KHAN.name}" cùng lúc, kho chỉ có ${stockBefore[KHAN.id]} → bán đúng ${stockBefore[KHAN.id]}`,
    sold.length === stockBefore[KHAN.id] && !oversell.length,
    `${sold.length} thành công, ${raced.length - sold.length} báo hết hàng`,
  );
  const khanLeft = (await A.get(`/inventory/stocks?warehouseId=${WH.GD4.id}`)).find((r) => r.productId === KHAN.id)?.quantity;
  check('Tồn kho không âm', khanLeft === 0, `còn ${khanLeft}`);
  let cashSales = sold.reduce((s, r) => s + r.o.totalAmount, 0);

  // Bấm "Thanh toán" 3 lần do mạng chậm
  const rid = randomUUID();
  const dup = await Promise.all([1, 2, 3].map(() => as('Phạm Ngọc Mai').post('/orders', { warehouseId: WH.GD4.id, buyerName: 'Khách bấm 3 lần', paymentMethod: 'CASH', clientRequestId: rid, items: [{ productId: others[0].id, quantity: 2 }] }).catch((e) => e)));
  const dupIds = new Set(dup.filter((x) => x?.id).map((x) => x.id));
  check('Bấm Thanh toán 3 lần (mạng chậm) → chỉ 1 đơn', dupIds.size === 1);
  cashSales += dup.find((x) => x?.id).totalAmount;
  await rejects('Người không trong ca bán ở GD4 bị chặn', () => as('Trần Gia Khánh').post('/orders', { warehouseId: WH.GD4.id, buyerName: 'X', paymentMethod: 'CASH', items: [{ productId: others[0].id, quantity: 1 }] }), [400, 403]);

  // ---------------------------------------------------------------- 9
  head('9. Chuyển khoản: khớp cả ba mới giao hàng');
  const tr = await as('Phạm Ngọc Mai').post('/orders', { warehouseId: WH.GD4.id, buyerName: 'Lan (CK)', buyerPhone: '0912345678', paymentMethod: 'TRANSFER', clientRequestId: randomUUID(), items: [{ productId: others[1].id, quantity: 2 }, { productId: others[2].id, quantity: 1 }] });
  check('Đơn chuyển khoản tạo QR đúng số tiền', tr.status === 'PENDING_PAYMENT' && String(tr.payment?.qrUrl ?? '').includes(`amount=${tr.totalAmount}`), `${tr.code} · ${money(tr.totalAmount)}`);
  await rejects('Xác nhận khi chưa tích "đã thấy tiền vào quỹ" bị chặn', () => as('Phạm Ngọc Mai').post(`/orders/${tr.id}/confirm-payment`, {}), 400);
  await rejects('Xác nhận khi chưa có ảnh bill bị chặn', () => as('Phạm Ngọc Mai').post(`/orders/${tr.id}/confirm-payment`, { fundChecked: true }), 400);
  const fd = new FormData();
  fd.append('file', billPng(), 'bill.png');
  await as('Phạm Ngọc Mai').post(`/orders/${tr.id}/bill`, fd);
  const paid = await as('Phạm Ngọc Mai').post(`/orders/${tr.id}/confirm-payment`, { fundChecked: true });
  check('Có bill + đã thấy tiền → đơn PAID', paid.status === 'PAID');
  const transferSales = tr.totalAmount;

  // Đơn chuyển khoản khách đổi ý → huỷ, hàng về kho
  const before2 = (await A.get(`/inventory/stocks?warehouseId=${WH.GD4.id}`)).find((r) => r.productId === others[2].id).quantity;
  const tr2 = await as('Nguyễn Đức Mạnh').post('/orders', { warehouseId: WH.GD4.id, buyerName: 'Khách đổi ý', paymentMethod: 'TRANSFER', clientRequestId: randomUUID(), items: [{ productId: others[2].id, quantity: 3 }] });
  await rejects('Không kết ca được khi còn đơn chờ chuyển khoản', () => as('Nguyễn Đức Mạnh').post(`/shifts/${shiftA.id}/close`, { closingCashCounted: 0 }), 400);
  await as('Nguyễn Đức Mạnh').post(`/orders/${tr2.id}/cancel`, { reason: 'Khách đổi ý' });
  const after2 = (await A.get(`/inventory/stocks?warehouseId=${WH.GD4.id}`)).find((r) => r.productId === others[2].id).quantity;
  check('Huỷ đơn → hàng hoàn về kho', after2 === before2, `${before2} → ${after2}`);
  await rejects('Nhân sự huỷ đơn đã thanh toán bị chặn (chỉ admin)', () => as('Phạm Ngọc Mai').post(`/orders/${tr.id}/cancel`, { reason: 'thử' }), 403);

  // ---------------------------------------------------------------- 10
  head('10. Quyên góp');
  const dCash = await as('Phạm Ngọc Mai').post('/donations', { shiftId: shiftA.id, donorName: 'Cô Hoa', amount: 200_000, paymentMethod: 'CASH', clientRequestId: randomUUID() });
  check('Quyên góp tiền mặt ghi nhận ngay', dCash.status === 'CONFIRMED');
  const dTr = await as('Nguyễn Đức Mạnh').post('/donations', { shiftId: shiftA.id, donorName: 'Anh Nam', amount: 500_000, paymentMethod: 'TRANSFER', clientRequestId: randomUUID() });
  check('Quyên góp chuyển khoản hiện QR quỹ quyên góp', String(dTr.payment?.qrUrl ?? '').includes('0987654321'));
  const fd2 = new FormData();
  fd2.append('file', billPng(), 'bill.png');
  await as('Nguyễn Đức Mạnh').post(`/donations/${dTr.id}/bill`, fd2);
  const dOk = await as('Nguyễn Đức Mạnh').post(`/donations/${dTr.id}/confirm`, { fundChecked: true });
  check('Xác nhận quyên góp chuyển khoản', dOk.status === 'CONFIRMED');

  // ---------------------------------------------------------------- 11
  head('11. Đổi ca giữa ngày rồi bàn giao ca');
  const sw4 = await as('Đỗ Hoàng Đạt').post('/roster/swaps', { scheduleId: scGD4b.id, toUserId: U['Trần Gia Khánh'].id, note: 'Mình có việc đột xuất' });
  await as('Trần Gia Khánh').post(`/roster/swaps/${sw4.id}/accept`);
  check(`Trần Gia Khánh nhận ${scGD4b.label} thay Đỗ Hoàng Đạt`, true);

  const expectedCash = OPEN_CASH + cashSales + 200_000;
  const close = await as('Nguyễn Đức Mạnh').post(`/shifts/${shiftA.id}/close`, { closingCashCounted: expectedCash - 10_000, closingTransferCounted: transferSales + 500_000, closingNote: 'Thiếu 10k chưa rõ lý do' });
  const dClosed = await A.get(`/shifts/${shiftA.id}`);
  check('Tiền mặt dự kiến = đầu ca + bán tiền mặt + quyên góp tiền mặt', dClosed.summary.expectedCash === expectedCash, `${money(dClosed.summary.expectedCash)} (tự tính ${money(expectedCash)})`);
  check('Ghi nhận lệch tiền khi kết ca', dClosed.closingCashCounted - dClosed.summary.expectedCash === -10_000, `lệch ${money(dClosed.closingCashCounted - dClosed.summary.expectedCash)}`);
  info(`Kết ca: ${JSON.stringify(close).slice(0, 120)}`);

  const ho = await as('Nguyễn Lê Dũng').get(`/shifts/handover?warehouseId=${WH.GD4.id}`);
  check('Ca sau được gợi ý nhận đúng số tiền ca trước bàn giao', ho.suggestedOpeningCash === expectedCash - 10_000, money(ho.suggestedOpeningCash));
  const shiftB = await as('Nguyễn Lê Dũng').post('/shifts', { warehouseId: WH.GD4.id, scheduleId: scGD4b.id, openingCash: ho.suggestedOpeningCash });
  await as('Trần Gia Khánh').post(`/shifts/${shiftB.id}/join`);
  await putAllOnTable(as('Nguyễn Lê Dũng'), WH.GD4.id, scGD4b.id);
  await rejects('Đỗ Hoàng Đạt (đã nhường ca) vào ca bị chặn', () => as('Đỗ Hoàng Đạt').post(`/shifts/${shiftB.id}/join`), 403);
  const sB = await as('Trần Gia Khánh').post('/orders', { warehouseId: WH.GD4.id, buyerName: 'Khách ca 2', paymentMethod: 'CASH', clientRequestId: randomUUID(), items: [{ productId: others[0].id, quantity: 1 }] });
  check('Người nhận đổi ca vào ca và bán được', sB.status === 'PAID');

  // ---------------------------------------------------------------- 12
  head('12. Đối chiếu báo cáo & tồn kho');
  const dash = await A.get(`/reports/dashboard?from=${today}&to=${today}`);
  // Chỉ tính các ca của lần chạy này (chạy lại nhiều lần trong ngày vẫn đúng)
  const mine = [];
  for (const sid of [shiftA.id, shiftB.id]) mine.push(...((await A.get(`/orders?pageSize=200&shiftId=${sid}&status=PAID`)).items ?? []));
  const orders = { items: mine };
  const sumPaid = mine.reduce((s, o) => s + o.totalAmount, 0);
  check('Doanh thu 2 ca GD4 = tiền mặt + chuyển khoản đã ghi nhận', sumPaid === cashSales + transferSales + sB.totalAmount, `${money(sumPaid)}`);
  check(
    'Dashboard hôm nay: doanh thu & quyên góp khớp với số đã bán',
    Number(dash.totals?.revenue) >= sumPaid && Number(dash.donations?.moneyTotal) >= 700_000,
    `doanh thu ${money(Number(dash.totals?.revenue ?? 0))} · ${dash.totals?.paidOrders} đơn · quyên góp ${money(Number(dash.donations?.moneyTotal ?? 0))}`,
  );
  const stockAfter = Object.fromEntries((await A.get(`/inventory/stocks?warehouseId=${WH.GD4.id}`)).map((r) => [r.productId, r.quantity]));
  const soldQty = {};
  for (const o of orders.items ?? []) for (const i of o.items ?? []) soldQty[i.productId ?? i.product?.id] = (soldQty[i.productId ?? i.product?.id] ?? 0) + i.quantity;
  const okStock = [KHAN, ...others].every((p) => stockAfter[p.id] === stockBefore[p.id] - (soldQty[p.id] ?? 0));
  check('Tồn kho = tồn đầu − đã bán (không lệch món nào)', okStock, [KHAN, ...others].map((p) => `${p.name}: ${stockBefore[p.id]}→${stockAfter[p.id]}`).join(', '));
  const tree = await A.get(`/bills/tree?warehouseId=${WH.GD4.id}`).catch(() => null);
  check('Bill chuyển khoản hiện trong cây Bill theo ca', JSON.stringify(tree ?? '').includes(tr.code), tr.code);

  return summary(started);
}

function summary(started) {
  const fail = results.filter((r) => !r.ok);
  console.log(`\n${C.b}━━ KẾT QUẢ ━━${C.x}`);
  console.log(`  ${C.g}${results.length - fail.length} đạt${C.x} · ${fail.length ? C.r : C.d}${fail.length} lỗi${C.x} · ${((Date.now() - started) / 1000).toFixed(1)} giây`);
  for (const f of fail) console.log(`  ${C.r}✘ [${f.section}] ${f.name}${C.x} ${f.detail}`);
  console.log(`\n${C.d}Đăng nhập web bằng các tài khoản vừa tạo để xem (mật khẩu ${PW}), ví dụ: ${slug('Nguyễn Đức Mạnh')}, ${slug('Trịnh Duy Lộc')}, ${slug('Trần Gia Khánh')}${C.x}`);
  process.exitCode = fail.length ? 1 : 0;
}

main().catch((e) => {
  console.error(`\n${C.r}Kịch bản dừng giữa chừng ở "${section}": ${e.message}${C.x}`);
  if (e.stack && !(e instanceof ApiError)) console.error(e.stack);
  summary(Date.now());
  process.exitCode = 1;
});
