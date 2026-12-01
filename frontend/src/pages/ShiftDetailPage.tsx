import {
  ArrowLeftOutlined,
  CheckCircleOutlined,
  ExportOutlined,
  LoginOutlined,
  WarningOutlined,
  CheckOutlined,
} from "@ant-design/icons";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import {
  Alert,
  App,
  Button,
  Card,
  Col,
  Descriptions,
  Divider,
  Input,
  InputNumber,
  Modal,
  Result,
  Row,
  Select,
  Space,
  Statistic,
  Table,
  Tag,
  Typography,
} from "antd";
import { useEffect, useMemo, useState } from "react";
import { Link, useParams } from "react-router-dom";
import { errorMessage, get, post, put } from "../api/client";
import type {
  AppSettings,
  Discrepancy,
  ItemStat,
  Order,
  Paginated,
  Shift,
  StockCheck,
} from "../api/types";
import StockCheckTable, {
  checksPayload,
  type CheckValues,
} from "../components/StockCheckTable";
import { useAuth } from "../hooks/auth";
import { useStocks, useUserOptions } from "../hooks/queries";
import {
  dateTime,
  money,
  moneyInput,
  ORDER_STATUS,
  PAYMENT_METHOD,
  time,
} from "../utils/format";
import { DiscrepancyAlert } from "./ShiftsPage";
import ResponsiveTable from "../components/ResponsiveTable";

