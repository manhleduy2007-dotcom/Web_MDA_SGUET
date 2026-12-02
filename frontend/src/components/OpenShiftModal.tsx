import { useQuery, useQueryClient } from '@tanstack/react-query';
import { Alert, App, Divider, Form, Input, InputNumber, Modal, Select, Typography } from 'antd';
import { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { errorMessage, get, post } from '../api/client';
import type { Discrepancy, ScheduleView, Shift, StockRow, UserRef, Warehouse } from '../api/types';
import { useAuth } from '../hooks/auth';
import { useStocks, useUserOptions, useWarehouses } from '../hooks/queries';
import { dateTime, money, moneyInput } from '../utils/format';
import StockCheckTable, { checksPayload, type CheckValues } from './StockCheckTable';

const EMPTY_WAREHOUSES: Warehouse[] = [];
const EMPTY_USERS: UserRef[] = [];
const EMPTY_STOCKS: StockRow[] = [];

export interface OpenShiftTarget {
  warehouseId?: number;
  schedule?: ScheduleView;
}

export function DiscrepancyAlert({ items, title }: { items: Discrepancy[]; title: string }) {
  if (!items.length) return null;
  return (
    <Alert
      type="error"
      showIcon
      message={title}
      description={
        <ul style={{ margin: 0, paddingLeft: 18 }}>
          {items.map((d) => (
            <li key={d.productId} className="num">
              {d.productName}: hệ thống {d.expectedQty}, thực tế {d.actualQty} ({d.diff > 0 ? '+' : ''}
              {d.diff})
            </li>
          ))}
        </ul>
      }
    />
  );
}

/**
 * Hộp thoại nhận ca / mở ca ngoài lịch — dùng chung cho Ca trực, Ca của tôi và Bán hàng.
 */
export default function OpenShiftModal({
  target,
  onClose,
}: {
  target: OpenShiftTarget | null;
  onClose: () => void;
}) {
  const { message, modal } = App.useApp();
  const qc = useQueryClient();
  const navigate = useNavigate();
  const { user } = useAuth();
  const [form] = Form.useForm();
  const [submitting, setSubmitting] = useState(false);
  const open = !!target;
  const schedule = target?.schedule;
  const watchedWh: number | undefined = Form.useWatch('warehouseId', form);
  const warehouseId = schedule?.warehouseId ?? target?.warehouseId ?? watchedWh;
  const { data: warehousesData } = useWarehouses();
  const { data: usersData } = useUserOptions();
  const { data: stocksData } = useStocks(open ? warehouseId : undefined, open);
  const warehouses = warehousesData ?? EMPTY_WAREHOUSES;
  const users = usersData ?? EMPTY_USERS;
  const stocks = stocksData ?? EMPTY_STOCKS;
  const [checks, setChecks] = useState<CheckValues>({});

  const { data: handover } = useQuery({
    queryKey: ['shift-handover', warehouseId],
    queryFn: () =>
      get<{ openShiftId: number | null; previousShift: Shift | null; suggestedOpeningCash: number }>('/shifts/handover', {
        warehouseId,
      }),
    enabled: !!warehouseId && open,
  });

  useEffect(() => {
    if (open) form.setFieldsValue({ warehouseId: target?.schedule?.warehouseId ?? target?.warehouseId, memberIds: [] });
  }, [open, target, form]);

  useEffect(() => {
    if (handover) form.setFieldValue('openingCash', handover.suggestedOpeningCash);
  }, [handover, form]);

  useEffect(() => {
    if (!open || !stocks.length) {
      setChecks((prev) => (Object.keys(prev).length ? {} : prev));
      return;
    }
    setChecks(Object.fromEntries(stocks.map((s) => [s.productId, s.quantity])));
  }, [open, stocks]);

  const submit = async () => {
    const v = await form.validateFields();
    setSubmitting(true);
    try {
      const res = await post<{ id: number; discrepancies: Discrepancy[] }>('/shifts', {
        warehouseId,
        scheduleId: schedule?.id,
        openingCash: v.openingCash ?? 0,
        openingNote: v.openingNote?.trim() || undefined,
        memberIds: v.memberIds ?? [],
        stockChecks: checksPayload(checks),
      });
      qc.invalidateQueries({ queryKey: ['shifts'] });
      qc.invalidateQueries({ queryKey: ['overview'] });
      qc.invalidateQueries({ queryKey: ['schedules'] });
      onClose();
      form.resetFields();
      if (res.discrepancies.length) {
        modal.warning({
          title: 'Có chênh lệch hàng tồn đầu ca',
          content: (
            <>
              <DiscrepancyAlert items={res.discrepancies} title="Đã ghi nhận chênh lệch" />
              <p style={{ marginTop: 12 }}>
                <b>Hãy báo ngay lên group nhân sự</b> để xử lý.
              </p>
            </>
          ),
        });
      } else {
        message.success(schedule ? `Đã nhận ${schedule.label}` : 'Đã mở ca');
      }
      navigate(`/shifts/${res.id}`);
    } catch (e) {
      message.error(errorMessage(e));
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <Modal
      title={
        schedule
          ? `Nhận ${schedule.label} (${schedule.startTime}–${schedule.endTime}) · ${schedule.warehouseName}`
          : 'Mở ca ngoài lịch'
      }
      open={open}
      onCancel={onClose}
      onOk={submit}
      okText={schedule ? 'Nhận ca' : 'Mở ca'}
      confirmLoading={submitting}
      width={640}
      destroyOnHidden
    >
      <Form form={form} layout="vertical">
        {schedule ? (
          <div
            style={{
              background: 'var(--surface-subtle)',
              border: '1px solid var(--border-subtle)',
              borderRadius: 'var(--radius)',
              padding: '10px 12px',
              marginBottom: 14,
            }}
          >
            <div>
              <span style={{ color: 'var(--text-muted)' }}>Trưởng ca:</span>{' '}
              <b>{schedule.lead?.fullName ?? '(chưa xếp – bạn sẽ là trưởng ca)'}</b>
            </div>
            <div style={{ marginTop: 4 }}>
              <span style={{ color: 'var(--text-muted)' }}>Thành viên:</span>{' '}
              {schedule.members.length ? schedule.members.map((m) => m.fullName).join(', ') : '(chưa xếp)'}
            </div>
            <Typography.Text type="secondary" style={{ fontSize: 12, display: 'block', marginTop: 4 }}>
              Thành viên trong lịch được tự động vào ca. Người đến thay bấm nút “Vào ca”.
            </Typography.Text>
          </div>
        ) : (
          <Form.Item name="warehouseId" label="Điểm bán" rules={[{ required: true, message: 'Chọn điểm bán' }]}>
            <Select options={warehouses.filter((w) => w.isSalesPoint).map((w) => ({ value: w.id, label: w.name }))} />
          </Form.Item>
        )}
        {handover?.openShiftId && (
          <Alert
            type="error"
            showIcon
            style={{ marginBottom: 14 }}
            message={`Điểm này đang có ca #${handover.openShiftId} chưa kết thúc – ca trước phải kết ca trước.`}
          />
        )}
        {handover?.previousShift && (
          <Typography.Paragraph type="secondary" className="num">
            Ca trước: #{handover.previousShift.id} – trưởng ca {handover.previousShift.lead.fullName}, kết lúc{' '}
            {dateTime(handover.previousShift.closedAt)}, tiền mặt bàn giao{' '}
            <b>{money(handover.previousShift.closingCashCounted)}</b>
            {handover.previousShift.closingNote && <> – “{handover.previousShift.closingNote}”</>}
          </Typography.Paragraph>
        )}
        <Form.Item name="openingCash" label="Tiền mặt nhận bàn giao (đếm thực tế)" rules={[{ required: true }]}>
          <InputNumber style={{ width: '100%' }} min={0} step={10000} inputMode="numeric" {...moneyInput} addonAfter="đ" />
        </Form.Item>
        {!schedule && (
          <Form.Item name="memberIds" label="Thành viên trong ca (ngoài bạn)">
            <Select
              mode="multiple"
              showSearch
              optionFilterProp="label"
              options={users.filter((u) => u.id !== user?.id).map((u) => ({ value: u.id, label: `${u.fullName} (${u.username})` }))}
            />
          </Form.Item>
        )}
        <Form.Item name="openingNote" label="Ghi chú bàn giao">
          <Input.TextArea autoSize={{ minRows: 1, maxRows: 4 }} maxLength={1000} />
        </Form.Item>
      </Form>
      {warehouseId && (
        <>
          <Divider orientation="left" plain>
            Kiểm đếm hàng đầu ca
          </Divider>
          <Typography.Paragraph type="secondary" style={{ fontSize: 12 }}>
            Đếm thực tế và sửa số nếu khác hệ thống. Chênh lệch sẽ được ghi nhận để admin xử lý.
          </Typography.Paragraph>
          <StockCheckTable rows={stocks} values={checks} onChange={setChecks} />
        </>
      )}
    </Modal>
  );
}
