import {
  AppstoreOutlined,
  BankOutlined,
  BarChartOutlined,
  CalendarOutlined,
  CarryOutOutlined,
  CloseOutlined,
  DashboardOutlined,
  EllipsisOutlined,
  FileImageOutlined,
  FormOutlined,
  GiftOutlined,
  HomeOutlined,
  IdcardOutlined,
  KeyOutlined,
  LogoutOutlined,
  MoonOutlined,
  ScheduleOutlined,
  SettingOutlined,
  ShoppingCartOutlined,
  SunOutlined,
  TeamOutlined,
  UnorderedListOutlined,
  UserOutlined,
} from '@ant-design/icons';
import type { MenuProps } from 'antd';
import { Avatar, Badge, Button, Drawer, Dropdown, Grid, Layout, Menu, Segmented, Space, Tag, Tooltip } from 'antd';
import { useEffect, useState } from 'react';
import { Outlet, useLocation, useNavigate } from 'react-router-dom';
import { useAuth } from '../hooks/auth';
import { useLiveEvents } from '../hooks/live';
import { useRounds } from '../hooks/queries';
import { useTheme, type ThemeMode } from '../hooks/theme';
import { initials } from '../utils/format';
import ChangePasswordModal from './ChangePasswordModal';
import MyShiftsBell from './MyShiftsBell';
import Snowflake from './Snowflake';

const { Header, Sider, Content } = Layout;

const ROUTE_TITLES: Record<string, string> = {
  '/sell': 'Bán hàng',
  '/orders': 'Đơn hàng',
  '/donations': 'Quyên góp',
  '/shifts': 'Ca trực',
  '/my-shifts': 'Ca của tôi',
  '/availability': 'Lịch rảnh',
  '/inventory': 'Kho hàng',
  '/profile': 'Cá nhân',
  '/dashboard': 'Tổng quan',
  '/admin/roster': 'Lịch rảnh & xếp ca',
  '/admin/reports': 'Báo cáo',
  '/admin/bills': 'Bill chuyển khoản',
  '/admin/products': 'Mặt hàng',
  '/admin/warehouses': 'Kho / điểm bán',
  '/admin/users': 'Nhân sự',
  '/admin/settings': 'Cài đặt',
};

