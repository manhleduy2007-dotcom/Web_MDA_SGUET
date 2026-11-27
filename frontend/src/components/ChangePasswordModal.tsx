import { App, Form, Input, Modal } from 'antd';
import { useState } from 'react';
import { errorMessage, post } from '../api/client';
import { useAuth } from '../hooks/auth';

export default function ChangePasswordModal({ open, onClose }: { open: boolean; onClose: () => void }) {
  const [form] = Form.useForm();
  const [loading, setLoading] = useState(false);
  const { message } = App.useApp();
  const { logout } = useAuth();

  const submit = async () => {
    const v = await form.validateFields();
    setLoading(true);
    try {
      await post('/auth/change-password', { currentPassword: v.currentPassword, newPassword: v.newPassword });
      message.success('Đã đổi mật khẩu, vui lòng đăng nhập lại');
      setTimeout(logout, 800);
    } catch (e) {
      message.error(errorMessage(e));
    } finally {
      setLoading(false);
    }
  };

  return (
    <Modal title="Đổi mật khẩu" open={open} onCancel={onClose} onOk={submit} okText="Đổi mật khẩu" confirmLoading={loading} destroyOnHidden>
      <Form form={form} layout="vertical" preserve={false}>
        <Form.Item name="currentPassword" label="Mật khẩu hiện tại" rules={[{ required: true }]}>
          <Input.Password autoComplete="current-password" />
        </Form.Item>
        <Form.Item name="newPassword" label="Mật khẩu mới" rules={[{ required: true, min: 6, message: 'Tối thiểu 6 ký tự' }]}>
          <Input.Password autoComplete="new-password" />
        </Form.Item>
        <Form.Item
          name="confirm"
          label="Nhập lại mật khẩu mới"
          dependencies={['newPassword']}
          rules={[
            { required: true },
            ({ getFieldValue }) => ({
              validator: (_, v) =>
                !v || v === getFieldValue('newPassword') ? Promise.resolve() : Promise.reject(new Error('Mật khẩu không khớp')),
            }),
          ]}
        >
          <Input.Password autoComplete="new-password" />
        </Form.Item>
      </Form>
    </Modal>
  );
}
