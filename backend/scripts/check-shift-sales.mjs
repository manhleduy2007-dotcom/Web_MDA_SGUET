/**
 * KIỂM TRA: nhiều người cùng bán trong 1 ca → hàng trên bàn của ca tự trừ đúng.
 * Chỉ chạy trên database THỬ (tạo tài khoản, lịch, đơn thật):
 *
 *   npm run check:shift-sales                      # backend đang chạy ở cổng trong .env
 *   npm run check:shift-sales -- --api http://localhost:3001/api
 *
 * Kịch bản (ở điểm G3, hôm nay):
 *   Ca 1 vừa hết giờ (còn 15 phút bán nốt): trưởng ca A + thành viên B
 *   Ca 2 đang diễn ra:                      trưởng ca C + thành viên D
 *   1. Người chưa bấm Vào ca / không có ca / sai điểm → không bán được
 *   2. A, B vào ca, A ghi bày đầu ca; A và B bán CÙNG LÚC (song song) → đều vào Ca 1
 *   3. Huỷ 1 đơn của A → hàng cộng lại; đơn chuyển khoản chờ xác nhận vẫn trừ
 *   4. C, D vào Ca 2; đầu ca Ca 2 = còn lại Ca 1; C fill thêm; C, D bán cùng lúc
 *   5. B (Ca 1, đang trong 15 phút bán nốt) bán thêm 1 → vẫn tính vào Ca 1, Ca 2 tự nhận đúng
 *   6. Bán quá số tồn cùng lúc → không bao giờ âm kho
 *   Cuối cùng so mọi con số với kết quả tính tay.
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
const POINT = arg('point', 'G3');

const C = { g: '\x1b[32m', r: '\x1b[31m', b: '\x1b[1m', d: '\x1b[2m', x: '\x1b[0m' };
let pass = 0;
let fail = 0;
const ok = (cond, msg, extra = '') => {
  if (cond) {
    pass++;
    console.log(`  ${C.g}✔${C.x} ${msg}`);
  } else {
    fail++;
    console.log(`  ${C.r}✘ ${msg}${C.x} ${extra}`);
  }
};

async function call(token, method, path, body) {
  const res = await fetch(API + path, {
    method,
    headers: { ...(token ? { Authorization: `Bearer ${token}` } : {}), ...(body ? { 'Content-Type': 'application/json' } : {}) },
    body: body ? JSON.stringify(body) : undefined,
  });
  const text = await res.text();
  const data = text ? (() => { try { return JSON.parse(text); } catch { return text; } })() : null;
  if (!res.ok) {
    const e = new Error(`${res.status} ${typeof data?.message === 'string' ? data.message : JSON.stringify(data)}`);
    e.status = res.status;
    throw e;
  }
  return data;
}
const api = (t) => ({ get: (p) => call(t, 'GET', p), post: (p, b) => call(t, 'POST', p, b), put: (p, b) => call(t, 'PUT', p, b) });
const login = async (u, p) => (await call(null, 'POST', '/auth/login', { username: u, password: p })).accessToken;
const status = async (p) => p.then(() => 200).catch((e) => e.status ?? 0);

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
  console.log(`\n${C.b}━━ Kiểm tra bán hàng nhiều người trong 1 ca (${POINT}) ━━${C.x}`);
  const A = api(await login(ADMIN, ADMIN_PW));
  const N = vnMin();
  if (N < 45 || N > 23 * 60 + 40) throw new Error('Chạy trong khoảng 00:45 – 23:40 (cần chỗ cho Ca 1 vừa hết giờ + Ca 2)');
  const today = vnToday();
  const wh = (await A.get('/warehouses')).find((w) => w.code === POINT);
  const other = (await A.get('/warehouses')).find((w) => w.isSalesPoint && w.code !== POINT);
  const tag = Date.now().toString(36).slice(-4);

  // Người thử
  const mk = async (k) => {
    const username = `ck${tag}${k}`;
    await A.post('/users', { username, password: 'ck123456', fullName: `Kiểm thử ${k.toUpperCase()} ${tag}`, role: 'MEMBER' });
    const id = (await A.get('/users/options')).find((o) => o.username === username).id;
    return { id, t: api(await login(username, 'ck123456')) };
  };
  const [a, b, c, d, x] = [await mk('a'), await mk('b'), await mk('c'), await mk('d'), await mk('x')];

  // 2 món: lấy 2 món đầu đang bán; nhập thêm hàng mới để biết chắc tồn
  const products = (await A.get(`/inventory/stocks?warehouseId=${wh.id}`)).slice(0, 2);
  const [P1, P2] = products.map((p) => p.productId);
  const before = async () => Object.fromEntries((await A.get(`/inventory/stocks?warehouseId=${wh.id}`)).map((s) => [s.productId, s.quantity]));
  const day0 = await A.get(`/day-check?warehouseId=${wh.id}`);
  const recv = (pid) => day0.day.received[pid] ?? 0;
  await A.put(`/day-check/${wh.id}/received`, { items: [{ productId: P1, quantity: recv(P1) + 30 }, { productId: P2, quantity: recv(P2) + 20 }] });
  const stock0 = await before();

  // Lịch: Ca 1 vừa hết giờ 3 phút trước, Ca 2 đang diễn ra
  const existing = await A.get(`/schedules?from=${today}&to=${today}&warehouseId=${wh.id}`);
  const taken = new Set(existing.map((s) => s.startTime));
  const free = (m) => {
    while (taken.has(hhmm(m))) m++;
    taken.add(hhmm(m));
    return m;
  };
  const ca1 = await A.post('/schedules', { date: today, warehouseId: wh.id, label: `KT1 ${tag}`, startTime: hhmm(free(N - 40)), endTime: hhmm(N - 3), leadId: a.id, memberIds: [b.id] });
  const ca2 = await A.post('/schedules', { date: today, warehouseId: wh.id, label: `KT2 ${tag}`, startTime: hhmm(free(N - 2)), endTime: '23:59', leadId: c.id, memberIds: [d.id] });
  const order = (who, pid, qty = 1, paymentMethod = 'CASH', w = wh.id) =>
    who.t.post('/orders', { warehouseId: w, buyerName: 'Khách thử', paymentMethod, items: [{ productId: pid, quantity: qty }] });

  console.log(`${C.b}1. Ai không được bán${C.x}`);
  ok((await status(order(a, P1))) === 403, 'Trưởng ca chưa bấm Vào ca → bị chặn');
  ok((await status(order(x, P1))) === 403, 'Người không có ca → bị chặn');
  ok((await status(order(d, P1))) === 403, 'Người Ca 2 chưa vào ca → bị chặn');

  console.log(`${C.b}2. Ca 1: A và B cùng bán một lúc${C.x}`);
  await a.t.post('/duty/check-in', { scheduleId: ca1.id });
  await b.t.post('/duty/check-in', { scheduleId: ca1.id });
  ok((await status(order(b, P1, 1, 'CASH', other.id))) === 403, `B bán ở điểm khác (${other.code}) → bị chặn`);
  await a.t.put(`/day-check/shift/${ca1.id}/start`, { items: [{ productId: P1, quantity: 12 }, { productId: P2, quantity: 6 }] });
  const r1 = await Promise.allSettled([
    order(a, P1), order(a, P1), order(a, P1), order(a, P1),
    order(b, P1), order(b, P1), order(b, P1, 2),
    order(b, P2, 1, 'TRANSFER'), // chuyển khoản chờ xác nhận – vẫn trừ
  ]);
  ok(r1.every((r) => r.status === 'fulfilled'), '8 đơn song song của A và B đều tạo được', JSON.stringify(r1.filter((r) => r.status === 'rejected').map((r) => r.reason.message)));
  const aOrders = r1.slice(0, 4).map((r) => r.value);
  ok(new Set(r1.map((r) => r.value?.shiftId)).size === 1, 'Tất cả đơn của A và B nằm chung 1 ca');

  console.log(`${C.b}3. Huỷ đơn${C.x}`);
  // Đơn đã trả tiền mặt: chỉ admin được huỷ (đúng quy định)
  await A.post(`/orders/${aOrders[0].id}/cancel`, { reason: 'Khách đổi ý (kiểm thử)' });
  let dc = await a.t.get(`/day-check?warehouseId=${wh.id}`);
  let s1 = dc.shifts.find((s) => s.scheduleId === ca1.id);
  // P1: bán 4 (A) + 4 (B) − 1 huỷ = 7 ; P2: 1 (chuyển khoản chờ)
  ok((s1.sold[P1] ?? 0) === 7, `Ca 1 đã bán món 1 = 7 (A 4 + B 4 − 1 huỷ)`, `thực tế ${s1.sold[P1]}`);
  ok((s1.sold[P2] ?? 0) === 1, 'Ca 1 đã bán món 2 = 1 (đơn chuyển khoản chờ vẫn trừ)', `thực tế ${s1.sold[P2]}`);
  ok(s1.after[P1] === 5 && s1.after[P2] === 5, 'Ca 1 còn trên bàn: món 1 = 12 − 7 = 5, món 2 = 6 − 1 = 5', `thực tế ${s1.after[P1]}, ${s1.after[P2]}`);

  console.log(`${C.b}4. Ca 2: tự nhận đầu ca, C fill, C và D cùng bán${C.x}`);
  await c.t.post('/duty/check-in', { scheduleId: ca2.id });
  await d.t.post('/duty/check-in', { scheduleId: ca2.id });
  ok((await status(c.t.put(`/day-check/shift/${ca2.id}/start`, { items: [{ productId: P1, quantity: 3 }] }))) === 400, 'Ca 2 không ghi đè được đầu ca (tự nhận từ Ca 1)');
  await c.t.post(`/day-check/shift/${ca2.id}/fills`, { items: [{ productId: P1, quantity: 6 }] });
  const r2 = await Promise.allSettled([order(c, P1), order(c, P1), order(d, P1), order(d, P1, 2), order(d, P2)]);
  ok(r2.every((r) => r.status === 'fulfilled'), '5 đơn song song của C và D đều tạo được');
  ok(r2.every((r) => r.value?.shiftId === r2[0].value?.shiftId) && r2[0].value?.shiftId !== aOrders[1].shiftId, 'Đơn của C và D nằm ở Ca 2, không lẫn sang Ca 1');

  console.log(`${C.b}5. B (Ca 1) bán nốt trong 15 phút sau giờ ca${C.x}`);
  const late = await order(b, P1);
  ok(late.shiftId === aOrders[1].shiftId, 'Đơn bán nốt của B tính vào Ca 1');
  dc = await a.t.get(`/day-check?warehouseId=${wh.id}`);
  s1 = dc.shifts.find((s) => s.scheduleId === ca1.id);
  const s2 = dc.shifts.find((s) => s.scheduleId === ca2.id);
  ok(s1.after[P1] === 4, 'Ca 1 còn trên bàn món 1 = 5 − 1 = 4', `thực tế ${s1.after[P1]}`);
  ok(s2.before[P1] === 4 && s2.before[P2] === 5, 'Ca 2 đầu ca tự cập nhật = còn lại Ca 1 (4 và 5)', `thực tế ${s2.before[P1]}, ${s2.before[P2]}`);
  ok(s2.fill[P1] === 6 && s2.sold[P1] === 5 && s2.after[P1] === 5, 'Ca 2 món 1: 4 + 6 − 5 = 5', `thực tế ${s2.before[P1]} + ${s2.fill[P1]} − ${s2.sold[P1]} = ${s2.after[P1]}`);
  ok(s2.after[P2] === 4, 'Ca 2 món 2: 5 + 0 − 1 = 4', `thực tế ${s2.after[P2]}`);

  console.log(`${C.b}6. Kho tổng và trong thùng${C.x}`);
  const stock1 = await before();
  ok(stock1[P1] === stock0[P1] - 13 && stock1[P2] === stock0[P2] - 2, 'Tồn kho giảm đúng bằng số đã bán (món 1: −13, món 2: −2)', `món 1 ${stock0[P1]}→${stock1[P1]}, món 2 ${stock0[P2]}→${stock1[P2]}`);
  ok(dc.now.onTable[P1] === 5 && dc.now.inBox[P1] === stock1[P1] - 5, 'Trên bàn + trong thùng = tồn kho', `bàn ${dc.now.onTable[P1]}, thùng ${dc.now.inBox[P1]}, tồn ${stock1[P1]}`);

  console.log(`${C.b}7. Bán quá số đang trên bàn (quên ghi fill)${C.x}`);
  const shortErr = await order(d, P2, 9).then(() => null).catch((e) => e);
  ok(shortErr?.status === 409 && /quên ghi fill/.test(shortErr.message), 'Trên bàn còn 4 mà bán 9 → bị chặn, báo "quên ghi fill"', shortErr?.message ?? 'không bị chặn');
  const dc7 = await c.t.get(`/day-check?warehouseId=${wh.id}`);
  await c.t.post(`/day-check/shift/${ca2.id}/fills`, { items: [{ productId: P2, quantity: dc7.now.inBox[P2] }] });
  ok((await status(order(d, P2))) === 200, 'Ghi fill xong → bán tiếp được');

  console.log(`${C.b}8. Nhiều người cùng bán quá số tồn${C.x}`);
  const left = stock1[P2] - 1;
  const burst = await Promise.allSettled(Array.from({ length: left + 4 }, (_, i) => order(i % 2 ? c : d, P2)));
  const sold = burst.filter((r) => r.status === 'fulfilled').length;
  const stock2 = await before();
  ok(sold === left && stock2[P2] === 0, `Còn ${left} mà ${left + 4} đơn bấm cùng lúc → chỉ ${left} đơn thành công, kho về 0, không âm`, `thành công ${sold}, kho ${stock2[P2]}`);

  console.log(`\n${fail ? C.r : C.g}${C.b}Kết quả: ${pass} đạt · ${fail} lỗi${C.x}\n`);
  process.exit(fail ? 1 : 0);
}

main().catch((e) => {
  console.error(`${C.r}✘ ${e.message}${C.x}`);
  process.exit(1);
});
