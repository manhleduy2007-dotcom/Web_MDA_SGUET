import { MinusOutlined, PlusOutlined } from '@ant-design/icons';
import { Button, InputNumber, Space } from 'antd';

/** Bộ chọn số lượng − n + (nút to, dễ bấm trên điện thoại) */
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
    <Space.Compact size={size} className="qty-stepper">
      <Button icon={<MinusOutlined />} onClick={() => onChange(clamp(value - 1))} disabled={value <= min} aria-label="Giảm" />
      <InputNumber
        value={value}
        min={min}
        max={max}
        controls={false}
        inputMode="numeric"
        style={{ width: 48, textAlign: 'center' }}
        onChange={(v) => onChange(clamp(Number(v ?? min)))}
      />
      <Button icon={<PlusOutlined />} onClick={() => onChange(clamp(value + 1))} disabled={max !== undefined && value >= max} aria-label="Tăng" />
    </Space.Compact>
  );
}
