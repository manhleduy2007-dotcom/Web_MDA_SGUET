import {
  AppstoreOutlined,
  BankOutlined,
  BarChartOutlined,
  CalendarOutlined,
  CarryOutOutlined,
  FormOutlined,
  DashboardOutlined,
  FileImageOutlined,
  GiftOutlined,
  HomeOutlined,
  KeyOutlined,
  LogoutOutlined,
  MenuOutlined,
  ScheduleOutlined,
  SettingOutlined,
  ShoppingCartOutlined,
  TeamOutlined,
  UnorderedListOutlined,
  UserOutlined,
} from '@ant-design/icons';
import { Avatar, Badge, Button, Drawer, Dropdown, Grid, Layout, Menu, Space, Tag, Tooltip, Typography } from 'antd';
import type { MenuProps } from 'antd';
import { useState } from 'react';
import { Outlet, useLocation, useNavigate } from 'react-router-dom';
import { useAuth } from '../hooks/auth';
import { useLiveEvents } from '../hooks/live';
import ChangePasswordModal from './ChangePasswordModal';
import MyShiftsBell from './MyShiftsBell';

const { Header, Sider, Content } = Layout;

export default function AppLayout() {
  const { user, isAdmin, logout } = useAuth();
  const navigate = useNavigate();
  const location = useLocation();
  const screens = Grid.useBreakpoint();
  const isMobile = !screens.lg;
  const [drawerOpen, setDrawerOpen] = useState(false);
  const [pwdOpen, setPwdOpen] = useState(false);
  const live = useLiveEvents(!!user);

  const items: MenuProps['items'] = [
    ...(isAdmin ? [{ key: '/dashboard', icon: <DashboardOutlined />, label: 'Tổng quan' }] : []),
    { key: '/sell', icon: <ShoppingCartOutlined />, label: 'Bán hàng' },
    { key: '/orders', icon: <UnorderedListOutlined />, label: 'Đơn hàng' },
    { key: '/my-shifts', icon: <CarryOutOutlined />, label: 'Ca của tôi' },
    { key: '/availability', icon: <FormOutlined />, label: 'Lịch rảnh' },
    { key: '/shifts', icon: <ScheduleOutlined />, label: 'Ca trực' },
    { key: '/inventory', icon: <HomeOutlined />, label: 'Kho hàng' },
    { key: '/donations', icon: <GiftOutlined />, label: 'Quyên góp' },
    ...(isAdmin
      ? [
          {
            key: 'admin',
            type: 'group' as const,
            label: 'Quản trị',
            children: [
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

  const selected = '/' + location.pathname.split('/').filter(Boolean).slice(0, location.pathname.startsWith('/admin') ? 2 : 1).join('/');
  const menu = (
    <Menu
      theme="dark"
      mode="inline"
      selectedKeys={[selected]}
      items={items}
      onClick={({ key }) => {
        navigate(key);
        setDrawerOpen(false);
      }}
    />
  );

  const brand = (
    <div style={{ padding: '18px 20px', color: '#fff' }}>
      <div style={{ fontWeight: 700, fontSize: 17, letterSpacing: 0.3 }}>❄ Mùa Đông Ấm</div>
      <div style={{ opacity: 0.65, fontSize: 12 }}>Quản lý bán hàng & kho</div>
    </div>
  );

  return (
    <Layout style={{ minHeight: '100vh' }}>
      {!isMobile && (
        <Sider width={230} style={{ position: 'sticky', top: 0, height: '100vh', overflow: 'auto' }}>
          {brand}
          {menu}
        </Sider>
      )}
      <Drawer
        placement="left"
        open={isMobile && drawerOpen}
        onClose={() => setDrawerOpen(false)}
        width={260}
        styles={{ body: { padding: 0, background: '#3d0a14' }, header: { display: 'none' } }}
      >
        {brand}
        {menu}
      </Drawer>
      <Layout>
        <Header
          style={{
            padding: '0 16px',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            borderBottom: '1px solid #eee',
            position: 'sticky',
            top: 0,
            zIndex: 10,
          }}
        >
          <Space>
            {isMobile && <Button type="text" icon={<MenuOutlined />} onClick={() => setDrawerOpen(true)} />}
            {isMobile && <Typography.Text strong>❄ Mùa Đông Ấm</Typography.Text>}
          </Space>
          <Space size={12}>
          <MyShiftsBell />
          <Tooltip
            title={
              live === 'online'
                ? 'Đang cập nhật trực tiếp'
                : live === 'offline'
                  ? 'Mất kết nối – đang thử nối lại. Dữ liệu có thể chưa mới nhất.'
                  : 'Đang kết nối…'
            }
          >
            <Badge
              status={live === 'online' ? 'success' : live === 'offline' ? 'error' : 'processing'}
              text={!isMobile || live === 'offline' ? (live === 'online' ? 'Trực tuyến' : live === 'offline' ? 'Mất kết nối' : 'Đang kết nối') : undefined}
            />
          </Tooltip>
          <Dropdown
            menu={{
              items: [
                { key: 'pwd', icon: <KeyOutlined />, label: 'Đổi mật khẩu', onClick: () => setPwdOpen(true) },
                { type: 'divider' },
                { key: 'logout', icon: <LogoutOutlined />, label: 'Đăng xuất', danger: true, onClick: logout },
              ],
            }}
          >
            <Space style={{ cursor: 'pointer' }}>
              <Avatar style={{ background: '#b5203a' }} icon={<UserOutlined />} />
              {!isMobile && <span>{user?.fullName}</span>}
              {isAdmin && <Tag color="red">Admin</Tag>}
            </Space>
          </Dropdown>
          </Space>
        </Header>
        <Content style={{ padding: isMobile ? 12 : 24, paddingBottom: isMobile ? 96 : 24 }}>
          <Outlet />
        </Content>
      </Layout>
      <ChangePasswordModal open={pwdOpen} onClose={() => setPwdOpen(false)} />
    </Layout>
  );
}
