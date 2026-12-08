import jsQR from 'jsqr';

/** Đọc nội dung mã QR trong ảnh (VD ảnh "QR góp quỹ" chụp màn hình MoMo). Trả về null nếu không đọc được. */
export async function decodeQrFromFile(file: File): Promise<string | null> {
  const bitmap = await createImageBitmap(file);
  try {
    // Thử vài cỡ ảnh: ảnh quá to hoặc quá nhỏ đều có thể làm bộ đọc trượt
    for (const maxSide of [1200, 800, 1600, 600]) {
      const scale = Math.min(1, maxSide / Math.max(bitmap.width, bitmap.height));
      const w = Math.max(1, Math.round(bitmap.width * scale));
      const h = Math.max(1, Math.round(bitmap.height * scale));
      const canvas = document.createElement('canvas');
      canvas.width = w;
      canvas.height = h;
      const ctx = canvas.getContext('2d', { willReadFrequently: true });
      if (!ctx) return null;
      ctx.fillStyle = '#fff';
      ctx.fillRect(0, 0, w, h);
      ctx.drawImage(bitmap, 0, 0, w, h);
      const res = jsQR(ctx.getImageData(0, 0, w, h).data, w, h, { inversionAttempts: 'attemptBoth' });
      if (res?.data) return res.data;
    }
    return null;
  } finally {
    bitmap.close?.();
  }
}
