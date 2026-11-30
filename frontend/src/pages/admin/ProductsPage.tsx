import { PlusOutlined, SearchOutlined } from '@ant-design/icons';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { Alert, App, AutoComplete, Button, Card, Col, Form, Input, InputNumber, Modal, Row, Space, Spin, Switch, Table, Tag, Typography } from 'antd';
import { useRef, useState } from 'react';
import { errorMessage, get, patch, post } from '../../api/client';
import type { Product } from '../../api/types';
import { useProducts } from '../../hooks/queries';
import { fileUrl, uploadImage } from '../../utils/files';
import { money, moneyInput } from '../../utils/format';

interface OnlineImg {
  title: string;
  thumbUrl: string;
  url: string;
  source: 'Openverse' | 'Wikimedia';
}

function ProductThumb({ name, imageUrl, size = 48 }: { name: string; imageUrl?: string | null; size?: number }) {
  const [brokenSrc, setBrokenSrc] = useState<string | null>(null);
  const src = imageUrl?.trim() ? fileUrl(imageUrl.trim()) : undefined;
  const showImg = !!src && brokenSrc !== src;

  if (showImg) {
    return (
      <img
        src={src}
        alt=""
        onError={() => setBrokenSrc(src)}
        style={{
          width: size,
          height: size,
          objectFit: 'cover',
          borderRadius: 'var(--radius)',
          border: '1px solid var(--border-subtle)',
          background: 'var(--surface-subtle)',
          display: 'block',
          flexShrink: 0,
        }}
      />
    );
  }

  return (
    <span
      className="font-display"
      style={{
        width: size,
        height: size,
        borderRadius: 'var(--radius)',
        border: '1px solid var(--cyan-border)',
        background: 'var(--cyan-bg)',
        color: 'var(--info)',
        display: 'grid',
        placeItems: 'center',
        fontWeight: 700,
        fontSize: Math.max(14, Math.round(size * 0.34)),
        flexShrink: 0,
      }}
    >
      {(name || '?').trim().charAt(0).toUpperCase() || '?'}
    </span>
  );
}

