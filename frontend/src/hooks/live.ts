import { useQueryClient } from '@tanstack/react-query';
import { useEffect, useState } from 'react';
import { get, post } from '../api/client';

type LiveEvent =
  | { type: 'stock'; warehouseIds: number[] }
  | { type: 'order'; id: number; status: string; shiftId: number | null }
  | { type: 'donation'; id: number; status: string; shiftId: number | null }
  | { type: 'shift'; id: number; warehouseId: number }
  | { type: 'catalog' }
  | { type: 'schedule' }
  | { type: 'notification' }
  | { type: 'availability'; roundId: number };

export type LiveStatus = 'connecting' | 'online' | 'offline';

const API_BASE = import.meta.env.VITE_API_URL ?? '';

/**
 * VITE_LIVE_MODE=poll: máy chủ chạy serverless (Vercel) không giữ được kết nối SSE lâu dài
 * → định kỳ hỏi 1 API nhẹ "có gì thay đổi?" (/api/live), nhóm dữ liệu nào đổi mới tải lại đúng phần đó.
 */
const POLL =
  import.meta.env.VITE_LIVE_MODE === 'poll' ||
  // Chạy trên Vercel (backend serverless) mà quên đặt biến → vẫn tự làm mới định kỳ thay vì SSE lỗi liên tục
  (import.meta.env.VITE_LIVE_MODE !== 'sse' && location.hostname.endsWith('.vercel.app'));
/** Chu kỳ hỏi "có gì thay đổi" khi đang dùng (mỗi lần chỉ 1 lượt gọi rất nhẹ) */
const POLL_MS = Math.max(5_000, Number(import.meta.env.VITE_POLL_MS ?? 15_000));
/** Không chạm / gõ gì quá 3 phút → hỏi thưa hơn; chạm lại là hỏi ngay */
const IDLE_AFTER_MS = 3 * 60_000;
const IDLE_POLL_MS = Math.max(POLL_MS * 3, 60_000);

type QC = ReturnType<typeof useQueryClient>;
const inv = (qc: QC, ...roots: string[]) => roots.forEach((r) => qc.invalidateQueries({ queryKey: [r] }));
/** Màn kiểm hàng (key ['stocks','day-check', điểm, ngày]) – wh undefined = mọi điểm */
const invDayCheck = (qc: QC, wh?: number) =>
  qc.invalidateQueries({ predicate: (q) => q.queryKey[0] === 'stocks' && q.queryKey[1] === 'day-check' && (wh === undefined || q.queryKey[2] === wh) });

/**
 * Nhóm dữ liệu (do trigger DB đánh số – xem migration LiveVersions) → các màn hình cần tải lại.
 * Nhóm theo điểm bán (stock:3, order:3…) chỉ làm mới dữ liệu của đúng điểm đó khi có thể.
 */
function applyGroup(qc: QC, key: string) {
  const [group, idRaw] = key.split(':');
  const wh = idRaw !== undefined ? Number(idRaw) : undefined;
  switch (group) {
    case 'stock':
      qc.invalidateQueries({
        predicate: (q) => q.queryKey[0] === 'stocks' && (q.queryKey[1] === 'all' || q.queryKey[1] === wh || (q.queryKey[1] === 'day-check' && q.queryKey[2] === wh)),
      });
      inv(qc, 'inventory', 'dashboard', 'overview');
      break;
    case 'order':
      inv(qc, 'orders', 'order', 'bills', 'shift', 'dashboard', 'overview', 'bank');
      // Danh sách ca có doanh số; ['shifts','current'] (ca đang mở, không có doanh số) thì không cần tải lại
      qc.invalidateQueries({ predicate: (q) => q.queryKey[0] === 'shifts' && q.queryKey[1] !== 'current' });
      invDayCheck(qc, wh);
      break;
    case 'donation':
      inv(qc, 'donations', 'donation', 'bills', 'shift', 'dashboard');
      break;
    case 'bill':
      inv(qc, 'orders', 'order', 'donations', 'donation', 'bills');
      break;
    case 'shift':
      inv(qc, 'duty', 'shifts', 'shift', 'schedules', 'overview');
      invDayCheck(qc, wh);
      break;
    case 'schedule':
      inv(qc, 'duty', 'schedules', 'shifts', 'roster', 'overview');
      invDayCheck(qc);
      break;
    case 'daycheck':
      invDayCheck(qc);
      break;
    case 'avail':
      inv(qc, 'roster');
      break;
    case 'notif':
      inv(qc, 'notifications');
      qc.invalidateQueries({ queryKey: ['roster', 'rounds'] });
      break;
    case 'catalog':
      inv(qc, 'products', 'warehouses', 'stocks');
      break;
    case 'settings':
      inv(qc, 'settings', 'order');
      break;
    case 'bank':
      inv(qc, 'bank');
      break;
  }
}

