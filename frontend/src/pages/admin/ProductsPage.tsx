import { EditOutlined, PlusOutlined } from '@ant-design/icons';
import { useQueryClient } from '@tanstack/react-query';
import { App, Button, Card, Col, Form, Input, InputNumber, Modal, Row, Switch, Table, Tag, Typography } from 'antd';
import { useState } from 'react';
import { errorMessage, patch, post } from '../../api/client';
import type { Product } from '../../api/types';
import { useProducts } from '../../hooks/queries';
import { money, moneyInput } from '../../utils/format';

export default function ProductsPage() {
  const { message } = App.useApp();
  const qc = useQueryClient();
  const { data = [], isLoading } = useProducts(false);
  const [editing, setEditing] = useState<Product | 'new' | null>(null);
  const [busy, setBusy] = useState(false);
  const [form] = Form.useForm();

  const openForm = (p: Product | 'new') => {
    setEditing(p);
    form.setFieldsValue(p === 'new' ? { unit: 'cái', costPrice: 0, lowStockThreshold: 5, sortOrder: 0, isActive: true } : p);
  };

  const save = async () => {
    const v = await form.validateFields();
    const body = { ...v, imageUrl: v.imageUrl?.trim() || undefined };
    setBusy(true);
    try {
      if (editing === 'new') await post('/products', body);
      else await patch(`/products/${(editing as Product).id}`, { ...body, sku: undefined });
      message.success('Đã lưu');
      setEditing(null);
      qc.invalidateQueries({ queryKey: ['products'] });
      qc.invalidateQueries({ queryKey: ['stocks'] });
    } catch (e) {
      message.error(errorMessage(e));
    } finally {
      setBusy(false);
    }
  };

  return (
    <>
      <Row justify="space-between" align="middle" style={{ marginBottom: 16 }}>
        <Typography.Title level={4} style={{ margin: 0 }}>
          Mặt hàng
        </Typography.Title>
        <Button type="primary" icon={<PlusOutlined />} onClick={() => openForm('new')}>
          Thêm mặt hàng
        </Button>
      </Row>
      <Card>
        <Table<Product>
          rowKey="id"
          loading={isLoading}
          dataSource={data}
          pagination={false}
          scroll={{ x: 800 }}
          columns={[
            { title: 'Mã', dataIndex: 'sku', render: (v) => <Typography.Text code>{v}</Typography.Text> },
            { title: 'Tên', dataIndex: 'name' },
            { title: 'ĐVT', dataIndex: 'unit' },
            { title: 'Giá bán', dataIndex: 'price', align: 'right', render: money },
            { title: 'Giá vốn', dataIndex: 'costPrice', align: 'right', render: money },
            { title: 'Lãi/sp', key: 'margin', align: 'right', render: (_, p) => money(p.price - p.costPrice) },
            { title: 'Cảnh báo ≤', dataIndex: 'lowStockThreshold', align: 'right' },
            { title: 'Trạng thái', dataIndex: 'isActive', render: (v) => (v ? <Tag color="green">Đang bán</Tag> : <Tag>Ngừng</Tag>) },
            { title: '', key: 'e', render: (_, p) => <Button size="small" icon={<EditOutlined />} onClick={() => openForm(p)} /> },
          ]}
        />
      </Card>
      <Modal
        title={editing === 'new' ? 'Thêm mặt hàng' : 'Sửa mặt hàng'}
        open={!!editing}
        onCancel={() => setEditing(null)}
        onOk={save}
        okText="Lưu"
        confirmLoading={busy}
        forceRender
      >
        <Form form={form} layout="vertical">
          <Row gutter={12}>
            <Col span={10}>
              <Form.Item name="sku" label="Mã hàng" rules={[{ required: true, pattern: /^[A-Za-z0-9_-]{2,40}$/, message: '2-40 ký tự: chữ, số, _ -' }]}>
                <Input disabled={editing !== 'new'} style={{ textTransform: 'uppercase' }} />
              </Form.Item>
            </Col>
            <Col span={14}>
              <Form.Item name="name" label="Tên" rules={[{ required: true, min: 2 }]}>
                <Input maxLength={160} />
              </Form.Item>
            </Col>
            <Col span={8}>
              <Form.Item name="unit" label="Đơn vị">
                <Input maxLength={20} />
              </Form.Item>
            </Col>
            <Col span={8}>
              <Form.Item name="price" label="Giá bán" rules={[{ required: true }]}>
                <InputNumber style={{ width: '100%' }} min={0} {...moneyInput} />
              </Form.Item>
            </Col>
            <Col span={8}>
              <Form.Item name="costPrice" label="Giá vốn">
                <InputNumber style={{ width: '100%' }} min={0} {...moneyInput} />
              </Form.Item>
            </Col>
            <Col span={8}>
              <Form.Item name="lowStockThreshold" label="Cảnh báo khi ≤">
                <InputNumber style={{ width: '100%' }} min={0} />
              </Form.Item>
            </Col>
            <Col span={8}>
              <Form.Item name="sortOrder" label="Thứ tự hiển thị">
                <InputNumber style={{ width: '100%' }} />
              </Form.Item>
            </Col>
            <Col span={8}>
              <Form.Item name="isActive" label="Đang bán" valuePropName="checked">
                <Switch />
              </Form.Item>
            </Col>
            <Col span={24}>
              <Form.Item name="imageUrl" label="Link ảnh (tuỳ chọn)" rules={[{ type: 'url', message: 'Link không hợp lệ' }]}>
                <Input placeholder="https://..." />
              </Form.Item>
            </Col>
          </Row>
        </Form>
      </Modal>
    </>
  );
}
