#!/usr/bin/env node
/**
 * CHẠY THỬ 1 TUẦN SỰ KIỆN "Y NHƯ THẬT" – để cả CLB vào web kiểm tra quy trình.
 *
 * Máy đóng vai ~60 nhân sự (tên bịa, mật khẩu 123456) + admin, đi đúng thứ tự thật, mọi thao tác qua API:
 *   1. Admin mở đợt báo lịch rảnh  → mỗi người nhận thông báo ở chuông
 *   2. Nhân sự tick lịch rảnh (vài người không báo, admin bấm "Nhắc")
 *   3. Admin tạo bảng xếp ca, chỉ xếp người đã báo rảnh, chọn trưởng ca → Công bố → mỗi người nhận "bạn có N ca"
 *   4. Vài lượt đổi ca đã được nhận
 *   5. Mỗi ngày bán: sáng admin nhập hàng (Thống kê hàng hoá) / chuyển kho → từng ca: Vào ca → bày hàng / fill
 *      → bán (tiền mặt, chuyển khoản + bill) → quyên góp → hết giờ ca tự kết thúc
 *   6. Hôm nay: các ca đã qua giờ có số liệu, các ca còn lại + ngày mai để mọi người tự vào ca bán thử
 *   7. Đợt báo lịch rảnh tuần sau đang mở, 2 yêu cầu đổi ca đang chờ
 * Web chỉ cho làm việc "của hôm nay", nên mỗi ngày được làm như hôm nay rồi lùi ngày giờ trong DB về đúng ngày.
 *
 * Chạy:
 *   cd backend
 *   npm run demo:week -- --api https://<domain>/api            (DATABASE_URL trong .env hoặc biến môi trường)
 * Tuỳ chọn:
 *   --admin admin        tài khoản admin (mặc định admin). Không cần mật khẩu: script mượn tạm qua DB rồi trả lại ngay.
 *   --force              chạy cả khi DB đã có đơn hàng
 *
 * Tài khoản nhân sự có sẵn (người thật) được xếp vào vài ca; mật khẩu của họ KHÔNG bị đổi.
 * Xoá để dùng thật: npm run reset:data -- --keep admin,<tài khoản thật>  (+ xoá thư mục private trong Supabase Storage)
 */
import { readFileSync, writeFileSync } from 'node:fs';
import { randomUUID, randomBytes } from 'node:crypto';
import bcrypt from 'bcryptjs';
import pg from 'pg';

// ---------------- Cấu hình ----------------
const args = process.argv.slice(2);
const arg = (k, d) => {
  const i = args.indexOf(`--${k}`);
  return i >= 0 && args[i + 1] ? args[i + 1] : d;
};
const env = (() => {
  try {
    return Object.fromEntries(
      readFileSync(new URL('../.env', import.meta.url), 'utf8')
        .split(/\r?\n/)
        .map((l) => l.match(/^\s*([A-Z0-9_]+)\s*=\s*"?([^"]*?)"?\s*$/))
        .filter(Boolean)
        .map((m) => [m[1], m[2]]),
    );
  } catch {
    return {};
  }
})();
const API = arg('api', process.env.DEMO_API || env.DEMO_API || `http://localhost:${env.PORT || 3000}/api`).replace(/\/$/, '');
const ADMIN = arg('admin', 'admin');
const DB_URL = process.env.DATABASE_URL || env.DATABASE_URL;
const FORCE = args.includes('--force');
const OUT = arg('out', 'demo-week-accounts.csv');
const PW = '123456';

// ---------------- Tiện ích ----------------
const C = { g: '\x1b[32m', r: '\x1b[31m', y: '\x1b[33m', b: '\x1b[1m', d: '\x1b[2m', x: '\x1b[0m' };
const log = (t) => console.log(t);
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
let seed = 20261203;
const rnd = () => (seed = (seed * 9301 + 49297) % 233280) / 233280;
const pick = (a) => a[Math.floor(rnd() * a.length)];
const between = (a, b) => a + Math.floor(rnd() * (b - a + 1));
const shuffle = (a) => a.map((v) => [rnd(), v]).sort((x, y) => x[0] - y[0]).map((x) => x[1]);
const money = (n) => `${new Intl.NumberFormat('vi-VN').format(n)}đ`;
const slug = (s) =>
  s.normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/đ/g, 'd').replace(/Đ/g, 'D').toLowerCase().replace(/[^a-z0-9]+/g, '');
const vnToday = (d = new Date()) => new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Ho_Chi_Minh' }).format(d);
const vnHm = (d = new Date()) => new Intl.DateTimeFormat('en-GB', { timeZone: 'Asia/Ho_Chi_Minh', hour: '2-digit', minute: '2-digit', hour12: false }).format(d);
const addDays = (iso, n) => {
  const d = new Date(`${iso}T12:00:00Z`);
  d.setUTCDate(d.getUTCDate() + n);
  return d.toISOString().slice(0, 10);
};
const at = (date, hm) => new Date(`${date}T${hm}:00+07:00`);
const addMin = (d, m) => new Date(d.getTime() + m * 60e3);
const fmt = (iso) => iso.split('-').reverse().slice(0, 2).join('/');
const BILL = readFileSync(new URL('./assets/bill-demo.png', import.meta.url));
const billForm = () => {
  const fd = new FormData();
  fd.append('file', new Blob([BILL], { type: 'image/png' }), 'bill.png');
  return fd;
};

