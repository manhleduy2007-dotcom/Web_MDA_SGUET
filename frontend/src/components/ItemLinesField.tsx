import { DeleteOutlined, PlusOutlined } from '@ant-design/icons';
import { Button, Form, InputNumber, Select, Space } from 'antd';
import type { Product } from '../api/types';
import { moneyInput } from '../utils/format';

interface Props {
  name: string;
  products: Product[];
  /** Tồn kho khả dụng để hiển thị gợi ý (productId → qty) */
  available?: Map<number, number>;
  withCost?: boolean;
  /** Cho phép số âm (điều chỉnh giảm) */
  signed?: boolean;
  qtyField?: string;
}

/** Danh sách dòng mặt hàng + số lượng dùng chung cho nhập / chuyển / điều chỉnh kho */
export default function ItemLinesField({ name, products, available, withCost, signed, qtyField = 'quantity' }: Props) {
  return (
    <Form.List
      name={name}
      initialValue={[{}]}
      rules={[{ validator: async (_, v) => (!v?.length ? Promise.reject(new Error('Thêm ít nhất 1 mặt hàng')) : undefined) }]}
    >
      {(fields, { add, remove }, { errors }) => (
        <>
          {fields.map(({ key, name: idx }) => (
            <Space key={key} align="baseline" wrap style={{ display: 'flex', marginBottom: 4 }}>
              <Form.Item name={[idx, 'productId']} rules={[{ required: true, message: 'Chọn hàng' }]} style={{ minWidth: 220 }}>
                <Select
                  showSearch
                  optionFilterProp="label"
                  placeholder="Mặt hàng"
                  options={products.map((p) => ({
                    value: p.id,
                    label: available ? `${p.name} (còn ${available.get(p.id) ?? 0})` : p.name,
                  }))}
                />
              </Form.Item>
              <Form.Item
                name={[idx, qtyField]}
                rules={[
                  { required: true, message: 'Nhập SL' },
                  { validator: async (_, v) => (v === 0 ? Promise.reject(new Error('Khác 0')) : undefined) },
                ]}
              >
                <InputNumber placeholder={signed ? '+/- SL' : 'SL'} min={signed ? undefined : 1} style={{ width: 100 }} inputMode="numeric" />
              </Form.Item>
              {withCost && (
                <Form.Item name={[idx, 'unitCost']}>
                  <InputNumber inputMode="numeric" placeholder="Giá nhập" min={0} style={{ width: 130 }} {...moneyInput} />
                </Form.Item>
              )}
              {fields.length > 1 && (
                <Button
                  type="text"
                  danger
                  icon={<DeleteOutlined />}
                  onClick={() => remove(idx)}
                  aria-label="Xoá dòng mặt hàng"
                />
              )}
            </Space>
          ))}
          <Button type="dashed" onClick={() => add({})} icon={<PlusOutlined />} block>
            Thêm mặt hàng
          </Button>
          <Form.ErrorList errors={errors} />
        </>
      )}
    </Form.List>
  );
}
