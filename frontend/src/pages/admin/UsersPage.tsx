import { EditOutlined, KeyOutlined, PlusOutlined, UploadOutlined } from '@ant-design/icons';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { Alert, App, Button, Card, Col, Form, Input, Modal, Row, Select, Space, Switch, Table, Tag, Typography } from 'antd';
import { useState } from 'react';
import { errorMessage, get, patch, post } from '../../api/client';
import type { Paginated, Role, User } from '../../api/types';
import { useAuth } from '../../hooks/auth';
import { dateTime } from '../../utils/format';

const COHORT_RE = /^[SK]\d{1,2}$/i;
const ZONE_TAG: Record<string, { label: string; color: string }> = {
  CITY: { label: 'Nội thành', color: 'blue' },
  HOA_LAC: { label: 'Hoà Lạc', color: 'purple' },
};

/**
 * Mỗi dòng: username, Họ tên, [Khoá], SĐT(tuỳ chọn), mật khẩu(tuỳ chọn) – phân tách bằng dấu phẩy hoặc tab (dán từ Excel/Sheet).
 * Cột khoá (S14, S15…) nằm ở đâu sau họ tên cũng được.
 */
function parseBulk(text: string, defaultPassword: string) {
  const errors: string[] = [];
  const users = text
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter(Boolean)
    .map((line, i) => {
      const [username, fullName, ...rest] = line.split(/\t|,/).map((s) => s?.trim());
      const cohort = rest.find((t) => COHORT_RE.test(t ?? ''));
      const [phone, password] = rest.filter((t) => t !== cohort);
      if (!username || !fullName) errors.push(`Dòng ${i + 1}: thiếu username hoặc họ tên`);
      return {
        username: username?.toLowerCase(),
        fullName,
        cohort: cohort ? cohort.toUpperCase().replace(/^K/, 'S') : undefined,
        phone: phone || undefined,
        password: password || defaultPassword,
      };
    });
  return { users, errors };
}

