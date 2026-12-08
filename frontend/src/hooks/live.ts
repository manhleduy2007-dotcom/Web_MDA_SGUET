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

  useEffect(() => {
    if (!enabled || !POLL) return;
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
  }, [enabled, qc]);

  useEffect(() => {
    if (!enabled || POLL) return;
    let es: EventSource | null = null;
    let retryTimer: ReturnType<typeof setTimeout> | undefined;
    let attempt = 0;
    let stopped = false;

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
        const { ticket } = await post<{ ticket: string }>('/events/ticket');
        if (stopped) return;
        es = new EventSource(`${API_BASE}/api/events/stream?ticket=${encodeURIComponent(ticket)}`);
        es.onopen = () => {
          attempt = 0;
          setStatus('online');
          // Vừa nối lại: làm mới toàn bộ để bù các sự kiện bị lỡ trong lúc mất mạng
          qc.invalidateQueries();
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
  }, [enabled, qc]);

  return status;
}
