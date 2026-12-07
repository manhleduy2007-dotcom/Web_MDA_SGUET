/**
 * Dựng sẵn một ngày trực để THỬ trang Kiểm hàng với tài khoản của bạn (chỉ dùng máy local / demo).
 *
 *   npm run demo:today                       # mặc định tài khoản manh123, điểm G3
 *   npm run demo:today -- --user manh123 --point GD4
 *
 * Tạo cho HÔM NAY ở điểm đã chọn:
 *   - "Setup (thử)"  – ca hỗ trợ, bạn trong đội setup  → điền được "Đầu ngày"
 *   - "Ca 1 (thử)"   – vừa kết thúc 5 phút trước; banthu_<điểm> (trưởng ca) + bạn. Người bán thử đã vào ca,
 *                      ghi hàng bày lên bàn và bán vài đơn → web tự trừ, còn lại chuyển sang Ca 2
 *   - "Ca 2 (thử)"   – đang diễn ra tới 23:59, bạn là trưởng ca → đăng nhập sẽ hiện thẻ "Vào ca";
 *                      ① Đầu ca tự = còn lại của Ca 1, bạn ghi ② Fill thêm rồi bán thử, ③ Cuối ca web tự tính
 *
 * KHÔNG chạy trên server thật – script tạo đơn bán thật vào sổ kho.
 *   --admin admin --password xxx   tài khoản admin (mặc định đọc SEED_ADMIN_PASSWORD trong .env)
 */
import { readFileSync } from 'node:fs';

