import { LockOutlined, MoonOutlined, SunOutlined, UserOutlined } from '@ant-design/icons';
import { Alert, Button, Form, Input, Typography } from 'antd';
import { useState } from 'react';
import { Navigate, useNavigate } from 'react-router-dom';
import { errorMessage } from '../api/client';
import Snowflake from '../components/Snowflake';
import { useAuth } from '../hooks/auth';
import { useTheme } from '../hooks/theme';

export default function LoginPage() {
  const { user, login } = useAuth();
  const { resolvedTheme, toggle } = useTheme();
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
    <main className="login-shell">
      <div style={{ position: 'fixed', top: 14, right: 16, zIndex: 10 }}>
        <Button
          type="text"
          icon={resolvedTheme === 'dark' ? <SunOutlined /> : <MoonOutlined />}
          onClick={toggle}
          aria-label={resolvedTheme === 'dark' ? 'Chuyển giao diện sáng' : 'Chuyển giao diện tối'}
          style={{ minWidth: 44, minHeight: 44, background: 'var(--surface)', border: '1px solid var(--border-subtle)' }}
        />
      </div>
      <div className="login-card">
        <div style={{ textAlign: 'center', marginBottom: 22 }}>
          <div style={{ display: 'flex', justifyContent: 'center', marginBottom: 12 }}>
            <Snowflake size={56} />
          </div>
          <h1 className="page-title" style={{ marginBottom: 4, color: 'var(--heading)' }}>
            Mùa Đông Ấm
          </h1>
          <Typography.Text type="secondary" style={{ fontSize: 13.5 }}>
            Hệ thống bán hàng &amp; kho SGUET
          </Typography.Text>
        </div>
        {error && <Alert type="error" message={error} showIcon style={{ marginBottom: 16 }} />}
        <Form layout="vertical" onFinish={onFinish} requiredMark={false}>
          <Form.Item name="username" label="Tên đăng nhập" rules={[{ required: true, message: 'Nhập tên đăng nhập' }]}>
            <Input prefix={<UserOutlined />} size="large" autoComplete="username" autoCapitalize="none" />
          </Form.Item>
          <Form.Item name="password" label="Mật khẩu" rules={[{ required: true, message: 'Nhập mật khẩu' }]}>
            <Input.Password prefix={<LockOutlined />} size="large" autoComplete="current-password" />
          </Form.Item>
          <Button
            type="primary"
            htmlType="submit"
            size="large"
            block
            loading={loading}
            style={{
              minHeight: 46,
              fontFamily: 'var(--font-display)',
              fontSize: 18,
              fontWeight: 800,
              letterSpacing: 'var(--tracking-caps)',
              textTransform: 'uppercase',
            }}
          >
            Đăng nhập
          </Button>
        </Form>
      </div>
    </main>
  );
}
