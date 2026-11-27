import { useEffect, useState } from 'react';
import { api } from '../api/client';

const API_BASE = import.meta.env.VITE_API_URL ?? '';

/** Ghép domain API cho đường dẫn file tương đối (/api/files/...) khi frontend chạy khác domain */
export const fileUrl = (path: string | null | undefined) =>
  !path ? undefined : path.startsWith('/api/') ? `${API_BASE}${path}` : path;

export const newRequestId = () =>
  typeof crypto !== 'undefined' && 'randomUUID' in crypto
    ? crypto.randomUUID()
    : 'xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx'.replace(/[xy]/g, (c) => {
        const r = (Math.random() * 16) | 0;
        return (c === 'x' ? r : (r & 0x3) | 0x8).toString(16);
      });

/**
 * Nén ảnh trên điện thoại trước khi gửi: cạnh dài tối đa 1600px, JPEG ~75%.
 * Ảnh chụp 4–8MB còn khoảng 150–400KB → tải lên nhanh cả khi dùng 4G yếu.
 */
export async function compressImage(file: File, maxSide = 1600, quality = 0.75): Promise<Blob> {
  if (!file.type.startsWith('image/')) throw new Error('File không phải ảnh');
  let bitmap: ImageBitmap | HTMLImageElement;
  try {
    bitmap = await createImageBitmap(file, { imageOrientation: 'from-image' } as ImageBitmapOptions);
  } catch {
    bitmap = await new Promise<HTMLImageElement>((resolve, reject) => {
      const img = new Image();
      img.onload = () => resolve(img);
      img.onerror = () => reject(new Error('Không đọc được ảnh'));
      img.src = URL.createObjectURL(file);
    });
  }
  const scale = Math.min(1, maxSide / Math.max(bitmap.width, bitmap.height));
  const w = Math.round(bitmap.width * scale);
  const h = Math.round(bitmap.height * scale);
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d');
  if (!ctx) return file;
  ctx.fillStyle = '#fff';
  ctx.fillRect(0, 0, w, h);
  ctx.drawImage(bitmap, 0, 0, w, h);
  const blob = await new Promise<Blob | null>((r) => canvas.toBlob(r, 'image/jpeg', quality));
  // Nếu nén xong còn to hơn ảnh gốc (ảnh gốc đã nhỏ) thì gửi ảnh gốc
  return blob && blob.size < file.size ? blob : file;
}

export async function uploadImage<T>(url: string, file: File) {
  const blob = await compressImage(file);
  const form = new FormData();
  form.append('file', blob, 'image.jpg');
  return api.post<T>(url, form, { timeout: 60_000 }).then((r) => r.data);
}

/** Ảnh cần đăng nhập (bill): tải bằng axios có token rồi tạo object URL */
export function useAuthedImage(path: string | null | undefined) {
  const [src, setSrc] = useState<string>();
  const [error, setError] = useState(false);
  useEffect(() => {
    if (!path) return;
    let revoked = false;
    let objectUrl: string | undefined;
    setError(false);
    api
      .get(path.replace(/^\/api/, ''), { responseType: 'blob' })
      .then((r) => {
        if (revoked) return;
        objectUrl = URL.createObjectURL(r.data);
        setSrc(objectUrl);
      })
      .catch(() => !revoked && setError(true));
    return () => {
      revoked = true;
      if (objectUrl) URL.revokeObjectURL(objectUrl);
      setSrc(undefined);
    };
  }, [path]);
  return { src, error, loading: !!path && !src && !error };
}

export async function downloadFile(path: string, params: object, filename: string) {
  const res = await api.get(path, { params, responseType: 'blob', timeout: 120_000 });
  const url = URL.createObjectURL(res.data);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
