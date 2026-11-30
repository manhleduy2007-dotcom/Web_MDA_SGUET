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
 * Biểu đồ cột Swiss Neo-Brutalist: cột hình chữ nhật sắc cạnh, đường lưới 1px, số tabular-nums.
 */
export default function ColumnChart({
  data,
  height = 220,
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
          border: '1px dashed var(--border-rule)',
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
    <div style={{ position: 'relative', height, userSelect: 'none' }} role="img" aria-label="Biểu đồ cột">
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

      {/* Cột cam ấm bo nhẹ đầu 4px */}
      <div style={{ position: 'absolute', left: axisW, right: 0, top: 0, height: plotH, display: 'flex' }}>
        {data.map((d, i) => {
          const h = Math.max(d.value > 0 ? 3 : 0, (d.value / top) * plotH);
          const showValue = d.value > 0 && (i === maxIdx || i === data.length - 1) && data.length > 1;
          const active = hover === i;
          return (
            <div
              key={d.key}
              onMouseEnter={() => setHover(i)}
              onMouseLeave={() => setHover(null)}
              onClick={() => setHover(active ? null : i)}
              style={{
                flex: 1,
                position: 'relative',
                cursor: 'pointer',
                background: active ? 'var(--brand-soft)' : undefined,
                borderRadius: 6,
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
                    fontSize: 11,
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
                  width: 'min(22px, 64%)',
                  height: h,
                  background: active ? 'var(--amber)' : 'var(--brand)',
                  opacity: hover === null || active ? 1 : 0.45,
                  borderRadius: '4px 4px 0 0',
                  transition: 'opacity .14s, height .25s, background .14s',
                }}
              />
            </div>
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

      {/* Tooltip gọn nhẹ */}
      {hover !== null && (
        <div
          style={{
            position: 'absolute',
            top: 0,
            left: `calc(${axisW}px + (100% - ${axisW}px) * ${(hover + 0.5) / data.length})`,
            transform: `translateX(${hover / data.length > 0.7 ? '-100%' : hover / data.length < 0.3 ? '0' : '-50%'})`,
            background: 'var(--surface)',
            border: '1px solid var(--border-subtle)',
            boxShadow: 'var(--shadow-pop)',
            borderRadius: 'var(--radius)',
            padding: '8px 12px',
            pointerEvents: 'none',
            whiteSpace: 'nowrap',
            zIndex: 2,
          }}
        >
          <div style={{ fontSize: 11, fontWeight: 600, color: 'var(--text-muted)' }}>{data[hover].title}</div>
          <div className="num font-display" style={{ fontSize: 16, fontWeight: 700, color: 'var(--text)' }}>
            {format(data[hover].value)}
          </div>
          {data[hover].sub && <div className="num" style={{ fontSize: 12, color: 'var(--text-muted)' }}>{data[hover].sub}</div>}
        </div>
      )}
    </div>
  );
}
