import { PlusOutlined } from '@ant-design/icons';
import { useQueryClient } from '@tanstack/react-query';
import { App, Button, Card, Form, Input, Modal, Select, Switch, Table, Tag, Typography } from 'antd';
import { useState } from 'react';
import { errorMessage, patch, post } from '../../api/client';
import type { Warehouse } from '../../api/types';
import { useWarehouses } from '../../hooks/queries';

export default function WarehousesPage() {
  const { message } = App.useApp();
  const qc = useQueryClient();
  const { data = [], isLoading } = useWarehouses(false);
  const [editing, setEditing] = useState<Warehouse | 'new' | null>(null);
  const [busy, setBusy] = useState(false);
  const [form] = Form.useForm();

  const openForm = (w: Warehouse | 'new') => {
    setEditing(w);
    form.setFieldsValue(w === 'new' ? { isSalesPoint: true, isActive: true, code: '', name: '', address: '', zone: 'CITY' } : w);
  };

  const save = async () => {
    const v = await form.validateFields();
    setBusy(true);
    try {
      if (editing === 'new') await post('/warehouses', v);
      else await patch(`/warehouses/${(editing as Warehouse).id}`, v);
      message.success('Đã lưu');
      setEditing(null);
      qc.invalidateQueries({ queryKey: ['warehouses'] });
      qc.invalidateQueries({ queryKey: ['stocks'] });
    } catch (e) {
      message.error(errorMessage(e));
    } finally {
      setBusy(false);
    }
  };

  return (
    <>
      <div className="page-header">
        <h1 className="page-title">Kho / điểm bán</h1>
        <Button type="primary" icon={<PlusOutlined />} onClick={() => openForm('new')}>
          Thêm kho
        </Button>
      </div>
      <Card>
        <Table<Warehouse>
          rowKey="id"
          loading={isLoading}
          dataSource={data}
          pagination={false}
          scroll={{ x: 600 }}
          columns={[
            { title: 'Mã', dataIndex: 'code', render: (v) => <Typography.Text code className="num">{v}</Typography.Text> },
            { title: 'Tên', dataIndex: 'name', render: (v: string) => <b>{v}</b> },
            {
              title: 'Địa chỉ',
              dataIndex: 'address',
              render: (v: string | null) => v || <span style={{ color: 'var(--text-faint)' }}>—</span>,
            },
            {
              title: 'Loại',
              dataIndex: 'isSalesPoint',
              render: (v) => (v ? <Tag color="blue">Điểm bán</Tag> : <Tag>Kho chứa</Tag>),
            },
            {
              title: 'Khu vực',
              dataIndex: 'zone',
              render: (v) => (v === 'HOA_LAC' ? <Tag color="gold">Hoà Lạc</Tag> : <Tag color="cyan">Nội thành</Tag>),
            },
            {
              title: 'Trạng thái',
              dataIndex: 'isActive',
              render: (v) => (v ? <Tag color="green">Hoạt động</Tag> : <Tag>Ngừng</Tag>),
            },
            {
              title: '',
              key: 'e',
              render: (_, w) => (
                <Button size="small" onClick={() => openForm(w)}>
                  Sửa
                </Button>
              ),
            },
          ]}
        />
      </Card>
      <Modal
        title={editing === 'new' ? 'Thêm kho' : 'Sửa kho'}
        open={!!editing}
        onCancel={() => setEditing(null)}
        onOk={save}
        okText="Lưu"
        confirmLoading={busy}
        forceRender
      >
        <Form form={form} layout="vertical">
          <Form.Item
            name="code"
            label="Mã"
            rules={[{ required: true, pattern: /^[A-Za-z0-9_-]{2,30}$/, message: '2-30 ký tự: chữ, số, _ -' }]}
          >
            <Input style={{ textTransform: 'uppercase' }} />
          </Form.Item>
          <Form.Item name="name" label="Tên" rules={[{ required: true, min: 2 }]}>
            <Input maxLength={120} />
          </Form.Item>
          <Form.Item name="address" label="Địa chỉ / vị trí">
            <Input maxLength={255} />
          </Form.Item>
          <Form.Item name="zone" label="Khu vực" extra="Quyết định nhân sự khoá nào được xếp trực ở đây">
            <Select
              options={[
                { value: 'CITY', label: 'Nội thành (G3 · GD4 · Xuân Thuỷ)' },
                { value: 'HOA_LAC', label: 'Hoà Lạc' },
              ]}
            />
          </Form.Item>
          <Form.Item name="isSalesPoint" label="Là điểm bán (mở ca trực được)" valuePropName="checked">
            <Switch />
          </Form.Item>
          <Form.Item name="isActive" label="Hoạt động" valuePropName="checked">
            <Switch />
          </Form.Item>
        </Form>
      </Modal>
    </>
  );
}
