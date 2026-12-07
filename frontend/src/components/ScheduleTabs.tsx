import { CarryOutOutlined, FormOutlined, TeamOutlined } from '@ant-design/icons';
import { Badge } from 'antd';
import { useLocation, useNavigate } from 'react-router-dom';
import { useAuth } from '../hooks/auth';
import { useRounds } from '../hooks/queries';

/** 3 trang lịch gộp chung 1 mục "Lịch trực": Ca của tôi · Lịch trực mọi người · Báo lịch rảnh */
export const SCHEDULE_PATHS = ['/my-shifts', '/shifts', '/availability'];

export default function ScheduleTabs() {
  const { isAdmin } = useAuth();
  const navigate = useNavigate();
  const { pathname } = useLocation();
  const { data: rounds = [] } = useRounds(!isAdmin);
  const availPending = rounds.some((r) => !r.locked && !r.mySubmittedAt);
  if (isAdmin) return null;
  const tabs = [
    { path: '/my-shifts', icon: <CarryOutOutlined />, label: 'Ca của tôi' },
    { path: '/shifts', icon: <TeamOutlined />, label: 'Lịch trực mọi người' },
    { path: '/availability', icon: <FormOutlined />, label: 'Báo lịch rảnh', dot: availPending },
  ];
  return (
    <nav className="sched-tabs" aria-label="Lịch trực">
      {tabs.map((t) => (
        <button
          key={t.path}
          type="button"
          className={pathname === t.path ? 'on' : ''}
          aria-current={pathname === t.path ? 'page' : undefined}
          onClick={() => navigate(t.path)}
        >
          {t.icon}
          <span>{t.label}</span>
          {t.dot && <Badge status="warning" />}
        </button>
      ))}
    </nav>
  );
}
