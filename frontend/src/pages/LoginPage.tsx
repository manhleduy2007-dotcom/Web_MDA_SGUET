import { CheckCircleFilled, EnvironmentOutlined, LockOutlined, MailOutlined, UserOutlined } from '@ant-design/icons';
import { Alert, Button, Form, Input, Select, Typography } from 'antd';
import { useState } from 'react';
import { Navigate, useNavigate } from 'react-router-dom';
import { errorMessage, post } from '../api/client';
import Snowflake from '../components/Snowflake';
import { useAuth } from '../hooks/auth';

/** Poster chương trình – nhiều cỡ WebP, JPEG dự phòng, có kích thước sẵn để trang không bị nhảy khi ảnh tải */
function Poster() {
  return (
    <picture>
      <source type="image/webp" srcSet="/img/mda26-poster-640.webp 640w, /img/mda26-poster-1200.webp 1200w" sizes="(min-width: 900px) 480px, 300px" />
      <img
        className="login-poster"
        src="/img/mda26-poster-1200.jpg"
        width={1200}
        height={1200}
        alt="Poster Mùa Đông Ấm 2026 – Chia sẻ yêu thương: chữ hồng xanh quàng khăn len trên ruộng bậc thang"
        fetchPriority="high"
        decoding="async"
      />
    </picture>
  );
}

const COHORTS = ['S15', 'S14', 'S13', 'S12', 'S11'];
const DEPARTMENTS = ['Tư vấn - Hỗ trợ', 'Truyền thông', 'Tổ chức sự kiện'];
/** Khoá S15 trở đi trực ở Hoà Lạc, S14 trở xuống trực Xuân Thuỷ (G3 · GD4) */
const pointsOf = (cohort?: string) => {
  const n = Number((cohort ?? '').replace(/\D/g, ''));
  if (!n) return null;
  return n >= 15 ? 'Hoà Lạc' : 'G3 – Văn phòng Đoàn · GD4 – Phòng trực giảng 106 toà B';
};

type RegisterValues = { fullName: string; email: string; cohort: string; department: string; password: string; confirm: string };

function RegisterForm({ onDone, onBack }: { onDone: (email: string) => void; onBack: () => void }) {
  const [form] = Form.useForm<RegisterValues>();
  const cohort = Form.useWatch('cohort', form);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  const points = pointsOf(cohort);

  const onFinish = async (v: RegisterValues) => {
    setLoading(true);
    setError(null);
    try {
      await post('/auth/register', { fullName: v.fullName, email: v.email, cohort: v.cohort, department: v.department, password: v.password });
      onDone(v.email.trim().toLowerCase());
    } catch (e) {
      setError(errorMessage(e));
    } finally {
      setLoading(false);
    }
  };

  return (
    <>
      {error && <Alert type="error" message={error} showIcon style={{ marginBottom: 16 }} />}
      <Form form={form} layout="vertical" onFinish={onFinish} requiredMark={false} className="reg-form">
        <Form.Item name="fullName" label="Họ và tên" rules={[{ required: true, min: 2, message: 'Nhập họ tên' }]}>
          <Input prefix={<UserOutlined aria-hidden />} size="large" autoComplete="name" placeholder="VD: Nguyễn Văn An" />
        </Form.Item>
        <Form.Item name="email" label="Gmail" rules={[{ required: true, type: 'email', message: 'Nhập Gmail hợp lệ' }]} extra="Dùng Gmail này để đăng nhập">
          <Input prefix={<MailOutlined aria-hidden />} size="large" autoComplete="email" autoCapitalize="none" inputMode="email" placeholder="tenban@gmail.com" />
        </Form.Item>
        <div className="reg-pair">
          <Form.Item name="cohort" label="Thế hệ" rules={[{ required: true, message: 'Chọn thế hệ' }]} className="reg-cohort">
            <Select size="large" placeholder="Chọn" options={COHORTS.map((c) => ({ value: c, label: c }))} />
          </Form.Item>
          <Form.Item name="department" label="Ban" rules={[{ required: true, message: 'Chọn ban' }]} className="reg-dept">
            <Select size="large" placeholder="Chọn ban" options={DEPARTMENTS.map((d) => ({ value: d, label: d }))} />
          </Form.Item>
        </div>
        {points && (
          <div className="reg-points" aria-live="polite">
            <EnvironmentOutlined aria-hidden /> Điểm bán của bạn: <b>{points}</b>
          </div>
        )}
        <Form.Item name="password" label="Mật khẩu" rules={[{ required: true, min: 6, message: 'Tối thiểu 6 ký tự' }]}>
          <Input.Password prefix={<LockOutlined aria-hidden />} size="large" autoComplete="new-password" />
        </Form.Item>
        <Form.Item
          name="confirm"
          label="Nhập lại mật khẩu"
          dependencies={['password']}
          rules={[
            { required: true, message: 'Nhập lại mật khẩu' },
            ({ getFieldValue }) => ({
              validator: (_, v) => (!v || v === getFieldValue('password') ? Promise.resolve() : Promise.reject(new Error('Mật khẩu nhập lại không khớp'))),
            }),
          ]}
        >
          <Input.Password prefix={<LockOutlined aria-hidden />} size="large" autoComplete="new-password" />
        </Form.Item>
        <Button type="primary" htmlType="submit" size="large" block loading={loading}>
          Gửi đăng ký
        </Button>
      </Form>
      <Typography.Paragraph type="secondary" style={{ fontSize: 13, margin: '16px 0 0', textAlign: 'center' }}>
        Đã có tài khoản? <a onClick={onBack}>Đăng nhập</a>
      </Typography.Paragraph>
    </>
  );
}

