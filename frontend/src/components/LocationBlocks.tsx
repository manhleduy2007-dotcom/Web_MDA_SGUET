import { AppstoreOutlined, HomeOutlined } from '@ant-design/icons';
import { Col, Grid, Row } from 'antd';
import type { ReactNode } from 'react';
import type { LocTone } from '../utils/format';

export type LocationKey = 'ALL' | number;

export interface LocationBlockItem {
  key: LocationKey;
  title: string;
  subtitle?: string | null;
  lines: ReactNode[];
  /** Nhãn trạng thái góc phải (VD: đang có ca mở) */
  badge?: ReactNode;
  tone?: 'all' | LocTone;
}

const TONES = ['brand', 'cyan', 'amber', 'palm'] as const;

/** 1 ô địa điểm có thể bấm chọn (tông màu phân biệt theo 5 màu hệ thống) */
export function LocationBlock({
  active,
  onClick,
  icon,
  item,
  compact,
  tone = 'brand',
}: {
  compact?: boolean;
  active: boolean;
  onClick: () => void;
  icon: ReactNode;
  item: LocationBlockItem;
  tone?: 'all' | 'brand' | 'cyan' | 'amber' | 'palm';
}) {
  const pillBg =
    tone === 'cyan'
      ? 'var(--sky-reflection)'
      : tone === 'amber'
        ? 'var(--honey-bronze)'
        : tone === 'palm'
          ? 'var(--palm-leaf)'
          : tone === 'all'
            ? 'var(--baltic-blue)'
            : 'var(--blaze-orange)';
  const pillInk = tone === 'all' ? '#ffffff' : tone === 'brand' ? '#0f1821' : 'var(--cta-ink)';
  return (
    <button
      type="button"
      aria-pressed={active}
      data-tone={tone}
      onClick={onClick}
      className={`loc-card${compact ? ' compact' : ''}${active ? ' active' : ''}`}
    >
      <span className="loc-icon-box" aria-hidden="true">
        {icon}
      </span>
      <span style={{ minWidth: 0, flex: 1, display: 'block' }}>
        <span style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 6 }}>
          <span className="loc-card-title">
            {item.title}
          </span>
          {active && (
            <span
              style={{
                fontFamily: 'var(--font-display)',
                fontSize: 12,
                fontWeight: 700,
                letterSpacing: 'var(--tracking-caps)',
                textTransform: 'uppercase',
                padding: '2px 8px',
                background: pillBg,
                color: pillInk,
                borderRadius: 'var(--radius-sm)',
                whiteSpace: 'nowrap',
                flexShrink: 0,
              }}
            >
              Đang chọn
            </span>
          )}
        </span>
        {item.badge && <span style={{ display: 'block', margin: '4px 0 2px' }}>{item.badge}</span>}
        {item.subtitle && <span style={{ display: 'block', color: 'var(--text-muted)', fontSize: 12 }}>{item.subtitle}</span>}
        <span style={{ display: 'block', marginTop: 6, fontSize: 13, color: 'var(--text)', lineHeight: 1.55 }} className="num">
          {item.lines.map((l, i) => (
            <span key={i} style={{ display: 'block' }}>
              {l}
            </span>
          ))}
        </span>
      </span>
    </button>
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
  const toneFor = (it: LocationBlockItem, idx: number) =>
    it.tone ?? (it.key === 'ALL' ? ('all' as const) : TONES[(idx - (items[0]?.key === 'ALL' ? 1 : 0)) % TONES.length]);
  if (!screens.sm) {
    return (
      <div className="loc-strip">
        {items.map((it, idx) => (
          <div key={String(it.key)} className="loc-strip-item">
            <LocationBlock
              compact
              active={selected === it.key}
              onClick={() => onSelect(it.key)}
              icon={it.key === 'ALL' ? <AppstoreOutlined /> : <HomeOutlined />}
              item={it}
              tone={toneFor(it, idx)}
            />
          </div>
        ))}
      </div>
    );
  }
  const span = items.length <= 4 ? { xs: 24, sm: 12, xl: 24 / items.length } : { xs: 24, sm: 12, xl: 6 };
  return (
    <Row gutter={[12, 12]}>
      {items.map((it, idx) => (
        <Col key={String(it.key)} {...span}>
          <LocationBlock
            active={selected === it.key}
            onClick={() => onSelect(it.key)}
            icon={it.key === 'ALL' ? <AppstoreOutlined /> : <HomeOutlined />}
            item={it}
            tone={toneFor(it, idx)}
          />
        </Col>
      ))}
    </Row>
  );
}