function CloseShiftModal({
  shift,
  open,
  onClose,
}: {
  shift: Shift;
  open: boolean;
  onClose: () => void;
}) {
  const { message, modal } = App.useApp();
  const qc = useQueryClient();
  const { data: allStocks = [] } = useStocks(open ? shift.warehouseId : undefined);
  const stocks = useMemo(() => allStocks.filter((s) => s.stocked), [allStocks]);
  const [checks, setChecks] = useState<CheckValues>({});
  const [cash, setCash] = useState<number | null>(null);
  const [transfer, setTransfer] = useState<number | null>(null);
  const [note, setNote] = useState("");
  const { data: settings } = useQuery({
    queryKey: ["settings"],
    queryFn: () => get<AppSettings>("/settings"),
    enabled: open,
  });
  const salesFund = settings?.funds.SALES;
  const transferExpected = shift.summary?.transferSales ?? 0;
  const [loading, setLoading] = useState(false);
  const expected = shift.summary?.expectedCash ?? 0;

  useEffect(() => {
    if (open)
      setChecks(
        Object.fromEntries(stocks.map((s) => [s.productId, s.quantity])),
      );
  }, [stocks, open]);

  const submit = async () => {
    if (cash === null) return message.warning("Nhập số tiền mặt đếm được");
    setLoading(true);
    try {
      const res = await post<{ discrepancies: Discrepancy[] }>(
        `/shifts/${shift.id}/close`,
        {
          closingCashCounted: cash,
          closingTransferCounted: transfer ?? undefined,
          closingNote: note.trim() || undefined,
          stockChecks: checksPayload(checks),
        },
      );
      qc.invalidateQueries({ queryKey: ["shifts"] });
      qc.invalidateQueries({ queryKey: ["shift", shift.id] });
      onClose();
      const diff = cash - expected;
      if (res.discrepancies.length || diff !== 0) {
        modal.warning({
          title: "Kết ca có chênh lệch",
          content: (
            <Space direction="vertical">
              {diff !== 0 && (
                <b className="stat-diff-neg">Tiền mặt lệch {money(diff)}</b>
              )}
              <DiscrepancyAlert
                items={res.discrepancies}
                title="Hàng tồn lệch"
              />
              <span>Hãy ghi chú và báo lên group nhân sự.</span>
            </Space>
          ),
        });
      } else {
        message.success("Đã kết ca – mọi thứ khớp!");
      }
    } catch (e) {
      message.error(errorMessage(e));
    } finally {
      setLoading(false);
    }
  };

  return (
    <Modal
      title={`Kết ca #${shift.id}`}
      open={open}
      onCancel={onClose}
      onOk={submit}
      okText="Kết ca"
      confirmLoading={loading}
      width={640}
      destroyOnHidden
    >
      <Space direction="vertical" style={{ width: "100%" }}>
        <Descriptions size="small" column={1} bordered>
          <Descriptions.Item label="Tiền mặt dự kiến">
            <b>{money(expected)}</b>
            <div style={{ fontSize: 12, color: "var(--text-muted)" }}>
              = bàn giao {money(shift.summary?.openingCash)} + bán{" "}
              {money(shift.summary?.cashSales)} + quyên góp{" "}
              {money(shift.summary?.cashDonations)}
            </div>
          </Descriptions.Item>
        </Descriptions>
        <Typography.Text strong>
          Tiền mặt đếm thực tế{" "}
          <Typography.Text type="danger">*</Typography.Text>
        </Typography.Text>
        <InputNumber
          size="large"
          aria-label="Tiền mặt đếm thực tế"
          style={{ width: "100%" }}
          placeholder="Đếm tiền trong hộp rồi nhập"
          min={0}
          step={10000}
          value={cash}
          onChange={setCash}
          inputMode="numeric"
          {...moneyInput}
          addonAfter="đ"
        />
        {cash !== null && (
          <Typography.Text
            strong
            className={
              cash - expected === 0 ? "stat-diff-pos" : "stat-diff-neg"
            }
          >
            {cash - expected === 0 ? (
              <>
                <CheckCircleOutlined aria-hidden /> Khớp
              </>
            ) : (
              <>
                <WarningOutlined aria-hidden /> Lệch {money(cash - expected)}
              </>
            )}
          </Typography.Text>
        )}
        <Divider orientation="left" plain>
          Đối chiếu chuyển khoản ({shift.summary?.transferOrders ?? 0} đơn ·{" "}
          {money(transferExpected)})
        </Divider>
        {!!shift.summary?.transferMissingBills && (
          <Typography.Text type="warning">
            <WarningOutlined aria-hidden /> {shift.summary.transferMissingBills}{" "}
            đơn chuyển khoản chưa có ảnh bill
          </Typography.Text>
        )}
        {salesFund?.fundLink && (
          <Button
            icon={<ExportOutlined />}
            href={salesFund.fundLink}
            target="_blank"
            rel="noopener noreferrer"
          >
            Mở {salesFund.displayName} để kiểm tra
          </Button>
        )}
        <Typography.Text strong>
          Tổng chuyển khoản của ca thấy trên quỹ{" "}
          <Typography.Text type="secondary">(không bắt buộc)</Typography.Text>
        </Typography.Text>
        <InputNumber
          aria-label="Tổng chuyển khoản của ca thấy trên quỹ"
          style={{ width: "100%" }}
          placeholder="Hỏi người giữ quỹ rồi nhập"
          min={0}
          step={10000}
          value={transfer}
          onChange={setTransfer}
          inputMode="numeric"
          {...moneyInput}
          addonAfter="đ"
        />
        {transfer !== null && (
          <Typography.Text
            strong
            className={
              transfer - transferExpected === 0
                ? "stat-diff-pos"
                : "stat-diff-neg"
            }
          >
            {transfer - transferExpected === 0 ? (
              <>
                <CheckCircleOutlined aria-hidden /> Khớp với hệ thống
              </>
            ) : (
              `Lệch ${money(transfer - transferExpected)} so với hệ thống`
            )}
          </Typography.Text>
        )}
        <Input.TextArea
          placeholder="Ghi chú quan trọng (nếu có)"
          value={note}
          onChange={(e) => setNote(e.target.value)}
          maxLength={1000}
        />
        <Divider orientation="left" plain>
          Kiểm đếm hàng cuối ca
        </Divider>
        <StockCheckTable rows={stocks} values={checks} onChange={setChecks} />
      </Space>
    </Modal>
  );
}

function ItemsTable({ items }: { items: ItemStat[] }) {
  return (
    <Table<ItemStat>
      rowKey="productId"
      size="small"
      pagination={false}
      dataSource={items}
      locale={{ emptyText: "Chưa bán món nào" }}
      columns={[
        { title: "Mặt hàng", dataIndex: "name" },
        {
          title: "SL",
          dataIndex: "quantity",
          align: "right",
          render: (v, r) => `${v} ${r.unit}`,
        },
        {
          title: "Thành tiền",
          dataIndex: "revenue",
          align: "right",
          render: money,
        },
      ]}
      summary={(rows) =>
        rows.length ? (
          <Table.Summary.Row>
            <Table.Summary.Cell index={0}>
              <b>Tổng</b>
            </Table.Summary.Cell>
            <Table.Summary.Cell index={1} align="right">
              <b>{rows.reduce((s, r) => s + r.quantity, 0)}</b>
            </Table.Summary.Cell>
            <Table.Summary.Cell index={2} align="right">
              <b>{money(rows.reduce((s, r) => s + r.revenue, 0))}</b>
            </Table.Summary.Cell>
          </Table.Summary.Row>
        ) : null
      }
    />
  );
}

