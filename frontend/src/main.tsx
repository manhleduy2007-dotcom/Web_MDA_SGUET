import '@ant-design/v5-patch-for-react-19';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { App as AntApp, ConfigProvider, theme as antdTheme } from 'antd';
import viVN from 'antd/es/locale/vi_VN';
import dayjs from 'dayjs';
import 'dayjs/locale/vi';
import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { BrowserRouter } from 'react-router-dom';
import App from './App';
import { AuthProvider } from './hooks/auth';
import { ThemeProvider, useTheme } from './hooks/theme';
import './styles.css';

dayjs.locale('vi');

const queryClient = new QueryClient({
  defaultOptions: {
    queries: { retry: 1, refetchOnWindowFocus: true, staleTime: 10_000 },
  },
});

const BODY_FONT =
  "'IBM Plex Sans', -apple-system, BlinkMacSystemFont, 'SF Pro Text', 'Segoe UI', system-ui, sans-serif";

const LOC_ANTD = {
  ocean: {
    primary: '#33658a',
    primaryHover: '#27506e',
    primaryActive: '#1d3d55',
    darkLink: '#86bbd8',
    darkBg: '#0d151d',
    darkContainer: '#14202b',
    darkElevated: '#1b2a38',
    lightBorder: 'rgba(51, 101, 138, 0.24)',
    lightBorderSec: 'rgba(51, 101, 138, 0.12)',
    darkBorder: 'rgba(134, 187, 216, 0.20)',
    darkBorderSec: 'rgba(134, 187, 216, 0.12)',
    washLight: 'rgba(134, 187, 216, 0.16)',
    washDark: 'rgba(134, 187, 216, 0.12)',
    segSelectedBg: '#33658a',
    segSelectedFg: '#ffffff',
    linkHover: '#dd6d31',
  },
  g3: {
    primary: '#b84d18',
    primaryHover: '#a84312',
    primaryActive: '#8f370d',
    darkLink: '#f29a6b',
    darkBg: '#17100c',
    darkContainer: '#211712',
    darkElevated: '#2b1e17',
    lightBorder: 'rgba(184, 77, 24, 0.28)',
    lightBorderSec: 'rgba(184, 77, 24, 0.14)',
    darkBorder: 'rgba(221, 109, 49, 0.26)',
    darkBorderSec: 'rgba(221, 109, 49, 0.14)',
    washLight: 'rgba(221, 109, 49, 0.12)',
    washDark: 'rgba(221, 109, 49, 0.14)',
    segSelectedBg: '#b84d18',
    segSelectedFg: '#ffffff',
    linkHover: '#dd6d31',
  },
  hola: {
    primary: '#855600',
    primaryHover: '#7a4e00',
    primaryActive: '#664000',
    darkLink: '#f6ae2d',
    darkBg: '#14110a',
    darkContainer: '#1e190e',
    darkElevated: '#282113',
    lightBorder: 'rgba(133, 86, 0, 0.28)',
    lightBorderSec: 'rgba(133, 86, 0, 0.14)',
    darkBorder: 'rgba(246, 174, 45, 0.26)',
    darkBorderSec: 'rgba(246, 174, 45, 0.14)',
    washLight: 'rgba(246, 174, 45, 0.16)',
    washDark: 'rgba(246, 174, 45, 0.15)',
    segSelectedBg: '#f6ae2d',
    segSelectedFg: '#181203',
    linkHover: '#f6ae2d',
  },
} as const;

