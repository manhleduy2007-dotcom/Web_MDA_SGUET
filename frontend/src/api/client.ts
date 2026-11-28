import axios, { AxiosError } from 'axios';

const TOKEN_KEY = 'mda_token';

export const tokenStore = {
  get: () => {
    try {
      return localStorage.getItem(TOKEN_KEY);
    } catch {
      return null;
    }
  },
  set: (t: string) => {
    try {
      localStorage.setItem(TOKEN_KEY, t);
    } catch {
      /* ignore */
    }
  },
  clear: () => {
    try {
      localStorage.removeItem(TOKEN_KEY);
    } catch {
      /* ignore */
    }
  },
};

export const api = axios.create({
  baseURL: `${import.meta.env.VITE_API_URL ?? ''}/api`,
  timeout: 20_000,
});

api.interceptors.request.use((config) => {
  const token = tokenStore.get();
  if (token) config.headers.Authorization = `Bearer ${token}`;
  return config;
});

api.interceptors.response.use(
  (res) => res,
  (err: AxiosError) => {
    if (err.response?.status === 401 && !err.config?.url?.includes('/auth/login')) {
      tokenStore.clear();
      if (!window.location.pathname.startsWith('/login')) window.location.assign('/login');
    }
    return Promise.reject(err);
  },
);

/** Lấy thông báo lỗi tiếng Việt từ response của API */
export function errorMessage(err: unknown): string {
  if (axios.isAxiosError(err)) {
    const msg = (err.response?.data as { message?: string | string[] } | undefined)?.message;
    if (Array.isArray(msg)) return msg.join('; ');
    if (msg) return msg;
    if (err.code === 'ECONNABORTED') return 'Mạng chậm, vui lòng thử lại';
    if (!err.response) return 'Không kết nối được máy chủ';
    // Proxy trả 502/500 rỗng khi backend đang tắt
    if (err.response.status >= 500) return 'Máy chủ không phản hồi – kiểm tra backend có đang chạy không';
    if (err.response.status === 429) return 'Thao tác quá nhanh, vui lòng thử lại sau ít phút';
  }
  return 'Có lỗi xảy ra';
}

export const get = <T>(url: string, params?: object) => api.get<T>(url, { params }).then((r) => r.data);
export const post = <T>(url: string, body?: unknown) => api.post<T>(url, body).then((r) => r.data);
export const put = <T>(url: string, body?: unknown) => api.put<T>(url, body).then((r) => r.data);
export const patch = <T>(url: string, body?: unknown) => api.patch<T>(url, body).then((r) => r.data);
export const del = <T>(url: string) => api.delete<T>(url).then((r) => r.data);
