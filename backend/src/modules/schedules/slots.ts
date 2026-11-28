import { ScheduleKind } from '../../database/entities';

export interface SlotDef {
  key: string;
  label: string;
  startTime: string;
  endTime: string;
  kind: ScheduleKind;
}

/** Khung giờ chuẩn trong 1 ngày sự kiện – dùng chung cho lịch rảnh và xếp ca */
export const SLOTS: SlotDef[] = [
  { key: 'SETUP', label: 'Setup', startTime: '07:00', endTime: '08:00', kind: ScheduleKind.SUPPORT },
  { key: 'CA1', label: 'Ca 1', startTime: '08:00', endTime: '10:00', kind: ScheduleKind.SHIFT },
  { key: 'CA2', label: 'Ca 2', startTime: '10:00', endTime: '12:00', kind: ScheduleKind.SHIFT },
  { key: 'CA3', label: 'Ca 3', startTime: '12:00', endTime: '14:00', kind: ScheduleKind.SHIFT },
  { key: 'CA4', label: 'Ca 4', startTime: '14:00', endTime: '16:00', kind: ScheduleKind.SHIFT },
  { key: 'CA5', label: 'Ca 5', startTime: '16:00', endTime: '18:00', kind: ScheduleKind.SHIFT },
  { key: 'CLEANUP', label: 'Thu dọn', startTime: '18:00', endTime: '18:30', kind: ScheduleKind.SUPPORT },
];

export const SLOT_KEYS = SLOTS.map((s) => s.key);
export const slotByKey = (key: string) => SLOTS.find((s) => s.key === key);
export const slotByStart = (start: string) => SLOTS.find((s) => s.startTime === start);
