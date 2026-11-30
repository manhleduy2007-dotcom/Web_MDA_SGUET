import {
  CalendarOutlined,
  CarryOutOutlined,
  EnvironmentOutlined,
  GiftOutlined,
  IdcardOutlined,
  KeyOutlined,
  LogoutOutlined,
  MailOutlined,
  PhoneOutlined,
  ShoppingOutlined,
  TeamOutlined,
  UserOutlined,
} from '@ant-design/icons';
import { useQuery } from '@tanstack/react-query';
import { Button, Card, Col, Row, Skeleton, Typography } from 'antd';
import type { ReactNode } from 'react';
import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { get } from '../api/client';
import type { Profile } from '../api/types';
import ChangePasswordModal from '../components/ChangePasswordModal';
import { useAuth } from '../hooks/auth';
import { initials, money } from '../utils/format';

const ZONE: Record<string, string> = { CITY: 'Nội thành (G3 · GD4)', HOA_LAC: 'Hoà Lạc' };


function InfoRow({ icon, label, children }: { icon: ReactNode; label: string; children: ReactNode }) {
  return (
    <div className="profile-row">
      <span className="profile-row-icon">{icon}</span>
      <span className="profile-row-label">{label}</span>
      <span className="profile-row-value">{children}</span>
    </div>
  );
}

function Stat({ icon, value, label, sub, onClick }: { icon: ReactNode; value: ReactNode; label: string; sub?: string; onClick?: () => void }) {
  return (
    <div className={`profile-stat${onClick ? ' clickable' : ''}`} onClick={onClick} role={onClick ? 'button' : undefined} tabIndex={onClick ? 0 : undefined}>
      <span className="profile-stat-icon">{icon}</span>
      <div>
        <div className="profile-stat-value">{value}</div>
        <div className="profile-stat-label">{label}</div>
        {sub && <div className="profile-stat-sub">{sub}</div>}
      </div>
    </div>
  );
}

export default function ProfilePage() {
  const { logout } = useAuth();
  const navigate = useNavigate();
  const [pwdOpen, setPwdOpen] = useState(false);
  const { data: p, isLoading } = useQuery({ queryKey: ['profile'], queryFn: () => get<Profile>('/auth/profile') });

  const empty = <Typography.Text type="secondary">Chưa có</Typography.Text>;

  return (
    <div style={{ maxWidth: 720, margin: '0 auto' }}>
      <div className="profile-top">
        <picture>
          <source type="image/webp" srcSet="/img/cover-800.webp 800w, /img/cover-1600.webp 1600w" sizes="(min-width: 760px) 720px, 100vw" />
          <img className="profile-cover" src="/img/cover-800.webp" width={1600} height={608} alt="Ảnh bìa chương trình Thắp – Mùa Đông Ấm 2025" decoding="async" />
        </picture>
        <div className="profile-id">
          {isLoading || !p ? (
            <Skeleton active avatar paragraph={{ rows: 1 }} style={{ paddingTop: 44 }} />
          ) : (
            <>
              <div className="profile-avatar">{initials(p.fullName)}</div>
              <div style={{ minWidth: 0, paddingTop: 12 }}>
                <div className="profile-name">{p.fullName}</div>
                <div className="profile-chips">
                  {p.department && <span className="profile-chip">{p.department}</span>}
                  {p.cohort && <span className="profile-chip">Thế hệ {p.cohort}</span>}
                  <span className="profile-chip strong">{p.role === 'ADMIN' ? 'Admin' : 'Nhân sự'}</span>
                </div>
              </div>
            </>
          )}
        </div>
      </div>

      {p && (
        <Row gutter={[10, 10]} style={{ marginBottom: 12 }}>
          <Col xs={12} md={6}>
            <Stat icon={<CalendarOutlined />} value={p.stats.upcomingShifts} label="Ca sắp tới" onClick={() => navigate('/my-shifts')} />
          </Col>
          <Col xs={12} md={6}>
            <Stat icon={<CarryOutOutlined />} value={p.stats.shiftsWorked} label="Ca đã trực" />
          </Col>
          <Col xs={12} md={6}>
            <Stat icon={<ShoppingOutlined />} value={p.stats.ordersSold} label="Đơn đã bán" sub={p.stats.salesAmount ? money(p.stats.salesAmount) : undefined} />
          </Col>
          <Col xs={12} md={6}>
            <Stat icon={<GiftOutlined />} value={p.stats.donationsReceived} label="Lượt quyên góp đã nhận" />
          </Col>
        </Row>
      )}

      <Card size="small" title="Thông tin của bạn" style={{ marginBottom: 12 }}>
        {isLoading || !p ? (
          <Skeleton active />
        ) : (
          <>
            <InfoRow icon={<UserOutlined />} label="Họ tên">
              {p.fullName}
            </InfoRow>
            <InfoRow icon={<TeamOutlined />} label="Ban">
              {p.department ?? empty}
            </InfoRow>
            <InfoRow icon={<IdcardOutlined />} label="Thế hệ">
              {p.cohort ?? empty}
            </InfoRow>
            <InfoRow icon={<MailOutlined />} label="Email">
              {p.email ? (
                <a className="profile-email" href={`mailto:${p.email}`} title={p.email}>
                  {p.email}
                </a>
              ) : (
                empty
              )}
            </InfoRow>
            <InfoRow icon={<PhoneOutlined />} label="Số điện thoại">
              {p.phone ? <a href={`tel:${p.phone}`}>{p.phone}</a> : empty}
            </InfoRow>
            <InfoRow icon={<EnvironmentOutlined />} label="Khu vực trực">
              {p.zone ? ZONE[p.zone] : 'Mọi điểm bán'}
            </InfoRow>
            <InfoRow icon={<KeyOutlined />} label="Tên đăng nhập">
              <Typography.Text code>{p.username}</Typography.Text>
            </InfoRow>
            <Typography.Paragraph type="secondary" style={{ fontSize: 12, margin: '10px 0 0' }}>
              Thông tin do admin nhập. Nếu sai, nhắn admin để sửa giúp bạn.
            </Typography.Paragraph>
          </>
        )}
      </Card>

      <div className="profile-actions">
        <Button size="large" icon={<KeyOutlined />} onClick={() => setPwdOpen(true)}>
          Đổi mật khẩu
        </Button>
        <Button size="large" danger icon={<LogoutOutlined />} onClick={logout}>
          Đăng xuất
        </Button>
      </div>

      <ChangePasswordModal open={pwdOpen} onClose={() => setPwdOpen(false)} />
    </div>
  );
}