const args = process.argv.slice(2);
const arg = (k, d) => {
  const i = args.indexOf(`--${k}`);
  return i >= 0 && args[i + 1] ? args[i + 1] : d;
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
const USER = arg('user', 'manh123');
const POINT = arg('point', 'G3').toUpperCase();

const C = { g: '\x1b[32m', r: '\x1b[31m', y: '\x1b[33m', b: '\x1b[1m', d: '\x1b[2m', x: '\x1b[0m' };
const log = (t) => console.log(t);
const fail = (t) => {
  console.error(`${C.r}✘ ${t}${C.x}`);
  process.exit(1);
};

async function call(token, method, path, body) {
  const res = await fetch(API + path, {
    method,
    headers: { ...(token ? { Authorization: `Bearer ${token}` } : {}), ...(body ? { 'Content-Type': 'application/json' } : {}) },
    body: body ? JSON.stringify(body) : undefined,
  });
  const text = await res.text();
  const data = text ? (() => { try { return JSON.parse(text); } catch { return text; } })() : null;
  if (!res.ok) throw new Error(`${res.status} ${typeof data?.message === 'string' ? data.message : JSON.stringify(data)}`);
  return data;
}
const api = (t) => ({ get: (p) => call(t, 'GET', p), post: (p, b) => call(t, 'POST', p, b), put: (p, b) => call(t, 'PUT', p, b) });
const login = async (u, p) => (await call(null, 'POST', '/auth/login', { username: u, password: p })).accessToken;

const vnToday = () => new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Ho_Chi_Minh' }).format(new Date());
const vnMin = () => {
  const [h, m] = new Intl.DateTimeFormat('en-GB', { timeZone: 'Asia/Ho_Chi_Minh', hour: '2-digit', minute: '2-digit', hour12: false })
    .format(new Date())
    .split(':')
    .map(Number);
  return h * 60 + m;
};
const hhmm = (x) => `${String(Math.floor(x / 60)).padStart(2, '0')}:${String(x % 60).padStart(2, '0')}`;

async function main() {
  log(`\n${C.b}━━ Dựng ngày trực thử cho "${USER}" ở ${POINT} ━━${C.x}`);
  let A;
  try {
    A = api(await login(ADMIN, ADMIN_PW));
  } catch (e) {
    fail(`Không đăng nhập được admin "${ADMIN}" (${e.message}). Backend có đang chạy không? Đã đổi mật khẩu thì thêm: -- --password <mật khẩu>`);
  }

  const today = vnToday();
  const N = vnMin();
  if (N < 25) fail('Mới qua nửa đêm chưa tới 25 phút – đợi tới 00:25 rồi chạy lại.');
  if (N > 23 * 60 + 30) fail('Đã sau 23:30 – không còn đủ giờ cho Ca 2, chạy lại sau nửa đêm.');

  const wh = (await A.get('/warehouses')).find((w) => w.code?.toUpperCase() === POINT);
  if (!wh) fail(`Không có điểm bán mã ${POINT}`);
  const opts = await A.get('/users/options');
  const me = opts.find((o) => o.username === USER);
  if (!me) fail(`Không có tài khoản "${USER}"`);
  // Người bán hộ Ca 1: tài khoản riêng cho từng điểm để không trùng giờ với lịch của ai
  const sellerName = `banthu_${POINT.toLowerCase()}`;
  let seller = opts.find((o) => o.username === sellerName);
  if (!seller) {
    await A.post('/users', { username: sellerName, password: 'banthu123', fullName: `Người bán thử ${POINT}`, role: 'MEMBER' });
    seller = (await A.get('/users/options')).find((o) => o.username === sellerName);
    log(`  ✔ Tạo tài khoản ${sellerName} / banthu123 (bán hộ Ca 1)`);
  }
  const S = api(await login(sellerName, 'banthu123').catch(() => fail(`Không đăng nhập được ${sellerName} / banthu123`)));

  const existing = await A.get(`/schedules?from=${today}&to=${today}&warehouseId=${wh.id}`);
  if (existing.some((s) => s.label === 'Ca 1 (thử)'))
    fail(`Hôm nay ${POINT} đã có "Ca 1 (thử)" rồi – mỗi điểm chỉ dựng 1 lần/ngày. Thử điểm khác với tài khoản khác: npm run demo:today -- --user <tên> --point GD4`);
  const taken = new Set(existing.map((s) => s.startTime));
  const free = (x) => {
    while (taken.has(hhmm(x))) x++;
    taken.add(hhmm(x));
    return x;
  };

  // Ca 1 vừa kết thúc 5 phút trước (còn trong 15 phút bán nốt → người bán thử vào ca và bán được ngay)
  const c1s = free(Math.max(2, N - 60));
  const c1e = N - 5;
  const ca1 = await A.post('/schedules', {
    date: today, warehouseId: wh.id, label: 'Ca 1 (thử)', startTime: hhmm(c1s), endTime: hhmm(c1e), leadId: seller.id, memberIds: [me.id],
  }).catch((e) => fail(`Không xếp được Ca 1: ${e.message}`));
  await S.post('/duty/check-in', { scheduleId: ca1.id });
  const sup = await A.post('/schedules', {
    date: today, warehouseId: wh.id, label: 'Setup (thử)', kind: 'SUPPORT',
    startTime: hhmm(Math.max(0, c1s - 2)), endTime: hhmm(c1s), leadId: me.id, memberIds: [],
  }).catch((e) => (log(`  ${C.y}· Bỏ qua ca setup: ${e.message}${C.x}`), null));
  if (sup) log(`  ✔ ${C.b}Setup (thử)${C.x}: ${USER} trong đội setup → điền được "Đầu ngày"`);


  // người bán thử đếm hàng bày lên bàn đầu ca 1 rồi bán vài đơn
  const stocks = (await S.get(`/inventory/stocks?warehouseId=${wh.id}`)).filter((s) => s.quantity > 0);
  if (!stocks.length) fail(`${POINT} chưa có hàng – vào Kho hàng nhập hàng trước`);
  const table = stocks.map((s, i) => ({ s, start: Math.min(s.quantity, 4 + ((i * 3) % 7)) }));
  await S.put(`/day-check/shift/${ca1.id}/start`, { items: table.map((t) => ({ productId: t.s.productId, quantity: t.start })) });
  const buyers = ['anh Tiến', 'chị Huyền', 'bạn Mạnh', 'cô Lan', 'em My', 'thầy Minh'];
  let n = 0;
  for (let k = 0; k < buyers.length; k++) {
    const t = table[k % table.length];
    const q = k % 3 === 0 ? 2 : 1;
    if (t.start - q < 0) continue;
    t.start -= q;
    await S.post('/orders', { warehouseId: wh.id, buyerName: buyers[k], paymentMethod: 'CASH', items: [{ productId: t.s.productId, quantity: q }] });
    n++;
  }
  log(`  ✔ ${C.b}Ca 1 (thử)${C.x} ${hhmm(c1s)}–${hhmm(c1e)}: người bán thử đã ghi hàng bày lên bàn và bán ${n} đơn – web tự trừ, còn lại chuyển sang Ca 2`);

  const ca2 = await A.post('/schedules', {
    date: today, warehouseId: wh.id, label: 'Ca 2 (thử)', startTime: hhmm(free(N - 4)), endTime: '23:59', leadId: me.id, memberIds: [],
  });
  log(`  ✔ ${C.b}Ca 2 (thử)${C.x} ${ca2.startTime}–23:59: ${USER} là trưởng ca → đăng nhập sẽ hiện thẻ "Vào ca"`);

  log(`
${C.g}${C.b}Xong!${C.x} Đăng nhập ${C.b}${USER}${C.x} rồi thử theo thứ tự:
  1. Thẻ "Đã đến ca trực" → bấm Vào ca
  2. Menu ${C.b}Kiểm hàng${C.x} → ${POINT}:
     ① Đầu ngày: ghi số hàng mang tới → Lưu
     ② Ca 1 (thử): bấm "③ Cuối ca" xem web tự tính còn lại (bày − đã bán)
     ③ Ca 2 (thử): "① Đầu ca" tự nhận từ Ca 1; bấm "② Fill thêm", ghi vài món → Lưu fill
  3. Sang ${C.b}Bán hàng${C.x} bán thử 1 đơn (tiền mặt hoặc chuyển khoản) → quay lại Kiểm hàng thấy tự trừ
${C.d}Chạy lại với điểm khác: npm run demo:today -- --point GD4${C.x}
`);
}

main().catch((e) => fail(e.message));
