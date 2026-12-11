import '@ant-design/v5-patch-for-react-19';
// Font tự host (không chờ Google Fonts chặn hiển thị); trình duyệt chỉ tải subset cần dùng (unicode-range)
import '@fontsource/be-vietnam-pro/400.css';
import '@fontsource/be-vietnam-pro/500.css';
import '@fontsource/be-vietnam-pro/600.css';
import '@fontsource/be-vietnam-pro/700.css';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { App as AntApp, ConfigProvider } from 'antd';
import viVN from 'antd/es/locale/vi_VN';
import dayjs from 'dayjs';
import 'dayjs/locale/vi';
import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { BrowserRouter } from 'react-router-dom';
import App from './App';
import { AuthProvider } from './hooks/auth';
import './styles.css';

dayjs.locale('vi');

/** Màn cảm ứng (điện thoại, máy tính bảng) – đọc một lần lúc tải trang */
const touch = typeof window !== 'undefined' && window.matchMedia('(pointer: coarse)').matches;

const queryClient = new QueryClient({
  defaultOptions: {
    // Dữ liệu được làm mới theo "có gì thay đổi" (hooks/live.ts) → không tự tải lại mỗi lần quay lại tab / mở lại trang
    queries: { retry: 1, refetchOnWindowFocus: false, staleTime: 60_000 },
  },
});


/**
 * Máy bật "giảm chuyển động" (Windows: tắt Hiệu ứng hoạt ảnh) → tắt hẳn hiệu ứng của Ant Design.
 * Nếu chỉ rút thời lượng hiệu ứng về ~0 bằng CSS, một số bản Chrome trên Windows không phát sự kiện kết thúc
 * hiệu ứng → danh sách thả xuống (Select) mở nhưng kẹt ở trạng thái trong suốt: bấm "không ra gì".
 */
const reduceMotion = typeof window !== 'undefined' && window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <ConfigProvider
      locale={viVN}
      theme={{
        // Hệ thống thiết kế: xem DESIGN.md (đối chiếu skill UI UX Pro Max – Flat Design, Accessible)
        token: {
          motion: !reduceMotion,
          colorPrimary: '#c42a63', // Ant Design cần mã màu thật để tự tính các sắc độ – giữ khớp với --brand
          colorLink: '#c42a63',
          // Đỏ báo lỗi / nút nguy hiểm đậm hơn mặc định (#ff4d4f chỉ 3.3:1)
          colorError: '#c41d1d',
          borderRadius: 10,
          fontFamily: "'Be Vietnam Pro', system-ui, -apple-system, 'Segoe UI', Roboto, sans-serif",
          // Chữ phụ đậm hơn mặc định (0.45 alpha ≈ 3.4:1) để đạt tương phản ≥ 4.5:1 khi đứng bàn ngoài sáng
          colorTextSecondary: '#5f5f66',
          colorTextDescription: '#5f5f66',
          colorTextTertiary: '#6e6e76',
          colorTextPlaceholder: '#8a8a92',
          // Vùng bấm: màn cảm ứng ≥ 44px (chuẩn Apple/WCAG 2.5.5), chuột giữ 38px cho gọn
          controlHeight: touch ? 44 : 38,
          controlHeightLG: touch ? 48 : 46,
          controlHeightSM: touch ? 36 : 28,
          motionDurationMid: '0.18s',
          // Tách khối: xem biến --page-bg / --border-* trong styles.css
          colorBgLayout: '#f1e9e6',
          colorBorder: '#978a88', // viền ô nhập / ô chọn / nút viền ≥ 3:1
          colorBorderSecondary: '#ece0dd', // kẻ dòng bảng, viền Card mặc định
          colorSplit: '#ece0dd',
          colorFillAlter: '#f8efec',
        },
        components: {
          Layout: { siderBg: '#14331d', headerBg: '#ffffff', bodyBg: '#f1e9e6' },
          Table: { headerBg: '#f8efec', headerSplitColor: '#dccdca', borderColor: '#ece0dd', rowHoverBg: '#fdf5f6' },
          Segmented: { trackBg: '#ece0dd' },
          Menu: { darkItemBg: 'transparent', darkSubMenuItemBg: 'transparent', darkItemSelectedBg: '#c42a63' },
        },
      }}
    >
      <AntApp>
        <QueryClientProvider client={queryClient}>
          <BrowserRouter>
            <AuthProvider>
              <App />
            </AuthProvider>
          </BrowserRouter>
        </QueryClientProvider>
      </AntApp>
    </ConfigProvider>
  </StrictMode>,
);