function ThemedRoot() {
  const { resolvedTheme, locTheme } = useTheme();
  const isDark = resolvedTheme === 'dark';
  const loc = LOC_ANTD[locTheme];

  return (
    <ConfigProvider
      locale={viVN}
      theme={{
        algorithm: isDark ? antdTheme.darkAlgorithm : antdTheme.defaultAlgorithm,
        token: isDark
          ? {
              colorPrimary: loc.primary,
              colorPrimaryHover: loc.primaryHover,
              colorPrimaryActive: loc.primaryActive,
              colorLink: loc.darkLink,
              colorLinkHover: loc.linkHover,
              borderRadius: 10,
              borderRadiusLG: 14,
              borderRadiusSM: 8,
              borderRadiusXS: 6,
              colorBgLayout: loc.darkBg,
              colorBgContainer: loc.darkContainer,
              colorBgElevated: loc.darkElevated,
              colorBorder: loc.darkBorder,
              colorBorderSecondary: loc.darkBorderSec,
              colorText: '#eef4f8',
              colorTextSecondary: '#b2c4d4',
              colorTextDescription: '#b2c4d4',
              colorTextTertiary: '#7d93a6',
              colorTextPlaceholder: '#7d93a6',
              colorSuccess: '#9ab96a',
              colorSuccessBg: 'rgba(117, 142, 79, 0.18)',
              colorSuccessBorder: 'rgba(117, 142, 79, 0.42)',
              colorWarning: '#f6ae2d',
              colorWarningBg: 'rgba(246, 174, 45, 0.16)',
              colorWarningBorder: 'rgba(246, 174, 45, 0.42)',
              colorError: '#ff7b61',
              colorErrorBg: 'rgba(221, 109, 49, 0.18)',
              colorErrorBorder: 'rgba(221, 109, 49, 0.42)',
              colorInfo: '#86bbd8',
              colorInfoBg: 'rgba(134, 187, 216, 0.16)',
              colorInfoBorder: 'rgba(134, 187, 216, 0.40)',
              boxShadow: 'none',
              boxShadowSecondary: '0 10px 28px rgba(0, 0, 0, 0.45)',
              fontFamily: BODY_FONT,
              controlHeight: 40,
              controlHeightLG: 46,
              motionDurationMid: '0.16s',
            }
          : {
              colorPrimary: loc.primary,
              colorPrimaryHover: loc.primaryHover,
              colorPrimaryActive: loc.primaryActive,
              colorLink: loc.primary,
              colorLinkHover: loc.linkHover,
              borderRadius: 10,
              borderRadiusLG: 14,
              borderRadiusSM: 8,
              borderRadiusXS: 6,
              colorBgLayout: '#FFFFFF',
              colorBgContainer: '#FFFFFF',
              colorBgElevated: '#FFFFFF',
              colorBorder: loc.lightBorder,
              colorBorderSecondary: loc.lightBorderSec,
              colorText: '#12202b',
              colorTextSecondary: '#3b5163',
              colorTextDescription: '#3b5163',
              colorTextTertiary: '#546b7d',
              colorTextPlaceholder: '#546b7d',
              colorSuccess: '#47592d',
              colorSuccessBg: 'rgba(117, 142, 79, 0.14)',
              colorSuccessBorder: 'rgba(117, 142, 79, 0.38)',
              colorWarning: '#7a4b00',
              colorWarningBg: 'rgba(246, 174, 45, 0.15)',
              colorWarningBorder: 'rgba(246, 174, 45, 0.45)',
              colorError: '#b42318',
              colorErrorBg: 'rgba(180, 35, 24, 0.08)',
              colorErrorBorder: 'rgba(180, 35, 24, 0.28)',
              colorInfo: '#1f536e',
              colorInfoBg: 'rgba(134, 187, 216, 0.20)',
              colorInfoBorder: 'rgba(51, 101, 138, 0.28)',
              boxShadow: 'none',
              boxShadowSecondary: '0 8px 24px rgba(18, 32, 43, 0.12)',
              fontFamily: BODY_FONT,
              controlHeight: 40,
              controlHeightLG: 46,
              motionDurationMid: '0.16s',
            },
        components: {
          Layout: {
            siderBg: isDark ? loc.darkBg : '#fbf8f1',
            headerBg: isDark ? loc.darkBg : 'rgba(255, 255, 255, 0.86)',
            bodyBg: isDark ? loc.darkBg : '#FFFFFF',
            headerHeight: 52,
          },
          Menu: {
            itemBg: 'transparent',
            itemColor: isDark ? '#c5d6e4' : '#243a4d',
            itemHoverBg: isDark ? 'rgba(134, 187, 216, 0.12)' : 'rgba(51, 101, 138, 0.08)',
            itemHoverColor: isDark ? '#86bbd8' : '#33658a',
            itemSelectedBg: isDark ? '#33658a' : '#33658a',
            itemSelectedColor: '#FFFFFF',
            itemBorderRadius: 10,
            itemMarginInline: 10,
            itemMarginBlock: 2,
            itemHeight: 38,
            groupTitleColor: isDark ? '#86bbd8' : '#33658a',
            groupTitleFontSize: 12,
            activeBarBorderWidth: 0,
          },
          Button: {
            borderRadius: 10,
            borderRadiusLG: 12,
            borderRadiusSM: 8,
            primaryShadow: 'none',
            defaultShadow: 'none',
            dangerShadow: 'none',
            defaultBorderColor: isDark ? loc.darkBorder : loc.lightBorder,
            defaultColor: isDark ? '#eef4f8' : '#12202b',
            fontWeight: 600,
          },
          Card: {
            borderRadiusLG: 14,
            boxShadowTertiary: 'none',
            headerBg: isDark ? loc.darkContainer : '#FFFFFF',
          },
          Table: {
            borderRadius: 10,
            headerBg: isDark ? loc.darkContainer : loc.washLight,
            headerColor: isDark ? loc.darkLink : loc.primary,
            borderColor: isDark ? loc.darkBorderSec : loc.lightBorderSec,
            headerBorderRadius: 0,
            rowHoverBg: isDark ? loc.washDark : loc.washLight,
          },
          Input: {
            borderRadius: 10,
            activeShadow: `0 0 0 2px ${isDark ? loc.darkBorder : loc.lightBorder}`,
          },
          InputNumber: {
            borderRadius: 10,
            activeShadow: `0 0 0 2px ${isDark ? loc.darkBorder : loc.lightBorder}`,
          },
          Select: {
            borderRadius: 10,
            optionSelectedBg: isDark ? loc.washDark : loc.washLight,
            optionSelectedColor: isDark ? loc.darkLink : loc.primary,
          },
          DatePicker: {
            borderRadius: 10,
          },
          Modal: {
            borderRadiusLG: 16,
          },
          Tag: {
            borderRadiusSM: 6,
          },
          Segmented: {
            borderRadius: 10,
            borderRadiusSM: 8,
            trackBg: isDark ? loc.darkElevated : loc.washLight,
            itemSelectedBg: loc.segSelectedBg,
            itemSelectedColor: loc.segSelectedFg,
          },
          Alert: {
            borderRadiusLG: 12,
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
  );
}

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <ThemeProvider>
      <ThemedRoot />
    </ThemeProvider>
  </StrictMode>,
);
