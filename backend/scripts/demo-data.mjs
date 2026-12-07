#!/usr/bin/env node
/**
 * DỮ LIỆU DEMO "1 TUẦN BÁN HÀNG" – để trình bày web cho anh chị (Tổng quan, Báo cáo, Ca trực, Đơn hàng… đều có số).
 *
 * Mọi thứ được tạo QUA API THẬT (nhập kho → chuyển kho → mở ca → bán → bill → kết ca) nên số liệu khớp nhau,
 * sau đó đổi ngày giờ trong DB về đúng ngày/ca trong quá khứ.
 *
 * Tạo ra:
 *  - ~38 nhân sự (S12–S14 nội thành, S15 Hoà Lạc), mật khẩu 123456
 *  - 7 ngày gần nhất: G3 + GD4 mỗi ngày 5 ca, Hoà Lạc 4 ngày; hôm nay chỉ các ca đã qua giờ
 *  - Nhập hàng vào G3, GD4, Hoà Lạc; mỗi sáng món nào sắp hết thì chuyển kho G3 ↔ GD4 (nếu bên kia dư) hoặc nhập thêm
 *  - Xếp sẵn "Ca demo" hôm nay ở G3 cho tài khoản nhansu (đăng nhập là hiện thẻ "Vào ca") (tự tạo nhansu / nhansu123 nếu chưa có) để bán thử ngay
 *  - Đơn chuyển khoản (có bill) / tiền mặt, vài đơn huỷ, quyên góp, vài ca lệch tiền / lệch hàng
 *  - Lịch đã công bố cho 2 ngày tới, 2 yêu cầu đổi ca đang chờ, 1 đợt báo lịch rảnh tuần sau đang mở
 *  - Tài khoản "nhansu" (nếu có) được xếp vào vài ca để demo phía nhân sự
 *
 * Chạy (backend phải đang chạy):
 *   cd backend && npm run demo:data
 * Tuỳ chọn:
 *   --admin admin --password xxx   tài khoản admin (mặc định đọc SEED_ADMIN_PASSWORD trong .env)
 *   --force                        chạy cả khi DB đã có đơn hàng
 *
 * Xoá sạch để dùng thật: npm run db:reset
 */
import { readFileSync } from 'node:fs';
import { randomUUID } from 'node:crypto';
import pg from 'pg';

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
const DB_URL = process.env.DATABASE_URL || env.DATABASE_URL || 'postgresql://postgres:postgres@localhost:5432/mda_sguet';
const FORCE = args.includes('--force');
const DAYS = 7;
const PW = '123456';

// ---------------- Tiện ích ----------------
const C = { g: '\x1b[32m', r: '\x1b[31m', y: '\x1b[33m', b: '\x1b[1m', d: '\x1b[2m', x: '\x1b[0m' };
const log = (t) => console.log(t);
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
let seed = 20261201;
const rnd = () => (seed = (seed * 9301 + 49297) % 233280) / 233280;
const pick = (a) => a[Math.floor(rnd() * a.length)];
const between = (a, b) => a + Math.floor(rnd() * (b - a + 1));
const shuffle = (a) => a.map((v) => [rnd(), v]).sort((x, y) => x[0] - y[0]).map((x) => x[1]);
const money = (n) => `${new Intl.NumberFormat('vi-VN').format(n)}đ`;
const slug = (s) =>
  s.normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/đ/g, 'd').replace(/Đ/g, 'D').toLowerCase().replace(/[^a-z0-9]+/g, '');
const vnToday = (d = new Date()) => new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Ho_Chi_Minh' }).format(d);
const vnHour = () => Number(new Intl.DateTimeFormat('en-GB', { timeZone: 'Asia/Ho_Chi_Minh', hour: '2-digit', hour12: false }).format(new Date()));
const addDays = (iso, n) => {
  const d = new Date(`${iso}T12:00:00Z`);
  d.setUTCDate(d.getUTCDate() + n);
  return d.toISOString().slice(0, 10);
};
const at = (date, hm) => new Date(`${date}T${hm}:00+07:00`);
const fmt = (iso) => iso.split('-').reverse().slice(0, 2).join('/');
// Ảnh bill minh hoạ – ghi rõ "ẢNH BILL DEMO", không phải giao dịch thật
const BILL = readFileSync(new URL('./assets/bill-demo.png', import.meta.url));
const billPng = () => new Blob([BILL], { type: 'image/png' });

