import { ClockCircleOutlined, StarFilled } from '@ant-design/icons';
import dayjs from '../utils/dayjs';
import { useMemo } from 'react';
import { useNavigate } from 'react-router-dom';
import { useMyShifts } from '../hooks/queries';
import Snowflake from './Snowflake';

const dayWord = (date: string) => {
  const d = dayjs(date);
  if (d.isSame(dayjs(), 'day')) return 'Hôm nay';
  if (d.isSame(dayjs().add(1, 'day'), 'day')) return 'Ngày mai';
  return d.format('dddd DD/MM').replace(/^./, (c) => c.toUpperCase());
};

/** Thanh trên cùng (laptop): ca tiếp theo của tôi – bấm để mở "Ca của tôi" */
export default function NextShiftChip() {
  const navigate = useNavigate();
  const { data = [] } = useMyShifts();
  const next = useMemo(
    () =>
      data
        .filter((s) => dayjs(`${s.date} ${s.endTime}`).isAfter(dayjs()))
        .sort((a, b) => `${a.date} ${a.startTime}`.localeCompare(`${b.date} ${b.startTime}`))[0],
    [data],
  );

  if (!next) {
    return (
      <span className="next-chip quiet">
        <Snowflake size={14} color="var(--glow)" /> Thắp – Mùa Đông Ấm · cảm ơn bạn đã đồng hành cùng các em
      </span>
    );
  }
  const now = dayjs();
  const live = now.isAfter(dayjs(`${next.date} ${next.startTime}`));
  return (
    <button type="button" className="next-chip" onClick={() => navigate('/my-shifts')} aria-label="Xem ca của tôi">
      <span className="next-chip-label">{live ? 'Đang trong ca' : 'Ca tiếp theo'}</span>
      <ClockCircleOutlined aria-hidden />
      <span>
        {dayWord(next.date)} · <b>{next.label}</b> {next.startTime}–{next.endTime} · {next.warehouseName.split(' – ')[0]}
      </span>
      {next.isLead && (
        <span className="next-chip-lead">
          <StarFilled aria-hidden /> Trưởng ca
        </span>
      )}
    </button>
  );
}
