// ─────────────────────────────────────────────────────────────────────────
//  Hallune design system
//  Cosmic-dream aesthetic: deep space blacks, violet→magenta auroras, glass.
//  NOTE: every key here is consumed across screens — refine values, don't drop keys.
// ─────────────────────────────────────────────────────────────────────────

export const colors = {
  // Base canvas
  background: '#07060f',     // deep space, faint violet undertone
  backgroundAlt: '#0b0a18',  // raised canvas
  primary: '#3b0764',
  primaryBright: '#6d28d9',

  // Aurora accents
  glow: '#8b5cf6',
  glowStrong: '#a78bfa',
  accent: '#c4b5fd',
  cyan: '#22d3ee',
  pink: '#ec4899',
  magenta: '#d946ef',
  gold: '#fbbf24',

  // Champagne — a warm metallic (distinct from coin gold). Premium touches only:
  // hairline glints, eyebrow labels, hero glow. Mirrors web --champagne.
  champagne: '#e8cfa4',
  champagneSoft: 'rgba(232,207,164,0.16)',

  // Text ramp
  text: '#f5f3ff',
  textDim: '#cdc6e8',
  subtitle: '#9d93bd',
  muted: '#837a9f',     // AA-compliant on background (≈5.0:1); was #6c648c (3.68, failed AA)

  // Surfaces (glassmorphism)
  card: 'rgba(255,255,255,0.045)',
  cardSolid: '#0e0a1f',
  surface: 'rgba(255,255,255,0.06)',
  surfaceHi: 'rgba(255,255,255,0.09)',
  glass: 'rgba(20,16,38,0.62)',

  // Borders / hairlines
  hairline: 'rgba(255,255,255,0.08)',
  border: 'rgba(139,92,246,0.22)',
  borderBright: 'rgba(139,92,246,0.6)',

  // Status
  error: '#f87171',
  success: '#34d399',
  warning: '#fbbf24',
};

export const gradients = {
  // Cards & surfaces
  dreamCard: ['#1a0830', '#0a0118'],
  glassCard: ['rgba(139,92,246,0.10)', 'rgba(217,70,239,0.04)'],
  header: ['#15032b', 'transparent'],
  cardGlow: ['rgba(139,92,246,0.55)', 'rgba(236,72,153,0.28)', 'rgba(34,211,238,0.18)'],

  // Calls to action
  recordBtn: ['#7c3aed', '#ec4899'],
  brand: ['#7c3aed', '#d946ef', '#ec4899'],   // signature aurora sweep
  brandSoft: ['#6d28d9', '#a855f7'],
  cta: ['#7c3aed', '#ec4899'],

  // Badges / chips
  dreamBadge: ['rgba(139,92,246,0.3)', 'rgba(236,72,153,0.3)'],
  neonPurple: ['#4c1d95', '#7c3aed'],
  neonPink: ['#831843', '#ec4899'],

  // Ambient nebula (backgrounds)
  nebula: ['#1a0636', '#0c0420', '#07060f'],
  aurora: ['rgba(124,58,237,0.0)', 'rgba(124,58,237,0.18)', 'rgba(217,70,239,0.0)'],
};

export const spacing = {
  xs: 4,
  sm: 8,
  md: 16,
  lg: 24,
  xl: 32,
  xxl: 48,
};

// Bottom padding every scrollable TAB screen needs so its last row clears the
// nav. The bar itself is 64pt on Android and the record button is offset
// top: -18, so the tallest thing reaches 82pt — plus breathing room.
//
// This exists because the three tab screens had picked 90, 110 and 40
// independently, and the 40 clipped the month headings off the bottom of the
// dream journal. One number, one place to change it if the bar ever moves.
export const tabBarReserve = 96;

export const borderRadius = {
  sm: 8,
  md: 12,
  lg: 16,
  xl: 24,
  xxl: 32,
  full: 9999,
};

export const fontSize = {
  xs: 11,
  sm: 13,
  md: 15,
  lg: 18,
  xl: 22,
  xxl: 28,
  xxxl: 38,
};

// Type families — the mobile mirror of the web tokens (--font-display / --font-body).
// Loaded via @expo-google-fonts in App.js; each name is a real loaded fontFamily.
// Fraunces = literary display serif (hero numbers, titles, brand); Manrope = the
// body grotesk (applied globally by installGlobalFont). Use these names directly.
export const fonts = {
  display: 'Fraunces_600SemiBold',   // primary display — titles, big numbers
  displayMed: 'Fraunces_500Medium',  // lighter display — softer headings
  body: 'Manrope_400Regular',
  bodyMed: 'Manrope_500Medium',
  bodySemi: 'Manrope_600SemiBold',
  bodyBold: 'Manrope_700Bold',
  bodyHeavy: 'Manrope_800ExtraBold',
};

// Consistent weight names so type hierarchy reads the same everywhere
export const fontWeight = {
  regular: '400',
  medium: '500',
  semibold: '600',
  bold: '700',
  heavy: '800',
  black: '900',
};

export const shadow = {
  glow: {
    shadowColor: '#8b5cf6',
    shadowOffset: { width: 0, height: 0 },
    shadowOpacity: 0.8,
    shadowRadius: 12,
    elevation: 10,
  },
  glowStrong: {
    shadowColor: '#a855f7',
    shadowOffset: { width: 0, height: 4 },
    shadowOpacity: 0.9,
    shadowRadius: 18,
    elevation: 14,
  },
  glowPink: {
    shadowColor: '#ec4899',
    shadowOffset: { width: 0, height: 0 },
    shadowOpacity: 0.6,
    shadowRadius: 10,
    elevation: 8,
  },
  card: {
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 8 },
    shadowOpacity: 0.5,
    shadowRadius: 16,
    elevation: 12,
  },
  soft: {
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 4 },
    shadowOpacity: 0.35,
    shadowRadius: 10,
    elevation: 6,
  },
};