class ApiError extends Error {
  constructor(status, body) {
    super(`${status} ${typeof body?.message === 'string' ? body.message : JSON.stringify(body)}`);
    this.status = status;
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
});
const login = async (username, password = PW) => (await call(null, 'POST', '/auth/login', { username, password })).accessToken;

// ---------------- Dời thời gian về quá khứ ----------------
// Mọi bản ghi sinh ra trong [realFrom, realTo] được kéo giãn tuyến tính sang [toFrom, toTo] (giữ nguyên thứ tự trước/sau).
const TIME_COLS = {
  orders: ['created_at', 'paid_at', 'cancelled_at', 'updated_at'],
  payment_bills: ['created_at'],
  payment_transactions: ['created_at'],
  stock_movements: ['created_at'],
  stock_receipts: ['created_at'],
  stock_transfers: ['created_at', 'received_at'],
  donations: ['created_at', 'confirmed_at', 'cancelled_at'],
  shifts: ['opened_at', 'closed_at'],
  shift_schedules: ['created_at', 'published_at'],
  notifications: ['created_at'],
  table_fills: ['created_at'],
};
let db;
const dbNow = async () => (await db.query('SELECT clock_timestamp() AS t')).rows[0].t;
async function warp(realFrom, realTo, toFrom, toTo) {
  const span = Math.max(1, realTo - realFrom);
  const factor = (toTo - toFrom) / span;
  for (const [table, cols] of Object.entries(TIME_COLS)) {
    for (const c of cols) {
      await db.query(
        `UPDATE ${table} SET ${c} = $3::timestamptz + ($4::float8 * (${c} - $1::timestamptz))
         WHERE ${c} >= $1::timestamptz AND ${c} <= $2::timestamptz`,
        [realFrom, realTo, toFrom, factor],
      );
    }
  }
}

