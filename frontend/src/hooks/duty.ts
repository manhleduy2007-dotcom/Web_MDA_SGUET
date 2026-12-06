import { App } from 'antd';
import { useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';
import { errorMessage, post } from '../api/client';
import type { DutyItem } from '../api/types';
import dayjs from '../utils/dayjs';

export const SELL_WH_KEY = 'mda_sell_warehouse';
export const SELL_WH_EVENT = 'mda:sell-warehouse';

export interface CheckInResult {
  shiftId: number;
  warehouseId: number;
  sellUntil: string;
}

/** Bấm "Vào ca" theo lịch đã xếp — ca được tạo tự động ở lần vào ca đầu tiên. */
export function useCheckIn() {
  const qc = useQueryClient();
  const { message } = App.useApp();
  const [busyId, setBusyId] = useState<number | null>(null);

  const checkIn = async (scheduleId: number): Promise<CheckInResult | null> => {
    setBusyId(scheduleId);
    try {
      const r = await post<CheckInResult>('/duty/check-in', { scheduleId });
      message.success('Đã vào ca — bạn có thể bán hàng');
      // Trang Bán hàng tự chuyển sang điểm bán của ca vừa vào
      try {
        localStorage.setItem(SELL_WH_KEY, String(r.warehouseId));
      } catch {
        /* ignore */
      }
      window.dispatchEvent(new CustomEvent(SELL_WH_EVENT, { detail: r.warehouseId }));
      qc.invalidateQueries({ queryKey: ['duty'] });
      qc.invalidateQueries({ queryKey: ['shifts'] });
      qc.invalidateQueries({ queryKey: ['schedules'] });
      return r;
    } catch (e) {
      message.error(errorMessage(e));
      return null;
    } finally {
      setBusyId(null);
    }
  };
  return { checkIn, busyId };
}

/** Số phút (làm tròn lên) còn lại tới mốc ISO */
export const minutesLeft = (iso: string) => Math.max(0, Math.ceil(dayjs(iso).diff(dayjs(), 'second') / 60));
export const hm = (iso: string) => dayjs(iso).format('HH:mm');

/**
 * Ca cần hiện thẻ "Vào ca": đang trong khung vào ca, mình chưa vào, ca CHƯA hết giờ
 * (ca đã hết giờ chỉ còn nút Vào ca nhỏ để bán nốt), và mình chưa đang trực ca khác.
 */
export const pendingCheckIn = (items: DutyItem[]) => {
  const now = Date.now();
  if (items.some((d) => d.selling && !d.inGrace)) return undefined;
  return items.find((d) => d.canCheckIn && !d.checkedIn && now < new Date(d.endsAt).getTime());
};
