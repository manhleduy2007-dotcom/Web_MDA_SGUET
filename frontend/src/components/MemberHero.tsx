import { ClockCircleOutlined, EnvironmentOutlined, FormOutlined, LoginOutlined, ScheduleOutlined, StarFilled } from '@ant-design/icons';
import { Button } from 'antd';
import dayjs from '../utils/dayjs';
import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import type { MyShift, Round } from '../api/types';
import { pendingCheckIn, useCheckIn } from '../hooks/duty';
import { useMyDuty } from '../hooks/queries';

/** "còn 2 ngày" / "còn 3 giờ 20 phút" / "đang diễn ra" */
function until(s: MyShift) {
  const start = dayjs(`${s.date} ${s.startTime}`);
  const end = dayjs(`${s.date} ${s.endTime}`);
  const now = dayjs();
  if (now.isAfter(start) && now.isBefore(end)) return 'Đang diễn ra';
  const mins = start.diff(now, 'minute');
  if (mins < 60) return `Còn ${Math.max(mins, 1)} phút`;
  if (mins < 24 * 60) return `Còn ${Math.floor(mins / 60)} giờ ${mins % 60 ? `${mins % 60} phút` : ''}`.trim();
  return `Còn ${start.startOf('day').diff(now.startOf('day'), 'day')} ngày`;
}

const whenLabel = (s: MyShift) => {
  const d = dayjs(s.date);
  if (d.isSame(dayjs(), 'day')) return 'Hôm nay';
  if (d.isSame(dayjs().add(1, 'day'), 'day')) return 'Ngày mai';
  return d.format('dddd DD/MM').replace(/^./, (c) => c.toUpperCase());
};

/** Hiệu ứng vào chỉ chạy lần đầu mở trang trong phiên – quay lại tab này không chạy lại */
let entered = false;

/**
 * Đầu trang "Ca của tôi": lời chào + ca tiếp theo + việc cần làm ngay, trên ảnh các em nhỏ.
 * Chữ nằm trên lớp phủ tối (≥ 4.5:1); ảnh là nền trang trí.
 */
export default function MemberHero({
  fullName,
  next,
  upcomingCount,
  pendingRound,
}: {
  fullName?: string;
  next?: MyShift;
  upcomingCount: number;
  pendingRound?: Round;
}) {
  const navigate = useNavigate();
  const { data: duty = [] } = useMyDuty();
  const { checkIn, busyId } = useCheckIn();
  const pending = pendingCheckIn(duty);
  const [enter] = useState(() => {
    const first = !entered;
    entered = true;
    return first;
  });
  const firstName = fullName?.trim().split(/\s+/).pop() ?? '';
  const today = next && dayjs(next.date).isSame(dayjs(), 'day');

  return (
    <section className={`member-hero${enter ? ' m-enter' : ''}`} aria-label="Ca tiếp theo của bạn">
      <div className="member-hero-photo" aria-hidden="true" />
      <div className="member-hero-inner">
        <div className="member-hero-eyebrow">Ca của tôi</div>
        <h1 className="member-hero-title">Chào {firstName},</h1>
        {next ? (
          <>
            <p className="member-hero-lead">
              {whenLabel(next)} bạn trực <b>{next.label}</b> · {next.startTime}–{next.endTime}
            </p>
            <div className="member-hero-meta">
              <span>
                <EnvironmentOutlined aria-hidden /> {next.warehouseName.split(' – ')[0]}
              </span>
              <span className="member-hero-pill">
                <ClockCircleOutlined aria-hidden /> {until(next)}
              </span>
              {next.isLead && (
                <span className="member-hero-pill glow">
                  <StarFilled aria-hidden /> Trưởng ca
                </span>
              )}
            </div>
          </>
        ) : (
          <p className="member-hero-lead">Bạn chưa có ca nào sắp tới. Cảm ơn bạn đã đồng hành cùng các em!</p>
        )}
        <div className="member-hero-actions">
          {pending ? (
            <Button
              type="primary"
              size="large"
              icon={<LoginOutlined />}
              loading={busyId === pending.scheduleId}
              onClick={async () => (await checkIn(pending.scheduleId)) && navigate('/sell')}
            >
              Vào ca
            </Button>
          ) : (
            today &&
            next?.kind !== 'SUPPORT' && (
              <Button type="primary" size="large" icon={<ScheduleOutlined />} onClick={() => navigate('/shifts')}>
                Lịch trực hôm nay
              </Button>
            )
          )}
          {pendingRound && (
            <Button size="large" className="btn-glow" icon={<FormOutlined />} onClick={() => navigate('/availability')}>
              Báo lịch rảnh
            </Button>
          )}
          {upcomingCount > 1 && <span className="member-hero-count">{upcomingCount} ca sắp tới</span>}
        </div>
      </div>
    </section>
  );
}
