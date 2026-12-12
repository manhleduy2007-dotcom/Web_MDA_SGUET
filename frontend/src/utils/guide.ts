/** Đánh dấu nhân sự đã xem trang Hướng dẫn – theo TỪNG tài khoản trên từng máy (2 người dùng chung 1 máy vẫn đều thấy) */
const key = (userId: number) => `mda.guideSeen.v1.${userId}`;

export function markGuideSeen(userId: number) {
  try {
    localStorage.setItem(key(userId), new Date().toISOString());
  } catch {
    /* trình duyệt chặn lưu trữ → lần sau hiện lại, không sao */
  }
}

export function guideSeen(userId: number) {
  try {
    return !!localStorage.getItem(key(userId));
  } catch {
    return true; // không đọc được → đừng tự mở mỗi lần
  }
}
