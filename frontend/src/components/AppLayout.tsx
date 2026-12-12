import {
  AuditOutlined,
  AppstoreOutlined,
  BankOutlined,
  CalendarOutlined,
  CarryOutOutlined,
  DashboardOutlined,
  GiftOutlined,
  KeyOutlined,
  LogoutOutlined,
  MenuOutlined,
  ScheduleOutlined,
  SettingOutlined,
  ShoppingCartOutlined,
  IdcardOutlined,
  EllipsisOutlined,
  TeamOutlined,
  UnorderedListOutlined,
  UserOutlined,
  TableOutlined,
  QuestionCircleOutlined,
} from "@ant-design/icons";
import {
  Avatar,
  Badge,
  Button,
  Drawer,
  Dropdown,
  Grid,
  Layout,
  Menu,
  Space,
  Tag,
  Tooltip,
  Typography,
} from "antd";
import type { MenuProps } from "antd";
import { useEffect, useState } from "react";
import { Outlet, useLocation, useNavigate } from "react-router-dom";
import { useAuth } from "../hooks/auth";
import { useRounds } from "../hooks/queries";
import { initials } from "../utils/format";
import { useKeyboardOpen } from "../hooks/keyboard";
import { useLiveEvents } from "../hooks/live";
import ChangePasswordModal from "./ChangePasswordModal";
import MyShiftsBell from "./MyShiftsBell";
import Snowflake from "./Snowflake";
import NextShiftChip from "./NextShiftChip";
import DutyGate from "./DutyGate";
import { guideSeen, useGuide } from "../utils/guide";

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
  // Đang gõ (bàn phím mở) → ẩn thanh dưới như app Shopee, tránh thanh lơ lửng giữa màn hình trên iPhone
  const keyboardOpen = useKeyboardOpen();
  const { data: rounds = [] } = useRounds(!!user && !isAdmin);
  const availPending = rounds.some((r) => !r.locked && !r.mySubmittedAt);

  // Lần đầu nhân sự đăng nhập trên máy này (hoặc admin vừa bật "hiện lại") → mở trang Hướng dẫn
  const { guide, isLoading: guideLoading } = useGuide(!!user && !isAdmin);
  useEffect(() => {
    if (!user || isAdmin || guideLoading || location.pathname === "/huong-dan") return;
    if (!guideSeen(user.id, guide.rev)) navigate("/huong-dan", { replace: true });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [user?.id, isAdmin, guideLoading, guide.rev]);

  const items: MenuProps["items"] = [
    ...(isAdmin
      ? [{ key: "/dashboard", icon: <DashboardOutlined />, label: "Tổng quan" }]
      : []),
    { key: "/sell", icon: <ShoppingCartOutlined />, label: "Bán hàng" },
    { key: "/donations", icon: <GiftOutlined />, label: "Quyên góp" },
    // Nhân sự: kiểm hàng đầu ngày / từng ca / cuối ngày ngay dưới Bán hàng
    ...(isAdmin ? [] : [{ key: "/stock-check", icon: <AuditOutlined />, label: "Kiểm hàng" }]),
    { key: "/orders", icon: <UnorderedListOutlined />, label: "Đơn hàng" },
    // Nhân sự: 1 mục "Lịch trực" gộp Ca của tôi · Lịch trực mọi người · Báo lịch rảnh (tab ở đầu trang)
    ...(isAdmin
      ? []
      : [
          {
            key: "/my-shifts",
            icon: <CarryOutOutlined />,
            label: (
              <Space size={6}>
                Lịch trực
                {availPending && <Badge color="#faad14" title="Đang cần báo lịch rảnh" />}
              </Space>
            ),
          },
        ]),
    // Admin: hàng hoá lên trước (việc chính là kiểm soát hàng)
    ...(isAdmin
      ? [
          { key: "/admin/stock-sheet", icon: <TableOutlined />, label: "Thống kê hàng hoá" },
          { key: "/stock-check", icon: <AuditOutlined />, label: "Kiểm hàng các ca" },
          { key: "/shifts", icon: <ScheduleOutlined />, label: "Ca trực" },
        ]
      : []),
    ...(isAdmin ? [] : [{ key: "/profile", icon: <IdcardOutlined />, label: "Trang cá nhân" }]),
    { key: "/huong-dan", icon: <QuestionCircleOutlined />, label: "Hướng dẫn" },
    ...(isAdmin
      ? [
          {
            key: "admin",
            type: "group" as const,
            label: "Quản trị",
            children: [
              {
                key: "/admin/roster",
                icon: <CalendarOutlined />,
                label: "Xếp lịch trực",
              },
              {
                key: "/admin/bank",
                icon: <BankOutlined />,
                label: "Tiền về tài khoản",
              },
              {
                key: "/admin/products",
                icon: <AppstoreOutlined />,
                label: "Mặt hàng",
              },
              { key: "/admin/users", icon: <TeamOutlined />, label: "Nhân sự" },
              {
                key: "/admin/settings",
                icon: <SettingOutlined />,
                label: "Cài đặt",
              },
            ],
          },
        ]
      : []),
  ];

  const rawSelected =
    "/" +
    location.pathname
      .split("/")
      .filter(Boolean)
      .slice(0, location.pathname.startsWith("/admin") ? 2 : 1)
      .join("/");
  const selected =
    !isAdmin && ["/shifts", "/availability"].includes(rawSelected) ? "/my-shifts" : rawSelected;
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
    <div style={{ padding: "18px 20px", color: "#fff" }}>
      <div
        style={{
          fontWeight: 700,
          fontSize: 17,
          letterSpacing: 0.3,
          display: "flex",
          alignItems: "center",
          gap: 8,
        }}
      >
        <Snowflake size={18} color="var(--glow)" /> Mùa Đông Ấm
      </div>
      <div style={{ opacity: 0.65, fontSize: 12 }}>Quản lý bán hàng & kho</div>
    </div>
  );

  // Điện thoại: 4 trang hay dùng nhất ở thanh dưới, còn lại trong "Thêm"
  const tabs = [
    ...(isAdmin
      ? [{ key: "/dashboard", icon: <DashboardOutlined />, label: "Tổng quan" }]
      : []),
    { key: "/sell", icon: <ShoppingCartOutlined />, label: "Bán hàng" },
    ...(isAdmin ? [] : [{ key: "/donations", icon: <GiftOutlined />, label: "Quyên góp" }]),
    ...(isAdmin
      ? [{ key: "/admin/stock-sheet", icon: <TableOutlined />, label: "Hàng hoá" }]
      : [{ key: "/stock-check", icon: <AuditOutlined />, label: "Kiểm hàng" }]),
    { key: "/orders", icon: <UnorderedListOutlined />, label: "Đơn hàng" },
    ...(isAdmin ? [] : [{ key: "/my-shifts", icon: <CarryOutOutlined />, label: "Lịch trực", dot: availPending }]),
  ] as { key: string; icon: React.ReactNode; label: string; dot?: boolean }[];
  const inTabs = tabs.some((t) => t.key === selected);

  return (
    <Layout
      style={{ minHeight: "100vh" }}
      className={isMobile ? `has-bottom-nav${keyboardOpen ? " kb-open" : ""}` : undefined}
    >
      {!isMobile && (
        <Sider
          className="app-sider"
          width={230}
          style={{
            position: "sticky",
            top: 0,
            height: "100vh",
            overflow: "auto",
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
        width={260}
        rootClassName="app-drawer"
        styles={{
          body: { padding: 0 },
          header: { display: "none" },
        }}
      >
        {brand}
        {menu}
      </Drawer>
      <Layout>
        <Header
          className="app-header dark"
          style={{
            padding: "0 16px",
            display: "flex",
            alignItems: "center",
            justifyContent: "space-between",
            borderBottom: "1px solid #eee",
            position: "sticky",
            top: 0,
            zIndex: 10,
          }}
        >
          <Space>
            {isMobile && (
              <Button
                type="text"
                icon={<MenuOutlined />}
                onClick={() => setDrawerOpen(true)}
              />
            )}
            {isMobile && (
              <Typography.Text
                strong
                style={{ display: "inline-flex", alignItems: "center", gap: 6 }}
              >
                <Snowflake size={16} color="var(--glow)" /> Mùa Đông Ấm
              </Typography.Text>
            )}
            {!isMobile && !isAdmin && <NextShiftChip />}
          </Space>
          <Space size={12}>
            <MyShiftsBell />
            <Tooltip
              title={
                live === "online"
                  ? "Đang cập nhật trực tiếp"
                  : live === "offline"
                    ? "Mất kết nối – đang thử nối lại. Dữ liệu có thể chưa mới nhất."
                    : "Đang kết nối…"
              }
            >
              <Badge
                status={
                  live === "online"
                    ? "success"
                    : live === "offline"
                      ? "error"
                      : "processing"
                }
                text={
                  !isMobile || live === "offline"
                    ? live === "online"
                      ? "Trực tuyến"
                      : live === "offline"
                        ? "Mất kết nối"
                        : "Đang kết nối"
                    : undefined
                }
              />
            </Tooltip>
            <Dropdown
              menu={{
                items: [
                  {
                    key: "profile",
                    icon: <IdcardOutlined />,
                    label: (
                      <div style={{ lineHeight: 1.3 }}>
                        <div style={{ fontWeight: 600 }}>{user?.fullName}</div>
                        <div
                          style={{ fontSize: 12, color: "var(--text-muted)" }}
                        >
                          Xem trang cá nhân
                        </div>
                      </div>
                    ),
                    onClick: () => navigate("/profile"),
                  },
                  { type: "divider" },
                  {
                    key: "pwd",
                    icon: <KeyOutlined />,
                    label: "Đổi mật khẩu",
                    onClick: () => setPwdOpen(true),
                  },
                  { type: "divider" },
                  {
                    key: "logout",
                    icon: <LogoutOutlined />,
                    label: "Đăng xuất",
                    danger: true,
                    onClick: logout,
                  },
                ],
              }}
            >
              <Space style={{ cursor: "pointer" }}>
                <Avatar style={{ background: "var(--brand)", fontWeight: 700 }}>
                  {user ? initials(user.fullName) : <UserOutlined />}
                </Avatar>
                {!isMobile && <span className="app-user-name">{user?.fullName}</span>}
                {isAdmin && <Tag color="red">Admin</Tag>}
              </Space>
            </Dropdown>
          </Space>
        </Header>
        <Content
          style={{
            padding: isMobile ? 12 : 24,
            paddingBottom: isMobile ? 96 : 24,
          }}
        >
          <Outlet />
          <DutyGate />
        </Content>
      </Layout>
      {isMobile && (
        <nav className={`bottom-nav${keyboardOpen ? " kb-hidden" : ""}`} aria-label="Điều hướng chính" aria-hidden={keyboardOpen || undefined}>
          {tabs.map((t) => (
            <button
              key={t.key}
              type="button"
              className={selected === t.key ? "active" : undefined}
              onClick={() => navigate(t.key)}
              aria-current={selected === t.key ? "page" : undefined}
            >
              <Badge dot={!!t.dot} offset={[2, 2]} color="#faad14">
                <span style={{ color: "inherit" }}>{t.icon}</span>
              </Badge>
              {t.label}
            </button>
          ))}
          <button
            type="button"
            className={!inTabs ? "active" : undefined}
            onClick={() => setDrawerOpen(true)}
          >
            <EllipsisOutlined />
            Thêm
          </button>
        </nav>
      )}
      <ChangePasswordModal open={pwdOpen} onClose={() => setPwdOpen(false)} />
    </Layout>
  );
}
