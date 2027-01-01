import type { SVGProps } from 'react';

type P = SVGProps<SVGSVGElement>;

const base = (props: P) => ({
  width: 20,
  height: 20,
  viewBox: '0 0 24 24',
  fill: 'none',
  stroke: 'currentColor',
  strokeWidth: 2,
  strokeLinecap: 'round' as const,
  strokeLinejoin: 'round' as const,
  'aria-hidden': true,
  ...props,
});

export function IconCheckCircle(props: P) {
  return (
    <svg {...base(props)}>
      <circle cx="12" cy="12" r="9" />
      <path d="M8.5 12.5l2.5 2.5 4.8-5.3" />
    </svg>
  );
}

export function IconChart(props: P) {
  return (
    <svg {...base(props)}>
      <path d="M4 20V10" />
      <path d="M10 20V4" />
      <path d="M16 20v-7" />
      <path d="M21 20H3" />
    </svg>
  );
}

export function IconShield(props: P) {
  return (
    <svg {...base(props)}>
      <path d="M12 3l7 3v5c0 4.5-3 8.2-7 10-4-1.8-7-5.5-7-10V6l7-3z" />
      <path d="M9.5 12.2l1.8 1.8 3.4-3.7" />
    </svg>
  );
}

export function IconChevronLeft(props: P) {
  return (
    <svg {...base(props)}>
      <path d="M14.5 5.5L8 12l6.5 6.5" />
    </svg>
  );
}

export function IconChevronRight(props: P) {
  return (
    <svg {...base(props)}>
      <path d="M9.5 5.5L16 12l-6.5 6.5" />
    </svg>
  );
}

export function IconCheck(props: P) {
  return (
    <svg {...base(props)}>
      <path d="M5 12.8l4.2 4.2L19 7" />
    </svg>
  );
}

export function IconClock(props: P) {
  return (
    <svg {...base(props)}>
      <circle cx="12" cy="12" r="8.5" />
      <path d="M12 7.5V12l3 2" />
    </svg>
  );
}

export function IconX(props: P) {
  return (
    <svg {...base(props)}>
      <path d="M6 6l12 12M18 6L6 18" />
    </svg>
  );
}

export function IconPlus(props: P) {
  return (
    <svg {...base(props)}>
      <path d="M12 5v14M5 12h14" />
    </svg>
  );
}

export function IconCamera(props: P) {
  return (
    <svg {...base(props)}>
      <path d="M4 8.5h3l1.5-2h7L17 8.5h3v10H4v-10z" />
      <circle cx="12" cy="13.3" r="3.2" />
    </svg>
  );
}

export function IconImage(props: P) {
  return (
    <svg {...base(props)}>
      <rect x="3.5" y="4.5" width="17" height="15" rx="2.5" />
      <circle cx="9" cy="10" r="1.6" />
      <path d="M4.5 17l4.5-4.3 3.2 3 2.8-2.5 4.5 4" />
    </svg>
  );
}

export function IconDownload(props: P) {
  return (
    <svg {...base(props)}>
      <path d="M12 4v11" />
      <path d="M7.5 11l4.5 4.5L16.5 11" />
      <path d="M4.5 19.5h15" />
    </svg>
  );
}

export function IconLogout(props: P) {
  return (
    <svg {...base(props)}>
      <path d="M10 5H6.5A1.5 1.5 0 0 0 5 6.5v11A1.5 1.5 0 0 0 6.5 19H10" />
      <path d="M14 8l4 4-4 4" />
      <path d="M18 12H9.5" />
    </svg>
  );
}

export function IconRefresh(props: P) {
  return (
    <svg {...base(props)}>
      <path d="M19 12a7 7 0 1 1-2.1-5" />
      <path d="M19 4.5V8h-3.5" />
    </svg>
  );
}

export function IconLock(props: P) {
  return (
    <svg {...base(props)}>
      <rect x="5" y="10.5" width="14" height="9.5" rx="2" />
      <path d="M8 10.5V8a4 4 0 0 1 8 0v2.5" />
    </svg>
  );
}

export function IconCloudOff(props: P) {
  return (
    <svg {...base(props)}>
      <path d="M7 18a4.5 4.5 0 0 1-.7-8.9A6 6 0 0 1 17 8.5a4 4 0 0 1 1 7.9" />
      <path d="M4 4l16 16" />
    </svg>
  );
}

export function IconKey(props: P) {
  return (
    <svg {...base(props)}>
      <circle cx="8" cy="15" r="3.5" />
      <path d="M10.5 12.5L19 4" />
      <path d="M15.5 7.5l2.5 2.5" />
      <path d="M13.5 9.5L16 12" />
    </svg>
  );
}

export function IconInfo(props: P) {
  return (
    <svg {...base(props)}>
      <circle cx="12" cy="12" r="9" />
      <path d="M12 11v5" />
      <path d="M12 7.6v.2" />
    </svg>
  );
}

export function IconUsers(props: P) {
  return (
    <svg {...base(props)}>
      <circle cx="9" cy="8.5" r="3.2" />
      <path d="M3 19.5c.6-3.1 3-4.8 6-4.8s5.4 1.7 6 4.8" />
      <path d="M16 5.7a3 3 0 0 1 0 5.8" />
      <path d="M17.5 15.2c1.7.6 2.9 2 3.3 4.3" />
    </svg>
  );
}

export function IconRainbow(props: P) {
  return (
    <svg viewBox="0 0 64 64" width={32} height={32} aria-hidden {...props}>
      <rect width="64" height="64" rx="18" fill="#FBF6EC" />
      <g fill="none" strokeLinecap="round" strokeWidth="4.6">
        <path d="M13 42a19 19 0 0 1 38 0" stroke="#DC5A54" />
        <path d="M18.6 42a13.4 13.4 0 0 1 26.8 0" stroke="#E8893F" />
        <path d="M24.2 42a7.8 7.8 0 0 1 15.6 0" stroke="#D9A526" />
      </g>
      <g fill="none" strokeLinecap="round" strokeWidth="3.4">
        <path d="M28 42a4 4 0 0 1 8 0" stroke="#4E9E69" />
        <path d="M31 42a1 1 0 0 1 2 0" stroke="#3F7FC4" />
      </g>
      <circle cx="24" cy="50" r="1.7" fill="#2E2824" />
      <circle cx="32" cy="50" r="1.7" fill="#2E2824" />
      <circle cx="40" cy="50" r="1.7" fill="#2E2824" />
    </svg>
  );
}
