import { FileImageOutlined } from '@ant-design/icons';
import { Image, Spin } from 'antd';
import { useAuthedImage } from '../utils/files';

/** Ảnh bill (cần đăng nhập). Bấm để phóng to. */
export default function BillImage({ billId, size = 64 }: { billId: number; size?: number }) {
  const { src, error, loading } = useAuthedImage(`/api/bills/${billId}/image`);
  const box = {
    width: size,
    height: size,
    borderRadius: 'var(--radius)',
    border: '1px solid var(--border-subtle)',
    display: 'flex',
    alignItems: 'center',
    justifyContent: 'center',
    background: 'var(--surface-subtle)',
    overflow: 'hidden',
  } as const;
  if (loading) return <div style={box}><Spin size="small" /></div>;
  if (error || !src) return <div style={box}><FileImageOutlined style={{ color: 'var(--text-faint)', fontSize: size / 3 }} /></div>;
  return (
    <Image
      src={src}
      width={size}
      height={size}
      style={{
        objectFit: 'cover',
        borderRadius: 'var(--radius)',
        border: '1px solid var(--border-subtle)',
      }}
      preview={{ mask: 'Xem' }}
      alt="Bill chuyển khoản"
    />
  );
}