export default function AppLayout() {
  const { user, isAdmin, logout } = useAuth();
  const { mode, resolvedTheme, setMode, toggle } = useTheme();
  const navigate = useNavigate();
  const location = useLocation();
  const screens = Grid.useBreakpoint();
  const isMobile = !screens.lg;
  const [drawerOpen, setDrawerOpen] = useState(false);
  const [pwdOpen, setPwdOpen] = useState(false);
  const live = useLiveEvents(!!user);
  const { data: rounds = [] } = useRounds(!!user && !isAdmin);
  const availPending = rounds.some((r) => !r.locked && !r.mySubmittedAt);

  const items: MenuProps['items'] = [
    {
      key: 'ops',
      type: 'group',
      className: 'menu-group-ops',
      label: 'Trực bàn',
      children: [
        { key: '/sell', icon: <ShoppingCartOutlined />, label: 'Bán hàng' },
        { key: '/orders', icon: <UnorderedListOutlined />, label: 'Đơn hàng' },
        { key: '/donations', icon: <GiftOutlined />, label: 'Quyên góp' },
      ],
    },
    {
      key: 'shifts',
      type: 'group',
      className: 'menu-group-shifts',
      label: 'Lịch & Ca',
      children: [
        { key: '/shifts', icon: <ScheduleOutlined />, label: 'Ca trực' },
        { key: '/my-shifts', icon: <CarryOutOutlined />, label: 'Ca của tôi' },
        {
          key: '/availability',
          icon: <FormOutlined />,
          label: (
            <span style={{ display: 'inline-flex', alignItems: 'center', gap: 6 }}>
              Lịch rảnh
              {availPending && (
                <span
                  style={{
                    fontSize: 10.5,
                    fontWeight: 700,
                    padding: '1px 7px',
                    background: 'var(--yellow-bg)',
                    color: 'var(--warn)',
                    border: '1px solid var(--yellow-border)',
                    borderRadius: 'var(--radius-pill)',
                  }}
                >
                  Cần báo
                </span>
              )}
            </span>
          ),
        },
        { key: '/inventory', icon: <HomeOutlined />, label: 'Kho hàng' },
        { key: '/profile', icon: <IdcardOutlined />, label: 'Cá nhân' },
      ],
    },
    ...(isAdmin
      ? [
          {
            key: 'admin',
            type: 'group' as const,
            className: 'menu-group-admin',
            label: 'Quản trị',
            children: [
              { key: '/dashboard', icon: <DashboardOutlined />, label: 'Tổng quan' },
              { key: '/admin/roster', icon: <CalendarOutlined />, label: 'Lịch rảnh & xếp ca' },
              { key: '/admin/reports', icon: <BarChartOutlined />, label: 'Báo cáo' },
              { key: '/admin/bills', icon: <FileImageOutlined />, label: 'Bill chuyển khoản' },
              { key: '/admin/products', icon: <AppstoreOutlined />, label: 'Mặt hàng' },
              { key: '/admin/warehouses', icon: <BankOutlined />, label: 'Kho / điểm bán' },
              { key: '/admin/users', icon: <TeamOutlined />, label: 'Nhân sự' },
              { key: '/admin/settings', icon: <SettingOutlined />, label: 'Cài đặt' },
            ],
          },
        ]
      : []),
  ];

  const selected =
    '/' +
    location.pathname
      .split('/')
      .filter(Boolean)
      .slice(0, location.pathname.startsWith('/admin') ? 2 : 1)
      .join('/');

  const currentTitle = location.pathname.startsWith('/shifts/')
    ? 'Chi tiết ca'
    : (ROUTE_TITLES[selected] ?? 'Mùa Đông Ấm');

  useEffect(() => {
    document.title = `${currentTitle} · Mùa Đông Ấm`;
  }, [currentTitle]);

  const menu = (
    <nav aria-label="Điều hướng chính">
      <Menu
        className="app-sider-menu"
        theme={resolvedTheme === 'dark' ? 'dark' : 'light'}
        mode="inline"
        selectedKeys={[selected]}
        items={items}
        onClick={({ key }) => {
          navigate(key);
          setDrawerOpen(false);
        }}
      />
    </nav>
  );

  const brand = (
    <div className="app-brand-bar" style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 8 }}>
      <div>
        <div
          className="app-brand-title"
          style={{
            display: 'flex',
            alignItems: 'center',
            gap: 9,
          }}
        >
          <Snowflake size={28} />
          Mùa Đông Ấm
        </div>
        <div style={{ color: 'var(--text-faint)', fontSize: 12, fontWeight: 500, marginTop: 2, paddingLeft: 37 }}>
          Bán hàng &amp; kho · SGUET
        </div>
      </div>
      {isMobile && (
        <Button
          type="text"
          icon={<CloseOutlined />}
          onClick={() => setDrawerOpen(false)}
          aria-label="Đóng menu"
          style={{ minWidth: 44, minHeight: 44 }}
        />
      )}
    </div>
  );

  // Điện thoại: 5 mục TabView chuẩn iOS trên nền kem đáy + nút Thêm mở Drawer đầy đủ
  const tabs = [
    ...(isAdmin ? [{ key: '/dashboard', icon: <DashboardOutlined />, label: 'Tổng quan' }] : []),
    { key: '/sell', icon: <ShoppingCartOutlined />, label: 'Bán hàng' },
    { key: '/orders', icon: <UnorderedListOutlined />, label: 'Đơn hàng' },
    { key: '/my-shifts', icon: <CarryOutOutlined />, label: 'Ca của tôi' },
    ...(!isAdmin
      ? [
          {
            key: '/availability',
            icon: <FormOutlined />,
            label: 'Lịch rảnh',
            dot: availPending,
          },
        ]
      : []),
  ] as { key: string; icon: React.ReactNode; label: string; dot?: boolean }[];
  const inTabs = tabs.some((t) => t.key === selected);

  const liveLabel = live === 'online' ? 'Trực tuyến' : live === 'offline' ? 'Mất kết nối' : 'Đang kết nối';

  return (
    <Layout className={isMobile ? 'app-frame has-bottom-nav' : 'app-frame'}>
      {!isMobile && (
        <Sider
          width={232}
          className="app-sider"
          style={{
            position: 'sticky',
            top: 0,
            height: '100vh',
            overflow: 'auto',
          }}
        >
          {brand}
          {menu}
        </Sider>
      )}
      <Drawer
        placement="left"
        open={isMobile && drawerOpen}
        onClose={() => setDrawerOpen(false)}
        width={276}
        styles={{
          body: { padding: 0, background: 'var(--menu-bg)' },
          header: { display: 'none' },
        }}
      >
        {brand}
        {menu}
      </Drawer>
      <Layout style={{ background: 'var(--bg-grouped)' }}>
        <Header className="app-header">
          <Space size={isMobile ? 6 : 10} style={{ minWidth: 0 }}>
            {isMobile ? (
              <span className="app-header-page-title">{currentTitle}</span>
            ) : (
              <span className="app-context-label">SGUET · {isAdmin ? 'Điều hành sự kiện' : 'Bàn trực bán hàng'}</span>
            )}
          </Space>
          <Space size={isMobile ? 2 : 8} style={{ flexShrink: 0 }}>
            <Tooltip
              open={isMobile ? false : undefined}
              title={resolvedTheme === 'dark' ? 'Chuyển sang giao diện sáng' : 'Chuyển sang giao diện tối'}
            >
              <Button
                type="text"
                icon={resolvedTheme === 'dark' ? <SunOutlined /> : <MoonOutlined />}
                onClick={toggle}
                aria-label={resolvedTheme === 'dark' ? 'Chuyển giao diện sáng' : 'Chuyển giao diện tối'}
                style={{ minWidth: 40, minHeight: 40 }}
              />
            </Tooltip>
            <MyShiftsBell />
            <Tooltip
              open={isMobile ? false : undefined}
              title={
                live === 'online'
                  ? 'Đang cập nhật trực tiếp'
                  : live === 'offline'
                    ? 'Mất kết nối – đang thử nối lại. Dữ liệu có thể chưa mới nhất.'
                    : 'Đang kết nối…'
              }
            >
              <span className={`app-live-pill ${live}`} aria-label={`Trạng thái đồng bộ: ${liveLabel}`}>
                <span className={`app-live-dot ${live}`} aria-hidden="true" />
                {(!isMobile || live === 'offline') && <span>{liveLabel}</span>}
              </span>
            </Tooltip>
            <Dropdown
              menu={{
                items: [
                  {
                    key: 'profile',
                    icon: <IdcardOutlined />,
                    label: (
                      <div style={{ lineHeight: 1.3 }}>
                        <div style={{ fontWeight: 700 }}>{user?.fullName}</div>
                        <div style={{ fontSize: 12, color: 'var(--text-muted)' }}>Xem trang cá nhân</div>
                      </div>
                    ),
                    onClick: () => navigate('/profile'),
                  },
                  {
                    key: 'theme',
                    label: (
                      <div onClick={(e) => e.stopPropagation()} style={{ padding: '2px 0' }}>
                        <div style={{ fontSize: 11.5, color: 'var(--text-muted)', marginBottom: 4 }}>Giao diện</div>
                        <Segmented
                          size="small"
                          value={mode}
                          onChange={(v) => setMode(v as ThemeMode)}
                          options={[
                            { label: 'Máy', value: 'system' },
                            { label: 'Sáng', value: 'light' },
                            { label: 'Tối', value: 'dark' },
                          ]}
                        />
                      </div>
                    ),
                  },
                  { type: 'divider' },
                  {
                    key: 'pwd',
                    icon: <KeyOutlined />,
                    label: 'Đổi mật khẩu',
                    onClick: () => setPwdOpen(true),
                  },
                  { type: 'divider' },
                  {
                    key: 'logout',
                    icon: <LogoutOutlined />,
                    label: 'Đăng xuất',
                    danger: true,
                    onClick: logout,
                  },
                ],
              }}
            >
              <button
                type="button"
                aria-label="Tài khoản người dùng"
                style={{
                  display: 'inline-flex',
                  alignItems: 'center',
                  gap: 8,
                  padding: '3px 6px',
                  minHeight: 44,
                  border: '1px solid transparent',
                  background: 'transparent',
                  cursor: 'pointer',
                  font: 'inherit',
                  color: 'var(--text)',
                  borderRadius: 'var(--radius)',
                }}
              >
                <Avatar
                  shape="square"
                  size={30}
                  style={{
                    background: 'var(--cobalt)',
                    color: '#ffffff',
                    fontWeight: 700,
                    fontFamily: 'var(--font-display)',
                    borderRadius: 'var(--radius-sm)',
                  }}
                >
                  {user ? initials(user.fullName) : <UserOutlined />}
                </Avatar>
                {!isMobile && <span style={{ fontWeight: 600, fontSize: 13.5 }}>{user?.fullName}</span>}
                {!isMobile && isAdmin && (
                  <Tag color="gold" style={{ marginInlineEnd: 0 }}>
                    Admin
                  </Tag>
                )}
              </button>
            </Dropdown>
          </Space>
        </Header>
        <Content className="app-sheet-wrap">
          <div className="app-sheet">
            <Outlet />
          </div>
        </Content>
      </Layout>
      {isMobile && (
        <nav className="bottom-nav" aria-label="Thanh tác vụ nhanh">
          {tabs.map((t) => (
            <button
              key={t.key}
              type="button"
              className={selected === t.key ? 'active' : undefined}
              onClick={() => navigate(t.key)}
              aria-current={selected === t.key ? 'page' : undefined}
            >
              <Badge dot={!!t.dot} offset={[2, 2]} color="var(--brand)">
                <span style={{ color: 'inherit' }}>{t.icon}</span>
              </Badge>
              <span>{t.label}</span>
            </button>
          ))}
          <button
            type="button"
            className={!inTabs ? 'active' : undefined}
            onClick={() => setDrawerOpen(true)}
            aria-label="Mở thêm chức năng"
          >
            <EllipsisOutlined />
            <span>Thêm</span>
          </button>
        </nav>
      )}
      <ChangePasswordModal open={pwdOpen} onClose={() => setPwdOpen(false)} />
    </Layout>
  );
}
