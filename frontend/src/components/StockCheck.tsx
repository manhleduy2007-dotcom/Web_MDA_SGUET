import { AuditOutlined } from '@ant-design/icons';
import { useQuery } from '@tanstack/react-query';
import { Button, Modal, Skeleton, Typography } from 'antd';
import { useState } from 'react';
import { get } from '../api/client';
import { time } from '../utils/format';

interface StockCheckData {
  shift: { id: number; status: string; label: string | null; startTime: string | null; endTime: string | null } | null;
  since: string;
  until: string | null;
  items: { productId: number; name: string; unit: string; start: number; sold: number; other: number; end: number }[];
}

/**
 * Nút "Kiểm hàng" ở trang Bán hàng: đầu ca có bao nhiêu → đã bán → nhập/chuyển thêm → còn lại.
 * Nhân sự đếm hàng thực tế đầu ca và lúc kết ca, so với bảng này; lệch thì báo trưởng ca / admin.
 */
export default function StockCheck({ warehouseId, warehouseName }: { warehouseId?: number; warehouseName?: string }) {
  const [open, setOpen] = useState(false);
  const { data, isLoading } = useQuery({
    queryKey: ['stocks', 'check', warehouseId],
    queryFn: () => get<StockCheckData>('/duty/stock', { warehouseId }),
    enabled: open && !!warehouseId,
    refetchInterval: open ? 20_000 : false,
  });
  const sh = data?.shift;
  const tot = (k: 'start' | 'sold' | 'other' | 'end') => data?.items.reduce((s, r) => s + r[k], 0) ?? 0;

  return (
    <>
      <Button size="large" icon={<AuditOutlined />} onClick={() => setOpen(true)} disabled={!warehouseId}>
        Kiểm hàng
      </Button>
      <Modal open={open} onCancel={() => setOpen(false)} footer={null} title={`Kiểm hàng · ${warehouseName ?? ''}`} width={560}>
        {isLoading || !data ? (
          <Skeleton active />
        ) : (
          <>
            <Typography.Paragraph type="secondary" style={{ marginBottom: 10 }}>
              {sh
                ? `${sh.label ?? 'Ca'}${sh.startTime ? ` ${sh.startTime}–${sh.endTime}` : ''} · tính từ lúc vào ca ${time(data.since)}${data.until ? ` đến ${time(data.until)}` : ' đến bây giờ'}`
                : 'Chưa có ca nào ở điểm này hôm nay – tính từ 0h hôm nay'}
              . Đầu ca và lúc hết ca hãy đếm hàng thật trên bàn, so với cột <b>Đầu ca</b> / <b>Còn lại</b>; lệch thì báo trưởng ca.
            </Typography.Paragraph>
            {data.items.length ? (
              <table className="sc-table">
                <thead>
                  <tr>
                    <th>Mặt hàng</th>
                    <th>Đầu ca</th>
                    <th>Đã bán</th>
                    <th title="Nhập thêm / chuyển kho / điều chỉnh trong ca">Nhập</th>
                    <th>Còn lại</th>
                  </tr>
                </thead>
                <tbody>
                  {data.items.map((r) => (
                    <tr key={r.productId} className={r.end <= 0 ? 'out' : ''}>
                      <td>
                        {r.name}
                        <small> {r.unit}</small>
                      </td>
                      <td>{r.start}</td>
                      <td className="sold">{r.sold ? `−${r.sold}` : '0'}</td>
                      <td>{r.other > 0 ? `+${r.other}` : r.other || '–'}</td>
                      <td className="end">{r.end}</td>
                    </tr>
                  ))}
                </tbody>
                <tfoot>
                  <tr>
                    <td>Tổng</td>
                    <td>{tot('start')}</td>
                    <td className="sold">{tot('sold') ? `−${tot('sold')}` : '0'}</td>
                    <td>{tot('other') > 0 ? `+${tot('other')}` : tot('other') || '–'}</td>
                    <td className="end">{tot('end')}</td>
                  </tr>
                </tfoot>
              </table>
            ) : (
              <Typography.Text type="secondary">Điểm này chưa có hàng.</Typography.Text>
            )}
          </>
        )}
      </Modal>
    </>
  );
}
