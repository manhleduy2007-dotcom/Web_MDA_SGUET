import { ExclamationCircleFilled } from '@ant-design/icons';
import { useQueryClient } from '@tanstack/react-query';
import { App, Button, Modal } from 'antd';
import { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { errorMessage, post, put } from '../api/client';

export interface TableShort {
  scheduleId: number;
  label: string;
  /** Ca đầu tiên trong ngày chưa ghi bày đầu ca */
  isStart: boolean;
  short: { productId: number; name: string; onTable: number; want: number; inBox: number }[];
}

/** Lấy thông tin "trên bàn không đủ" từ lỗi 409 của server (nếu có) */
export function tableShortOf(err: unknown): TableShort | null {
  const data = (err as { response?: { status?: number; data?: { code?: string } & TableShort } })?.response;
  return data?.status === 409 && data.data?.code === 'TABLE_SHORT' ? data.data : null;
}

/**
 * Thẻ chặn khi bán quá số đang trên bàn: nhân sự quên ghi bày đầu ca / fill.
 * Ghi luôn số mang lên bàn ngay trong thẻ rồi bán tiếp (giỏ hàng giữ nguyên).
 */
export default function TableShortModal({
  info,
  warehouseId,
  onClose,
  onFilled,
}: {
  info: TableShort | null;
  warehouseId?: number;
  onClose: () => void;
  onFilled: () => void;
}) {
  const { message } = App.useApp();
  const qc = useQueryClient();
  const navigate = useNavigate();
  const [qty, setQty] = useState<Record<number, number>>({});
  const [saving, setSaving] = useState(false);

  // Mặc định: ghi đúng số còn thiếu (bày đầu ca: đúng số đang bán)
  useEffect(() => {
    if (info) setQty(Object.fromEntries(info.short.map((x) => [x.productId, info.isStart ? x.want : x.want - x.onTable])));
  }, [info]);

  if (!info) return null;
  const min = (x: TableShort['short'][number]) => (info.isStart ? x.want : x.want - x.onTable);
  const max = (x: TableShort['short'][number]) => (info.isStart ? x.onTable + x.inBox : x.inBox);
  const lacking = info.short.filter((x) => min(x) > max(x));

  const save = async () => {
    setSaving(true);
    try {
      const items = info.short.map((x) => ({ productId: x.productId, quantity: qty[x.productId] ?? min(x) }));
      if (info.isStart) await put(`/day-check/shift/${info.scheduleId}/start`, { items });
      else await post(`/day-check/shift/${info.scheduleId}/fills`, { items });
      qc.invalidateQueries({ queryKey: ['stocks'] });
      qc.invalidateQueries({ queryKey: ['duty'] });
      message.success(info.isStart ? 'Đã ghi hàng bày lên bàn' : 'Đã ghi fill');
      onFilled();
    } catch (e) {
      message.error(errorMessage(e));
    } finally {
      setSaving(false);
    }
  };

  return (
    <Modal open centered width={460} footer={null} onCancel={onClose} className="ts-modal" maskClosable={false}>
      <div className="ts-body">
        <div className="ts-icon" aria-hidden>
          <ExclamationCircleFilled />
        </div>
        <h2>{info.isStart ? 'Bạn chưa ghi hàng bày lên bàn' : 'Trên bàn không đủ hàng để bán'}</h2>
        <p className="ts-sub">
          {info.isStart
            ? `${info.label} chưa ghi số hàng bày ra bàn, nên web không biết trên bàn có gì. Ghi ngay rồi bán tiếp.`
            : 'Có thể bạn đã mang thêm hàng lên bàn nhưng quên ghi “Fill thêm”. Ghi ngay rồi bán tiếp.'}
        </p>
        <ul className="ts-list">
          {info.short.map((x) => {
            const v = qty[x.productId] ?? min(x);
            return (
              <li key={x.productId}>
                <div>
                  <b>{x.name}</b>
                  <small>
                    {info.isStart ? `Đang bán ${x.want}` : `Trên bàn còn ${x.onTable}, đang bán ${x.want}`} · trong thùng {x.inBox}
                  </small>
                </div>
                <span className="dc-stepper">
                  <button type="button" aria-label={`Bớt ${x.name}`} disabled={v <= min(x)} onClick={() => setQty((q) => ({ ...q, [x.productId]: v - 1 }))}>
                    −
                  </button>
                  <input
                    type="number"
                    inputMode="numeric"
                    aria-label={`${info.isStart ? 'Bày' : 'Fill'} ${x.name}`}
                    value={v}
                    onChange={(e) => setQty((q) => ({ ...q, [x.productId]: Math.max(min(x), Math.floor(Number(e.target.value) || 0)) }))}
                    onFocus={(e) => e.target.select()}
                  />
                  <button type="button" aria-label={`Thêm ${x.name}`} disabled={v >= max(x)} onClick={() => setQty((q) => ({ ...q, [x.productId]: v + 1 }))}>
                    +
                  </button>
                </span>
              </li>
            );
          })}
        </ul>
        {lacking.length > 0 && (
          <p className="ts-warn">
            {lacking.map((x) => x.name).join(', ')}: cả điểm không còn đủ hàng – giảm số lượng trong giỏ, hoặc báo người phụ trách nhập thêm hàng.
          </p>
        )}
        <Button type="primary" size="large" block loading={saving} disabled={lacking.length > 0} onClick={save}>
          {info.isStart ? 'Ghi hàng bày lên bàn & bán tiếp' : 'Ghi fill & bán tiếp'}
        </Button>
        <div className="ts-more">
          <Button type="link" onClick={() => navigate(`/stock-check?w=${warehouseId ?? ''}&s=${info.scheduleId}&tab=${info.isStart ? 'start' : 'fill'}`)}>
            Mở trang Kiểm hàng
          </Button>
          <Button type="text" onClick={onClose}>
            Để sau
          </Button>
        </div>
      </div>
    </Modal>
  );
}
