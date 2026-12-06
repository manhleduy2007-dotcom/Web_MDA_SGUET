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
  build: {
    chunkSizeWarningLimit: 1500,
    rollupOptions: {
      output: {
        manualChunks(id: string) {
          if (!id.includes('node_modules')) return undefined;
          if (/[\\/](antd|@ant-design|rc-[^\\/]+)[\\/]/.test(id)) return 'antd';
          return 'vendor';
        },
      },
    },
  },
});
