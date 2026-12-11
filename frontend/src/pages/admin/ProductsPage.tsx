import { DeleteOutlined, EditOutlined, PlusOutlined, UploadOutlined } from '@ant-design/icons';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { App, AutoComplete, Button, Card, Col, Form, Input, InputNumber, Modal, Popconfirm, Row, Space, Switch, Tag, Typography } from 'antd';
import { useRef, useState } from 'react';
import { del, errorMessage, get, patch, post } from '../../api/client';
import type { Product } from '../../api/types';
import ResponsiveTable from '../../components/ResponsiveTable';
import { useProducts } from '../../hooks/queries';
import { fileUrl, uploadImage } from '../../utils/files';
import { money, moneyInput } from '../../utils/format';

export default function ProductsPage() {
  const { message } = App.useApp();
  const qc = useQueryClient();

  const removeProduct = async (id: number) => {
    try {
      const r = await del<{ mode: 'deleted' | 'archived' }>(`/products/${id}`);
      message.success(r.mode === 'deleted' ? 'Đã xoá mặt hàng' : 'Đã xoá (ẩn) mặt hàng – lịch sử bán vẫn giữ');
      qc.invalidateQueries({ queryKey: ['products'] });
      qc.invalidateQueries({ queryKey: ['stocks'] });
    } catch (e) {
      message.error(errorMessage(e));
    }
  };
  const { data = [], isLoading } = useProducts(false);
  const [editing, setEditing] = useState<Product | 'new' | null>(null);
  const [busy, setBusy] = useState(false);
  const [form] = Form.useForm();
  const [uploadingId, setUploadingId] = useState<number | null>(null);
  const fileRef = useRef<HTMLInputElement>(null);
  const uploadTarget = useRef<number | null>(null);
  const { data: categories = [] } = useQuery({ queryKey: ['products', 'categories'], queryFn: () => get<string[]>('/products/categories') });

  const imageButton = (p: Product) => (
    <Button type="text" style={{ padding: 0, height: 48 }} loading={uploadingId === p.id} onClick={() => pickImage(p.id)} aria-label={`Đổi ảnh ${p.name}`}>
      {p.imageUrl ? (
        <img src={fileUrl(p.imageUrl)} alt="" style={{ width: 48, height: 48, objectFit: 'cover', borderRadius: 8 }} />
      ) : (
        <div style={{ width: 48, height: 48, borderRadius: 8, border: '1px dashed #ccc', display: 'grid', placeItems: 'center', color: 'var(--text-muted)' }}>
          <UploadOutlined />
        </div>
      )}
    </Button>
  );

  const pickImage = (id: number) => {
    uploadTarget.current = id;
    fileRef.current?.click();
  };
  const onImage = async (file?: File) => {
    const id = uploadTarget.current;
    if (!file || !id) return;
    setUploadingId(id);
    try {
      await uploadImage(`/products/${id}/image`, file);
      message.success('Đã cập nhật ảnh');
      qc.invalidateQueries({ queryKey: ['products'] });
      qc.invalidateQueries({ queryKey: ['stocks'] });
    } catch (e) {
      message.error(errorMessage(e));
    } finally {
      setUploadingId(null);
      if (fileRef.current) fileRef.current.value = '';
    }
  };

  const openForm = (p: Product | 'new') => {
    setEditing(p);
    form.setFieldsValue(p === 'new' ? { unit: 'cái', costPrice: 0, lowStockThreshold: 5, sortOrder: 0, isActive: true } : p);
  };

  const save = async () => {
    const v = await form.validateFields();
    const body = { ...v, category: v.category?.trim() || null };
    setBusy(true);
    try {
      if (editing === 'new') await post('/products', body);
      else await patch(`/products/${(editing as Product).id}`, { ...body, sku: undefined });
      qc.invalidateQueries({ queryKey: ['products', 'categories'] });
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
      <input ref={fileRef} type="file" accept="image/*" style={{ display: "none" }} onChange={(e) => onImage(e.target.files?.[0])} />
      <Card>
        <ResponsiveTable<Product>
          renderCard={(p) => (
            <div style={{ display: 'flex', gap: 12, alignItems: 'center' }}>
              {imageButton(p)}
              <div style={{ flex: 1, minWidth: 0 }}>
                <div className="m-card-head" style={{ marginBottom: 2 }}>
                  <b>{p.name}</b>
                  {p.isActive ? <Tag color="green">Đang bán</Tag> : <Tag>Ngừng</Tag>}
                </div>
                <div style={{ color: 'var(--text-muted)', fontSize: 13 }}>
                  {p.category ?? 'Chưa phân loại'} · {p.unit}
                </div>
                <div className="m-card-head" style={{ marginTop: 6, marginBottom: 0, alignItems: 'center' }}>
                  {p.price > 0 ? (
                    <b style={{ color: 'var(--brand)' }}>{money(p.price)}</b>
                  ) : (
                    <span style={{ color: 'var(--warn)', fontWeight: 600 }}>Chưa có giá</span>
                  )}
                  <Button icon={<EditOutlined />} onClick={() => openForm(p)}>
                    Sửa
                  </Button>
                </div>
              </div>
            </div>
          )}
          rowKey="id"
          loading={isLoading}
          dataSource={data}
          pagination={false}
          scroll={{ x: 800 }}
          columns={[
            {
              title: 'Ảnh',
              dataIndex: 'imageUrl',
              width: 70,
              render: (_: string | null, p) => imageButton(p),
            },
            { title: 'Mã', dataIndex: 'sku', render: (v) => <Typography.Text code>{v}</Typography.Text> },
            { title: 'Tên', dataIndex: 'name' },
            { title: 'Danh mục', dataIndex: 'category', render: (v) => (v ? <Tag>{v}</Tag> : '—') },
            { title: 'ĐVT', dataIndex: 'unit' },
            { title: 'Giá bán', dataIndex: 'price', align: 'right', render: money },
            { title: 'Giá vốn', dataIndex: 'costPrice', align: 'right', render: money },
            { title: 'Lãi/sp', key: 'margin', align: 'right', render: (_, p) => money(p.price - p.costPrice) },
            { title: 'Cảnh báo ≤', dataIndex: 'lowStockThreshold', align: 'right' },
            { title: 'Trạng thái', dataIndex: 'isActive', render: (v) => (v ? <Tag color="green">Đang bán</Tag> : <Tag>Ngừng</Tag>) },
            {
              title: '',
              key: 'e',
              render: (_, p) => (
                <Space size={4}>
                  <Button size="small" icon={<EditOutlined />} onClick={() => openForm(p)} />
                  <Popconfirm
                    title={`Xoá "${p.name}"?`}
                    description="Đã từng bán / nhập kho thì mặt hàng bị ẩn hẳn, đơn cũ vẫn giữ tên & giá. Không hoàn tác được."
                    okText="Xoá"
                    okButtonProps={{ danger: true }}
                    cancelText="Huỷ"
                    onConfirm={() => removeProduct(p.id)}
                  >
                    <Button size="small" danger icon={<DeleteOutlined />} aria-label="Xoá mặt hàng" />
                  </Popconfirm>
                </Space>
              ),
            },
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
            <Col span={24}>
              <Form.Item name="category" label="Danh mục (hiện ở màn bán hàng)">
                <AutoComplete
                  options={categories.map((c) => ({ value: c }))}
                  placeholder="VD: Đồ ăn, Đồ uống, Phụ kiện"
                  filterOption={(input, opt) => (opt?.value ?? '').toLowerCase().includes(input.toLowerCase())}
                  allowClear
                />
              </Form.Item>
            </Col>
            <Col span={8}>
              <Form.Item name="unit" label="Đơn vị">
                <Input maxLength={20} />
              </Form.Item>
            </Col>
            <Col span={8}>
              <Form.Item name="price" label="Giá bán" rules={[{ required: true }]}>
                <InputNumber inputMode="numeric" style={{ width: '100%' }} min={0} {...moneyInput} />
              </Form.Item>
            </Col>
            <Col span={8}>
              <Form.Item name="costPrice" label="Giá vốn">
                <InputNumber inputMode="numeric" style={{ width: '100%' }} min={0} {...moneyInput} />
              </Form.Item>
            </Col>
            <Col span={8}>
              <Form.Item name="lowStockThreshold" label="Cảnh báo khi ≤">
                <InputNumber inputMode="numeric" style={{ width: '100%' }} min={0} />
              </Form.Item>
            </Col>
            <Col span={8}>
              <Form.Item name="sortOrder" label="Thứ tự hiển thị">
                <InputNumber inputMode="numeric" style={{ width: '100%' }} />
              </Form.Item>
            </Col>
            <Col span={8}>
              <Form.Item name="isActive" label="Đang bán" valuePropName="checked">
                <Switch />
              </Form.Item>
            </Col>
            <Col span={24}>
              <Space>
                <Typography.Text type="secondary">Ảnh sản phẩm:</Typography.Text>
                {editing && editing !== 'new' ? (
                  <Button size="small" icon={<UploadOutlined />} loading={uploadingId === editing.id} onClick={() => pickImage(editing.id)}>
                    {editing.imageUrl ? 'Đổi ảnh' : 'Tải ảnh lên'}
                  </Button>
                ) : (
                  <Typography.Text type="secondary">lưu xong rồi bấm vào ô ảnh trong bảng để tải lên</Typography.Text>
                )}
              </Space>
            </Col>
          </Row>
        </Form>
      </Modal>
    </>
  );
}
