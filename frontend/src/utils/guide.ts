import { useQuery } from '@tanstack/react-query';
import { get } from '../api/client';
import { DEFAULT_GUIDE, type GuideContent } from './guideContent';

/**
 * Đánh dấu nhân sự đã xem trang Hướng dẫn – theo TỪNG tài khoản trên từng máy (2 người dùng chung 1 máy vẫn đều thấy).
 * Lưu số "rev" của bản đã xem: admin sửa và chọn "hiện lại cho mọi người" thì rev tăng → tự mở lại.
 */
const key = (userId: number) => `mda.guideSeen.v1.${userId}`;

export function markGuideSeen(userId: number, rev: number) {
  try {
    localStorage.setItem(key(userId), String(rev));
  } catch {
    /* trình duyệt chặn lưu trữ → lần sau hiện lại, không sao */
  }
}

export function guideSeen(userId: number, rev: number) {
  try {
    const v = localStorage.getItem(key(userId));
    if (!v) return false;
    const seen = Number(v);
    // Bản cũ lưu ngày giờ (không phải số) = đã xem bản đầu tiên
    return (Number.isFinite(seen) ? seen : 1) >= rev;
  } catch {
    return true; // không đọc được → đừng tự mở mỗi lần
  }
}

/** Nội dung hướng dẫn hiện hành (bản admin đã sửa, hoặc bản mặc định) */
export function useGuide(enabled = true) {
  const q = useQuery({
    queryKey: ['settings', 'guide'],
    queryFn: () => get<{ content: GuideContent | null }>('/settings/guide'),
    enabled,
    staleTime: 5 * 60_000,
  });
  return { ...q, guide: q.data?.content ?? DEFAULT_GUIDE, custom: !!q.data?.content };
}
