import { ClockCircleOutlined, EnvironmentOutlined, LoginOutlined, StarFilled, TeamOutlined } from '@ant-design/icons';
import { Button, Modal } from 'antd';
import { useEffect, useState } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import { useAuth } from '../hooks/auth';
import { minutesLeft, pendingCheckIn, useCheckIn } from '../hooks/duty';
import { useMyDuty } from '../hooks/queries';

const KEY = 'duty-dismissed';
const readDismissed = (): number[] => {
  try {
    return JSON.parse(sessionStorage.getItem(KEY) ?? '[]');
  } catch {
    return [];
  }
};

/**
 * Thẻ thông báo to "Đã đến ca trực của bạn" — hiện khi nhân sự đăng nhập / đang dùng web
 * và tới giờ ca (từ 10 phút trước giờ bắt đầu). "Vào ca" để điểm danh – bán hàng thì ai cùng khu cũng bán được.
 */
export default function DutyGate() {
  const { isAdmin } = useAuth();
  const navigate = useNavigate();
  const { pathname } = useLocation();
  const { data = [] } = useMyDuty(!isAdmin);
  const { checkIn, busyId } = useCheckIn();
  const [dismissed, setDismissed] = useState<number[]>(readDismissed);
  const [, tick] = useState(0);

  useEffect(() => {
    const t = setInterval(() => tick((n) => n + 1), 30_000);
    return () => clearInterval(t);
  }, []);

  const item = isAdmin ? undefined : pendingCheckIn(data);
  // Trang bán hàng đã có nút "Vào ca" riêng — "Để sau" thì không làm phiền lại trong phiên này
  // Đang đọc Hướng dẫn (lần đầu đăng nhập) → để yên, đọc xong sang trang khác thì mới nhắc
  const open = !!item && !dismissed.includes(item.scheduleId) && pathname !== '/huong-dan';

  const later = () => {
    if (!item) return;
    const next = [...dismissed, item.scheduleId];
    setDismissed(next);
    try {
      sessionStorage.setItem(KEY, JSON.stringify(next));
    } catch {
      /* ignore */
    }
  };

  const go = async () => {
    if (!item) return;
    const r = await checkIn(item.scheduleId);
    if (r && pathname !== '/sell') navigate('/sell');
  };

  if (!item) return null;
  const started = minutesLeft(item.startsAt) === 0;
  const others = item.memberNames.filter((n) => n !== item.leadName);

  return (
    <Modal open={open} footer={null} closable={false} centered width={440} className="duty-gate" maskClosable={false}>
      <div className="duty-gate-body">
        <div className="duty-gate-icon" aria-hidden>
          <ClockCircleOutlined />
        </div>
        <h2>{started ? 'Đã đến ca trực của bạn!' : 'Sắp đến ca trực của bạn'}</h2>
        <p className="duty-gate-sub">
          {started
            ? 'Bấm "Vào ca" để điểm danh có mặt.'
            : `Ca bắt đầu sau ${minutesLeft(item.startsAt)} phút — bạn có thể vào ca ngay.`}
        </p>
        <div className="duty-gate-card">
          <div className="duty-gate-title">
            {item.label} · {item.startTime}–{item.endTime}
            {item.isLead && (
              <span className="duty-gate-lead">
                <StarFilled /> Trưởng ca
              </span>
            )}
          </div>
          <div>
            <EnvironmentOutlined /> {item.warehouse.name}
          </div>
          {(item.leadName || others.length > 0) && (
            <div>
              <TeamOutlined /> {[item.leadName && `${item.leadName} (TC)`, ...others].filter(Boolean).join(', ')}
            </div>
          )}
        </div>
        <Button
          type="primary"
          size="large"
          block
          icon={<LoginOutlined />}
          loading={busyId === item.scheduleId}
          onClick={go}
        >
          Vào ca (điểm danh)
        </Button>
        <Button type="text" block onClick={later} style={{ marginTop: 6 }}>
          Để sau
        </Button>
        <p className="duty-gate-note">
          Vào ca xong, bày / mang hàng lên bàn thì ghi số ở <b>Kiểm hàng</b> – còn lại web tự tính. Ca tự kết thúc theo giờ; đơn bán ra tự tính vào ca đúng khung giờ.
        </p>
      </div>
    </Modal>
  );
}
