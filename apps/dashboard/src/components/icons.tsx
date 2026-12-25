'use client';

const base = { fill: 'none', stroke: 'currentColor', strokeWidth: 1.6, strokeLinecap: 'round' as const, strokeLinejoin: 'round' as const };

export const Icon = {
  home: (props: { className?: string }) => (
    <svg viewBox="0 0 24 24" className={props.className} {...base}>
      <path d="M4 10.5 12 4l8 6.5V20a1 1 0 0 1-1 1h-4v-6H9v6H5a1 1 0 0 1-1-1z" />
    </svg>
  ),
  box: (props: { className?: string }) => (
    <svg viewBox="0 0 24 24" className={props.className} {...base}>
      <path d="M4 8.5 12 4l8 4.5v7L12 20l-8-4.5z" />
      <path d="M4 8.5 12 13l8-4.5M12 13v7" />
    </svg>
  ),
  orders: (props: { className?: string }) => (
    <svg viewBox="0 0 24 24" className={props.className} {...base}>
      <path d="M7 4h10a2 2 0 0 1 2 2v14l-3-2-2 2-2-2-2 2-3-2V6a2 2 0 0 1 2-2z" />
      <path d="M9 9h6M9 13h4" />
    </svg>
  ),
  chart: (props: { className?: string }) => (
    <svg viewBox="0 0 24 24" className={props.className} {...base}>
      <path d="M4 20V9M10 20V4M16 20v-7M22 20H2" />
    </svg>
  ),
  stack: (props: { className?: string }) => (
    <svg viewBox="0 0 24 24" className={props.className} {...base}>
      <path d="M12 3 3 7.5 12 12l9-4.5z" />
      <path d="m3 12 9 4.5 9-4.5M3 16.5 12 21l9-4.5" />
    </svg>
  ),
  settings: (props: { className?: string }) => (
    <svg viewBox="0 0 24 24" className={props.className} {...base}>
      <circle cx="12" cy="12" r="3" />
      <path d="M19.4 15a1.7 1.7 0 0 0 .3 1.9l.1.1a2 2 0 1 1-2.8 2.8l-.1-.1a1.7 1.7 0 0 0-1.9-.3 1.7 1.7 0 0 0-1 1.5V21a2 2 0 1 1-4 0v-.1a1.7 1.7 0 0 0-1.1-1.5 1.7 1.7 0 0 0-1.9.3l-.1.1a2 2 0 1 1-2.8-2.8l.1-.1a1.7 1.7 0 0 0 .3-1.9 1.7 1.7 0 0 0-1.5-1H3a2 2 0 1 1 0-4h.1A1.7 1.7 0 0 0 4.6 9a1.7 1.7 0 0 0-.3-1.9l-.1-.1a2 2 0 1 1 2.8-2.8l.1.1a1.7 1.7 0 0 0 1.9.3H9a1.7 1.7 0 0 0 1-1.5V3a2 2 0 1 1 4 0v.1a1.7 1.7 0 0 0 1 1.5 1.7 1.7 0 0 0 1.9-.3l.1-.1a2 2 0 1 1 2.8 2.8l-.1.1a1.7 1.7 0 0 0-.3 1.9V9a1.7 1.7 0 0 0 1.5 1H21a2 2 0 1 1 0 4h-.1a1.7 1.7 0 0 0-1.5 1z" />
    </svg>
  ),
  search: (props: { className?: string }) => (
    <svg viewBox="0 0 24 24" className={props.className} {...base}>
      <circle cx="11" cy="11" r="7" />
      <path d="m20 20-3.5-3.5" />
    </svg>
  ),
  bell: (props: { className?: string }) => (
    <svg viewBox="0 0 24 24" className={props.className} {...base}>
      <path d="M18 8a6 6 0 1 0-12 0c0 6-2 7-2 7h16s-2-1-2-7" />
      <path d="M10.5 20a2 2 0 0 0 3 0" />
    </svg>
  ),
  arrow: (props: { className?: string }) => (
    <svg viewBox="0 0 24 24" className={props.className} {...base}>
      <path d="M7 17 17 7M9 7h8v8" />
    </svg>
  ),
  plus: (props: { className?: string }) => (
    <svg viewBox="0 0 24 24" className={props.className} {...base}>
      <path d="M12 5v14M5 12h14" />
    </svg>
  ),
  download: (props: { className?: string }) => (
    <svg viewBox="0 0 24 24" className={props.className} {...base}>
      <path d="M12 4v10m0 0 3.5-3.5M12 14l-3.5-3.5M5 18h14" />
    </svg>
  ),
  logout: (props: { className?: string }) => (
    <svg viewBox="0 0 24 24" className={props.className} {...base}>
      <path d="M15 4h3a1 1 0 0 1 1 1v14a1 1 0 0 1-1 1h-3M10 8l-4 4 4 4M6 12h9" />
    </svg>
  ),
};
