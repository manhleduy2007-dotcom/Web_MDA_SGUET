import { useQuery } from '@tanstack/react-query';
import { get } from '../api/client';
import type { LocationOverview, Product, ScheduleView, Shift, StockRow, UserRef, Warehouse } from '../api/types';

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
    refetchInterval: 30_000,
  });

export const useCurrentShifts = () =>
  useQuery({
    queryKey: ['shifts', 'current'],
    queryFn: () => get<Shift[]>('/shifts/current'),
    refetchInterval: 60_000,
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
    refetchInterval: 60_000,
  });

/** Lịch trực của tôi từ hôm nay (cho thông báo) */
export const useMySchedules = (enabled = true) =>
  useQuery({
    queryKey: ['schedules', 'me'],
    queryFn: () => get<ScheduleView[]>('/schedules/me'),
    enabled,
    refetchInterval: 5 * 60_000,
  });
