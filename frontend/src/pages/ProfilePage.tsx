import { useQuery } from '@tanstack/react-query';
import { Button, Card, Skeleton, Typography } from 'antd';
import type { ReactNode } from 'react';
import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { get } from '../api/client';
import type { Profile } from '../api/types';
import ChangePasswordModal from '../components/ChangePasswordModal';
import { useAuth } from '../hooks/auth';
import { initials, money } from '../utils/format';

const ZONE: Record<string, string> = { CITY: 'Nội thành (G3 · GD4)', HOA_LAC: 'Hoà Lạc' };

function InfoRow({ label, numeric, children }: { label: string; numeric?: boolean; children: ReactNode }) {
  return (
    <div className="profile-row">
      <span className="profile-row-label">{label}</span>
      <span className={`profile-row-value${numeric ? ' num' : ''}`}>{children}</span>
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
      <h1 className="page-title">Trang cá nhân</h1>

      <div className="profile-hero">
        {isLoading || !p ? (
          <Skeleton active avatar paragraph={{ rows: 1 }} />
        ) : (
          <>
            <div className="profile-avatar">{initials(p.fullName)}</div>
            <div style={{ minWidth: 0 }}>
              <div className="profile-name">{p.fullName}</div>
              <div className="profile-chips">
                {p.department && <span className="profile-chip">{p.department}</span>}
                {p.cohort && <span className="profile-chip num">Thế hệ {p.cohort}</span>}
                <span className="profile-chip strong">{p.role === 'ADMIN' ? 'Admin' : 'Nhân sự'}</span>
              </div>
            </div>
          </>
        )}
      </div>

      {p && (
        <div className="ledger-strip" style={{ marginBottom: 12 }}>
          <button type="button" className="ledger-cell primary" onClick={() => navigate('/my-shifts')}>
            <span className="ledger-label">Ca sắp tới</span>
            <span className="ledger-value num font-display">{p.stats.upcomingShifts}</span>
            <span className="ledger-sub" style={{ color: 'var(--brand-dark)', fontWeight: 600 }}>
              Xem ca của tôi →
            </span>
          </button>
          <div className="ledger-cell">
            <span className="ledger-label">Ca đã trực</span>
            <span className="ledger-value num font-display">{p.stats.shiftsWorked}</span>
          </div>
          <div className="ledger-cell">
            <span className="ledger-label">Đơn đã bán</span>
            <span className="ledger-value num font-display">{p.stats.ordersSold}</span>
            {p.stats.salesAmount > 0 && <span className="ledger-sub num">{money(p.stats.salesAmount)}</span>}
          </div>
          <div className="ledger-cell">
            <span className="ledger-label">Lượt quyên góp</span>
            <span className="ledger-value num font-display">{p.stats.donationsReceived}</span>
          </div>
        </div>
      )}

      <Card size="small" title="Thông tin của bạn" style={{ marginBottom: 12 }}>
        {isLoading || !p ? (
          <Skeleton active />
        ) : (
          <>
            <InfoRow label="Họ tên">{p.fullName}</InfoRow>
            <InfoRow label="Ban">{p.department ?? empty}</InfoRow>
            <InfoRow label="Thế hệ" numeric>
              {p.cohort ?? empty}
            </InfoRow>
            <InfoRow label="Email">{p.email ? <a href={`mailto:${p.email}`}>{p.email}</a> : empty}</InfoRow>
            <InfoRow label="Số điện thoại" numeric>
              {p.phone ? <a href={`tel:${p.phone}`}>{p.phone}</a> : empty}
            </InfoRow>
            <InfoRow label="Khu vực trực">{p.zone ? ZONE[p.zone] : 'Mọi điểm bán'}</InfoRow>
            <InfoRow label="Tên đăng nhập">
              <Typography.Text code className="num">
                {p.username}
              </Typography.Text>
            </InfoRow>
            <Typography.Paragraph type="secondary" style={{ fontSize: 12.5, margin: '10px 0 0' }}>
              Thông tin do admin nhập. Nếu sai, nhắn admin để sửa giúp bạn.
            </Typography.Paragraph>
          </>
        )}
      </Card>

      <div className="profile-actions">
        <Button size="large" onClick={() => setPwdOpen(true)}>
          Đổi mật khẩu
        </Button>
        <Button size="large" danger onClick={logout}>
          Đăng xuất
        </Button>
      </div>

      <ChangePasswordModal open={pwdOpen} onClose={() => setPwdOpen(false)} />
    </div>
  );
}
