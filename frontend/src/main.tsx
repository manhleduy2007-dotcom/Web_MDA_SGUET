import '@ant-design/v5-patch-for-react-19';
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

const queryClient = new QueryClient({
  defaultOptions: {
    queries: { retry: 1, refetchOnWindowFocus: true, staleTime: 10_000 },
  },
});

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <ConfigProvider
      locale={viVN}
      theme={{
        // Hệ thống thiết kế Mùa Đông Ấm – Framed Concrete Sheet: xem DESIGN.md
        token: {
          colorPrimary: '#171717',
          colorPrimaryHover: '#303030',
          colorPrimaryActive: '#0a0a0a',
          colorLink: '#a64300',
          colorLinkHover: '#EF7722',
          borderRadius: 8,
          borderRadiusLG: 10,
          borderRadiusSM: 6,
          borderRadiusXS: 4,
          colorBgLayout: '#EBEBEB',
          colorBgContainer: '#ffffff',
          colorBgElevated: '#ffffff',
          colorBorder: '#d0d0d0',
          colorBorderSecondary: '#e5e5e5',
          colorText: '#171717',
          colorTextSecondary: '#525252',
          colorTextDescription: '#525252',
          colorTextTertiary: '#6b6b6b',
          colorTextPlaceholder: '#6b6b6b',
          colorSuccess: '#146c36',
          colorSuccessBg: '#eaf7ee',
          colorSuccessBorder: '#a6dfb8',
          colorWarning: '#854d00',
          colorWarningBg: '#fff6e3',
          colorWarningBorder: '#f3d085',
          colorError: '#b42318',
          colorErrorBg: '#ffedea',
          colorErrorBorder: '#f5b8b1',
          colorInfo: '#065e82',
          colorInfoBg: '#e7f7fd',
          colorInfoBorder: '#9bdcf4',
          boxShadow: 'none',
          boxShadowSecondary: '0 8px 24px rgba(0, 0, 0, 0.10)',
          fontFamily: "'Segoe UI', 'Lucida Grande', 'Archivo', system-ui, -apple-system, sans-serif",
          controlHeight: 38,
          controlHeightLG: 44,
          motionDurationMid: '0.14s',
        },
        components: {
          Layout: {
            siderBg: '#EBEBEB',
            headerBg: '#EBEBEB',
            bodyBg: '#EBEBEB',
            headerHeight: 52,
          },
          Menu: {
            itemBg: 'transparent',
            itemColor: '#525252',
            itemHoverBg: '#e1e1e1',
            itemHoverColor: '#171717',
            itemSelectedBg: '#ffffff',
            itemSelectedColor: '#171717',
            itemBorderRadius: 8,
            itemMarginInline: 10,
            itemMarginBlock: 2,
            itemHeight: 36,
            groupTitleColor: '#6b6b6b',
            groupTitleFontSize: 12,
            activeBarBorderWidth: 0,
          },
          Button: {
            borderRadius: 8,
            borderRadiusLG: 8,
            borderRadiusSM: 6,
            primaryShadow: 'none',
            defaultShadow: 'none',
            dangerShadow: 'none',
            defaultBorderColor: '#d0d0d0',
            defaultColor: '#171717',
            fontWeight: 600,
          },
          Card: {
            borderRadiusLG: 10,
            boxShadowTertiary: 'none',
            headerBg: '#ffffff',
          },
          Table: {
            borderRadius: 8,
            headerBg: '#ffffff',
            headerColor: '#525252',
            borderColor: '#ebebeb',
            headerBorderRadius: 0,
            rowHoverBg: '#fafafa',
          },
          Input: {
            borderRadius: 8,
            activeShadow: '0 0 0 2px rgba(239, 119, 34, 0.22)',
          },
          InputNumber: {
            borderRadius: 8,
            activeShadow: '0 0 0 2px rgba(239, 119, 34, 0.22)',
          },
          Select: {
            borderRadius: 8,
            optionSelectedBg: '#fff2e6',
            optionSelectedColor: '#8f3800',
          },
          DatePicker: {
            borderRadius: 8,
          },
          Modal: {
            borderRadiusLG: 12,
          },
          Tag: {
            borderRadiusSM: 5,
          },
          Segmented: {
            borderRadius: 8,
            borderRadiusSM: 6,
            trackBg: '#EBEBEB',
            itemSelectedBg: '#ffffff',
            itemSelectedColor: '#171717',
          },
          Alert: {
            borderRadiusLG: 8,
          },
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
