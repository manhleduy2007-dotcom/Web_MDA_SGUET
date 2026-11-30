import { PlusOutlined } from '@ant-design/icons';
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

const slugName = (name: string) =>
  name
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/đ/g, 'd')
    .replace(/Đ/g, 'D')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '');

export interface BulkRow {
  username: string;
  fullName: string;
  cohort?: string;
  department?: string;
  email?: string;
  phone?: string;
  password: string;
}

/**
 * Dán thẳng các cột từ Google Sheet / Excel (tab) hoặc gõ phân tách bằng dấu phẩy.
 * Mỗi dòng: [username,] Họ tên, rồi các cột Thế hệ / Ban / Email / SĐT theo thứ tự bất kỳ:
 *  - Thế hệ: S14, S15… · Email: có "@" · SĐT: dãy số · còn lại: Ban
 *  - Không có username (cột đầu là họ tên có dấu cách) → tự tạo từ họ tên: "Nguyễn Văn A" → nguyenvana
 *  - Dòng tiêu đề (có chữ "Họ tên"/"username") tự bỏ qua
 */
export function parseBulk(text: string, defaultPassword: string) {
  const errors: string[] = [];
  const taken = new Set<string>();
  const users: BulkRow[] = [];
  text
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter(Boolean)
    .forEach((line, i) => {
      const cols = line
        .split(/\t|,/)
        .map((c) => c.trim())
        .filter((c, idx, arr) => c || idx < arr.length - 1);
      if (/^(username|tên đăng nhập|họ tên|họ và tên|stt)$/i.test(cols[0] ?? '') || /họ (và )?tên/i.test(cols[1] ?? '')) return;
      let username: string | undefined;
      let fullName: string | undefined;
      let rest: string[];
      if ((cols[0] ?? '').includes(' ')) {
        fullName = cols[0];
        rest = cols.slice(1);
      } else {
        username = cols[0];
        fullName = cols[1];
        rest = cols.slice(2);
      }
      if (!fullName) {
        errors.push(`Dòng ${i + 1}: thiếu họ tên`);
        return;
      }
      const cohort = rest.find((t) => COHORT_RE.test(t));
      const email = rest.find((t) => t.includes('@'));
      const phone = rest.find((t) => /^\+?\d[\d .]{7,14}$/.test(t));
      const department = rest.find((t) => t && t !== cohort && t !== email && t !== phone);
      let u = (username ?? slugName(fullName)).toLowerCase();
      if (!username) for (let n = 2; taken.has(u); n++) u = `${slugName(fullName)}${n}`;
      if (taken.has(u)) errors.push(`Dòng ${i + 1}: username "${u}" bị trùng trong danh sách`);
      taken.add(u);
      users.push({
        username: u,
        fullName,
        cohort: cohort ? cohort.toUpperCase().replace(/^K/, 'S') : undefined,
        department,
        email: email?.toLowerCase(),
        phone: phone?.replace(/[ .]/g, ''),
        password: defaultPassword,
      });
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
                department: v.department ?? '',
                email: v.email ?? '',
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
      <div className="page-header">
        <h1 className="page-title">Nhân sự</h1>
        <Space wrap>
          <Button onClick={() => setBulkOpen(true)}>Thêm hàng loạt</Button>
          <Button type="primary" icon={<PlusOutlined />} onClick={() => openForm('new')}>
            Thêm nhân sự
          </Button>
        </Space>
      </div>
      <Card>
        <Space wrap style={{ marginBottom: 12 }}>
          <Input.Search
            placeholder="Tên, username, SĐT"
            allowClear
            onSearch={(v) => {
              setSearch(v.trim());
              setPage(1);
            }}
            style={{ width: 260 }}
          />
          <Select
            allowClear
            placeholder="Vai trò"
            style={{ width: 140 }}
            value={role}
            onChange={(v) => {
              setRole(v);
              setPage(1);
            }}
            options={[
              { value: 'ADMIN', label: 'Admin' },
              { value: 'MEMBER', label: 'Member' },
            ]}
          />
        </Space>
        <Table<User>
          rowKey="id"
          size="middle"
          loading={isFetching}
          dataSource={data?.items}
          scroll={{ x: 'max-content' }}
          pagination={{
            current: page,
            pageSize: 20,
            total: data?.total,
            onChange: setPage,
            showTotal: (t) => <span className="num">{t} người</span>,
          }}
          columns={[
            { title: 'Họ tên', dataIndex: 'fullName', render: (v: string) => <b>{v}</b> },
            { title: 'Username', dataIndex: 'username', render: (v: string) => <Typography.Text code>{v}</Typography.Text> },
            { title: 'Ban', dataIndex: 'department', render: (v: string | null) => v ?? '—' },
            {
              title: 'Thế hệ',
              dataIndex: 'cohort',
              render: (v: string | null) => (v ? <span className="num">{v}</span> : '—'),
            },
            { title: 'Email', dataIndex: 'email', render: (v: string | null) => v ?? '—' },
            {
              title: 'Khu vực trực',
              dataIndex: 'zone',
              render: (v: string | null) =>
                v && ZONE_TAG[v] ? (
                  <Tag color={ZONE_TAG[v].color}>{ZONE_TAG[v].label}</Tag>
                ) : (
                  <span style={{ color: 'var(--text-muted)' }}>Mọi nơi</span>
                ),
            },
            {
              title: 'SĐT',
              dataIndex: 'phone',
              render: (v: string | null) => <span className="num">{v ?? '—'}</span>,
            },
            {
              title: 'Vai trò',
              dataIndex: 'role',
              render: (v: Role) => (v === 'ADMIN' ? <Tag color="blue">Admin</Tag> : <Tag>Member</Tag>),
            },
            {
              title: 'Trạng thái',
              dataIndex: 'isActive',
              render: (v: boolean) => (v ? <Tag color="green">Hoạt động</Tag> : <Tag>Đã khoá</Tag>),
            },
            {
              title: 'Tạo lúc',
              dataIndex: 'createdAt',
              render: (v: string) => <span className="num">{dateTime(v)}</span>,
            },
            {
              title: '',
              key: 'a',
              render: (_, u) => (
                <Space size={6}>
                  <Button size="small" onClick={() => openForm(u)}>
                    Sửa
                  </Button>
                  <Button size="small" onClick={() => setResetting(u)}>
                    Mật khẩu
                  </Button>
                </Space>
              ),
            },
          ]}
        />
      </Card>

      <Modal
        title={editing === 'new' ? 'Thêm nhân sự' : 'Sửa nhân sự'}
        open={!!editing}
        onCancel={() => setEditing(null)}
        onOk={save}
        okText="Lưu"
        confirmLoading={busy}
        forceRender
      >
        <Form form={form} layout="vertical">
          <Form.Item
            name="username"
            label="Tên đăng nhập"
            rules={[{ required: true, pattern: /^[a-zA-Z0-9._-]{3,50}$/, message: '3-50 ký tự: chữ, số, . _ -' }]}
          >
            <Input disabled={editing !== 'new'} autoCapitalize="none" />
          </Form.Item>
          <Form.Item name="fullName" label="Họ tên" rules={[{ required: true, min: 2 }]}>
            <Input maxLength={120} />
          </Form.Item>
          <Row gutter={12}>
            <Col span={10}>
              <Form.Item name="cohort" label="Thế hệ" rules={[{ pattern: /^[SsKk]\d{1,2}$/, message: 'VD: S14' }]}>
                <Input placeholder="S14" maxLength={4} />
              </Form.Item>
            </Col>
            <Col span={14}>
              <Form.Item name="zone" label="Khu vực trực" extra="Bỏ trống = theo thế hệ (S15+ → Hoà Lạc)">
                <Select
                  allowClear
                  placeholder="Theo thế hệ"
                  options={[
                    { value: 'CITY', label: 'Nội thành (G3 · GD4)' },
                    { value: 'HOA_LAC', label: 'Hoà Lạc' },
                  ]}
                />
              </Form.Item>
            </Col>
          </Row>
          <Form.Item name="department" label="Ban">
            <Input placeholder="VD: Ban Truyền thông" maxLength={60} />
          </Form.Item>
          <Form.Item name="email" label="Email" rules={[{ type: 'email', message: 'Email không hợp lệ' }]}>
            <Input placeholder="ten@gmail.com" maxLength={120} />
          </Form.Item>
          <Form.Item name="phone" label="SĐT">
            <Input className="num" maxLength={20} />
          </Form.Item>
          {editing === 'new' && (
            <Form.Item name="password" label="Mật khẩu" rules={[{ required: true, min: 6 }]}>
              <Input.Password autoComplete="new-password" />
            </Form.Item>
          )}
          <Form.Item name="role" label="Vai trò">
            <Select
              disabled={editing !== 'new' && (editing as User)?.id === me?.id}
              options={[
                { value: 'MEMBER', label: 'Member' },
                { value: 'ADMIN', label: 'Admin' },
              ]}
            />
          </Form.Item>
          {editing !== 'new' && (
            <Form.Item name="isActive" label="Hoạt động" valuePropName="checked">
              <Switch disabled={(editing as User)?.id === me?.id} />
            </Form.Item>
          )}
        </Form>
      </Modal>

      <Modal
        title={`Đặt lại mật khẩu: ${resetting?.fullName ?? ''}`}
        open={!!resetting}
        onCancel={() => setResetting(null)}
        onOk={resetPwd}
        okText="Đặt lại"
        confirmLoading={busy}
        destroyOnHidden
      >
        <Form form={pwdForm} layout="vertical" preserve={false}>
          <Form.Item name="password" label="Mật khẩu mới" rules={[{ required: true, min: 6 }]}>
            <Input.Password autoComplete="new-password" />
          </Form.Item>
        </Form>
      </Modal>

      <Modal
        title="Thêm nhân sự hàng loạt"
        open={bulkOpen}
        onCancel={() => setBulkOpen(false)}
        onOk={submitBulk}
        okText={`Tạo ${bulk.users.length} tài khoản`}
        okButtonProps={{ disabled: !!bulk.errors.length || !bulk.users.length }}
        confirmLoading={busy}
        width={640}
      >
        <Typography.Paragraph type="secondary" style={{ marginBottom: 8 }}>
          Copy các cột <b>Họ tên · Thế hệ · Ban · Email · SĐT</b> từ Google Sheet rồi dán vào (thứ tự cột nào cũng được). Username tự tạo từ họ tên (
          <code>Nguyễn Văn A → nguyenvana</code>), hoặc thêm cột username ở đầu nếu muốn tự đặt. Thế hệ S15 trở đi tự xếp trực Hoà Lạc.
        </Typography.Paragraph>
        <Input.TextArea
          rows={7}
          value={bulkText}
          onChange={(e) => setBulkText(e.target.value)}
          placeholder={'Nguyễn Văn A\tS14\tBan Truyền thông\tnva@gmail.com\t0912345678\nTrần Thị B, S15, Ban Sự kiện, ttb@gmail.com'}
        />
        {bulk.users.length > 0 && (
          <Table<BulkRow>
            size="small"
            rowKey="username"
            style={{ marginTop: 12 }}
            dataSource={bulk.users}
            pagination={{ pageSize: 6, size: 'small', hideOnSinglePage: true }}
            scroll={{ x: 'max-content' }}
            columns={[
              { title: 'Username', dataIndex: 'username', render: (v) => <Typography.Text code>{v}</Typography.Text> },
              { title: 'Họ tên', dataIndex: 'fullName' },
              {
                title: 'Thế hệ',
                dataIndex: 'cohort',
                render: (v) => (v ? <span className="num">{v}</span> : <span style={{ color: 'var(--warn)' }}>trống</span>),
              },
              { title: 'Ban', dataIndex: 'department', render: (v) => v ?? '—' },
              { title: 'Email', dataIndex: 'email', render: (v) => v ?? '—' },
              { title: 'SĐT', dataIndex: 'phone', render: (v) => (v ? <span className="num">{v}</span> : '—') },
            ]}
          />
        )}
        <Space style={{ marginTop: 12 }}>
          <span>Mật khẩu mặc định:</span>
          <Input value={bulkPwd} onChange={(e) => setBulkPwd(e.target.value)} style={{ width: 160 }} />
        </Space>
        {bulk.errors.length > 0 && <Alert style={{ marginTop: 12 }} type="error" message={bulk.errors.slice(0, 5).join('; ')} />}
      </Modal>
    </>
  );
}
