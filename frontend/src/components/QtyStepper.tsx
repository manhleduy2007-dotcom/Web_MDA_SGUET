import { MinusOutlined, PlusOutlined } from '@ant-design/icons';
import { Button, InputNumber, Space } from 'antd';

/** Bộ chọn số lượng − n + (gọn, sắc nét, dễ bấm) */
export default function QtyStepper({
  value,
  onChange,
  min = 1,
  max,
  size = 'middle',
}: {
  value: number;
  onChange: (v: number) => void;
  min?: number;
  max?: number;
  size?: 'small' | 'middle' | 'large';
}) {
  const clamp = (v: number) => Math.max(min, max === undefined ? v : Math.min(max, v));
  return (
    <Space.Compact size={size}>
      <Button
        icon={<MinusOutlined />}
        onClick={() => onChange(clamp(value - 1))}
        disabled={value <= min}
        aria-label="Giảm"
        style={{ minWidth: 38 }}
      />
      <InputNumber
        value={value}
        min={min}
        max={max}
        controls={false}
        inputMode="numeric"
        className="num"
        style={{ width: 52, textAlign: 'center', fontWeight: 700 }}
        onChange={(v) => onChange(clamp(Number(v ?? min)))}
      />
      <Button
        icon={<PlusOutlined />}
        onClick={() => onChange(clamp(value + 1))}
        disabled={max !== undefined && value >= max}
        aria-label="Tăng"
        style={{ minWidth: 38 }}
      />
    </Space.Compact>
  );
}