/**
 * Kết nối real-time (Server-Sent Events). Máy khác bán hàng / nhập kho → màn hình này
 * tự làm mới dữ liệu liên quan trong ~1 giây. Mất kết nối thì tự nối lại.
 */
export function useLiveEvents(enabled: boolean): LiveStatus {
  const qc = useQueryClient();
  const [status, setStatus] = useState<LiveStatus>('connecting');
  // SSE khi máy chủ giữ được kết nối; serverless / kết nối hay đứt → chuyển hẳn sang tự làm mới định kỳ
  const [mode, setMode] = useState<'sse' | 'poll'>(POLL ? 'poll' : 'sse');

  useEffect(() => {
    if (!enabled || mode !== 'poll') return;
    let last: Record<string, string> | null = null;
    let timer: ReturnType<typeof setTimeout> | undefined;
    let inFlight = false;
    let lastCheck = 0;
    let lastInput = Date.now();
    let stopped = false;

    const schedule = () => {
      clearTimeout(timer);
      if (stopped) return;
      timer = setTimeout(check, Date.now() - lastInput > IDLE_AFTER_MS ? IDLE_POLL_MS : POLL_MS);
    };

    /** 1 lượt gọi: so phiên bản từng nhóm, nhóm nào đổi mới tải lại */
    async function check() {
      if (stopped) return;
      if (document.visibilityState !== 'visible' || inFlight) return schedule();
      inFlight = true;
      lastCheck = Date.now();
      try {
        const { v } = await get<{ v: Record<string, string> }>('/live');
        if (last) {
          const changed = Object.keys(v).filter((k) => v[k] !== last![k]);
          // Nhóm biến mất (dữ liệu cũ được dọn) – không cần làm gì
          changed.forEach((k) => applyGroup(qc, k));
        }
        last = v;
        setStatus('online');
      } catch {
        setStatus(navigator.onLine ? 'connecting' : 'offline');
      } finally {
        inFlight = false;
        schedule();
      }
    }

    /** Hỏi ngay (quay lại tab, có mạng lại, chạm màn hình sau lúc để không) – tối đa 1 lần / 3 giây */
    const checkSoon = () => {
      if (Date.now() - lastCheck > 3_000) check();
    };
    const onVisible = () => document.visibilityState === 'visible' && checkSoon();
    const onOnline = () => {
      setStatus('online');
      checkSoon();
    };
    const onOffline = () => setStatus('offline');
    const onInput = () => {
      const wasIdle = Date.now() - lastInput > IDLE_AFTER_MS;
      lastInput = Date.now();
      if (wasIdle) checkSoon();
    };

    check();
    document.addEventListener('visibilitychange', onVisible);
    window.addEventListener('focus', onVisible);
    window.addEventListener('online', onOnline);
    window.addEventListener('offline', onOffline);
    window.addEventListener('pointerdown', onInput, { passive: true });
    window.addEventListener('keydown', onInput, { passive: true });
    return () => {
      stopped = true;
      clearTimeout(timer);
      document.removeEventListener('visibilitychange', onVisible);
      window.removeEventListener('focus', onVisible);
      window.removeEventListener('online', onOnline);
      window.removeEventListener('offline', onOffline);
      window.removeEventListener('pointerdown', onInput);
      window.removeEventListener('keydown', onInput);
    };
  }, [enabled, mode, qc]);

  // Dữ liệu đổi theo GIỜ (ca bắt đầu / kết thúc, được ghi từ 15 phút trước ca) mà DB không đổi:
  // tới mỗi mốc 15 phút (…:00, :15, :30, :45) thì làm mới các màn hình phụ thuộc giờ
  useEffect(() => {
    if (!enabled) return;
    let t: ReturnType<typeof setTimeout>;
    const arm = () => {
      const now = new Date();
      const next = new Date(now);
      next.setMinutes(Math.floor(now.getMinutes() / 15) * 15 + 15, 5, 0);
      t = setTimeout(() => {
        if (document.visibilityState === 'visible') {
          inv(qc, 'duty', 'overview');
          qc.invalidateQueries({ queryKey: ['schedules', 'me'] });
          qc.invalidateQueries({ queryKey: ['shifts', 'current'] });
          invDayCheck(qc);
        }
        arm();
      }, next.getTime() - now.getTime());
    };
    arm();
    return () => clearTimeout(t);
  }, [enabled, qc]);

  useEffect(() => {
    if (!enabled || mode !== 'sse') return;
    let es: EventSource | null = null;
    let retryTimer: ReturnType<typeof setTimeout> | undefined;
    let attempt = 0;
    let stopped = false;
    /** Đã từng mất kết nối → lần nối lại sau đó mới cần làm mới toàn bộ */
    let wasDown = false;
    /** Thời điểm các lần đứt kết nối gần đây – đứt liên tục thì bỏ SSE */
    const drops: number[] = [];

    const handle = (e: LiveEvent) => {
      const roster = e.type === 'notification' || e.type === 'availability';
      if (e.type !== 'shift' && e.type !== 'schedule' && !roster) qc.invalidateQueries({ queryKey: ['dashboard'] });
      if (e.type !== 'catalog' && !roster) qc.invalidateQueries({ queryKey: ['overview'] });
      switch (e.type) {
        case 'stock':
          qc.invalidateQueries({ queryKey: ['stocks'] });
          qc.invalidateQueries({ queryKey: ['inventory'] });
          break;
        case 'order':
          qc.invalidateQueries({ queryKey: ['orders'] });
          qc.invalidateQueries({ queryKey: ['order', e.id] });
          if (e.shiftId) qc.invalidateQueries({ queryKey: ['shift', e.shiftId] });
          qc.invalidateQueries({ queryKey: ['bills'] });
          break;
        case 'donation':
          qc.invalidateQueries({ queryKey: ['donations'] });
          qc.invalidateQueries({ queryKey: ['donation', e.id] });
          if (e.shiftId) qc.invalidateQueries({ queryKey: ['shift', e.shiftId] });
          qc.invalidateQueries({ queryKey: ['bills'] });
          break;
        case 'shift':
          qc.invalidateQueries({ queryKey: ['duty'] });
          qc.invalidateQueries({ queryKey: ['shifts'] });
          qc.invalidateQueries({ queryKey: ['shift', e.id] });
          qc.invalidateQueries({ queryKey: ['schedules'] });
          break;
        case 'schedule':
          qc.invalidateQueries({ queryKey: ['duty'] });
          qc.invalidateQueries({ queryKey: ['schedules'] });
          qc.invalidateQueries({ queryKey: ['shifts'] });
          qc.invalidateQueries({ queryKey: ['roster'] });
          break;
        case 'notification':
          qc.invalidateQueries({ queryKey: ['notifications'] });
          qc.invalidateQueries({ queryKey: ['schedules'] });
          qc.invalidateQueries({ queryKey: ['roster', 'rounds'] });
          break;
        case 'availability':
          qc.invalidateQueries({ queryKey: ['roster'] });
          break;
        case 'catalog':
          qc.invalidateQueries({ queryKey: ['products'] });
          qc.invalidateQueries({ queryKey: ['stocks'] });
          qc.invalidateQueries({ queryKey: ['settings'] });
          break;
      }
    };

    const connect = async () => {
      if (stopped) return;
      setStatus((s) => (s === 'online' ? 'connecting' : s));
      try {
        const { ticket, mode: serverMode } = await post<{ ticket: string | null; mode?: 'sse' | 'poll' }>('/events/ticket');
        if (stopped) return;
        if (!ticket || serverMode === 'poll') {
          setMode('poll');
          return;
        }
        es = new EventSource(`${API_BASE}/api/events/stream?ticket=${encodeURIComponent(ticket)}`);
        es.onopen = () => {
          attempt = 0;
          setStatus('online');
          // Nối lại sau khi mất mạng: làm mới dữ liệu đang hiện (không làm mới lần nối đầu tiên)
          if (wasDown) qc.invalidateQueries({ refetchType: 'active' });
          wasDown = false;
        };
        es.onmessage = (m) => {
          try {
            handle(JSON.parse(m.data) as LiveEvent);
          } catch {
            /* bỏ qua sự kiện lỗi định dạng */
          }
        };
        es.onerror = () => {
          es?.close();
          scheduleRetry();
        };
      } catch {
        scheduleRetry();
      }
    };

    const scheduleRetry = () => {
      if (stopped) return;
      wasDown = true;
      const now = Date.now();
      drops.push(now);
      while (drops.length && now - drops[0] > 60_000) drops.shift();
      if (drops.length >= 3 && navigator.onLine) {
        // Mạng vẫn có mà kết nối cứ đứt (proxy / serverless cắt) → dùng chế độ tự làm mới
        setMode('poll');
        return;
      }
      setStatus('offline');
      attempt += 1;
      const delay = Math.min(30_000, 1000 * 2 ** Math.min(attempt, 5));
      retryTimer = setTimeout(connect, delay);
    };

    const onOnline = () => {
      clearTimeout(retryTimer);
      es?.close();
      attempt = 0;
      void connect();
    };
    window.addEventListener('online', onOnline);
    void connect();

    return () => {
      stopped = true;
      clearTimeout(retryTimer);
      es?.close();
      window.removeEventListener('online', onOnline);
    };
  }, [enabled, mode, qc]);

  return status;
}
