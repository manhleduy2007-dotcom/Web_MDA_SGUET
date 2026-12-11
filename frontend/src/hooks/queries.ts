import { useQuery } from '@tanstack/react-query';
import { get } from '../api/client';
import type {
  AppNotification,
  DutyItem,
  LocationOverview,
  MyShift,
  Product,
  Round,
  ScheduleView,
  Shift,
  StockRow,
  SwapRow,
  UserRef,
  Warehouse,
} from '../api/types';

export const useWarehouses = (activeOnly = true) =>
  useQuery({
    queryKey: ['warehouses', activeOnly],
    queryFn: () => get<Warehouse[]>('/warehouses', { activeOnly }),
    staleTime: 5 * 60_000,
  });

export const useProducts = (activeOnly = true) =>
  useQuery({
    queryKey: ['products', activeOnly],
    queryFn: () => get<Product[]>('/products', { activeOnly }),
    staleTime: 60_000,
  });

export const useStocks = (warehouseId?: number) =>
  useQuery({
    queryKey: ['stocks', warehouseId ?? 'all'],
    queryFn: () => get<StockRow[]>('/inventory/stocks', { warehouseId }),
  });

export const useCurrentShifts = () =>
  useQuery({
    queryKey: ['shifts', 'current'],
    queryFn: () => get<Shift[]>('/shifts/current'),
  });

/** Ca trực của tôi hôm nay + trạng thái được bán (admin: luôn rỗng) */
export interface SellingTarget {
  scheduleId: number;
  label: string;
  start: string;
  end: string;
  leadName: string | null;
  /** false = ngoài giờ ca, đơn tính vào ca gần nhất */
  inWindow: boolean;
  hasFill: boolean;
}
/** Đơn bán lúc này ở điểm này tính vào ca nào (theo giờ) – làm mới khi lịch đổi / mỗi mốc 15 phút */
export const useSellingTarget = (warehouseId?: number) =>
  useQuery({
    queryKey: ['duty', 'selling-shift', warehouseId],
    queryFn: () => get<{ target: SellingTarget | null }>('/orders/selling-shift', { warehouseId }).then((r) => r.target),
    enabled: !!warehouseId,
  });

export const useMyDuty = (enabled = true) =>
  useQuery({
    queryKey: ['duty', 'me'],
    queryFn: () => get<DutyItem[]>('/duty/me'),
    enabled,
  });

export const useUserOptions = () =>
  useQuery({
    queryKey: ['users', 'options'],
    queryFn: () => get<UserRef[]>('/users/options'),
    staleTime: 5 * 60_000,
  });

/** Tổng quan theo điểm bán trong 1 ngày (mặc định hôm nay) */
export const useOverview = (date?: string) =>
  useQuery({
    queryKey: ['overview', date ?? 'today'],
    queryFn: () => get<LocationOverview[]>('/locations/overview', { date }),
  });

/** Lịch trực của tôi từ hôm nay (cho thông báo) */
export const useMySchedules = (enabled = true) =>
  useQuery({
    queryKey: ['schedules', 'me'],
    queryFn: () => get<ScheduleView[]>('/schedules/me'),
    enabled,
  });

/** Các đợt báo lịch rảnh (nhân sự: đợt thuộc khu vực của mình) */
export const useRounds = (enabled = true) =>
  useQuery({
    queryKey: ['roster', 'rounds'],
    queryFn: () => get<Round[]>('/roster/rounds'),
    enabled,
    staleTime: 30_000,
  });

export const useNotifications = (enabled = true) =>
  useQuery({
    queryKey: ['notifications'],
    queryFn: () => get<{ unread: number; items: AppNotification[] }>('/notifications'),
    enabled,
  });

/** Ca của tôi (đã công bố) kèm trạng thái đổi ca */
export const useMyShifts = () =>
  useQuery({
    queryKey: ['schedules', 'my-shifts'],
    queryFn: () => get<MyShift[]>('/roster/my-shifts'),
  });

export const useSwaps = () =>
  useQuery({
    queryKey: ['schedules', 'swaps'],
    queryFn: () => get<{ incoming: SwapRow[]; open: SwapRow[]; outgoing: SwapRow[] }>('/roster/swaps'),
  });