class ApiError extends Error {
  constructor(status, body) {
    super(`${status} ${typeof body?.message === 'string' ? body.message : JSON.stringify(body)}`);
    this.status = status;
    this.body = body;
  }
}
let requests = 0;
async function call(token, method, path, body, tries = 5) {
  const isForm = body instanceof FormData;
  let res;
  try {
    requests++;
    res = await fetch(API + path, {
      method,
      headers: { ...(token ? { Authorization: `Bearer ${token}` } : {}), ...(body && !isForm ? { 'Content-Type': 'application/json' } : {}) },
      body: body ? (isForm ? body : JSON.stringify(body)) : undefined,
      signal: AbortSignal.timeout(60_000),
    });
  } catch (e) {
    // mạng chập chờn / serverless khởi động chậm → thử lại
    if (tries > 0) {
      await sleep(2000);
      return call(token, method, path, body, tries - 1);
    }
    throw e;
  }
  if ((res.status === 429 || res.status >= 502) && tries > 0) {
    await sleep(res.status === 429 ? 5000 : 2000);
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
const login = async (username, password = PW) => (await call(null, 'POST', '/auth/login', { username, password })).accessToken;

// ---------------- DB: mượn đăng nhập & lùi thời gian ----------------
let db;
const q = async (sql, params) => (await db.query(sql, params)).rows;
const dbNow = async () => (await q('SELECT clock_timestamp() AS t'))[0].t;

/** Đăng nhập 1 tài khoản có sẵn mà không cần mật khẩu: đặt mật khẩu tạm ~1 giây rồi trả lại đúng mật khẩu cũ */
async function borrowLogin(username) {
  const [u] = await q('SELECT id, password_hash FROM users WHERE username = $1', [username]);
  if (!u) throw new Error(`Không có tài khoản "${username}"`);
  const temp = randomBytes(12).toString('hex');
  await q('UPDATE users SET password_hash = $2 WHERE id = $1', [u.id, await bcrypt.hash(temp, 10)]);
  try {
    return await login(username, temp);
  } finally {
    await q('UPDATE users SET password_hash = $2 WHERE id = $1', [u.id, u.password_hash]);
  }
}

// Bản ghi sinh ra trong [realFrom, realTo] được kéo giãn sang [toFrom, toTo] (giữ thứ tự trước/sau)
const TIME_COLS = {
  users: ['created_at'],
  availability_rounds: ['created_at', 'published_at'],
  availability_submissions: ['submitted_at'],
  notifications: ['created_at'],
  shift_schedules: ['created_at', 'published_at'],
  shift_swap_requests: ['created_at', 'responded_at'],
  shifts: ['opened_at', 'closed_at'],
  orders: ['created_at', 'paid_at', 'cancelled_at', 'updated_at'],
  payment_bills: ['created_at'],
  payment_transactions: ['created_at'],
  donations: ['created_at', 'confirmed_at', 'cancelled_at'],
  stock_movements: ['created_at'],
  stock_receipts: ['created_at'],
  stock_transfers: ['created_at', 'received_at'],
  table_fills: ['created_at'],
  stock_day_notes: ['updated_at'],
};
async function warp(realFrom, realTo, toFrom, toTo) {
  const factor = (toTo - toFrom) / Math.max(1, realTo - realFrom);
  for (const [table, cols] of Object.entries(TIME_COLS)) {
    for (const c of cols) {
      await q(
        `UPDATE ${table} SET ${c} = $3::timestamptz + ($4::float8 * (${c} - $1::timestamptz))
         WHERE ${c} >= $1::timestamptz AND ${c} <= $2::timestamptz`,
        [realFrom, realTo, toFrom, factor],
      );
    }
  }
}
/** Chạy fn rồi dời mọi thứ nó tạo ra về khoảng [from, to] */
async function during(from, to, fn) {
  const t0 = await dbNow();
  const r = await fn();
  await warp(t0, await dbNow(), from, to);
  return r;
}

// ---------------- Dữ liệu mẫu ----------------
const HO = ['Nguyễn', 'Nguyễn', 'Nguyễn', 'Trần', 'Trần', 'Lê', 'Lê', 'Phạm', 'Hoàng', 'Vũ', 'Đặng', 'Bùi', 'Đỗ', 'Hồ', 'Ngô', 'Dương', 'Lý', 'Phan', 'Trịnh', 'Đinh', 'Mai', 'Cao', 'Lương', 'Tạ'];
const NAM = ['Minh Quân', 'Đức Anh', 'Hoàng Long', 'Văn Khoa', 'Tuấn Kiệt', 'Quang Huy', 'Gia Bảo', 'Thành Đạt', 'Hữu Phước', 'Duy Khánh', 'Trung Hiếu', 'Nhật Minh', 'Anh Tú', 'Đình Phong', 'Quốc Bảo', 'Hải Đăng', 'Việt Hoàng', 'Thế Vinh', 'Bảo Nam', 'Khắc Duy', 'Tiến Dũng', 'Minh Hiếu', 'Công Thành', 'Xuân Trường', 'Hoàng Sơn', 'Đăng Khoa', 'Trọng Nghĩa', 'Phúc An', 'Văn Hậu', 'Minh Khang'];
const NU = ['Thu Hà', 'Ngọc Ánh', 'Phương Thảo', 'Khánh Linh', 'Minh Châu', 'Bảo Ngọc', 'Thanh Hương', 'Hải Yến', 'Diệu Linh', 'Quỳnh Anh', 'Thùy Dương', 'Mai Phương', 'Hồng Nhung', 'Lan Chi', 'Kim Ngân', 'Thảo Vy', 'Bích Ngọc', 'Tú Anh', 'Ngọc Hân', 'Thanh Trúc', 'Như Quỳnh', 'Huyền Trang', 'Minh Thư', 'Cẩm Tú', 'Gia Linh', 'Hà My', 'Thu Trang', 'Yến Nhi', 'Khánh Huyền', 'Phương Anh'];
const BANS = ['Ban Truyền thông', 'Ban Sự kiện', 'Ban Hậu cần', 'Ban Đối ngoại', 'Ban Tài chính'];
const BUYERS = [
  'chị Lan', 'anh Tuấn', 'em Hoa', 'cô Hạnh', 'thầy Minh', 'bạn Nam', 'chị Ngọc', 'anh Dương', 'em Vy', 'bạn Trang',
  'chị Thảo', 'anh Hùng', 'bạn Khánh', 'em My', 'cô Huyền', 'anh Phong', 'bạn Linh', 'chị Hằng', 'em Quân', 'bạn Hà',
  'anh Sơn', 'chị Yến', 'bạn Long', 'em Ngân', 'cô Thu', 'bạn Đạt', 'chị Mai', 'anh Bình', 'bạn Châu', 'em Phúc',
];
const DONORS = ['Cô Hoa (phòng Đào tạo)', 'Anh Nam K60', 'Chị Thu cựu SGUET', 'Thầy Long', 'Nhóm bạn K69', 'Một bạn giấu tên', 'Cô Bình căng-tin', 'Gia đình bé Na'];
// [tên chứa, trọng số, SL tối đa / đơn, lượng nhập mục tiêu mỗi ngày ở G3/GD4]
const ITEM = [
  [/su ?kem/i, 30, 2, 45],
  [/crinkle/i, 25, 2, 40],
  [/bỏng/i, 20, 2, 35],
  [/teago/i, 15, 3, 50],
  [/mỳ|mì/i, 8, 2, 20],
  [/lego/i, 6, 1, 10],
  [/tranh/i, 4, 1, 8],
  [/vòng|charm/i, 5, 2, 12],
];
const itemOf = (p) => ITEM.find(([re]) => re.test(p.name)) ?? [null, 5, 1, 15];
const SLOTS = [
  { key: 'SETUP', label: 'Setup', s: '07:00', e: '08:00', support: true },
  { key: 'CA1', label: 'Ca 1', s: '08:00', e: '10:00', base: 5 },
  { key: 'CA2', label: 'Ca 2', s: '10:00', e: '12:00', base: 7 },
  { key: 'CA3', label: 'Ca 3', s: '12:00', e: '14:00', base: 9 },
  { key: 'CA4', label: 'Ca 4', s: '14:00', e: '16:00', base: 8 },
  { key: 'CA5', label: 'Ca 5', s: '16:00', e: '18:00', base: 6 },
  { key: 'CLEANUP', label: 'Thu dọn', s: '18:00', e: '18:30', support: true },
];
const SELL = SLOTS.filter((s) => !s.support);

function makePeople(taken) {
  const used = new Set();
  const out = [];
  const hoOrder = shuffle(HO.flatMap((h) => [h, h]));
  let i = 0;
  const one = (female, cohort) => {
    for (;;) {
      const fullName = `${hoOrder[i++ % hoOrder.length]} ${pick(female ? NU : NAM)}`;
      const username = slug(fullName);
      if (used.has(username) || taken.has(username)) continue;
      used.add(username);
      return { fullName, username, cohort, department: pick(BANS), email: `${username}@demo.sguet.vn` };
    }
  };
  // Lịch nội thành (G3 · GD4) như bảng xếp ca của CLB: S12 → S14
  for (let k = 0; k < 60; k++) out.push({ ...one(k % 2 === 1, ['S12', 'S13', 'S13', 'S14', 'S14'][k % 5]), zone: 'CITY' });
  return out;
}

// ======================================================================

async function main() {
  if (!DB_URL) {
    console.error(`${C.r}Thiếu DATABASE_URL (đặt trong backend/.env hoặc biến môi trường)${C.x}`);
    process.exit(1);
  }
  const hm = vnHm();
  if (hm < '01:00' || hm > '23:00') {
    console.error(`${C.y}Chạy trong khoảng 01:00 – 23:00 (giờ VN) – script cần giờ hiện tại để mô phỏng từng ca.${C.x}`);
    process.exit(1);
  }
  db = new pg.Client({ connectionString: DB_URL, ssl: /localhost|127\.0\.0\.1/.test(DB_URL) ? undefined : { rejectUnauthorized: false } });
  await db.connect();
  log(`${C.b}Chạy thử 1 tuần sự kiện – Mùa Đông Ấm${C.x}  ${C.d}API: ${API}${C.x}`);

  const existing = Number((await q('SELECT count(*)::int AS n FROM orders'))[0].n);
  if (existing && !FORCE) {
    console.error(`${C.y}Database đã có ${existing} đơn hàng – lệnh này dành cho DB trống. Thêm --force nếu chắc chắn.${C.x}`);
    process.exit(1);
  }
  const T = await borrowLogin(ADMIN);
  const A = api(T);
  const openShifts = await A.get('/shifts/current');
  if (openShifts.length) throw new Error(`Đang có ${openShifts.length} ca mở – đợi các ca đó kết thúc rồi chạy lại`);

  // ---------- Ngày ----------
  const today = vnToday();
  const D1 = addDays(today, -6); // 6 ngày bán đã qua
  const pastDays = Array.from({ length: 6 }, (_, i) => addDays(D1, i));
  const tomorrow = addDays(today, 1);
  const roundDates = [...pastDays, today, tomorrow];
  const rOpen = addDays(D1, -5); // mở đợt báo lịch
  const rPlan = addDays(D1, -4); // xếp ca + công bố
  log(`  · Ngày bán: ${fmt(D1)} – ${fmt(pastDays.at(-1))} + hôm nay ${fmt(today)} (các ca đã qua) · ngày mai ${fmt(tomorrow)} để bán thử`);

  // ---------- Điểm bán & mặt hàng ----------
  const warehouses = await A.get('/warehouses');
  const WH = Object.fromEntries(warehouses.map((w) => [w.code, w]));
  for (const c of ['G3', 'GD4']) if (!WH[c]) throw new Error(`Thiếu điểm ${c}`);
  // --activate-products: bật các món đã có giá nhưng đang "Ngừng" (để demo bán được)
  if (args.includes('--activate-products')) {
    const off = (await A.get('/products?activeOnly=false')).filter((p) => p.isActive === false && p.price > 0);
    for (const p of off) await A.patch(`/products/${p.id}`, { isActive: true });
    if (off.length) log(`  ✔ Bật bán ${off.length} món đang tắt: ${off.map((p) => p.name).join(', ')}`);
  }
  const products = (await A.get('/products')).filter((p) => p.isActive !== false && p.price > 0);
  if (!products.length) throw new Error('Chưa có mặt hàng nào đang bán (có giá > 0)');
  const HL_ITEMS = products.filter((p) => /lego|tranh|crinkle|su ?kem|bỏng/i.test(p.name));
  log(`  · ${products.length} mặt hàng đang bán: ${products.map((p) => p.name).join(', ')}`);

  // ---------- 60 nhân sự (tạo trước sự kiện) ----------
  const before = await A.get('/users/options');
  const realMembers = (await q(`SELECT id, username, full_name AS "fullName", zone FROM users WHERE role = 'MEMBER' AND is_active ORDER BY id`));
  const people = makePeople(new Set(before.map((u) => u.username)));
  await during(at(addDays(D1, -6), '10:00'), at(addDays(D1, -6), '10:20'), async () => {
    for (let i = 0; i < people.length; i += 15)
      await A.post('/users/bulk', { users: people.slice(i, i + 15).map((u) => ({ ...u, password: PW })) });
  });
  const opts = await A.get('/users/options');
  for (const p of people) {
    const o = opts.find((x) => x.username === p.username);
    p.id = o.id;
    p.zone = o.zone;
    p.token = await login(p.username);
  }
  for (const r of realMembers) {
    r.token = await borrowLogin(r.username).catch(() => null);
    r.real = true;
  }
  const byId = new Map([...people, ...realMembers].map((p) => [p.id, p]));
  const as = (p) => api(p.token);
  const city = people.filter((p) => p.zone !== 'HOA_LAC');
  log(`  ✔ ${people.length} nhân sự nội thành (G3 · GD4), mật khẩu ${PW}${realMembers.length ? ` · tài khoản thật tham gia: ${realMembers.map((r) => r.username).join(', ')}` : ''}`);

  // ---------- 1. Mở đợt báo lịch rảnh ----------
  const round = await during(at(rOpen, '08:00'), at(rOpen, '08:01'), () =>
    A.post('/roster/rounds', {
      title: `Lịch trực tuần 1 (${fmt(roundDates[0])} – ${fmt(roundDates.at(-1))})`,
      dates: roundDates,
      zone: 'CITY',
      deadline: new Date(Date.now() + 3 * 3600e3).toISOString(),
    }),
  );
  log(`  ✔ ${fmt(rOpen)} 08:00 – admin mở đợt "${round.title}", ${people.length + realMembers.length} người nhận thông báo`);

  // ---------- 2. Nhân sự tick lịch rảnh ----------
  const avail = new Map(); // userId -> Set("date|slot")
  const tick = (p) => {
    const busy = 0.35 + rnd() * 0.35;
    const set = new Set();
    for (const d of roundDates) {
      if (rnd() < 0.15) continue; // nguyên ngày bận
      for (const s of SLOTS) if (rnd() < (s.support ? busy * 0.6 : busy)) set.add(`${d}|${s.key}`);
    }
    return set;
  };
  const save = (p, set) => as(p).put(`/roster/rounds/${round.id}/me`, {
    entries: [...set].map((k) => ({ date: k.split('|')[0], slot: k.split('|')[1] })),
    note: rnd() < 0.15 ? pick(['Tuần này mình có lịch thi, ít rảnh', 'Chiều thứ 7 mình về quê', 'Rảnh cả tuần, cần thì cứ xếp', 'Sáng mình học quân sự']) : undefined,
  });
  const order = shuffle(people);
  const silent = new Set(order.slice(0, 6).map((p) => p.id));
  const late = order.filter((p) => !silent.has(p.id)).slice(0, 8);
  const early = order.filter((p) => !silent.has(p.id) && !late.includes(p));
  await during(at(rOpen, '08:20'), at(rOpen, '19:40'), async () => {
    for (const p of early) {
      const set = tick(p);
      avail.set(p.id, set);
      await save(p, set);
    }
  });
  await during(at(rOpen, '20:00'), at(rOpen, '20:01'), () => A.post(`/roster/rounds/${round.id}/remind`));
  await during(at(rOpen, '20:15'), at(rOpen, '23:40'), async () => {
    for (const p of late) {
      const set = tick(p);
      avail.set(p.id, set);
      await save(p, set);
    }
  });
  // Tài khoản thật: coi như đã báo rảnh (ghi thẳng, không cần mật khẩu của họ)
  for (const r of realMembers) {
    const set = new Set(roundDates.flatMap((d) => SELL.filter(() => rnd() < 0.5).map((s) => `${d}|${s.key}`)));
    for (const d of [today, tomorrow]) for (const s of SELL) set.add(`${d}|${s.key}`);
    avail.set(r.id, set);
    if (r.token) await during(at(rOpen, '21:00'), at(rOpen, '21:01'), () => api(r.token).put(`/roster/rounds/${round.id}/me`, { entries: [...set].map((k) => ({ date: k.split('|')[0], slot: k.split('|')[1] })) }));
  }
  await q('UPDATE availability_rounds SET deadline = $2 WHERE id = $1', [round.id, at(rOpen, '23:59')]);
  // Thông báo đã ghi hạn chót tạm lúc tạo đợt → sửa thành hạn thật
  const fmtDeadline = (d) =>
    new Intl.DateTimeFormat('vi-VN', { timeZone: 'Asia/Ho_Chi_Minh', hour: '2-digit', minute: '2-digit', weekday: 'long', day: '2-digit', month: '2-digit' }).format(d);
  await q(`UPDATE notifications SET body = replace(body, $1, $2) WHERE type = 'availability' AND position($1 in body) > 0`, [
    fmtDeadline(new Date(round.deadline)),
    fmtDeadline(at(rOpen, '23:59')),
  ]);
  log(`  ✔ ${early.length + late.length}/${people.length} người báo lịch rảnh (${late.length} người báo sau khi admin nhắc lúc 20:00, ${silent.size} người không báo) – hạn ${fmt(rOpen)} 23:59`);

  // ---------- 3. Xếp ca + công bố ----------
  const load = new Map(); // userId -> số ca
  const plan = await during(at(rPlan, '14:00'), at(rPlan, '20:30'), async () => {
    await A.post(`/roster/rounds/${round.id}/board`);
    const board = await A.get(`/roster/rounds/${round.id}/board`);
    const whById = Object.fromEntries(board.warehouses.map((w) => [w.id, w]));
    const busyAt = new Map(); // `${date}|${slot}` -> Set(userId)
    const freeFor = (pool, date, slot, n) => {
      const taken = busyAt.get(`${date}|${slot}`) ?? new Set();
      const cands = shuffle(pool.filter((p) => !taken.has(p.id) && avail.get(p.id)?.has(`${date}|${slot}`)));
      cands.sort((a, b) => (load.get(a.id) ?? 0) - (load.get(b.id) ?? 0));
      return cands.slice(0, n);
    };
    const out = [];
    for (const sc of board.schedules.sort((a, b) => a.date.localeCompare(b.date) || a.startTime.localeCompare(b.startTime))) {
      const w = whById[sc.warehouseId];
      const slot = SLOTS.find((s) => s.key === sc.slot);
      const pool = [...city, ...realMembers.filter((r) => r.zone !== 'HOA_LAC')];
      // Như bảng của CLB: mỗi ca mỗi điểm 2 người (1 trưởng ca + 1), hỗ trợ setup / thu dọn 1–2 người mỗi điểm
      const n = slot.support ? (rnd() < 0.5 ? 1 : 2) : 2;
      // Tài khoản thật: ưu tiên xếp vài ca (1 ca đã qua, ca hôm nay / ngày mai) để tự kiểm tra
      let picked = [];
      const real = realMembers.find(
        (r) => w.code === 'G3' && !slot.support &&
          ((sc.date === pastDays[4] && slot.key === 'CA3') || (sc.date === tomorrow && slot.key === 'CA2') ||
           (sc.date === today && slot.key === 'CA5') || (sc.date === tomorrow && slot.key === 'CA4')),
      );
      if (real) picked.push(real);
      picked = [...picked, ...freeFor(pool.filter((p) => !picked.includes(p)), sc.date, slot.key, n - picked.length)];
      if (!picked.length) continue;
      for (const p of picked) {
        load.set(p.id, (load.get(p.id) ?? 0) + 1);
        const key = `${sc.date}|${slot.key}`;
        busyAt.set(key, new Set([...(busyAt.get(key) ?? []), p.id]));
      }
      // Trưởng ca: người khoá trên (S12/S13) nếu có; ca hỗ trợ không cần trưởng ca
      const lead = slot.support ? null : (picked.find((p) => p.real && sc.date === tomorrow && slot.key === 'CA2') ?? [...picked].sort((a, b) => (a.cohort ?? 'S99').localeCompare(b.cohort ?? 'S99'))[0]);
      await A.patch(`/schedules/${sc.id}`, { leadId: lead?.id ?? null, memberIds: picked.filter((p) => p !== lead).map((p) => p.id) });
      out.push({ id: sc.id, date: sc.date, code: w.code, warehouseId: w.id, slot, leadId: lead?.id ?? null, memberIds: picked.filter((p) => p !== lead).map((p) => p.id) });
    }
    const pub = await A.post(`/roster/rounds/${round.id}/publish`);
    return { out, notified: pub.notified };
  });
  const schedules = plan.out;
  log(`  ✔ ${fmt(rPlan)} – admin xếp ${schedules.length} ca (G3 · GD4: Setup, Ca 1–5 mỗi ca 2 người, Thu dọn), công bố → ${plan.notified} người nhận thông báo`);

  // ---------- 4. Đổi ca đã được nhận (trước ngày trực) ----------
  let swapsDone = 0;
  const swapTargets = shuffle(schedules.filter((s) => !s.slot.support && pastDays.includes(s.date) && s.memberIds.length && !s.memberIds.some((id) => byId.get(id)?.real))).slice(0, 3);
  await during(at(addDays(D1, -3), '09:00'), at(addDays(D1, -1), '21:00'), async () => {
    for (const s of swapTargets) {
      const from = byId.get(s.memberIds[0]);
      const realDate = s.date;
      await q('UPDATE shift_schedules SET date = $2 WHERE id = $1', [s.id, addDays(today, 40)]); // web chỉ cho đổi ca chưa diễn ra
      try {
        const cands = await as(from).get(`/roster/swap-candidates?scheduleId=${s.id}`);
        const to = cands.map((c) => byId.get(c.id)).find((p) => p && !p.real && !(schedules.some((o) => o.date === realDate && o.slot.s < s.slot.e && s.slot.s < o.slot.e && (o.leadId === p.id || o.memberIds.includes(p.id)))));
        if (!to) continue;
        const req = await as(from).post('/roster/swaps', rnd() < 0.5 ? { scheduleId: s.id, toUserId: to.id, note: 'Hôm đó mình có lịch thi, nhờ bạn nhận giúp' } : { scheduleId: s.id, note: 'Ai rảnh nhận giúp mình ca này với' });
        await as(to).post(`/roster/swaps/${req.id}/accept`);
        s.memberIds = s.memberIds.map((id) => (id === from.id ? to.id : id));
        swapsDone++;
        // Thông báo đổi ca ghi ngày tạm → sửa về ngày thật của ca
        await q(`UPDATE notifications SET title = replace(title, $1, $2), body = replace(body, $1, $2) WHERE type = 'swap'`, [fmt(addDays(today, 40)), fmt(realDate)]);
      } finally {
        await q('UPDATE shift_schedules SET date = $2 WHERE id = $1', [s.id, realDate]);
      }
    }
  });
  log(`  ✔ ${swapsDone} lượt đổi ca đã được nhận`);

  // ---------- 5. Các ngày bán ----------
  await A.put('/inventory/daily-sheet/start', { startDate: D1 });
  const totals = { orders: 0, revenue: 0, cash: 0, cancelled: 0, donations: 0, shifts: 0, fills: 0, transfers: 0, receipts: 0 };
  const stockOf = async (code) => Object.fromEntries((await A.get(`/inventory/stocks?warehouseId=${WH[code].id}`)).map((r) => [r.productId, r.quantity]));
  const tokenOf = (id) => byId.get(id)?.token;
  const nowHm = vnHm();
  const todayDone = SELL.filter((s) => vnHm(addMin(at(today, s.e), 20)) <= nowHm && addMin(at(today, s.e), 20) <= new Date()).map((s) => s.key);

  for (const date of [...pastDays, today]) {
    const isToday = date === today;
    const daySch = schedules.filter((s) => s.date === date);
    const points = [...new Set(daySch.map((s) => s.code))];
    const sellKeys = isToday ? todayDone : SELL.map((s) => s.key);
    if (!sellKeys.length) {
      log(`  · ${fmt(date)} (hôm nay): chưa có ca nào kết thúc – để nguyên cho mọi người bán thử`);
      continue;
    }

    // Sáng: chuyển kho (nếu lệch) + nhập hàng của ngày vào "Thống kê hàng hoá"
    await during(at(date, '06:40'), at(date, '07:50'), async () => {
      const di = pastDays.indexOf(date);
      if (di === 2 || di === 4) {
        const [from, to] = di === 2 ? ['GD4', 'G3'] : ['G3', 'GD4'];
        const s = await stockOf(from);
        const items = products.filter((p) => (s[p.id] ?? 0) >= 8).slice(0, 2).map((p) => ({ productId: p.id, quantity: Math.min(10, Math.floor(s[p.id] / 2)) }));
        if (items.length) {
          const tr = await A.post('/inventory/transfers', { fromWarehouseId: WH[from].id, toWarehouseId: WH[to].id, note: `${to} thiếu hàng – lấy bớt từ ${from} sáng ${fmt(date)}`, items });
          const receiver = daySch.find((x) => x.code === to && x.slot.key === 'SETUP');
          const rid = receiver?.memberIds[0] ?? receiver?.leadId;
          const short = di === 4 && items[0].quantity > 2;
          await api(tokenOf(rid) ?? T).post(`/inventory/transfers/${tr.id}/receive`, {
            note: short ? 'Rơi vỡ 1 hộp khi mang sang' : undefined,
            items: short ? items.map((it, k) => ({ productId: it.productId, receivedQuantity: k === 0 ? it.quantity - 1 : it.quantity })) : undefined,
          });
          totals.transfers++;
        }
      }
      for (const code of points) {
        const s = await stockOf(code);
        const isHL = code === 'HL';
        const list = isHL ? HL_ITEMS : products;
        const items = list
          .map((p) => {
            const target = Math.round(itemOf(p)[3] * (isHL ? 0.5 : code === 'GD4' ? 1.15 : 1) * (0.85 + rnd() * 0.3));
            const need = Math.max(0, target - (s[p.id] ?? 0));
            return { productId: p.id, quantity: need < 3 ? 0 : Math.ceil(need / 5) * 5 };
          })
          .filter((x) => x.quantity > 0);
        if (!items.length) continue;
        await A.put(`/inventory/daily-sheet/${WH[code].id}/${today}`, {
          items,
          note: pick(['', '', 'Su kem lấy ở tiệm Hương Ly', 'Teago anh Minh gửi', 'Nhập thêm vì hôm qua hết sớm', 'Bánh crinkle nướng tối qua']) || undefined,
        });
        totals.receipts++;
      }
    });

    // Lịch của ngày → tạm chuyển sang hôm nay với giờ "ảo" để web cho Vào ca / bày hàng / bán đúng thứ tự
    const stage = async (currentKey) => {
      for (const code of points) {
        const list = daySch.filter((s) => s.code === code);
        for (const s of list) {
          const idx = SELL.findIndex((x) => x.key === s.slot.key);
          const cur = SELL.findIndex((x) => x.key === currentKey);
          let st, en;
          if (s.slot.key === 'SETUP') [st, en] = ['00:01', '00:02'];
          else if (s.slot.key === 'CLEANUP') [st, en] = ['23:58', '23:59'];
          else if (idx < cur) [st, en] = [`00:${String(10 + idx * 2).padStart(2, '0')}`, `00:${String(11 + idx * 2).padStart(2, '0')}`];
          else if (idx === cur) [st, en] = ['00:30', '23:50'];
          else if (isToday) continue; // ca hôm nay chưa tới giờ: giữ nguyên
          else [st, en] = [`23:${String(50 + idx).padStart(2, '0')}`, `23:${String(51 + idx).padStart(2, '0')}`];
          if (isToday && (s.slot.support || !sellKeys.includes(s.slot.key))) continue;
          await q('UPDATE shift_schedules SET date = $2, start_time = $3, end_time = $4 WHERE id = $1', [s.id, today, st, en]);
        }
      }
    };
    const closeOpen = async () => {
      await q(`UPDATE shifts SET status = 'CLOSED', closed_at = clock_timestamp(), closing_note = COALESCE(closing_note, 'Tự kết thúc theo giờ ca') WHERE status = 'OPEN' AND schedule_id = ANY($1)`, [daySch.map((s) => s.id)]);
    };

    for (const slot of SELL.filter((s) => sellKeys.includes(s.key))) {
      await closeOpen();
      await stage(slot.key);
      // Vào ca sớm vài phút, đơn cuối trước giờ hết ca – không chồng lên ca sau
      await during(addMin(at(date, slot.s), -3), addMin(at(date, slot.e), -3), async () => {
        // ① Mọi điểm cùng vào ca (trưởng ca trước), rồi bày hàng
        const sessions = [];
        const arrivals = [];
        for (const code of points) {
          const sc = daySch.find((s) => s.code === code && s.slot.key === slot.key);
          if (!sc) continue;
          const crew = [sc.leadId, ...sc.memberIds].filter((id) => tokenOf(id));
          if (!crew.length) continue;
          // thỉnh thoảng 1 thành viên đến muộn (vào ca sau) hoặc vắng
          const present = [];
          const late = [];
          crew.forEach((id, k) => {
            const r = rnd();
            if (k > 0 && r < 0.04) return;
            if (k > 0 && r < 0.12) late.push(id);
            else present.push(id);
          });
          arrivals.push({ code, sc, present, late });
        }
        for (let k = 0; k < 3; k++)
          for (const a of arrivals) if (a.present[k]) await api(tokenOf(a.present[k])).post('/duty/check-in', { scheduleId: a.sc.id });
        for (const { code, sc, present, late } of arrivals) {
          const isHL = code === 'HL';
          const whId = WH[code].id;
          const lead = api(tokenOf(present[0]));
          totals.shifts++;
          // Bày hàng: ca đầu ngày ghi số bày ra bàn, ca sau fill thêm
          const dc = await lead.get(`/day-check?warehouseId=${whId}`);
          const block = dc.shifts.find((b) => b.scheduleId === sc.id);
          if (block?.isFirst && !block.hasStart) {
            const items = dc.products
              .map((p) => ({ productId: p.id, quantity: Math.floor((dc.day.system[p.id] ?? 0) * (0.5 + rnd() * 0.2)) }))
              .filter((x) => x.quantity > 0);
            if (items.length) await lead.put(`/day-check/shift/${sc.id}/start`, { items });
          } else if (rnd() < 0.6) {
            const items = dc.products
              .map((p) => ({ productId: p.id, quantity: Math.min(dc.now.inBox[p.id] ?? 0, between(3, 8)) }))
              .filter((x) => x.quantity > 0)
              .slice(0, between(1, 3));
            if (items.length) {
              await lead.post(`/day-check/shift/${sc.id}/fills`, { items });
              totals.fills++;
            }
          }
          const stock = await stockOf(code);
          const n = Math.max(2, (isHL ? Math.ceil(slot.base / 2) : slot.base) + between(-2, 3) + (date === pastDays[5] || date === pastDays[2] ? 2 : 0));
          sessions.push({
            sc, whId, present, late, lead, stock, n,
            items: (isHL ? HL_ITEMS : products).filter((p) => (stock[p.id] ?? 0) > 0),
            donateAt: rnd() < 0.33 ? between(0, n - 1) : -1,
            shiftId: null,
          });
        }

        // Hết hàng trên bàn → mang thêm từ thùng lên (Fill) rồi bán tiếp
        const fillShort = async (s, who, lines) => {
          const dc = await who.get(`/day-check?warehouseId=${s.whId}`);
          const fill = lines
            .map((l) => ({ productId: l.productId, quantity: Math.min(dc.now.inBox[l.productId] ?? 0, Math.max(l.quantity, between(4, 10))) }))
            .filter((x) => x.quantity > 0);
          if (!fill.length) return false;
          await who.post(`/day-check/shift/${s.sc.id}/fills`, { items: fill });
          totals.fills++;
          return true;
        };
        const sellOne = async (s) => {
          const seller = api(tokenOf(pick(s.present)));
          const lines = [];
          for (let j = 0, kinds = rnd() < 0.3 ? 2 : 1; j < kinds; j++) {
            const pool = s.items.flatMap((p) => Array(itemOf(p)[1]).fill(p));
            if (!pool.length) break;
            const p = pick(pool);
            const qn = between(1, itemOf(p)[2]);
            if ((s.stock[p.id] ?? 0) >= qn && !lines.some((l) => l.productId === p.id)) lines.push({ productId: p.id, quantity: qn });
          }
          if (!lines.length) return;
          const transfer = rnd() < 0.7;
          const body = {
            warehouseId: s.whId,
            buyerName: pick(BUYERS),
            buyerPhone: transfer && rnd() < 0.3 ? `09${between(10000000, 99999999)}` : undefined,
            paymentMethod: transfer ? 'TRANSFER' : 'CASH',
            clientRequestId: randomUUID(),
            items: lines,
          };
          let o;
          try {
            o = await seller.post('/orders', body);
          } catch (e) {
            if (e.status === 409 && e.body?.code === 'TABLE_SHORT' && (await fillShort(s, seller, lines))) {
              o = await seller.post('/orders', { ...body, clientRequestId: randomUUID() }).catch(() => null);
            } else if (e.status === 409 || e.status === 400) o = null;
            else throw e;
          }
          if (!o) return;
          s.shiftId = o.shiftId ?? s.shiftId;
          for (const l of lines) s.stock[l.productId] -= l.quantity;
          if (transfer && rnd() < 0.05) {
            await seller.post(`/orders/${o.id}/cancel`, { reason: pick(['Khách đổi ý', 'Khách không chuyển được tiền, đổi sang trả tiền mặt đơn khác', 'Hết vị khách muốn']) });
            for (const l of lines) s.stock[l.productId] += l.quantity;
            totals.cancelled++;
            return;
          }
          if (transfer) {
            await seller.post(`/orders/${o.id}/bill`, billForm());
            await seller.post(`/orders/${o.id}/confirm-payment`, { fundChecked: true });
          } else totals.cash += o.totalAmount;
          totals.orders++;
          totals.revenue += o.totalAmount;
        };
        const donate = async (s) => {
          const sid = s.shiftId ?? (await q('SELECT id FROM shifts WHERE schedule_id = $1', [s.sc.id]))[0]?.id;
          const tr = rnd() < 0.6;
          const amount = pick(tr ? [50_000, 100_000, 200_000, 300_000, 500_000] : [20_000, 50_000, 100_000, 200_000]);
          const d = await s.lead.post('/donations', { shiftId: sid, donorName: pick(DONORS), amount, paymentMethod: tr ? 'TRANSFER' : 'CASH', clientRequestId: randomUUID() });
          if (tr) {
            await s.lead.post(`/donations/${d.id}/bill`, billForm());
            await s.lead.post(`/donations/${d.id}/confirm`, { fundChecked: true });
          }
          totals.donations += amount;
        };

        // ② Bán xen kẽ giữa các điểm suốt ca; người đến muộn vào ca sau vài đơn
        const maxN = Math.max(0, ...sessions.map((s) => s.n));
        for (let k = 0; k < maxN; k++) {
          for (const s of sessions) {
            if (k === 2) for (const id of s.late.splice(0)) {
              await api(tokenOf(id)).post('/duty/check-in', { scheduleId: s.sc.id });
              s.present.push(id);
            }
            if (k < s.n) await sellOne(s);
            if (k === s.donateAt) await donate(s);
          }
        }
      });
    }

    // Trả lịch về đúng ngày giờ; ca kết thúc lúc hết giờ ca + 15 phút (như cron tự kết thúc)
    for (const s of isToday ? daySch.filter((x) => !x.slot.support && sellKeys.includes(x.slot.key)) : daySch) {
      await q('UPDATE shift_schedules SET date = $2, start_time = $3, end_time = $4 WHERE id = $1', [s.id, s.date, s.slot.s, s.slot.e]);
    }
    await q(
      `UPDATE shifts s SET status = 'CLOSED',
              closed_at = ((sc.date + sc.end_time::time) AT TIME ZONE 'Asia/Ho_Chi_Minh') + interval '15 minutes',
              closing_note = COALESCE(s.closing_note, 'Tự kết thúc theo giờ ca')
         FROM shift_schedules sc WHERE sc.id = s.schedule_id AND sc.id = ANY($1)`,
      [daySch.map((s) => s.id)],
    );
    log(`  ✔ ${fmt(date)}${isToday ? ' (hôm nay)' : ''}: ${points.join(', ')} · ${sellKeys.length} ca – tới nay ${totals.orders} đơn, ${money(totals.revenue)}`);
  }

  // ---------- 6. Ngày mai: 2 yêu cầu đổi ca đang chờ ----------
  const tmr = shuffle(schedules.filter((s) => s.date === tomorrow && !s.slot.support && s.memberIds.length && !s.memberIds.some((id) => byId.get(id)?.real)));
  let pending = 0;
  const tNow = await dbNow();
  if (tmr[0]) {
    const from = byId.get(tmr[0].memberIds[0]);
    const cand = (await as(from).get(`/roster/swap-candidates?scheduleId=${tmr[0].id}`)).find((c) => byId.get(c.id) && !byId.get(c.id).real);
    if (cand) await as(from).post('/roster/swaps', { scheduleId: tmr[0].id, toUserId: cand.id, note: 'Mai mình bị trùng lịch học bù, nhờ bạn nhận giúp' }).then(() => pending++).catch(() => null);
  }
  if (tmr[1]) {
    const from = byId.get(tmr[1].memberIds[0]);
    await as(from).post('/roster/swaps', { scheduleId: tmr[1].id, note: 'Ai rảnh nhận giúp mình ca này với, cảm ơn nhiều!' }).then(() => pending++).catch(() => null);
  }
  await warp(tNow, await dbNow(), at(today, '07:30'), at(today, '08:10'));
  log(`  ✔ ${pending} yêu cầu đổi ca ngày mai đang chờ`);

  // ---------- 7. Đợt báo lịch rảnh tuần sau (đang mở) ----------
  const next = Array.from({ length: 7 }, (_, i) => addDays(tomorrow, 1 + i));
  let submitted = 0;
  await during(at(today, '06:00'), at(today, '08:30'), async () => {
    const r2 = await A.post('/roster/rounds', {
      title: `Lịch trực tuần 2 (${fmt(next[0])} – ${fmt(next.at(-1))})`,
      dates: next,
      zone: 'CITY',
      deadline: at(addDays(today, 3), '23:59').toISOString(),
    });
    for (const p of shuffle(people)) {
      if (rnd() < 0.35) continue;
      const set = new Set();
      const busy = 0.3 + rnd() * 0.3;
      for (const d of next) for (const s of SLOTS) if (rnd() < (s.support ? busy * 0.6 : busy)) set.add(`${d}|${s.key}`);
      await as(p).put(`/roster/rounds/${r2.id}/me`, { entries: [...set].map((k) => ({ date: k.split('|')[0], slot: k.split('|')[1] })) });
      submitted++;
    }
  });
  log(`  ✔ Đợt báo lịch tuần 2 đang mở (hạn ${fmt(addDays(today, 3))} 23:59): ${submitted}/${people.length} người đã báo`);

  // Thông báo cũ hơn 2 ngày coi như đã đọc; thông báo đợt báo lịch + lịch trực tuần 1 + tuần 2 vẫn để chưa đọc
  await q(`UPDATE notifications SET read_at = created_at + interval '2 hours' WHERE read_at IS NULL AND created_at < $1 AND type NOT IN ('availability', 'schedule')`, [at(addDays(today, -1), '00:00')]);

  // ---------- Danh sách tài khoản ----------
  const mine = (id, d) =>
    schedules
      .filter((s) => s.date === d && (s.leadId === id || s.memberIds.includes(id)))
      .map((s) => `${s.slot.label} ${s.code}${s.leadId === id ? ' (trưởng ca)' : ''}`)
      .join(' + ');
  const rows = [['Tên đăng nhập', 'Mật khẩu', 'Họ tên', 'Khoá', 'Ban', 'Khu vực', 'Số ca tuần 1', `Ca hôm nay ${fmt(today)}`, `Ca ngày mai ${fmt(tomorrow)}`]];
  for (const p of [...people].sort((a, b) => a.fullName.localeCompare(b.fullName, 'vi')))
    rows.push([p.username, PW, p.fullName, p.cohort, p.department, p.zone === 'HOA_LAC' ? 'Hoà Lạc' : 'Nội thành', load.get(p.id) ?? 0, mine(p.id, today), mine(p.id, tomorrow)]);
  writeFileSync(OUT, '﻿' + rows.map((r) => r.map((c) => `"${String(c ?? '').replace(/"/g, '""')}"`).join(',')).join('\r\n'));

  await db.end();
  log(`\n${C.b}━━ XONG ━━${C.x}  ${C.d}(${requests} lượt gọi API)${C.x}`);
  log(`  ${totals.shifts} ca bán · ${totals.orders} đơn · doanh thu ${money(totals.revenue)} (tiền mặt ${money(totals.cash)}) · quyên góp ${money(totals.donations)}`);
  log(`  ${totals.cancelled} đơn huỷ · ${totals.receipts} lần nhập hàng · ${totals.transfers} lần chuyển kho · ${totals.fills} lần fill hàng lên bàn`);
  log(`  Danh sách tài khoản + ca hôm nay/ngày mai: ${OUT}`);
}

main().catch(async (e) => {
  console.error(`\n${C.r}Dừng giữa chừng: ${e.message}${C.x}`);
  if (!(e instanceof ApiError)) console.error(e.stack);
  await db?.end().catch(() => {});
  process.exitCode = 1;
});
