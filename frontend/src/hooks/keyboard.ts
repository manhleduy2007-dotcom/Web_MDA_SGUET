import { useEffect, useState } from 'react';

const TYPING = 'input:not([type=checkbox]):not([type=radio]):not([type=button]):not([type=submit]), textarea, [contenteditable="true"]';

/**
 * Bàn phím điện thoại đang mở? (đang gõ vào ô nhập, hoặc vùng nhìn thấy bị bàn phím che bớt)
 * Dùng để ẩn thanh điều hướng dưới – iPhone không đẩy thanh "dính đáy" theo bàn phím nên nó lơ lửng giữa màn hình.
 */
export function useKeyboardOpen() {
  const [open, setOpen] = useState(false);
  useEffect(() => {
    let focused = false;
    let squeezed = false;
    const update = () => setOpen(focused || squeezed);
    const onFocusIn = (e: FocusEvent) => {
      focused = !!(e.target as Element | null)?.matches?.(TYPING);
      update();
    };
    const onFocusOut = () => {
      // đợi focus chuyển sang ô kế tiếp (nếu có) rồi mới tính
      setTimeout(() => {
        focused = !!document.activeElement?.matches?.(TYPING);
        update();
      }, 50);
    };
    const vv = window.visualViewport;
    const onResize = () => {
      if (!vv) return;
      squeezed = window.innerHeight - vv.height > 150;
      update();
    };
    document.addEventListener('focusin', onFocusIn);
    document.addEventListener('focusout', onFocusOut);
    vv?.addEventListener('resize', onResize);
    return () => {
      document.removeEventListener('focusin', onFocusIn);
      document.removeEventListener('focusout', onFocusOut);
      vv?.removeEventListener('resize', onResize);
    };
  }, []);
  return open;
}