export default function ProductsPage() {
  const { message } = App.useApp();
  const qc = useQueryClient();
  const { data = [], isLoading } = useProducts(false);
  const [editing, setEditing] = useState<Product | 'new' | null>(null);
  const [busy, setBusy] = useState(false);
  const [form] = Form.useForm();
  const [uploadingId, setUploadingId] = useState<number | null>(null);
  const fileRef = useRef<HTMLInputElement>(null);
  const uploadTarget = useRef<number | null>(null);

  const [imgSearch, setImgSearch] = useState('');
  const [imgLoading, setImgLoading] = useState(false);
  const [imgResults, setImgResults] = useState<OnlineImg[]>([]);
  const [imgSearched, setImgSearched] = useState(false);
  const [imgError, setImgError] = useState<string | null>(null);

  const watchedImageUrl: string | undefined = Form.useWatch('imageUrl', form);
  const watchedName: string | undefined = Form.useWatch('name', form);

  const { data: categories = [] } = useQuery({
    queryKey: ['products', 'categories'],
    queryFn: () => get<string[]>('/products/categories'),
  });

  const pickImage = (id: number) => {
    uploadTarget.current = id;
    fileRef.current?.click();
  };

  const onImage = async (file?: File) => {
    const id = uploadTarget.current;
    if (!file || !id) return;
    setUploadingId(id);
    try {
      const res = await uploadImage<{ imageUrl?: string }>(`/products/${id}/image`, file);
      if (res && typeof res === 'object' && 'imageUrl' in res && res.imageUrl) {
        if (editing && editing !== 'new' && editing.id === id) {
          form.setFieldValue('imageUrl', res.imageUrl);
          setEditing({ ...editing, imageUrl: res.imageUrl });
        }
      }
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
    setImgResults([]);
    setImgSearched(false);
    setImgError(null);
    setImgSearch(p === 'new' ? '' : p.name);
    form.resetFields();
    form.setFieldsValue(
      p === 'new'
        ? {
            sku: '',
            name: '',
            category: undefined,
            unit: 'cái',
            costPrice: 0,
            lowStockThreshold: 5,
            sortOrder: 0,
            isActive: true,
            imageUrl: '',
          }
        : {
            sku: p.sku,
            name: p.name,
            category: p.category,
            unit: p.unit,
            price: p.price,
            costPrice: p.costPrice,
            lowStockThreshold: p.lowStockThreshold,
            sortOrder: p.sortOrder,
            isActive: p.isActive,
            imageUrl: p.imageUrl ?? '',
          },
    );
  };

  const searchOnlineImages = async (keyword?: string) => {
    const q = (keyword ?? imgSearch).trim();
    if (!q) {
      setImgError('Nhập từ khoá (VD: khăn len, popcorn, trà ô long) để tìm ảnh');
      return;
    }
    setImgLoading(true);
    setImgError(null);
    setImgSearched(true);
    try {
      const rows = await get<OnlineImg[]>('/products/image-search', { q });
      setImgResults(rows);
    } catch (e) {
      setImgResults([]);
      setImgError(errorMessage(e));
    } finally {
      setImgLoading(false);
    }
  };

  const save = async () => {
    const v = await form.validateFields();
    const body = {
      ...v,
      category: v.category?.trim() || null,
      imageUrl: v.imageUrl?.trim() || null,
    };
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
      <div className="page-header">
        <h1 className="page-title">Mặt hàng</h1>
        <Button type="primary" icon={<PlusOutlined />} onClick={() => openForm('new')}>
          Thêm mặt hàng
        </Button>
      </div>
      <input ref={fileRef} type="file" accept="image/*" style={{ display: 'none' }} onChange={(e) => onImage(e.target.files?.[0])} />
      <Card>
        <Table<Product>
          rowKey="id"
          loading={isLoading}
          dataSource={data}
          pagination={false}
          scroll={{ x: 900 }}
          columns={[
            {
              title: 'Ảnh',
              dataIndex: 'imageUrl',
              width: 56,
              render: (v: string | null, p) => (
                <button
                  type="button"
                  onClick={() => pickImage(p.id)}
                  disabled={uploadingId === p.id}
                  aria-label="Đổi ảnh"
                  title="Bấm để tải / đổi ảnh từ máy"
                  style={{
                    padding: 0,
                    border: 0,
                    background: 'transparent',
                    cursor: uploadingId === p.id ? 'wait' : 'pointer',
                    display: 'block',
                  }}
                >
                  {uploadingId === p.id ? (
                    <span
                      style={{
                        width: 48,
                        height: 48,
                        borderRadius: 'var(--radius)',
                        border: '1px solid var(--border-subtle)',
                        background: 'var(--surface-subtle)',
                        display: 'grid',
                        placeItems: 'center',
                      }}
                    >
                      <Spin size="small" />
                    </span>
                  ) : (
                    <ProductThumb name={p.name} imageUrl={v} size={48} />
                  )}
                </button>
              ),
            },
            {
              title: 'Mã',
              dataIndex: 'sku',
              width: 100,
              render: (v: string) => (
                <Typography.Text code className="num" style={{ whiteSpace: 'nowrap' }}>
                  {v}
                </Typography.Text>
              ),
            },
            { title: 'Tên', dataIndex: 'name', width: 148, render: (v: string) => <b>{v}</b> },
            { title: 'Danh mục', dataIndex: 'category', width: 84, render: (v) => (v ? <Tag>{v}</Tag> : '—') },
            { title: 'ĐVT', dataIndex: 'unit', width: 50 },
            {
              title: 'Giá bán',
              dataIndex: 'price',
              width: 78,
              align: 'right',
              render: (v: number) => (
                <b className="num font-display" style={{ color: 'var(--text)' }}>
                  {money(v)}
                </b>
              ),
            },
            {
              title: 'Giá vốn',
              dataIndex: 'costPrice',
              width: 74,
              align: 'right',
              render: (v: number) => <span className="num">{money(v)}</span>,
            },
            {
              title: 'Lãi/sp',
              key: 'margin',
              width: 68,
              align: 'right',
              render: (_, p) => <span className="num">{money(p.price - p.costPrice)}</span>,
            },
            {
              title: 'Cảnh báo ≤',
              dataIndex: 'lowStockThreshold',
              width: 94,
              align: 'right',
              render: (v: number) => <span className="num">{v}</span>,
            },
            {
              title: 'Trạng thái',
              dataIndex: 'isActive',
              width: 90,
              render: (v) => (v ? <Tag color="green">Đang bán</Tag> : <Tag>Ngừng</Tag>),
            },
            {
              title: '',
              key: 'e',
              width: 58,
              fixed: 'right',
              render: (_, p) => (
                <Button size="small" onClick={() => openForm(p)}>
                  Sửa
                </Button>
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
        width={580}
        forceRender
      >
        <Form form={form} layout="vertical">
          <Row gutter={12}>
            <Col span={10}>
              <Form.Item
                name="sku"
                label="Mã hàng"
                rules={[{ required: true, pattern: /^[A-Za-z0-9_-]{2,40}$/, message: '2-40 ký tự: chữ, số, _ -' }]}
              >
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
                <InputNumber inputMode="numeric" className="num" style={{ width: '100%' }} min={0} {...moneyInput} />
              </Form.Item>
            </Col>
            <Col span={8}>
              <Form.Item name="costPrice" label="Giá vốn">
                <InputNumber inputMode="numeric" className="num" style={{ width: '100%' }} min={0} {...moneyInput} />
              </Form.Item>
            </Col>
            <Col span={8}>
              <Form.Item name="lowStockThreshold" label="Cảnh báo khi ≤">
                <InputNumber inputMode="numeric" className="num" style={{ width: '100%' }} min={0} />
              </Form.Item>
            </Col>
            <Col span={8}>
              <Form.Item name="sortOrder" label="Thứ tự hiển thị">
                <InputNumber inputMode="numeric" className="num" style={{ width: '100%' }} />
              </Form.Item>
            </Col>
            <Col span={8}>
              <Form.Item name="isActive" label="Đang bán" valuePropName="checked">
                <Switch />
              </Form.Item>
            </Col>

            <Col span={24}>
              <div style={{ display: 'flex', alignItems: 'flex-start', gap: 12 }}>
                <div style={{ paddingTop: 26 }}>
                  <ProductThumb
                    name={watchedName || (editing && editing !== 'new' ? editing.name : '?')}
                    imageUrl={watchedImageUrl}
                    size={56}
                  />
                </div>
                <div style={{ flex: 1, minWidth: 0 }}>
                  <Form.Item
                    name="imageUrl"
                    label="Link ảnh mạng (hoặc tìm bên dưới)"
                    style={{ marginBottom: 8 }}
                    rules={[
                      {
                        validator: (_, val?: string) => {
                          const t = val?.trim();
                          if (!t) return Promise.resolve();
                          if (/^(https?:\/\/|\/api\/files\/public\/)[^\s]+$/.test(t)) return Promise.resolve();
                          return Promise.reject(new Error('Link phải bắt đầu bằng https://, http:// hoặc /api/files/public/'));
                        },
                      },
                    ]}
                  >
                    <Input allowClear placeholder="https://..." />
                  </Form.Item>
                  <Space wrap size={8}>
                    {editing && editing !== 'new' ? (
                      <Button size="small" loading={uploadingId === editing.id} onClick={() => pickImage(editing.id)}>
                        {editing.imageUrl ? 'Tải ảnh khác từ máy' : 'Tải ảnh từ máy'}
                      </Button>
                    ) : (
                      <span style={{ fontSize: 12.5, color: 'var(--text-muted)' }}>
                        Hoặc lưu xong rồi bấm vào ô ảnh trong bảng để tải ảnh từ máy.
                      </span>
                    )}
                  </Space>
                </div>
              </div>
            </Col>

            <Col span={24} style={{ marginTop: 12 }}>
              <div
                style={{
                  padding: 12,
                  borderRadius: 'var(--radius)',
                  border: '1px solid var(--border-subtle)',
                  background: 'var(--surface-tint)',
                }}
              >
                <div className="sec-label" style={{ marginBottom: 6 }}>
                  Tra cứu ảnh trên mạng
                </div>
                <Input.Search
                  value={imgSearch}
                  onChange={(e) => setImgSearch(e.target.value)}
                  onSearch={(val) => searchOnlineImages(val)}
                  enterButton="Tìm ảnh"
                  loading={imgLoading}
                  prefix={<SearchOutlined style={{ color: 'var(--text-faint)' }} />}
                  placeholder="VD: khăn len, popcorn, trà ô long"
                  allowClear
                />
                {imgError && <Alert type="error" showIcon message={imgError} style={{ marginTop: 8 }} />}
                {imgLoading && (
                  <div style={{ padding: '16px 0', textAlign: 'center', color: 'var(--text-muted)', fontSize: 13 }}>
                    <Spin size="small" /> <span style={{ marginLeft: 8 }}>Đang tìm ảnh...</span>
                  </div>
                )}
                {!imgLoading && imgSearched && !imgError && !imgResults.length && (
                  <div style={{ marginTop: 8, color: 'var(--text-muted)', fontSize: 13 }}>
                    Không tìm thấy ảnh phù hợp cho “{imgSearch.trim()}”. Thử từ khoá khác (tiếng Việt hoặc tiếng Anh).
                  </div>
                )}
                {!imgLoading && imgResults.length > 0 && (
                  <>
                    <div style={{ marginTop: 8, fontSize: 12, color: 'var(--text-muted)' }}>
                      Bấm vào ảnh để chọn (nguồn Openverse / Wikimedia):
                    </div>
                    <div className="img-pick-grid">
                      {imgResults.map((it) => {
                        const selected = watchedImageUrl?.trim() === it.url;
                        return (
                          <button
                            key={it.url}
                            type="button"
                            className={`img-pick-btn${selected ? ' selected' : ''}`}
                            title={`${it.title} (${it.source})`}
                            aria-pressed={selected}
                            onClick={() => {
                              form.setFieldValue('imageUrl', it.url);
                              form.validateFields(['imageUrl']).catch(() => {});
                            }}
                          >
                            <img src={it.thumbUrl} alt={it.title} loading="lazy" />
                          </button>
                        );
                      })}
                    </div>
                  </>
                )}
              </div>
            </Col>
          </Row>
        </Form>
      </Modal>
    </>
  );
}
