export function IconOverview({ size = 18 }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.85" strokeLinecap="square" strokeLinejoin="miter">
      <rect x="3" y="3" width="8" height="9" />
      <rect x="13" y="3" width="8" height="5" />
      <rect x="13" y="10" width="8" height="11" />
      <rect x="3" y="14" width="8" height="7" />
    </svg>
  );
}

export function IconLedger({ size = 18 }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.85" strokeLinecap="square" strokeLinejoin="miter">
      <path d="M4 6h16M4 12h16M4 18h10" />
      <path d="M17 16l3 3 3-3" />
    </svg>
  );
}

export function IconWallet({ size = 18 }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.85" strokeLinecap="square" strokeLinejoin="miter">
      <rect x="2.5" y="5.5" width="19" height="13" />
      <path d="M15.5 12h6" />
      <rect x="14.5" y="11" width="2" height="2" fill="currentColor" />
    </svg>
  );
}

export function IconWealth({ size = 18 }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.85" strokeLinecap="square" strokeLinejoin="miter">
      <path d="M3 17l6-6 4 4 8-8" />
      <path d="M15 7h6v6" />
    </svg>
  );
}

export function IconChart({ size = 17 }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.85" strokeLinecap="square" strokeLinejoin="miter">
      <path d="M6 4v16" />
      <rect x="4" y="8" width="4" height="7" fill="currentColor" />
      <path d="M12 6v14" />
      <rect x="10" y="10" width="4" height="6" />
      <path d="M18 3v15" />
      <rect x="16" y="6" width="4" height="7" fill="currentColor" />
    </svg>
  );
}

export function IconPalette({ size = 17 }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.85" strokeLinecap="square" strokeLinejoin="miter">
      <rect x="3" y="3" width="8" height="8" />
      <rect x="13" y="3" width="8" height="8" fill="currentColor" fillOpacity="0.3" />
      <rect x="3" y="13" width="8" height="8" fill="currentColor" fillOpacity="0.65" />
      <rect x="13" y="13" width="8" height="8" />
    </svg>
  );
}

export function IconPlus({ size = 18 }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.1" strokeLinecap="square" strokeLinejoin="miter">
      <path d="M12 5v14M5 12h14" />
    </svg>
  );
}

export function IconEye({ masked = false, size = 17 }) {
  if (masked) {
    return (
      <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.85" strokeLinecap="square" strokeLinejoin="miter">
        <path d="M17.94 17.94A10.07 10.07 0 0 1 12 20c-7 0-10-8-10-8a18.45 18.45 0 0 1 5.06-5.94" />
        <path d="M9.9 4.24A9.12 9.12 0 0 1 12 4c7 0 10 8 10 8a18.5 18.5 0 0 1-2.16 3.19" />
        <line x1="2" y1="2" x2="22" y2="22" />
      </svg>
    );
  }
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.85" strokeLinecap="square" strokeLinejoin="miter">
      <path d="M2 12s3-7 10-7 10 7 10 7-3 7-10 7-10-7-10-7Z" />
      <rect x="9.5" y="9.5" width="5" height="5" />
    </svg>
  );
}

export function IconTheme({ dark = false, size = 17 }) {
  if (dark) {
    return (
      <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.85" strokeLinecap="square" strokeLinejoin="miter">
        <rect x="8" y="8" width="8" height="8" />
        <path d="M12 2v3M12 19v3M2 12h3M19 12h3M4.93 4.93l2.12 2.12M16.95 16.95l2.12 2.12M4.93 19.07l2.12-2.12M16.95 7.05l2.12-2.12" />
      </svg>
    );
  }
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.85" strokeLinecap="square" strokeLinejoin="miter">
      <path d="M21 12.79A9 9 0 1 1 11.21 3 7 7 0 0 0 21 12.79z" />
    </svg>
  );
}

export function IconLock({ size = 17 }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.85" strokeLinecap="square" strokeLinejoin="miter">
      <rect x="4" y="11" width="16" height="10" />
      <path d="M8 11V7a4 4 0 0 1 8 0v4" />
    </svg>
  );
}

export function IconSettings({ size = 17 }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.85" strokeLinecap="square" strokeLinejoin="miter">
      <rect x="9" y="9" width="6" height="6" />
      <path d="M12 2v3M12 19v3M2 12h3M19 12h3M4.93 4.93l2.12 2.12M16.95 16.95l2.12 2.12M4.93 19.07l2.12-2.12M16.95 7.05l2.12-2.12" />
    </svg>
  );
}

export function IconSync({ size = 17 }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.85" strokeLinecap="square" strokeLinejoin="miter">
      <path d="M21 12a9 9 0 0 0-15.36-6.36L3 8" />
      <path d="M3 3v5h5" />
      <path d="M3 12a9 9 0 0 0 15.36 6.36L21 16" />
      <path d="M21 21v-5h-5" />
    </svg>
  );
}

export function IconChevronLeft({ size = 16 }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="square" strokeLinejoin="miter">
      <path d="M15 18l-6-6 6-6" />
    </svg>
  );
}

export function IconChevronRight({ size = 16 }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="square" strokeLinejoin="miter">
      <path d="M9 18l6-6-6-6" />
    </svg>
  );
}

export function IconTrash({ size = 15 }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="square" strokeLinejoin="miter">
      <path d="M3 6h18M8 6V4h8v2m2 0v14H6V6h12Z" />
    </svg>
  );
}

export function IconCrypto({ size = 18 }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.85" strokeLinecap="square" strokeLinejoin="miter">
      <polygon points="12 2 21 12 12 22 3 12" />
      <path d="M9.5 9h4a1.5 1.5 0 0 1 0 3h-4v3h4.5a1.5 1.5 0 0 0 0-3" />
      <path d="M11 7v10" />
    </svg>
  );
}

export function IconBot({ size = 18 }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.85" strokeLinecap="square" strokeLinejoin="miter">
      <rect x="3" y="7" width="18" height="12" />
      <path d="M12 3v4" />
      <rect x="10.5" y="2" width="3" height="2" fill="currentColor" />
      <rect x="7.5" y="11" width="2.2" height="2.2" fill="currentColor" />
      <rect x="14.3" y="11" width="2.2" height="2.2" fill="currentColor" />
      <path d="M8.5 16h7" />
      <path d="M1 12h2M21 12h2" />
    </svg>
  );
}

export function IconCamera({ size = 17 }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.85" strokeLinecap="square" strokeLinejoin="miter">
      <path d="M3 7h4l2-2.5h6L17 7h4v12H3V7Z" />
      <rect x="9.5" y="10.5" width="5" height="5" />
    </svg>
  );
}

export function IconSend({ size = 16 }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="square" strokeLinejoin="miter">
      <polygon points="3 4 21 12 3 20 6.5 12 3 4" />
      <path d="M6.5 12H14" />
    </svg>
  );
}

export function IconReceivables({ size = 18 }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.85" strokeLinecap="square" strokeLinejoin="miter">
      <rect x="4" y="3" width="16" height="18" />
      <path d="M8 8h8M8 12h5M8 16h3" />
      <path d="M14 15.5l2 2 3.5-3.5" />
    </svg>
  );
}


