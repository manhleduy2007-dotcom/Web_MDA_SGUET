import type { CSSProperties } from 'react';

/** Biểu tượng cây thông Noel cách điệu + các bông tuyết nhỏ xung quanh (không nền, đồng bộ 5 màu Baltic/Sky/Palm/Honey/Blaze). */
export default function Snowflake({ size = 24, style }: { size?: number; color?: string; style?: CSSProperties }) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 64 64"
      fill="none"
      aria-hidden="true"
      style={{ flexShrink: 0, display: 'block', ...style }}
    >
      <g stroke="var(--sky-reflection, #86bbd8)" strokeWidth={2.2} strokeLinecap="round">
        <path d="M12 13v8M8.5 15l7 4M15.5 15l-7 4" />
        <path d="M51 17v7M48 18.8l6 3.5M54 18.8l-6 3.5" />
        <path d="M10 38v6M7.4 39.5l5.2 3M12.6 39.5l-5.2 3" />
      </g>
      <circle cx="53.5" cy="36.5" r="2.2" fill="var(--sky-reflection, #86bbd8)" />
      <circle cx="17" cy="27" r="1.7" fill="var(--honey-bronze, #f6ae2d)" />
      <circle cx="48" cy="10" r="1.7" fill="var(--sky-reflection, #86bbd8)" />
      <circle cx="50" cy="48" r="1.5" fill="var(--honey-bronze, #f6ae2d)" />

      <path
        d="M32 4.5l1.9 4.2 4.6.6-3.4 3.2.9 4.5L32 14.8 28 17l.9-4.5-3.4-3.2 4.6-.6L32 4.5z"
        fill="var(--honey-bronze, #f6ae2d)"
        stroke="var(--blaze-orange, #dd6d31)"
        strokeWidth={1.3}
        strokeLinejoin="round"
      />

      <path
        d="M32 17.5L42 28.5H22L32 17.5z"
        fill="var(--palm-leaf, #758e4f)"
        stroke="var(--palm-leaf, #758e4f)"
        strokeWidth={1.8}
        strokeLinejoin="round"
      />
      <path
        d="M32 25L46 38.5H18L32 25z"
        fill="var(--palm-leaf, #758e4f)"
        stroke="var(--palm-leaf, #758e4f)"
        strokeWidth={1.8}
        strokeLinejoin="round"
      />
      <path
        d="M32 34.5L50 50H14L32 34.5z"
        fill="var(--palm-leaf, #758e4f)"
        stroke="var(--palm-leaf, #758e4f)"
        strokeWidth={1.8}
        strokeLinejoin="round"
      />

      <circle cx="29" cy="33" r="2" fill="var(--blaze-orange, #dd6d31)" />
      <circle cx="36.5" cy="41.5" r="2.1" fill="var(--honey-bronze, #f6ae2d)" />
      <circle cx="26" cy="44.5" r="1.9" fill="var(--sky-reflection, #86bbd8)" />
      <rect x="28.5" y="50" width="7" height="8.5" rx="1.6" fill="var(--tree-trunk, #33658a)" />
    </svg>
  );
}