// ---------------- Dữ liệu mẫu ----------------
const BANS = ['Ban Truyền thông', 'Ban Sự kiện', 'Ban Hậu cần', 'Ban Đối ngoại', 'Ban Tài chính'];
const CITY = [
  'Nguyễn Đức Mạnh', 'Phạm Ngọc Mai', 'Nguyễn Lê Dũng', 'Đỗ Hoàng Đạt', 'Nguyễn Thị Ngọc Linh', 'Trịnh Duy Lộc',
  'Hoàng Văn Thái', 'Phạm Lê Việt Đức', 'Ngô Thị Tâm', 'Nguyễn Mai Thanh Thư', 'Lê Khánh Chi', 'Nguyễn Đắc Mạnh',
  'Đỗ Lam Dung', 'Nguyễn Tiến Hoan', 'Nguyễn Xuân Mạnh', 'Phạm Thanh Hùng', 'Nguyễn Thị Lan Anh', 'Nguyễn Phương Linh',
  'Trần Thị Quyên', 'Trần Gia Khánh', 'Trần Tuấn Bình', 'Nguyễn Quốc Khánh', 'Nguyễn Thanh Hải', 'Lê Đức Lưu',
  'Nguyễn Thị Ngọc Yến', 'Nguyễn Hoàng Hà Anh', 'Hà Minh Thắng', 'Phạm Thị Ngọc Anh', 'Nguyễn Thảo Ngân',
  'Nguyễn Diệu Mai Vy', 'Nguyễn Ngọc Khôi Nguyên', 'Nguyễn Phước Ngưỡng Long',
];
const HL = ['Vũ Minh Anh', 'Đặng Thu Hà', 'Bùi Quang Huy', 'Lý Gia Hân', 'Phan Tuấn Kiệt', 'Đinh Khánh Linh'];
const BUYERS = [
  'chị Lan', 'anh Tuấn', 'em Hoa', 'cô Hạnh', 'thầy Minh', 'bạn Nam', 'chị Ngọc', 'anh Dương', 'em Vy', 'bạn Trang',
  'chị Thảo', 'anh Hùng', 'bạn Khánh', 'em My', 'cô Huyền', 'anh Phong', 'bạn Linh', 'chị Hằng', 'em Quân', 'bạn Hà',
  'anh Sơn', 'chị Yến', 'bạn Long', 'em Ngân', 'cô Thu', 'bạn Đạt', 'chị Mai', 'anh Bình', 'bạn Châu', 'em Phúc',
];
const DONORS = ['Cô Hoa (phòng Đào tạo)', 'Anh Nam K60', 'Chị Thu cựu SGUET', 'Thầy Long', 'Nhóm bạn K69', 'Một bạn giấu tên', 'Cô Bình căng-tin'];
// [tên chứa, trọng số, số lượng tối đa]
const POPULAR = [[/su ?kem/i, 30, 2], [/crinkle/i, 25, 2], [/bỏng/i, 20, 2], [/teago/i, 15, 3], [/lego/i, 6, 1], [/tranh/i, 4, 1]];
const SLOTS = [
  { key: 'CA1', label: 'Ca 1', s: '08:00', e: '10:00', base: 5 },
  { key: 'CA2', label: 'Ca 2', s: '10:00', e: '12:00', base: 7 },
  { key: 'CA3', label: 'Ca 3', s: '12:00', e: '14:00', base: 9 },
  { key: 'CA4', label: 'Ca 4', s: '14:00', e: '16:00', base: 8 },
  { key: 'CA5', label: 'Ca 5', s: '16:00', e: '18:00', base: 6 },
];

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
  log(`${C.b}Tạo dữ liệu demo 1 tuần – Mùa Đông Ấm${C.x}  ${C.d}API: ${API}${C.x}`);
  let T;
  try {
    T = await login(ADMIN, ADMIN_PW);
  } catch (e) {
    console.error(`${C.r}Không đăng nhập được admin "${ADMIN}" (${e.message}). Backend có đang chạy không? Nếu đã đổi mật khẩu: npm run demo:data -- --password <mật khẩu>${C.x}`);
    process.exit(1);
  }
  const A = api(T);
  db = new pg.Client({ connectionString: DB_URL });
  await db.connect();

  const existing = Number((await db.query('SELECT count(*)::int AS n FROM orders')).rows[0].n);
  if (existing && !FORCE) {
    console.error(`${C.y}Database đã có ${existing} đơn hàng. Lệnh này dành cho DB demo – chạy "npm run db:reset" trước, hoặc thêm --force nếu chắc chắn.${C.x}`);
    process.exit(1);
  }
  const open = await A.get('/shifts/current');
  if (open.length) {
    console.error(`${C.y}Đang có ${open.length} ca mở – kết các ca đó trên web trước khi tạo dữ liệu demo.${C.x}`);
    process.exit(1);
  }

  // ---------- Điểm bán & mặt hàng ----------
  const warehouses = await A.get('/warehouses');
  const WH = Object.fromEntries(warehouses.map((w) => [w.code, w]));
  for (const c of ['G3', 'GD4', 'HL']) if (!WH[c]) throw new Error(`Thiếu kho ${c} – chạy "npm run seed"`);
  const products = (await A.get('/products')).filter((p) => p.isActive !== false && p.price > 0);
  if (!products.length) throw new Error('Chưa có mặt hàng nào đang bán (có giá > 0)');
  const HL_ITEMS = products.filter((p) => /lego|tranh|crinkle|su ?kem|bỏng/i.test(p.name));
  const weightOf = (p) => POPULAR.find(([re]) => re.test(p.name)) ?? [null, 5, 1];
  log(`  · ${products.length} mặt hàng đang bán: ${products.map((p) => p.name).join(', ')}`);

  // ---------- Cài đặt quỹ (chỉ điền số tài khoản thử nếu chưa cấu hình) ----------
  const settings = await A.get('/settings');
  const hasFund = (k) => !!settings.funds?.[k]?.accountNo || !!settings.funds?.[k]?.qrImageUrl;
  if (!hasFund('SALES')) await A.put('/settings/funds/SALES', { mode: 'VIETQR', displayName: 'Quỹ bán hàng (THỬ)', bankBin: '970422', bankName: 'MB Bank', accountNo: '0123456789', accountName: 'CLB SGUET TEST' });
  if (!hasFund('DONATION')) await A.put('/settings/funds/DONATION', { mode: 'VIETQR', displayName: 'Quỹ quyên góp (THỬ)', bankBin: '970422', bankName: 'MB Bank', accountNo: '0987654321', accountName: 'CLB SGUET QUYEN GOP' });
  await A.put('/settings/general', { requireBillForTransfer: true });

  // ---------- Nhân sự ----------
  const roster = [
    ...CITY.map((fullName, i) => ({ fullName, username: slug(fullName), cohort: ['S12', 'S13', 'S14', 'S14'][i % 4], department: BANS[i % BANS.length], email: `${slug(fullName)}@example.com` })),
    ...HL.map((fullName, i) => ({ fullName, username: slug(fullName), cohort: 'S15', department: BANS[(i + 2) % BANS.length], email: `${slug(fullName)}@example.com` })),
  ];
  const bulk = await A.post('/users/bulk', { users: roster.map((u) => ({ ...u, password: PW })) });
  log(`  ✔ Nhân sự: ${bulk.created} tạo mới, ${bulk.skipped.length} đã có`);
  const options = await A.get('/users/options');
  const U = {};
  for (const r of roster) U[r.fullName] = { ...r, id: options.find((o) => o.username === r.username)?.id };
  const TK = {};
  for (const r of roster) TK[r.fullName] = await login(r.username);
  let demoUser = options.find((o) => o.username === 'nhansu');
  if (!demoUser) {
    await A.post('/users', { username: 'nhansu', password: 'nhansu123', fullName: 'Nhân sự thử', role: 'MEMBER', cohort: 'S14', department: 'Ban Sự kiện' });
    demoUser = (await A.get('/users/options')).find((o) => o.username === 'nhansu');
    log('  ✔ Tạo tài khoản nhansu / nhansu123');
  }
  if (demoUser) {
    try {
      TK.__nhansu = await login('nhansu', 'nhansu123');
      U.__nhansu = { id: demoUser.id, fullName: demoUser.fullName };
    } catch {
      log(`  ${C.d}· Không đăng nhập được "nhansu" (đã đổi mật khẩu?) – bỏ qua xếp ca cho tài khoản này${C.x}`);
    }
  }
  const as = (name) => api(TK[name]);
  const cityPeople = [...CITY, ...(U.__nhansu ? ['__nhansu'] : [])];

  // ---------- Kho: nhập Xuân Thuỷ + Hoà Lạc, chuyển ra điểm bán ----------
  const today = vnToday();
  const day0 = addDays(today, -(DAYS - 1));
  const stockOf = async (code) => Object.fromEntries((await A.get(`/inventory/stocks?warehouseId=${WH[code].id}`)).map((r) => [r.productId, r.quantity]));
  const t0 = await dbNow();
  // G3 nhập ít hơn GD4 → giữa tuần G3 hết trước, lấy bớt từ GD4 (có dữ liệu chuyển kho), sau đó cả hai nhập bổ sung
  for (const [code, food, gift] of [['G3', 60, 10], ['GD4', 110, 16]])
    await A.post('/inventory/receipts', { warehouseId: WH[code].id, supplier: 'Lô hàng đầu mùa', note: `Nhập đầu mùa ${code}`, items: products.map((p) => ({ productId: p.id, quantity: /lego|tranh/i.test(p.name) ? gift : food })) });
  await A.post('/inventory/receipts', { warehouseId: WH.HL.id, supplier: 'Lô hàng đầu mùa', note: 'Nhập thẳng Hoà Lạc', items: HL_ITEMS.map((p) => ({ productId: p.id, quantity: /lego|tranh/i.test(p.name) ? 25 : 90 })) });
  await warp(t0, await dbNow(), at(day0, '06:30'), at(day0, '06:50'));
  log(`  ✔ Nhập hàng đầu mùa G3, GD4, Hoà Lạc (${fmt(day0)})`);

  let totals = { orders: 0, revenue: 0, cancelled: 0, donations: 0, shifts: 0, transfers: 0, receipts: 0, short: 0 };
  const hlDays = new Set([0, 2, 4, 6].map((i) => addDays(day0, i)).filter((d) => d <= today));
  const hourNow = vnHour();

  for (let di = 0; di < DAYS; di++) {
    const date = addDays(day0, di);
    const isToday = date === today;
    const slots = SLOTS.filter((s) => !isToday || Number(s.e.slice(0, 2)) <= hourNow);
    const points = ['GD4', 'G3', ...(hlDays.has(date) ? ['HL'] : [])];

    // Sáng: món sắp hết → chuyển từ điểm kia (G3 ↔ GD4) nếu bên đó dư, không thì nhập thêm
    const tm = await dbNow();
    const low = (p) => (/lego|tranh/i.test(p.name) ? 4 : 25);
    const batch = (p) => (/lego|tranh/i.test(p.name) ? 10 : 50);
    for (const [code, other] of [['GD4', 'G3'], ['G3', 'GD4']]) {
      const s = await stockOf(code);
      const o = await stockOf(other);
      const need = products.filter((p) => (s[p.id] ?? 0) < low(p));
      const fromOther = need.filter((p) => (o[p.id] ?? 0) >= low(p) * 2);
      const buy = need.filter((p) => !fromOther.includes(p));
      if (fromOther.length) {
        const items = fromOther.map((p) => ({ productId: p.id, quantity: Math.min(batch(p) / 2, (o[p.id] ?? 0) - low(p)) }));
        const tr = await A.post('/inventory/transfers', { fromWarehouseId: WH[other].id, toWarehouseId: WH[code].id, note: `${code} sắp hết – lấy bớt từ ${other} sáng ${fmt(date)}`, items });
        const short = rnd() < 0.2 && items[0].quantity > 1;
        await as(pick(CITY)).post(`/inventory/transfers/${tr.id}/receive`, {
          note: short ? 'Rơi vỡ 1 hộp khi mang sang' : undefined,
          items: short ? [{ productId: items[0].productId, receivedQuantity: items[0].quantity - 1 }] : undefined,
        });
        totals.transfers++;
      }
      if (buy.length) {
        await A.post('/inventory/receipts', { warehouseId: WH[code].id, supplier: pick(['Tiệm bánh Hương Ly', 'Đại lý Teago Cầu Giấy', 'Anh Minh gửi', 'Xưởng in tranh số hoá']), note: `Bổ sung hàng sáng ${fmt(date)}`, items: buy.map((p) => ({ productId: p.id, quantity: batch(p) })) });
        totals.receipts++;
      }
    }
    await warp(tm, await dbNow(), at(date, '07:00'), at(date, '07:40'));
    const tsup = await dbNow();
    if (slots.length) {
      for (const code of ['GD4', 'G3']) {
        for (const [s, e, label] of [['07:00', '08:00', 'Dựng bàn'], ['18:00', '18:30', 'Thu dọn']]) {
          if (isToday && Number(e.slice(0, 2)) > hourNow) continue;
          const crew = shuffle(CITY).slice(0, 2);
          await A.post('/schedules', { date, warehouseId: WH[code].id, label, startTime: s, endTime: e, memberIds: crew.map((n) => U[n].id) }).catch(() => null);
        }
      }
    }
    await warp(tsup, await dbNow(), at(addDays(date, -2), '20:00'), at(addDays(date, -2), '20:10'));

    // Các ca trong ngày
    for (const slot of slots) {
      const crewPool = shuffle(cityPeople);
      for (const code of points) {
        const isHL = code === 'HL';
        const pool = isHL ? shuffle(HL) : crewPool.splice(0, 2);
        const [lead, mate] = pool;
        // Web chỉ cho nhận ca của HÔM NAY → xếp vào hôm nay, bán xong mới dời lịch về đúng ngày
        const tsc = await dbNow();
        const sc = await A.post('/schedules', {
          date: today,
          warehouseId: WH[code].id,
          label: slot.label,
          startTime: slot.s,
          endTime: slot.e,
          leadId: U[lead].id,
          memberIds: [U[mate].id],
        }).catch((e) => (log(`  ${C.y}· Bỏ qua ${code} ${slot.label} ${fmt(date)}: ${e.message}${C.x}`), null));
        if (!sc) continue;
        // Ca chỉ bán được trong giờ ca (+15 phút) → lúc tạo dữ liệu tạm cho lịch phủ cả ngày, xong trả lại giờ thật
        await db.query(`UPDATE shift_schedules SET start_time = '00:00', end_time = '23:59' WHERE id = $1`, [sc.id]);
        await warp(tsc, await dbNow(), at(addDays(date, -2), '20:10'), at(addDays(date, -2), '20:20'));

        const realStart = await dbNow();
        const ho = await as(lead).get(`/shifts/handover?warehouseId=${WH[code].id}`);
        const stock = await stockOf(code);
        const items = (isHL ? HL_ITEMS : products).filter((p) => stock[p.id] !== undefined);
        const sh = await as(lead).post('/shifts', {
          warehouseId: WH[code].id,
          scheduleId: sc.id,
          openingCash: ho.suggestedOpeningCash || 500_000,
          stockChecks: items.map((p) => ({ productId: p.id, actualQty: stock[p.id] })),
        });
        await as(mate).post(`/shifts/${sh.id}/join`);
        await putAllOnTable(as(lead), WH[code].id, sc.id);
        totals.shifts++;

        // Bán hàng
        const n = Math.max(1, (isHL ? Math.ceil(slot.base / 2) : slot.base) + between(-2, 3));
        let transferSum = 0;
        for (let k = 0; k < n; k++) {
          const seller = rnd() < 0.5 ? lead : mate;
          const lines = [];
          const kinds = rnd() < 0.3 ? 2 : 1;
          for (let j = 0; j < kinds; j++) {
            const weighted = items.flatMap((p) => Array(weightOf(p)[1]).fill(p));
            const p = pick(weighted);
            const q = between(1, weightOf(p)[2]);
            if ((stock[p.id] ?? 0) >= q && !lines.some((l) => l.productId === p.id)) {
              lines.push({ productId: p.id, quantity: q });
              stock[p.id] -= q;
            }
          }
          if (!lines.length) continue;
          const transfer = rnd() < 0.75;
          const cancel = transfer && rnd() < 0.04;
          const o = await as(seller).post('/orders', {
            warehouseId: WH[code].id,
            buyerName: pick(BUYERS),
            buyerPhone: transfer && rnd() < 0.4 ? `09${between(10000000, 99999999)}` : undefined,
            paymentMethod: transfer ? 'TRANSFER' : 'CASH',
            clientRequestId: randomUUID(),
            items: lines,
          });
          if (cancel) {
            await as(seller).post(`/orders/${o.id}/cancel`, { reason: pick(['Khách đổi ý', 'Khách chuyển nhầm tài khoản, trả tiền mặt đơn khác', 'Hết vị khách muốn']) });
            for (const l of lines) stock[l.productId] += l.quantity;
            totals.cancelled++;
            continue;
          }
          if (transfer) {
            const fd = new FormData();
            fd.append('file', billPng(), 'bill.png');
            await as(seller).post(`/orders/${o.id}/bill`, fd);
            await as(seller).post(`/orders/${o.id}/confirm-payment`, { fundChecked: true });
            transferSum += o.totalAmount;
          }
          totals.orders++;
          totals.revenue += o.totalAmount;
        }

        // Quyên góp (khoảng 1/3 số ca)
        if (rnd() < 0.33) {
          const tr = rnd() < 0.6;
          const amount = pick(tr ? [50_000, 100_000, 200_000, 300_000, 500_000] : [20_000, 50_000, 100_000, 200_000]);
          const d = await as(lead).post('/donations', { shiftId: sh.id, donorName: pick(DONORS), amount, paymentMethod: tr ? 'TRANSFER' : 'CASH', clientRequestId: randomUUID() });
          if (tr) {
            const fd = new FormData();
            fd.append('file', billPng(), 'bill.png');
            await as(lead).post(`/donations/${d.id}/bill`, fd);
            await as(lead).post(`/donations/${d.id}/confirm`, { fundChecked: true });
            transferSum += amount;
          }
          totals.donations += amount;
        }

        // Kết ca – thỉnh thoảng lệch tiền / lệch hàng
        const detail = await as(lead).get(`/shifts/${sh.id}`);
        const expected = detail.summary.expectedCash;
        const cashOff = rnd() < 0.1 ? pick([-10_000, -5_000, 5_000]) : 0;
        const after = await stockOf(code);
        const stockOff = rnd() < 0.07 ? pick(items).id : null;
        if (cashOff || stockOff) totals.short++;
        await as(lead).post(`/shifts/${sh.id}/close`, {
          closingCashCounted: expected + cashOff,
          closingTransferCounted: transferSum,
          closingNote: cashOff ? (cashOff < 0 ? 'Thiếu tiền lẻ, chưa rõ lý do' : 'Khách không lấy tiền thừa') : stockOff ? 'Thiếu 1 món khi đếm cuối ca' : undefined,
          stockChecks: items.map((p) => ({ productId: p.id, actualQty: Math.max(0, (after[p.id] ?? 0) - (p.id === stockOff ? 1 : 0)) })),
        });
        await warp(realStart, await dbNow(), at(date, slot.s), new Date(at(date, slot.e).getTime() - 4 * 60e3));
        await db.query('UPDATE shift_schedules SET date = $1, start_time = $2, end_time = $3 WHERE id = $4', [date, slot.s, slot.e, sc.id]);
      }
    }
    log(`  ✔ ${fmt(date)}${isToday ? ' (hôm nay)' : ''}: ${slots.length} ca × ${points.join(', ')}`);
  }

  // ---------- 2 ngày tới: lịch đã công bố + đổi ca đang chờ ----------
  const upcoming = [];
  for (const date of [addDays(today, 1), addDays(today, 2)]) {
    for (const slot of SLOTS) {
      const crewPool = shuffle(CITY);
      for (const code of ['GD4', 'G3']) {
        const [lead, mate] = crewPool.splice(0, 2);
        const withDemo = U.__nhansu && code === 'G3' && ((date === addDays(today, 1) && slot.key === 'CA2') || (date === addDays(today, 2) && slot.key === 'CA4'));
        const sc = await A.post('/schedules', {
          date, warehouseId: WH[code].id, label: slot.label, startTime: slot.s, endTime: slot.e,
          leadId: U[lead].id, memberIds: [withDemo ? U.__nhansu.id : U[mate].id],
        }).catch(() => null);
        if (sc) upcoming.push({ sc, lead, mate: withDemo ? '__nhansu' : mate });
      }
    }
  }
  const sw = upcoming.filter((u) => u.mate !== '__nhansu');
  if (sw.length > 2) {
    const a = sw[3];
    const cand = (await as(a.mate).get(`/roster/swap-candidates?scheduleId=${a.sc.id}`))[0];
    if (cand) await as(a.mate).post('/roster/swaps', { scheduleId: a.sc.id, toUserId: cand.id, note: 'Hôm đó mình có lịch thi, nhờ bạn nhận giúp' });
    const b = sw[sw.length - 4];
    await as(b.mate).post('/roster/swaps', { scheduleId: b.sc.id, note: 'Ai rảnh nhận giúp mình ca này với' }).catch(() => null);
  }
  log(`  ✔ Lịch 2 ngày tới đã công bố (${upcoming.length} ca) + 2 yêu cầu đổi ca đang chờ`);

  // ---------- Đợt báo lịch rảnh tuần sau (đang mở) ----------
  const nextDates = Array.from({ length: 7 }, (_, i) => addDays(today, 3 + i));
  const round = await A.post('/roster/rounds', {
    title: `Lịch rảnh ${fmt(nextDates[0])} – ${fmt(nextDates.at(-1))}`,
    dates: nextDates,
    deadline: at(addDays(today, 2), '21:00').toISOString(),
  });
  let submitted = 0;
  for (const r of roster) {
    if (rnd() < 0.25) continue;
    const entries = [];
    for (const d of nextDates) for (const s of ['SETUP', 'CA1', 'CA2', 'CA3', 'CA4', 'CA5', 'CLEANUP']) if (rnd() < (s === 'SETUP' || s === 'CLEANUP' ? 0.12 : 0.35)) entries.push({ date: d, slot: s });
    await as(r.fullName).put(`/roster/rounds/${round.id}/me`, { entries });
    submitted++;
  }
  log(`  ✔ Đợt báo lịch rảnh tuần sau: ${submitted}/${roster.length} người đã báo`);

  // ---------- Ca demo hôm nay ở G3 – để bán thử ngay khi trình bày ----------
  if (U.__nhansu) {
    const hh = String(Math.min(vnHour(), 22)).padStart(2, '0');
    const sc = await A.post('/schedules', { date: today, warehouseId: WH.G3.id, label: 'Ca demo', startTime: `${hh}:05`, endTime: '23:59', leadId: U.__nhansu.id, memberIds: [U['Phạm Ngọc Mai'].id] });
    log(`  ✔ Đã xếp "Ca demo" ở G3 (${sc.startTime}–23:59): nhansu là trưởng ca, phamngocmai là thành viên – đăng nhập nhansu sẽ hiện thẻ "Đã đến ca trực", bấm Vào ca là bán được`);
  }

  // Thông báo của các ngày cũ coi như đã đọc (chuông không bị dồn hàng trăm thông báo)
  await db.query(`UPDATE notifications SET read_at = created_at WHERE read_at IS NULL AND created_at < $1::timestamptz`, [at(today, '00:00')]);
  await db.end();

  log(`\n${C.b}━━ XONG ━━${C.x}`);
  log(`  ${totals.shifts} ca · ${totals.orders} đơn · doanh thu ${money(totals.revenue)} · quyên góp ${money(totals.donations)}`);
  log(`  ${totals.cancelled} đơn huỷ · ${totals.transfers} lần chuyển kho · ${totals.receipts} lần nhập bổ sung · ${totals.short} ca có lệch tiền/hàng`);
  log(`\n${C.d}Tài khoản nhân sự demo: mật khẩu ${PW}, ví dụ ${slug('Trịnh Duy Lộc')}, ${slug('Phạm Ngọc Mai')}, ${slug('Vũ Minh Anh')} (Hoà Lạc)${U.__nhansu ? ' · nhansu / nhansu123' : ''}`);
  log(`Xoá sạch để dùng thật: npm run db:reset${C.x}`);
}

main().catch(async (e) => {
  console.error(`\n${C.r}Dừng giữa chừng: ${e.message}${C.x}`);
  if (!(e instanceof ApiError)) console.error(e.stack);
  await db?.end().catch(() => {});
  process.exitCode = 1;
});
