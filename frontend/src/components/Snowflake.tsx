/**
 * Biểu tượng cây thông Noel cách điệu + bông tuyết nhỏ xung quanh (không ô nền).
 * Dùng đồng nhất cho logo giao diện web và tab trình duyệt (favicon.svg).
 */
export default function Snowflake({ size = 24 }: { size?: number; color?: string }) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 64 64"
      fill="none"
      aria-hidden="true"
      focusable="false"
      style={{ display: 'block', flexShrink: 0 }}
    >
      <path d="M32 3.5L34.2 8.2L39 10.2L34.2 12.2L32 17L29.8 12.2L25 10.2L29.8 8.2Z" fill="#FAA533" />
      <path d="M32 16.5L41.5 27.5H22.5L32 16.5Z" fill="#EF7722" stroke="#EF7722" strokeWidth="2" strokeLinejoin="round" />
      <path d="M24 30.5H40L47.5 39.5H16.5L24 30.5Z" fill="#EF7722" stroke="#EF7722" strokeWidth="2" strokeLinejoin="round" />
      <path d="M18.5 42.5H45.5L52.5 51.5H11.5L18.5 42.5Z" fill="#EF7722" stroke="#EF7722" strokeWidth="2" strokeLinejoin="round" />
      <rect x="29" y="54" width="6" height="6.5" rx="1.5" fill="#FAA533" />
      <g stroke="#0BA6DF" strokeWidth="2.3" strokeLinecap="round">
        <path d="M12.5 13V22M8.6 15.25L16.4 19.75M8.6 19.75L16.4 15.25" />
        <path d="M52.5 20V29M48.6 22.25L56.4 26.75M48.6 26.75L56.4 22.25" />
        <path d="M54.5 36.5V41.5M52 39H57" />
      </g>
      <circle cx="9.5" cy="34.5" r="2.2" fill="#0BA6DF" />
      <circle cx="48.5" cy="11.5" r="1.9" fill="#0BA6DF" />
    </svg>
  );
}
