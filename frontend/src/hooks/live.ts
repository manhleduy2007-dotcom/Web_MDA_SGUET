import { useQueryClient } from '@tanstack/react-query';
import { useEffect, useState } from 'react';
import { post } from '../api/client';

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
 * → thay bằng tự làm mới các dữ liệu hay đổi sau mỗi POLL_MS khi tab đang mở.
 */
const POLL =
  import.meta.env.VITE_LIVE_MODE === 'poll' ||
  // Chạy trên Vercel (backend serverless) mà quên đặt biến → vẫn tự làm mới định kỳ thay vì SSE lỗi liên tục
  (import.meta.env.VITE_LIVE_MODE !== 'sse' && location.hostname.endsWith('.vercel.app'));
const POLL_MS = Number(import.meta.env.VITE_POLL_MS ?? 10_000);
/** Dữ liệu hay đổi trong lúc bán (danh mục, cài đặt, báo cáo nặng thì không làm mới định kỳ) */
const POLL_KEYS = ['stocks', 'inventory', 'orders', 'order', 'donations', 'donation', 'duty', 'shifts', 'shift', 'schedules', 'notifications', 'bills', 'dashboard', 'overview'];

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
    setStatus(navigator.onLine ? 'online' : 'offline');
    const refresh = () => {
      if (document.visibilityState !== 'visible') return;
      for (const k of POLL_KEYS) qc.invalidateQueries({ queryKey: [k], refetchType: 'active' });
    };
    const t = setInterval(refresh, POLL_MS);
    const onVisible = () => document.visibilityState === 'visible' && refresh();
    const onOnline = () => {
      setStatus('online');
      refresh();
    };
    const onOffline = () => setStatus('offline');
    document.addEventListener('visibilitychange', onVisible);
    window.addEventListener('online', onOnline);
    window.addEventListener('offline', onOffline);
    return () => {
      clearInterval(t);
      document.removeEventListener('visibilitychange', onVisible);
      window.removeEventListener('online', onOnline);
      window.removeEventListener('offline', onOffline);
    };
  }, [enabled, mode, qc]);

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
