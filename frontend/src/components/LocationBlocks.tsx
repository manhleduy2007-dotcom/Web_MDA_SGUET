import { AppstoreOutlined, CheckCircleFilled, HomeOutlined } from '@ant-design/icons';
import { Col, Grid, Row, Space } from 'antd';
import type { ReactNode } from 'react';

const BRAND = 'var(--brand)';

export type LocationKey = 'ALL' | number;

export interface LocationBlockItem {
  key: LocationKey;
  title: string;
  subtitle?: string | null;
  lines: ReactNode[];
  /** Chấm trạng thái góc phải (VD: đang có ca mở) */
  badge?: ReactNode;
}

/** 1 ô địa điểm có thể bấm chọn */
export function LocationBlock({
  active,
  onClick,
  icon,
  item,
  compact,
}: {
  compact?: boolean;
  active: boolean;
  onClick: () => void;
  icon: ReactNode;
  item: LocationBlockItem;
}) {
  return (
    <div
      role="button"
      tabIndex={0}
      aria-pressed={active}
      onClick={onClick}
      onKeyDown={(e) => (e.key === 'Enter' || e.key === ' ') && onClick()}
      style={{
        cursor: 'pointer',
        height: '100%',
        borderRadius: 12,
        padding: compact ? 12 : 16,
        background: active ? '#fff0f5' : '#fff',
        border: `${active ? 2 : 1}px solid ${active ? BRAND : '#efdfe4'}`,
        transition: 'border-color .15s, background .15s',
        position: 'relative',
      }}
    >
      <Space align="start" size={12} style={{ width: '100%' }}>
        <div
          style={{
            width: compact ? 32 : 40,
            height: compact ? 32 : 40,
            borderRadius: 10,
            display: 'grid',
            placeItems: 'center',
            fontSize: 18,
            flexShrink: 0,
            background: active ? BRAND : '#fbeef3',
            color: active ? '#fff' : BRAND,
          }}
        >
          {icon}
        </div>
        <div style={{ minWidth: 0 }}>
          <div style={{ fontWeight: 700, fontSize: 15 }}>
            {item.title} {active && <CheckCircleFilled style={{ color: BRAND, fontSize: 14 }} />}
          </div>
          {item.badge && <div style={{ margin: '4px 0 2px' }}>{item.badge}</div>}
          {item.subtitle && <div style={{ color: 'var(--text-muted)', fontSize: 12 }}>{item.subtitle}</div>}
          <div style={{ marginTop: 6, fontSize: 13, color: '#444', lineHeight: 1.6 }}>
            {item.lines.map((l, i) => (
              <div key={i}>{l}</div>
            ))}
          </div>
        </div>
      </Space>
    </div>
  );
}

/** Hàng block: "Tất cả" + từng địa điểm */
export default function LocationBlocks({
  items,
  selected,
  onSelect,
}: {
  items: LocationBlockItem[];
  selected: LocationKey;
  onSelect: (k: LocationKey) => void;
}) {
  const screens = Grid.useBreakpoint();
  // Điện thoại: dải trượt ngang (block sau ló ra một chút để biết còn nữa), không chiếm cả màn hình
  if (!screens.sm) {
    return (
      <div className="loc-strip">
        {items.map((it) => (
          <div key={String(it.key)} className="loc-strip-item">
            <LocationBlock
              compact
              active={selected === it.key}
              onClick={() => onSelect(it.key)}
              icon={it.key === 'ALL' ? <AppstoreOutlined /> : <HomeOutlined />}
              item={it}
            />
          </div>
        ))}
      </div>
    );
  }
  const span = items.length <= 4 ? { xs: 24, sm: 12, xl: 24 / items.length } : { xs: 24, sm: 12, xl: 6 };
  return (
    <Row gutter={[12, 12]}>
      {items.map((it) => (
        <Col key={String(it.key)} {...span}>
          <LocationBlock
            active={selected === it.key}
            onClick={() => onSelect(it.key)}
            icon={it.key === 'ALL' ? <AppstoreOutlined /> : <HomeOutlined />}
            item={it}
          />
        </Col>
      ))}
    </Row>
  );
}
