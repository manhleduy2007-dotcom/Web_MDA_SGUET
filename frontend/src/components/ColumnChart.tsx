import { useMemo, useState } from 'react';

export interface ColumnPoint {
  key: string;
  /** Nhãn trục X (ngắn) */
  label: string;
  /** Nhãn đầy đủ trong tooltip */
  title: string;
  value: number;
  /** Dòng phụ trong tooltip, VD "3 đơn" */
  sub?: string;
}

/** 1.234.000 → "1,2tr" · 85.000 → "85k" */
export const compactVnd = (v: number) => {
  if (v >= 1_000_000) return `${(v / 1_000_000).toFixed(v % 1_000_000 === 0 ? 0 : 1).replace('.', ',')}tr`;
  if (v >= 1_000) return `${Math.round(v / 1_000)}k`;
  return String(v);
};

function niceTicks(max: number, count = 4) {
  if (max <= 0) return [0, 1];
  const raw = max / count;
  const mag = 10 ** Math.floor(Math.log10(raw));
  const step = [1, 2, 2.5, 5, 10].map((m) => m * mag).find((s) => s >= raw) ?? 10 * mag;
  const ticks: number[] = [];
  for (let v = 0; v <= max + step * 0.001; v += step) ticks.push(v);
  if (ticks[ticks.length - 1] < max) ticks.push(ticks[ticks.length - 1] + step);
  return ticks;
}

/**
 * Biểu đồ cột chuẩn iOS-native & tabular-nums:
 * Cột cao nhất nhấn Blaze Orange dịu (#dd6d31), cột khác dùng Baltic Blue (#33658a), hover Honey Bronze (#f6ae2d).
 */
export default function ColumnChart({
  data,
  height = 204,
  format,
  emptyText = 'Chưa có số liệu',
}: {
  data: ColumnPoint[];
  height?: number;
  format: (v: number) => string;
  emptyText?: string;
}) {
  const [hover, setHover] = useState<number | null>(null);
  const ticks = useMemo(() => niceTicks(Math.max(0, ...data.map((d) => d.value))), [data]);
  const top = ticks[ticks.length - 1] || 1;
  const maxIdx = data.reduce((best, d, i) => (d.value > (data[best]?.value ?? -1) ? i : best), 0);
  const labelEvery = Math.ceil(data.length / 12);
  const total = data.reduce((s, d) => s + d.value, 0);

  if (!data.length || total === 0) {
    return (
      <div
        style={{
          height,
          display: 'grid',
          placeItems: 'center',
          color: 'var(--text-muted)',
          border: '1px dashed var(--separator)',
          borderRadius: 'var(--radius)',
        }}
      >
        {emptyText}
      </div>
    );
  }

  const axisW = 46;
  const plotH = height - 28;
  return (
    <div style={{ position: 'relative', height, userSelect: 'none' }} role="img" aria-label="Biểu đồ doanh thu theo cột">
      {/* Lưới + trục Y */}
      {ticks.map((t) => {
        const y = plotH - (t / top) * plotH;
        return (
          <div key={t} style={{ position: 'absolute', left: 0, right: 0, top: y, display: 'flex', alignItems: 'center' }}>
            <span
              className="num"
              style={{ width: axisW - 8, textAlign: 'right', fontSize: 11, color: 'var(--text-muted)', transform: 'translateY(-50%)' }}
            >
              {compactVnd(t)}
            </span>
            <div
              style={{
                flex: 1,
                height: 1,
                background: t === 0 ? 'var(--border-control)' : 'var(--border-rule)',
                marginLeft: 8,
              }}
            />
          </div>
        );
      })}

      {/* Cột tương tác bằng button thật để hỗ trợ bàn phím */}
      <div style={{ position: 'absolute', left: axisW, right: 0, top: 0, height: plotH, display: 'flex' }}>
        {data.map((d, i) => {
          const h = Math.max(d.value > 0 ? 4 : 0, (d.value / top) * plotH);
          const isPeak = i === maxIdx && d.value > 0;
          const showValue = d.value > 0 && (isPeak || i === data.length - 1);
          const active = hover === i;
          return (
            <button
              key={d.key}
              type="button"
              className="chart-col-btn"
              aria-label={`${d.title}: ${format(d.value)}${d.sub ? ` (${d.sub})` : ''}`}
              aria-pressed={active}
              onMouseEnter={() => setHover(i)}
              onMouseLeave={() => setHover(null)}
              onFocus={() => setHover(i)}
              onBlur={() => setHover(null)}
              onClick={() => setHover(active ? null : i)}
              style={{
                flex: 1,
                position: 'relative',
                cursor: 'pointer',
                background: active ? 'var(--baltic-tint)' : 'transparent',
                border: 0,
                padding: 0,
                borderRadius: 8,
              }}
            >
              {showValue && (
                <div
                  className="num"
                  style={{
                    position: 'absolute',
                    bottom: h + 4,
                    left: 0,
                    right: 0,
                    textAlign: 'center',
                    fontSize: 11.5,
                    fontWeight: 700,
                    color: 'var(--text)',
                  }}
                >
                  {compactVnd(d.value)}
                </div>
              )}
              <div
                style={{
                  position: 'absolute',
                  bottom: 0,
                  left: '50%',
                  transform: 'translateX(-50%)',
                  width: 'min(26px, 64%)',
                  height: h,
                  background: active ? 'var(--amber)' : isPeak ? 'var(--brand)' : 'var(--cobalt)',
                  opacity: hover === null || active ? 1 : 0.42,
                  borderRadius: '6px 6px 0 0',
                  transition: 'opacity .14s ease, height .24s ease, background .14s ease',
                }}
              />
            </button>
          );
        })}
      </div>

      {/* Trục X */}
      <div style={{ position: 'absolute', left: axisW, right: 0, bottom: 0, height: 22, display: 'flex' }}>
        {data.map((d, i) => (
          <div
            key={d.key}
            className="num"
            style={{ flex: 1, textAlign: 'center', fontSize: 11, color: 'var(--text-muted)', whiteSpace: 'nowrap' }}
          >
            {i % labelEvery === 0 || i === data.length - 1 ? d.label : ''}
          </div>
        ))}
      </div>

      {/* Tooltip dùng nền xanh nước biển trong suốt / chữ Baltic Blue */}
      {hover !== null && (
        <div
          className="chart-tooltip"
          style={{
            position: 'absolute',
            top: 0,
            left: `calc(${axisW}px + (100% - ${axisW}px) * ${(hover + 0.5) / data.length})`,
            transform: `translateX(${hover / data.length > 0.7 ? '-100%' : hover / data.length < 0.3 ? '0' : '-50%'})`,
            padding: '8px 12px',
            pointerEvents: 'none',
            whiteSpace: 'nowrap',
            zIndex: 2,
          }}
        >
          <div style={{ fontSize: 11.5, fontWeight: 600, color: 'var(--text-muted)' }}>{data[hover].title}</div>
          <div className="num font-display" style={{ fontSize: 16, fontWeight: 700, color: 'var(--heading)' }}>
            {format(data[hover].value)}
          </div>
          {data[hover].sub && <div className="num" style={{ fontSize: 12, color: 'var(--text-muted)' }}>{data[hover].sub}</div>}
        </div>
      )}
    </div>
  );
}
