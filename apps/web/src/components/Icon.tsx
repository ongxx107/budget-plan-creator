import type { ReactNode } from 'react';

const STROKED: Record<string, ReactNode> = {
  check: <path d="m3.5 8.5 3 3 6-7" />,
  good: (
    <>
      <circle cx="8" cy="8" r="6" />
      <path d="m5.2 8.3 2 2 3.6-4.3" />
    </>
  ),
  info: (
    <>
      <circle cx="8" cy="8" r="6" />
      <path d="M8 7.5V11M8 5.1v.2" />
    </>
  ),
  alert: (
    <>
      <path d="M8 2.5 14 13H2L8 2.5Z" />
      <path d="M8 6.5v3M8 11.1v.2" />
    </>
  ),
  critical: (
    <>
      <path d="M5.5 2h5L14 5.5v5L10.5 14h-5L2 10.5v-5L5.5 2Z" />
      <path d="M8 5v3.5M8 10.7v.2" />
    </>
  ),
  download: <path d="M8 2.5v8M4.8 7.5 8 10.7l3.2-3.2M2.5 13.5h11" />,
  back: <path d="M13 8H3M7 4 3 8l4 4" />,
  retry: <path d="M13 8a5 5 0 1 1-1.6-3.7M13 2.6v2.9h-2.9" />,
  sample: <path d="M4 2h5.5l3 3v9H4V2ZM6 8h4.5M6 10.5h4.5" />,
};

const FILLED: Record<string, ReactNode> = {
  ai: (
    <path d="M7 1.5c.6 3.4 1.6 4.4 5 5-3.4.6-4.4 1.6-5 5-.6-3.4-1.6-4.4-5-5 3.4-.6 4.4-1.6 5-5Zm5.5 8c.3 1.7.8 2.2 2.5 2.5-1.7.3-2.2.8-2.5 2.5-.3-1.7-.8-2.2-2.5-2.5 1.7-.3 2.2-.8 2.5-2.5Z" />
  ),
};

export type IconName =
  | 'check'
  | 'good'
  | 'info'
  | 'alert'
  | 'critical'
  | 'download'
  | 'back'
  | 'retry'
  | 'sample'
  | 'ai';

/** A 16px decorative icon. It is hidden from screen readers, so always pair it with text. */
export function Icon({ name }: { name: IconName }) {
  const filled = name in FILLED;
  return (
    <svg
      className="icon"
      viewBox="0 0 16 16"
      width="16"
      height="16"
      aria-hidden="true"
      focusable="false"
      fill={filled ? 'currentColor' : 'none'}
      stroke={filled ? 'none' : 'currentColor'}
      strokeWidth="1.5"
      strokeLinecap="round"
      strokeLinejoin="round"
    >
      {filled ? FILLED[name] : STROKED[name]}
    </svg>
  );
}
