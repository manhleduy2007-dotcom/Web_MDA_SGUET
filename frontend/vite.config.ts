import react from '@vitejs/plugin-react';
import { defineConfig } from 'vite';

/** Tên miền tạm của dịch vụ tunnel được phép truy cập (Vite mặc định chặn host lạ) */
const TUNNEL_HOSTS = ['.ngrok-free.app', '.ngrok-free.dev', '.ngrok.app', '.trycloudflare.com'];

export default defineConfig({
  plugins: [react()],
  server: {
    // Dev: proxy /api sang backend để khỏi cấu hình CORS
    proxy: { '/api': 'http://localhost:3000' },
    allowedHosts: TUNNEL_HOSTS,
  },
  // `npm run demo`: bản build gọn + cùng proxy /api – dùng khi mở link tạm (ngrok) cho người ngoài xem
  preview: {
    port: 4173,
    proxy: { '/api': 'http://localhost:3000' },
    allowedHosts: TUNNEL_HOSTS,
  },
  // Không gom cả antd vào 1 file: để bundler tự tách theo trang (lazy) → trang đầu chỉ tải phần antd nó dùng
  build: {
    chunkSizeWarningLimit: 700,
  },
});
