export const COLOR_PRESETS = [
  {
    id: 'terracotta',
    name: 'Thành Đầu Thổ (Đỏ Đất)',
    accentRgb: [200, 70, 40],
    bullRgb: [38, 142, 108],
    bearRgb: [204, 52, 62],
  },
  {
    id: 'amber_earth',
    name: 'Hoàng Thổ Hổ Phách',
    accentRgb: [206, 116, 24],
    bullRgb: [38, 142, 108],
    bearRgb: [204, 52, 62],
  },
  {
    id: 'cinnabar_rose',
    name: 'Chu Sa Hồng Thổ',
    accentRgb: [192, 58, 86],
    bullRgb: [38, 142, 108],
    bearRgb: [208, 62, 54],
  },
  {
    id: 'vermilion_crimson',
    name: 'Đỏ Thẫm Chu Tước',
    accentRgb: [176, 36, 46],
    bullRgb: [34, 148, 114],
    bearRgb: [214, 68, 56],
  },
  {
    id: 'bronze_clay',
    name: 'Nâu Đồng Kiến Trúc',
    accentRgb: [148, 92, 48],
    bullRgb: [42, 138, 98],
    bearRgb: [196, 54, 58],
  },
  {
    id: 'gold_ochre',
    name: 'Vàng Kim Sa',
    accentRgb: [184, 130, 20],
    bullRgb: [38, 150, 112],
    bearRgb: [208, 58, 64],
  },
  {
    id: 'trading_emerald',
    name: 'Lục Bảo Trading',
    accentRgb: [22, 134, 102],
    bullRgb: [38, 166, 154],
    bearRgb: [239, 83, 80],
  },
  {
    id: 'steel_blue',
    name: 'Lam Thép Hiện Đại',
    accentRgb: [38, 102, 172],
    bullRgb: [38, 166, 154],
    bearRgb: [239, 83, 80],
  },
];

export function clampByte(n) {
  const v = Math.round(Number(n) || 0);
  return Math.max(0, Math.min(255, v));
}

export function normalizeRgb(arr, fallback = [200, 70, 40]) {
  if (!Array.isArray(arr) || arr.length < 3) return [...fallback];
  return [clampByte(arr[0]), clampByte(arr[1]), clampByte(arr[2])];
}

export function rgbToHex(rgb) {
  const [r, g, b] = normalizeRgb(rgb);
  return (
    '#' +
    [r, g, b]
      .map((x) => x.toString(16).padStart(2, '0'))
      .join('')
      .toUpperCase()
  );
}

export function hexToRgb(hex) {
  const clean = String(hex || '').replace('#', '').trim();
  if (!/^[0-9a-fA-F]{6}$/.test(clean)) return [200, 70, 40];
  return [
    parseInt(clean.slice(0, 2), 16),
    parseInt(clean.slice(2, 4), 16),
    parseInt(clean.slice(4, 6), 16),
  ];
}

function darkenRgb([r, g, b], factor = 0.85) {
  return [clampByte(r * factor), clampByte(g * factor), clampByte(b * factor)];
}

export function getDefaultCustomTheme(surfaceMode = 'light') {
  return {
    presetId: 'terracotta',
    surfaceMode, // 'light' | 'dark' | 'oled'
    accentRgb: [200, 70, 40],
    bullRgb: [38, 142, 108],
    bearRgb: [204, 52, 62],
  };
}

export function applyCustomThemeToDOM(customTheme) {
  if (typeof document === 'undefined') return;
  const cfg = customTheme || getDefaultCustomTheme('light');
  const mode = ['light', 'dark', 'oled'].includes(cfg.surfaceMode) ? cfg.surfaceMode : 'light';
  const accent = normalizeRgb(cfg.accentRgb, [200, 70, 40]);
  const bull = normalizeRgb(cfg.bullRgb, [38, 142, 108]);
  const bear = normalizeRgb(cfg.bearRgb, [204, 52, 62]);

  const accentHover = darkenRgb(accent, mode === 'light' ? 0.86 : 1.12);
  const heroDeep = darkenRgb(accent, mode === 'light' ? 0.42 : 0.34);
  const heroMid = darkenRgb(accent, mode === 'light' ? 0.58 : 0.48);

  const root = document.documentElement;
  root.setAttribute('data-theme', mode === 'oled' ? 'oled' : mode);

  root.style.setProperty('--accent-primary', `rgb(${accent[0]}, ${accent[1]}, ${accent[2]})`);
  root.style.setProperty(
    '--accent-primary-hover',
    `rgb(${accentHover[0]}, ${accentHover[1]}, ${accentHover[2]})`
  );
  root.style.setProperty(
    '--accent-primary-soft',
    `rgba(${accent[0]}, ${accent[1]}, ${accent[2]}, ${mode === 'light' ? 0.12 : 0.2})`
  );
  root.style.setProperty(
    '--bg-hero',
    `linear-gradient(135deg, rgb(${heroDeep[0]}, ${heroDeep[1]}, ${heroDeep[2]}) 0%, rgb(${heroMid[0]}, ${heroMid[1]}, ${heroMid[2]}) 100%)`
  );

  root.style.setProperty('--semantic-in', `rgb(${bull[0]}, ${bull[1]}, ${bull[2]})`);
  root.style.setProperty(
    '--semantic-in-soft',
    `rgba(${bull[0]}, ${bull[1]}, ${bull[2]}, ${mode === 'light' ? 0.12 : 0.2})`
  );

  root.style.setProperty('--semantic-out', `rgb(${bear[0]}, ${bear[1]}, ${bear[2]})`);
  root.style.setProperty(
    '--semantic-out-soft',
    `rgba(${bear[0]}, ${bear[1]}, ${bear[2]}, ${mode === 'light' ? 0.12 : 0.2})`
  );

  const metaTheme = document.getElementById('meta-theme-color');
  if (metaTheme) {
    metaTheme.setAttribute(
      'content',
      mode === 'oled' ? '#0B0A09' : mode === 'dark' ? '#171412' : '#F6F3EE'
    );
  }
}