export default function UsersPage() {
  const { user: me } = useAuth();
  const { message } = App.useApp();
  const qc = useQueryClient();
  const [page, setPage] = useState(1);
  const [search, setSearch] = useState('');
  const [role, setRole] = useState<Role>();
  const [editing, setEditing] = useState<User | 'new' | null>(null);
  const [resetting, setResetting] = useState<User | null>(null);
  const [bulkOpen, setBulkOpen] = useState(false);
  const [bulkText, setBulkText] = useState('');
  const [bulkPwd, setBulkPwd] = useState('mda2025');
  const [busy, setBusy] = useState(false);
  const [form] = Form.useForm();
  const [pwdForm] = Form.useForm();

  const params = { page, pageSize: 20, search: search || undefined, role };
  const { data, isFetching } = useQuery({
    queryKey: ['users', 'list', params],
    queryFn: () => get<Paginated<User>>('/users', params),
    placeholderData: (p) => p,
  });
  const refresh = () => qc.invalidateQueries({ queryKey: ['users'] });

  const run = async (fn: () => Promise<unknown>, ok: string) => {
    setBusy(true);
    try {
      await fn();
      message.success(ok);
      refresh();
      return true;
    } catch (e) {
      message.error(errorMessage(e));
      return false;
    } finally {
      setBusy(false);
    }
  };

  const openForm = (u: User | 'new') => {
    setEditing(u);
    form.resetFields();
    form.setFieldsValue(u === 'new' ? { role: 'MEMBER', isActive: true } : u);
  };

  const save = async () => {
    const v = await form.validateFields();
    const ok =
      editing === 'new'
        ? await run(() => post('/users', v), 'Đã tạo tài khoản')
        : await run(
            () =>
              patch(`/users/${(editing as User).id}`, {
                fullName: v.fullName,
                phone: v.phone ?? '',
                role: v.role,
                isActive: v.isActive,
                cohort: v.cohort ?? '',
                zone: v.zone ?? '',
              }),
            'Đã cập nhật',
          );
    if (ok) setEditing(null);
  };

  const resetPwd = async () => {
    const v = await pwdForm.validateFields();
    if (await run(() => post(`/users/${resetting!.id}/reset-password`, v), 'Đã đặt lại mật khẩu')) {
      setResetting(null);
      pwdForm.resetFields();
    }
  };

  const bulk = parseBulk(bulkText, bulkPwd);
  const submitBulk = async () => {
    if (bulk.errors.length || !bulk.users.length) return;
    setBusy(true);
    try {
      const res = await post<{ created: number; skipped: string[] }>('/users/bulk', { users: bulk.users });
      message.success(`Đã tạo ${res.created} tài khoản` + (res.skipped.length ? `, bỏ qua ${res.skipped.length} đã tồn tại` : ''));
      setBulkOpen(false);
      setBulkText('');
      refresh();
    } catch (e) {
      message.error(errorMessage(e));
    } finally {
      setBusy(false);
    }
  };

  return (
    <>
      <Row justify="space-between" align="middle" style={{ marginBottom: 16 }} gutter={[8, 8]}>
        <Typography.Title level={4} style={{ margin: 0 }}>
          Nhân sự
        </Typography.Title>
        <Space wrap>
          <Button icon={<UploadOutlined />} onClick={() => setBulkOpen(true)}>
            Thêm hàng loạt
          </Button>
          <Button type="primary" icon={<PlusOutlined />} onClick={() => openForm('new')}>
            Thêm
          </Button>
        </Space>
      </Row>
      <Card>
        <Space wrap style={{ marginBottom: 12 }}>
          <Input.Search placeholder="Tên, username, SĐT" allowClear onSearch={(v) => { setSearch(v.trim()); setPage(1); }} style={{ width: 260 }} />
          <Select allowClear placeholder="Vai trò" style={{ width: 140 }} value={role} onChange={(v) => { setRole(v); setPage(1); }} options={[{ value: 'ADMIN', label: 'Admin' }, { value: 'MEMBER', label: 'Member' }]} />
        </Space>
        <Table<User>
          rowKey="id"
          size="middle"
          loading={isFetching}
          dataSource={data?.items}
          scroll={{ x: 700 }}
          pagination={{ current: page, pageSize: 20, total: data?.total, onChange: setPage, showTotal: (t) => `${t} người` }}
          columns={[
            { title: 'Họ tên', dataIndex: 'fullName' },
            { title: 'Username', dataIndex: 'username', render: (v) => <Typography.Text code>{v}</Typography.Text> },
            { title: 'Khoá', dataIndex: 'cohort', render: (v: string | null) => v ?? '—' },
            {
              title: 'Khu vực trực',
              dataIndex: 'zone',
              render: (v: string | null) => (v ? <Tag color={ZONE_TAG[v].color}>{ZONE_TAG[v].label}</Tag> : <Typography.Text type="secondary">Mọi nơi</Typography.Text>),
            },
            { title: 'SĐT', dataIndex: 'phone' },
            { title: 'Vai trò', dataIndex: 'role', render: (v: Role) => (v === 'ADMIN' ? <Tag color="red">Admin</Tag> : <Tag>Member</Tag>) },
            { title: 'Trạng thái', dataIndex: 'isActive', render: (v) => (v ? <Tag color="green">Hoạt động</Tag> : <Tag>Đã khoá</Tag>) },
            { title: 'Tạo lúc', dataIndex: 'createdAt', render: dateTime },
            {
              title: '',
              key: 'a',
              render: (_, u) => (
                <Space>
                  <Button size="small" icon={<EditOutlined />} onClick={() => openForm(u)} />
                  <Button size="small" icon={<KeyOutlined />} onClick={() => setResetting(u)} />
                </Space>
              ),
            },
          ]}
        />
      </Card>

      <Modal title={editing === 'new' ? 'Thêm nhân sự' : 'Sửa nhân sự'} open={!!editing} onCancel={() => setEditing(null)} onOk={save} okText="Lưu" confirmLoading={busy} forceRender>
        <Form form={form} layout="vertical">
          <Form.Item name="username" label="Tên đăng nhập" rules={[{ required: true, pattern: /^[a-zA-Z0-9._-]{3,50}$/, message: '3-50 ký tự: chữ, số, . _ -' }]}>
            <Input disabled={editing !== 'new'} autoCapitalize="none" />
          </Form.Item>
          <Form.Item name="fullName" label="Họ tên" rules={[{ required: true, min: 2 }]}>
            <Input maxLength={120} />
          </Form.Item>
          <Row gutter={12}>
            <Col span={10}>
              <Form.Item name="cohort" label="Khoá" rules={[{ pattern: /^[SsKk]\d{1,2}$/, message: 'VD: S14' }]}>
                <Input placeholder="S14" maxLength={4} />
              </Form.Item>
            </Col>
            <Col span={14}>
              <Form.Item name="zone" label="Khu vực trực" extra="Bỏ trống = theo khoá (S15+ → Hoà Lạc)">
                <Select
                  allowClear
                  placeholder="Theo khoá"
                  options={[
                    { value: 'CITY', label: 'Nội thành (G3 · GD4)' },
                    { value: 'HOA_LAC', label: 'Hoà Lạc' },
                  ]}
                />
              </Form.Item>
            </Col>
          </Row>
          <Form.Item name="phone" label="SĐT">
            <Input maxLength={20} />
          </Form.Item>
          {editing === 'new' && (
            <Form.Item name="password" label="Mật khẩu" rules={[{ required: true, min: 6 }]}>
              <Input.Password autoComplete="new-password" />
            </Form.Item>
          )}
          <Form.Item name="role" label="Vai trò">
            <Select disabled={editing !== 'new' && (editing as User)?.id === me?.id} options={[{ value: 'MEMBER', label: 'Member' }, { value: 'ADMIN', label: 'Admin' }]} />
          </Form.Item>
          {editing !== 'new' && (
            <Form.Item name="isActive" label="Hoạt động" valuePropName="checked">
              <Switch disabled={(editing as User)?.id === me?.id} />
            </Form.Item>
          )}
        </Form>
      </Modal>

      <Modal title={`Đặt lại mật khẩu: ${resetting?.fullName ?? ''}`} open={!!resetting} onCancel={() => setResetting(null)} onOk={resetPwd} okText="Đặt lại" confirmLoading={busy} destroyOnHidden>
        <Form form={pwdForm} layout="vertical" preserve={false}>
          <Form.Item name="password" label="Mật khẩu mới" rules={[{ required: true, min: 6 }]}>
            <Input.Password autoComplete="new-password" />
          </Form.Item>
        </Form>
      </Modal>

      <Modal title="Thêm nhân sự hàng loạt" open={bulkOpen} onCancel={() => setBulkOpen(false)} onOk={submitBulk} okText={`Tạo ${bulk.users.length} tài khoản`} okButtonProps={{ disabled: !!bulk.errors.length || !bulk.users.length }} confirmLoading={busy} width={640}>
        <Typography.Paragraph type="secondary">
          Mỗi dòng một người: <code>username, Họ tên, Khoá, SĐT, mật khẩu</code> (VD <code>nva, Nguyễn Văn A, S14</code>). Khoá S15 trở đi tự xếp trực Hoà Lạc. Có thể copy các cột từ Google Sheet rồi dán vào. SĐT và mật khẩu
          không bắt buộc.
        </Typography.Paragraph>
        <Input.TextArea rows={10} value={bulkText} onChange={(e) => setBulkText(e.target.value)} placeholder={'nguyenvana, Nguyễn Văn A, S14, 0912345678\ntranthib, Trần Thị B, S15'} />
        <Space style={{ marginTop: 12 }}>
          <span>Mật khẩu mặc định:</span>
          <Input value={bulkPwd} onChange={(e) => setBulkPwd(e.target.value)} style={{ width: 160 }} />
        </Space>
        {bulk.errors.length > 0 && <Alert style={{ marginTop: 12 }} type="error" message={bulk.errors.slice(0, 5).join('; ')} />}
      </Modal>
    </>
  );
}
