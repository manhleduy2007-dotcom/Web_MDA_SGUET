import { LockOutlined, UserOutlined } from '@ant-design/icons';
import { Alert, Button, Form, Input, Typography } from 'antd';
import { useState } from 'react';
import { Navigate, useNavigate } from 'react-router-dom';
import { errorMessage } from '../api/client';
import Snowflake from '../components/Snowflake';
import { useAuth } from '../hooks/auth';

/** Poster chương trình – nhiều cỡ WebP, JPEG dự phòng, có kích thước sẵn để trang không bị nhảy khi ảnh tải */
function Poster() {
  return (
    <picture>
      <source type="image/webp" srcSet="/img/poster-640.webp 640w, /img/poster-1200.webp 1200w" sizes="(min-width: 900px) 480px, 300px" />
      <img
        className="login-poster"
        src="/img/poster-1200.jpg"
        width={1200}
        height={1200}
        alt="Poster chương trình Thắp – Mùa Đông Ấm 2025: các em nhỏ vùng cao quanh ngọn nến"
        fetchPriority="high"
        decoding="async"
      />
    </picture>
  );
}

export default function LoginPage() {
  const { user, login } = useAuth();
  const navigate = useNavigate();
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);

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
              <Typography.Text type="secondary">Đăng nhập để trực bàn</Typography.Text>
            </div>
          </div>
          {error && <Alert type="error" message={error} showIcon style={{ marginBottom: 16 }} />}
          <Form layout="vertical" onFinish={onFinish} requiredMark={false}>
            <Form.Item name="username" label="Tên đăng nhập" rules={[{ required: true, message: 'Nhập tên đăng nhập' }]}>
              <Input prefix={<UserOutlined aria-hidden />} size="large" autoComplete="username" autoCapitalize="none" placeholder="VD: nguyenvana" />
            </Form.Item>
            <Form.Item name="password" label="Mật khẩu" rules={[{ required: true, message: 'Nhập mật khẩu' }]}>
              <Input.Password prefix={<LockOutlined aria-hidden />} size="large" autoComplete="current-password" />
            </Form.Item>
            <Button type="primary" htmlType="submit" size="large" block loading={loading}>
              Đăng nhập
            </Button>
          </Form>
          <Typography.Paragraph type="secondary" style={{ fontSize: 12, margin: '16px 0 0', textAlign: 'center' }}>
            Chưa có tài khoản hoặc quên mật khẩu? Nhắn admin CLB.
          </Typography.Paragraph>
        </section>
      </div>
    </main>
  );
}
