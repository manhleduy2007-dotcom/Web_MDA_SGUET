import {
  ArrowLeftOutlined,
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
  Result,
  Row,
  Select,
  Space,
  Statistic,
  Table,
  Tag,
  Typography,
} from "antd";
import { useMemo, useState } from "react";
import { Link, useParams } from "react-router-dom";
import { errorMessage, get, put } from "../api/client";
import type {
  ItemStat,
  Order,
  Paginated,
  Shift,
  StockCheck,
} from "../api/types";
import { useAuth } from "../hooks/auth";
import { useUserOptions } from "../hooks/queries";
import {
  dateTime,
  money,
  ORDER_STATUS,
  PAYMENT_METHOD,
  time,
} from "../utils/format";
import ResponsiveTable from "../components/ResponsiveTable";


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
        {shift.status === "OPEN" && (
          <Typography.Text type="secondary" style={{ fontSize: 12 }}>
            Ca tự kết thúc theo giờ (bán nốt thêm 15 phút)
          </Typography.Text>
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
          {opening.length > 0 && (
            <Card title="Kiểm đếm đầu ca" style={{ marginBottom: 16 }}>
              <ChecksTable checks={opening} />
            </Card>
          )}
          {shift.status === "CLOSED" && closing.length > 0 && (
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
            ...(isAdmin ? [{ title: "Mã", dataIndex: "code" }] : []),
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

    </>
  );
}