function ChecksTable({ checks }: { checks: StockCheck[] }) {
  return (
    <Table<StockCheck>
      rowKey="id"
      size="small"
      pagination={false}
      dataSource={checks}
      columns={[
        { title: "Mặt hàng", dataIndex: ["product", "name"] },
        { title: "Hệ thống", dataIndex: "expectedQty", align: "right" },
        { title: "Thực tế", dataIndex: "actualQty", align: "right" },
        {
          title: "Lệch",
          key: "diff",
          align: "right",
          render: (_, c) => {
            const d = c.actualQty - c.expectedQty;
            return d === 0 ? (
              <CheckOutlined style={{ color: "var(--ok)" }} aria-label="Khớp" />
            ) : (
              <b className={d < 0 ? "stat-diff-neg" : "stat-diff-pos"}>
                {d > 0 ? `+${d}` : d}
              </b>
            );
          },
        },
      ]}
    />
  );
}

export default function ShiftDetailPage() {
  const id = Number(useParams().id);
  const { user, isAdmin } = useAuth();
  const { message } = App.useApp();
  const qc = useQueryClient();
  const { data: users = [] } = useUserOptions();
  const [closeOpen, setCloseOpen] = useState(false);
  const [memberIds, setMemberIds] = useState<number[] | null>(null);

  const {
    data: shift,
    isLoading,
    isError,
  } = useQuery({
    queryKey: ["shift", id],
    queryFn: () => get<Shift>(`/shifts/${id}`),
    refetchInterval: (q) => (q.state.data?.status === "OPEN" ? 20_000 : false),
  });
  const { data: orders } = useQuery({
    queryKey: ["orders", { shiftId: id }],
    queryFn: () =>
      get<Paginated<Order>>("/orders", { shiftId: id, pageSize: 200 }),
    enabled: !!shift,
  });

  const canManage =
    !!shift &&
    shift.status === "OPEN" &&
    (isAdmin || shift.leadId === user?.id);
  const isMember = !!shift?.members.some((m) => m.userId === user?.id);
  const join = async () => {
    try {
      await post(`/shifts/${id}/join`);
      message.success("Đã vào ca");
      qc.invalidateQueries({ queryKey: ["shift", id] });
      qc.invalidateQueries({ queryKey: ["shifts"] });
    } catch (e) {
      message.error(errorMessage(e));
    }
  };
  const opening = useMemo(
    () => shift?.stockChecks?.filter((c) => c.phase === "OPENING") ?? [],
    [shift],
  );
  const closing = useMemo(
    () => shift?.stockChecks?.filter((c) => c.phase === "CLOSING") ?? [],
    [shift],
  );

  if (isLoading) return <Card loading />;
  if (isError || !shift)
    return (
      <Result
        status="404"
        title="Không tìm thấy ca"
        extra={<Link to="/shifts">Quay lại</Link>}
      />
    );
  const s = shift.summary!;

  const saveMembers = async () => {
    try {
      await put(`/shifts/${id}/members`, { memberIds: memberIds ?? [] });
      message.success("Đã cập nhật thành viên");
      setMemberIds(null);
      qc.invalidateQueries({ queryKey: ["shift", id] });
      qc.invalidateQueries({ queryKey: ["shifts"] });
    } catch (e) {
      message.error(errorMessage(e));
    }
  };

  return (
    <>
      <Space style={{ marginBottom: 16 }} wrap>
        <Link to="/shifts">
          <ArrowLeftOutlined /> Ca trực
        </Link>
        <Typography.Title level={4} style={{ margin: 0 }}>
          Ca #{shift.id} – {shift.warehouse.name}
        </Typography.Title>
        {shift.status === "OPEN" ? (
          <Tag color="processing">Đang mở</Tag>
        ) : (
          <Tag>Đã kết</Tag>
        )}
        {shift.status === "OPEN" && !isMember && (
          <Button type="primary" icon={<LoginOutlined />} onClick={join}>
            Vào ca
          </Button>
        )}
      </Space>

      {shift.status === "CLOSED" &&
        s.currentExpectedCash !== s.expectedCash && (
          <Alert
            type="warning"
            showIcon
            style={{ marginBottom: 16 }}
            message={`Có đơn bị huỷ/sửa sau khi kết ca: tiền mặt dự kiến lúc kết ca ${money(s.expectedCash)}, hiện tại ${money(s.currentExpectedCash)}. Nhớ đối chiếu với bộ phận tài chính.`}
          />
        )}
      <Row gutter={[16, 16]}>
        <Col xs={12} md={6}>
          <Card>
            <Statistic
              title="Bán tiền mặt"
              value={s.cashSales}
              suffix="đ"
              groupSeparator="."
            />
          </Card>
        </Col>
        <Col xs={12} md={6}>
          <Card>
            <Statistic
              title="Bán chuyển khoản"
              value={s.transferSales}
              suffix="đ"
              groupSeparator="."
            />
          </Card>
        </Col>
        <Col xs={12} md={6}>
          <Card>
            <Statistic
              title="Quyên góp tiền"
              value={s.cashDonations + s.transferDonations}
              suffix="đ"
              groupSeparator="."
            />
          </Card>
        </Col>
        <Col xs={12} md={6}>
          <Card>
            <Statistic
              title={
                s.closingCashCounted === null
                  ? "Tiền mặt dự kiến"
                  : "Tiền mặt lệch"
              }
              value={
                s.closingCashCounted === null
                  ? s.expectedCash
                  : (s.cashDifference ?? 0)
              }
              suffix="đ"
              groupSeparator="."
              valueStyle={s.cashDifference ? { color: "#cf1322" } : undefined}
            />
          </Card>
        </Col>
      </Row>

      <Row gutter={[16, 16]} style={{ marginTop: 16 }}>
        <Col xs={24} lg={12}>
          <Card
            title="Thông tin ca"
            extra={
              canManage && (
                <Button
                  type="primary"
                  danger
                  icon={<CheckCircleOutlined />}
                  onClick={() => setCloseOpen(true)}
                >
                  Kết ca
                </Button>
              )
            }
          >
            <Descriptions column={1} size="small">
              <Descriptions.Item label="Trưởng ca">
                {shift.lead.fullName}
              </Descriptions.Item>
              <Descriptions.Item label="Mở lúc">
                {dateTime(shift.openedAt)}
              </Descriptions.Item>
              <Descriptions.Item label="Kết lúc">
                {dateTime(shift.closedAt)}
              </Descriptions.Item>
              <Descriptions.Item label="Tiền nhận bàn giao">
                {money(s.openingCash)}
              </Descriptions.Item>
              <Descriptions.Item label="Tiền mặt dự kiến">
                {money(s.expectedCash)}
              </Descriptions.Item>
              <Descriptions.Item label="Tiền mặt đếm cuối ca">
                {s.closingCashCounted === null
                  ? "—"
                  : money(s.closingCashCounted)}
              </Descriptions.Item>
              <Descriptions.Item label="Chuyển khoản">
                {s.transferOrders} đơn · {money(s.transferSales)}
                {s.transferMissingBills > 0 && (
                  <Typography.Text type="warning">
                    {" "}
                    · {s.transferMissingBills} đơn thiếu bill
                  </Typography.Text>
                )}
              </Descriptions.Item>
              {s.closingTransferCounted !== null && (
                <Descriptions.Item label="CK thấy trên quỹ">
                  {money(s.closingTransferCounted)}{" "}
                  {s.transferDifference ? (
                    <b className="stat-diff-neg">
                      (lệch {money(s.transferDifference)})
                    </b>
                  ) : (
                    <span className="stat-diff-pos">✓ khớp</span>
                  )}
                </Descriptions.Item>
              )}
              <Descriptions.Item label="Đơn">
                {s.paidOrders} đã thanh toán · {s.pendingOrders} chờ (
                {money(s.pendingAmount)}) · {s.cancelledOrders} huỷ
              </Descriptions.Item>
              {shift.openingNote && (
                <Descriptions.Item label="Ghi chú đầu ca">
                  {shift.openingNote}
                </Descriptions.Item>
              )}
              {shift.closingNote && (
                <Descriptions.Item label="Ghi chú cuối ca">
                  {shift.closingNote}
                </Descriptions.Item>
              )}
            </Descriptions>
            <Divider orientation="left" plain>
              Thành viên
            </Divider>
            {canManage ? (
              <Space.Compact style={{ width: "100%" }}>
                <Select
                  mode="multiple"
                  style={{ width: "100%" }}
                  showSearch
                  optionFilterProp="label"
                  value={
                    memberIds ??
                    shift.members
                      .filter((m) => m.userId !== shift.leadId)
                      .map((m) => m.userId)
                  }
                  onChange={setMemberIds}
                  options={users
                    .filter((u) => u.id !== shift.leadId)
                    .map((u) => ({ value: u.id, label: u.fullName }))}
                />
                <Button
                  type="primary"
                  disabled={memberIds === null}
                  onClick={saveMembers}
                >
                  Lưu
                </Button>
              </Space.Compact>
            ) : (
              shift.members.map((m) => (
                <Tag key={m.userId}>{m.user.fullName}</Tag>
              ))
            )}
          </Card>
        </Col>
        <Col xs={24} lg={12}>
          <Card title="Đã bán trong ca" style={{ marginBottom: 16 }}>
            <ItemsTable items={s.items} />
          </Card>
          <Card title="Kiểm đếm đầu ca" style={{ marginBottom: 16 }}>
            {opening.length ? (
              <ChecksTable checks={opening} />
            ) : (
              <Typography.Text type="secondary">Không có</Typography.Text>
            )}
          </Card>
          {shift.status === "CLOSED" && (
            <Card title="Kiểm đếm cuối ca">
              {closing.length ? (
                <ChecksTable checks={closing} />
              ) : (
                <Typography.Text type="secondary">Không có</Typography.Text>
              )}
            </Card>
          )}
        </Col>
      </Row>

      <Card
        title={`Đơn hàng trong ca (${orders?.total ?? 0})`}
        style={{ marginTop: 16 }}
      >
        <ResponsiveTable<Order>
          renderCard={(o) => (
            <>
              <div className="m-card-head">
                <div>
                  <b>{o.code}</b>{" "}
                  <span style={{ color: "var(--text-muted)", fontSize: 12 }}>
                    {time(o.createdAt)}
                  </span>
                  {o.buyerName && (
                    <div style={{ fontSize: 13 }}>{o.buyerName}</div>
                  )}
                </div>
                <Tag
                  color={ORDER_STATUS[o.status].color}
                  style={{ marginInlineEnd: 0 }}
                >
                  {ORDER_STATUS[o.status].label}
                </Tag>
              </div>
              <div style={{ fontSize: 13, color: "#555" }}>
                {o.items
                  .map((i) => `${i.product.name} ×${i.quantity}`)
                  .join(" · ")}
              </div>
              <div
                style={{
                  display: "flex",
                  justifyContent: "space-between",
                  marginTop: 6,
                }}
              >
                <span style={{ color: "var(--text-muted)", fontSize: 12 }}>
                  {PAYMENT_METHOD[o.paymentMethod]}
                </span>
                <b>{money(o.totalAmount)}</b>
              </div>
            </>
          )}
          rowKey="id"
          size="small"
          dataSource={orders?.items}
          scroll={{ x: 600 }}
          pagination={{ pageSize: 20 }}
          columns={[
            { title: "Giờ", dataIndex: "createdAt", render: time },
            { title: "Mã", dataIndex: "code" },
            { title: "Người mua", dataIndex: "buyerName" },
            {
              title: "Mặt hàng",
              key: "items",
              render: (_, o) =>
                o.items
                  .map((i) => `${i.product.name}×${i.quantity}`)
                  .join(", "),
            },
            {
              title: "Tiền",
              dataIndex: "totalAmount",
              align: "right",
              render: money,
            },
            {
              title: "HT",
              dataIndex: "paymentMethod",
              render: (v: Order["paymentMethod"]) => PAYMENT_METHOD[v],
            },
            {
              title: "TT",
              dataIndex: "status",
              render: (v: Order["status"]) => (
                <Tag color={ORDER_STATUS[v].color}>{ORDER_STATUS[v].label}</Tag>
              ),
            },
          ]}
        />
      </Card>

      {canManage && (
        <CloseShiftModal
          shift={shift}
          open={closeOpen}
          onClose={() => setCloseOpen(false)}
        />
      )}
    </>
  );
}
