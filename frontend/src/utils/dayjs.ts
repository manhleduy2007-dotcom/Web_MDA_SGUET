/**
 * dayjs luôn theo GIỜ VIỆT NAM (Asia/Ho_Chi_Minh), không phụ thuộc múi giờ / đồng hồ của máy người dùng.
 *
 * Vì sao: điện thoại mượn, máy mới reset hay đặt sai múi giờ sẽ làm "hôm nay", "ca tiếp theo",
 * giờ trên đơn hàng… lệch với backend (backend luôn tính theo +07:00). Mọi trang import dayjs từ đây
 * thay vì từ 'dayjs'.
 *
 *  - dayjs()                         → bây giờ, theo giờ VN
 *  - dayjs('2026-12-06')             → 00:00 ngày đó theo giờ VN
 *  - dayjs('2026-12-06 08:00')       → 08:00 giờ VN (ngày + giờ của lịch trực)
 *  - dayjs('10:00', 'HH:mm')         → 10:00 hôm nay giờ VN
 *  - dayjs('2026-12-06T01:00:00Z')   → mốc thời gian từ API, đổi sang giờ VN để hiển thị
 *
 * Lưu ý: chỉ đổi cách TÍNH và HIỂN THỊ. Đồng hồ máy sai hẳn (sai giờ tuyệt đối) thì "bây giờ" vẫn sai –
 * nhưng các mốc từ server vẫn hiển thị đúng.
 */
import base, { type ConfigType, type Dayjs, type OptionType } from 'dayjs';
import utc from 'dayjs/plugin/utc';
import timezone from 'dayjs/plugin/timezone';
import customParseFormat from 'dayjs/plugin/customParseFormat';

base.extend(utc);
base.extend(timezone);
base.extend(customParseFormat);

export const VN_TZ = 'Asia/Ho_Chi_Minh';

/** Chuỗi ngày/giờ KHÔNG kèm múi giờ (vd '2026-12-06', '2026-12-06 08:00', '10:00') → hiểu là giờ VN */
const isWallClock = (s: string) => !/(Z|[+-]\d{2}:?\d{2})$/i.test(s.trim());

function vn(input?: ConfigType, format?: OptionType): Dayjs {
  if (input === undefined || input === null) return input === null ? base(null) : base().tz(VN_TZ);
  if (typeof input === 'string' && isWallClock(input)) {
    return format ? base.tz(input, format as string, VN_TZ) : base.tz(input, VN_TZ);
  }
  if (base.isDayjs(input)) return input.tz(VN_TZ);
  return base(input, format).tz(VN_TZ);
}

// Giữ nguyên các hàm tĩnh (dayjs.locale, dayjs.isDayjs, dayjs.extend…)
const dayjs = Object.assign(vn, base) as typeof base;
export type { Dayjs };
export default dayjs;

/** 'YYYY-MM-DD' hôm nay theo giờ VN */
export const vnToday = () => dayjs().format('YYYY-MM-DD');
/** 'HH:mm' bây giờ theo giờ VN */
export const vnNowHm = () => dayjs().format('HH:mm');