export default function LoginPage() {
  const { user, login } = useAuth();
  const navigate = useNavigate();
  const [mode, setMode] = useState<'login' | 'register' | 'sent'>('login');
  const [sentTo, setSentTo] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  const [form] = Form.useForm();

  if (user) return <Navigate to="/" replace />;

  const onFinish = async (v: { username: string; password: string }) => {
    setLoading(true);
    setError(null);
    try {
      await login(v.username.trim(), v.password);
      navigate('/', { replace: true });
    } catch (e) {
      setError(errorMessage(e));
    } finally {
      setLoading(false);
    }
  };

  const subtitle = mode === 'register' ? 'Đăng ký tài khoản nhân sự' : mode === 'sent' ? 'Đã gửi đăng ký' : 'Đăng nhập để trực bàn';

  return (
    <main className="login-page">
      <div className="login-wrap m-enter">
        <Poster />
        <section className="login-card" aria-labelledby="login-title">
          <div className="login-head">
            <span className="login-badge">
              <Snowflake size={22} color="var(--brand)" />
            </span>
            <div>
              <Typography.Title id="login-title" level={3} style={{ margin: 0 }}>
                Mùa Đông Ấm
              </Typography.Title>
              <Typography.Text type="secondary">{subtitle}</Typography.Text>
            </div>
          </div>

          {mode === 'register' && (
            <RegisterForm
              onBack={() => setMode('login')}
              onDone={(email) => {
                setSentTo(email);
                setMode('sent');
              }}
            />
          )}

          {mode === 'sent' && (
            <div className="reg-sent">
              <CheckCircleFilled className="reg-sent-icon" aria-hidden />
              <b>Đăng ký xong, chờ admin duyệt</b>
              <p>
                Admin duyệt xong, bạn đăng nhập bằng <b>{sentTo}</b> và mật khẩu vừa đặt.
              </p>
              <Button
                type="primary"
                size="large"
                block
                onClick={() => {
                  setMode('login');
                  setError(null);
                  form.setFieldsValue({ username: sentTo, password: '' });
                }}
              >
                Về trang đăng nhập
              </Button>
            </div>
          )}

          {mode === 'login' && (
            <>
              {error && <Alert type="error" message={error} showIcon style={{ marginBottom: 16 }} />}
              <Form form={form} layout="vertical" onFinish={onFinish} requiredMark={false}>
                <Form.Item name="username" label="Gmail hoặc tên đăng nhập" rules={[{ required: true, message: 'Nhập Gmail hoặc tên đăng nhập' }]}>
                  <Input prefix={<UserOutlined aria-hidden />} size="large" autoComplete="username" autoCapitalize="none" placeholder="tenban@gmail.com" />
                </Form.Item>
                <Form.Item name="password" label="Mật khẩu" rules={[{ required: true, message: 'Nhập mật khẩu' }]}>
                  <Input.Password prefix={<LockOutlined aria-hidden />} size="large" autoComplete="current-password" />
                </Form.Item>
                <Button type="primary" htmlType="submit" size="large" block loading={loading}>
                  Đăng nhập
                </Button>
              </Form>
              <Button size="large" block style={{ marginTop: 10 }} onClick={() => setMode('register')}>
                Chưa có tài khoản? Đăng ký
              </Button>
              <Typography.Paragraph type="secondary" style={{ fontSize: 12, margin: '14px 0 0', textAlign: 'center' }}>
                Quên mật khẩu? Nhắn admin CLB.
              </Typography.Paragraph>
            </>
          )}
        </section>
      </div>
    </main>
  );
}
