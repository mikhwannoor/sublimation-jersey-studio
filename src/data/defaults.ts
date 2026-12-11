import type {
  KitVariant,
  LetteringLayoutConfig,
  NestingConfig,
  OrderProject,
  PanelArtwork,
  PieceId,
  SizeSpec,
  SublimationTolerances,
  TypographyConfig,
} from '../types';

export const PIECE_LABELS: Record<PieceId, string> = {
  front: 'Front Body',
  back: 'Back Body',
  sleeveL: 'Left Sleeve',
  sleeveR: 'Right Sleeve',
  collar: 'Collar Band',
};

export const PIECE_ORDER: PieceId[] = ['front', 'back', 'sleeveL', 'sleeveR', 'collar'];

export const ROLL_WIDTH_PRESETS = [
  { label: '44" (111.8 cm)', cm: 111.8 },
  { label: '60" (152.4 cm)', cm: 152.4 },
  { label: '64" (162.5 cm)', cm: 162.5 },
  { label: '72" (182.9 cm)', cm: 182.9 },
];

export const ATHLETIC_FONT_PRESETS = [
  {
    label: 'Pro Block Condensed',
    family: 'Impact, "Arial Narrow", "Helvetica Neue", sans-serif',
    weight: 900,
    letterSpacing: 0.04,
  },
  {
    label: 'Varsity Bold Sans',
    family: '"Arial Black", "Trebuchet MS", "Segoe UI", sans-serif',
    weight: 900,
    letterSpacing: 0.03,
  },
  {
    label: 'Euro Pitch Modern',
    family: '"Franklin Gothic Heavy", "Bahnschrift", "DIN Condensed", "Helvetica Neue", sans-serif',
    weight: 800,
    letterSpacing: 0.06,
  },
  {
    label: 'Classic Collegiate Slab',
    family: 'Rockwell, "Courier New", Georgia, serif',
    weight: 800,
    letterSpacing: 0.05,
  },
  {
    label: 'Tech Geometric Bold',
    family: '"Trebuchet MS", "Segoe UI", system-ui, sans-serif',
    weight: 800,
    letterSpacing: 0.08,
  },
];

/**
 * Industry-calibrated short-sleeve athletic jersey grade chart (all dimensions in cm).
 * Base pattern size: Adult M (chestHalf = 52 cm, bodyLength = 72 cm).
 */
export const DEFAULT_SIZES: SizeSpec[] = [
  // Youth
  {
    id: 'YXS',
    label: 'YXS',
    group: 'youth',
    color: '#64748B',
    chestHalf: 36.0,
    bodyLength: 50.0,
    shoulderWidth: 33.0,
    neckWidth: 14.0,
    frontNeckDrop: 6.5,
    backNeckDrop: 2.0,
    armholeDepth: 16.5,
    hemHalf: 35.5,
    sleeveLength: 16.0,
    bicepHalf: 13.5,
    sleeveOpeningHalf: 12.0,
  },
  {
    id: 'YS',
    label: 'YS',
    group: 'youth',
    color: '#475569',
    chestHalf: 38.5,
    bodyLength: 54.0,
    shoulderWidth: 35.0,
    neckWidth: 14.5,
    frontNeckDrop: 6.8,
    backNeckDrop: 2.1,
    armholeDepth: 17.5,
    hemHalf: 38.0,
    sleeveLength: 17.5,
    bicepHalf: 14.5,
    sleeveOpeningHalf: 12.8,
  },
  {
    id: 'YM',
    label: 'YM',
    group: 'youth',
    color: '#0D9488',
    chestHalf: 41.0,
    bodyLength: 58.0,
    shoulderWidth: 37.0,
    neckWidth: 15.2,
    frontNeckDrop: 7.2,
    backNeckDrop: 2.2,
    armholeDepth: 18.8,
    hemHalf: 40.5,
    sleeveLength: 19.0,
    bicepHalf: 15.5,
    sleeveOpeningHalf: 13.5,
  },
  {
    id: 'YL',
    label: 'YL',
    group: 'youth',
    color: '#0891B2',
    chestHalf: 44.0,
    bodyLength: 62.0,
    shoulderWidth: 39.2,
    neckWidth: 16.0,
    frontNeckDrop: 7.6,
    backNeckDrop: 2.3,
    armholeDepth: 20.0,
    hemHalf: 43.5,
    sleeveLength: 20.5,
    bicepHalf: 16.5,
    sleeveOpeningHalf: 14.2,
  },
  {
    id: 'YXL',
    label: 'YXL',
    group: 'youth',
    color: '#0284C7',
    chestHalf: 46.5,
    bodyLength: 65.5,
    shoulderWidth: 41.2,
    neckWidth: 16.6,
    frontNeckDrop: 8.0,
    backNeckDrop: 2.4,
    armholeDepth: 21.0,
    hemHalf: 46.0,
    sleeveLength: 21.5,
    bicepHalf: 17.2,
    sleeveOpeningHalf: 14.8,
  },
  // Adult
  {
    id: 'XS',
    label: 'XS',
    group: 'adult',
    color: '#2563EB',
    chestHalf: 47.0,
    bodyLength: 67.5,
    shoulderWidth: 42.0,
    neckWidth: 17.0,
    frontNeckDrop: 8.2,
    backNeckDrop: 2.5,
    armholeDepth: 21.5,
    hemHalf: 46.5,
    sleeveLength: 21.5,
    bicepHalf: 17.5,
    sleeveOpeningHalf: 15.2,
  },
  {
    id: 'S',
    label: 'S',
    group: 'adult',
    color: '#1D4ED8',
    chestHalf: 49.5,
    bodyLength: 70.0,
    shoulderWidth: 44.0,
    neckWidth: 17.6,
    frontNeckDrop: 8.5,
    backNeckDrop: 2.6,
    armholeDepth: 22.5,
    hemHalf: 49.0,
    sleeveLength: 22.5,
    bicepHalf: 18.5,
    sleeveOpeningHalf: 16.0,
  },
  {
    id: 'M',
    label: 'M',
    group: 'adult',
    color: '#0F766E',
    chestHalf: 52.0,
    bodyLength: 72.0,
    shoulderWidth: 46.0,
    neckWidth: 18.2,
    frontNeckDrop: 8.8,
    backNeckDrop: 2.7,
    armholeDepth: 23.5,
    hemHalf: 51.5,
    sleeveLength: 23.5,
    bicepHalf: 19.5,
    sleeveOpeningHalf: 16.8,
  },
  {
    id: 'L',
    label: 'L',
    group: 'adult',
    color: '#15803D',
    chestHalf: 55.0,
    bodyLength: 74.5,
    shoulderWidth: 48.0,
    neckWidth: 18.8,
    frontNeckDrop: 9.2,
    backNeckDrop: 2.8,
    armholeDepth: 24.5,
    hemHalf: 54.5,
    sleeveLength: 24.5,
    bicepHalf: 20.5,
    sleeveOpeningHalf: 17.6,
  },
  {
    id: 'XL',
    label: 'XL',
    group: 'adult',
    color: '#CA8A04',
    chestHalf: 58.0,
    bodyLength: 77.0,
    shoulderWidth: 50.0,
    neckWidth: 19.4,
    frontNeckDrop: 9.5,
    backNeckDrop: 2.9,
    armholeDepth: 25.5,
    hemHalf: 57.5,
    sleeveLength: 25.5,
    bicepHalf: 21.6,
    sleeveOpeningHalf: 18.5,
  },
  {
    id: '2XL',
    label: '2XL',
    group: 'adult',
    color: '#D97706',
    chestHalf: 61.5,
    bodyLength: 79.5,
    shoulderWidth: 52.2,
    neckWidth: 20.0,
    frontNeckDrop: 9.8,
    backNeckDrop: 3.0,
    armholeDepth: 26.8,
    hemHalf: 61.0,
    sleeveLength: 26.5,
    bicepHalf: 22.8,
    sleeveOpeningHalf: 19.4,
  },
  {
    id: '3XL',
    label: '3XL',
    group: 'adult',
    color: '#EA580C',
    chestHalf: 65.0,
    bodyLength: 82.0,
    shoulderWidth: 54.4,
    neckWidth: 20.6,
    frontNeckDrop: 10.2,
    backNeckDrop: 3.1,
    armholeDepth: 28.0,
    hemHalf: 64.5,
    sleeveLength: 27.5,
    bicepHalf: 24.0,
    sleeveOpeningHalf: 20.3,
  },
  {
    id: '4XL',
    label: '4XL',
    group: 'adult',
    color: '#DC2626',
    chestHalf: 68.5,
    bodyLength: 84.0,
    shoulderWidth: 56.6,
    neckWidth: 21.2,
    frontNeckDrop: 10.5,
    backNeckDrop: 3.2,
    armholeDepth: 29.2,
    hemHalf: 68.0,
    sleeveLength: 28.5,
    bicepHalf: 25.2,
    sleeveOpeningHalf: 21.2,
  },
  {
    id: '5XL',
    label: '5XL',
    group: 'adult',
    color: '#991B1B',
    chestHalf: 72.0,
    bodyLength: 86.0,
    shoulderWidth: 58.8,
    neckWidth: 21.8,
    frontNeckDrop: 10.8,
    backNeckDrop: 3.3,
    armholeDepth: 30.4,
    hemHalf: 71.5,
    sleeveLength: 29.5,
    bicepHalf: 26.4,
    sleeveOpeningHalf: 22.0,
  },
];

export const DEFAULT_TOLERANCES: SublimationTolerances = {
  seamAllowanceCm: 1.0,
  bleedCm: 1.2,
  shrinkXPercent: 2.0,
  shrinkYPercent: 1.5,
  showSewLine: true,
  showCutLine: true,
  showBleedLine: true,
  showGrainline: true,
  mirrorFlip: false,
  showPieceTags: true,
};

export const DEFAULT_TYPOGRAPHY: TypographyConfig = {
  fontFamily: ATHLETIC_FONT_PRESETS[0].family,
  fontLabel: ATHLETIC_FONT_PRESETS[0].label,
  fillColor: '#FFFFFF',
  innerStrokeColor: '#0F172A',
  innerStrokeMm: 1.4,
  outerStrokeColor: '#F59E0B',
  outerStrokeMm: 2.8,
  letterSpacingEm: 0.05,
  uppercase: true,
  fontWeight: 900,
  italic: false,
};

export const DEFAULT_LETTERING_LAYOUT: LetteringLayoutConfig = {
  brackets: {
    youth: {
      backNumberHeightCm: 18.0,
      frontNumberHeightCm: 9.0,
      sleeveNumberHeightCm: 5.5,
      playerNameHeightCm: 4.8,
    },
    adultStandard: {
      backNumberHeightCm: 23.0,
      frontNumberHeightCm: 10.5,
      sleeveNumberHeightCm: 6.5,
      playerNameHeightCm: 6.0,
    },
    adultExtended: {
      backNumberHeightCm: 25.0,
      frontNumberHeightCm: 11.5,
      sleeveNumberHeightCm: 7.2,
      playerNameHeightCm: 6.5,
    },
  },
  showBackName: true,
  showBackNumber: true,
  showFrontNumber: true,
  showSleeveNumber: true,
  backNameOffsetCm: 7.5,
  backNumberOffsetCm: 16.5,
  frontNumberAnchor: 'right-chest',
  frontNumberOffsetXCm: 0,
  frontNumberOffsetYCm: 0,
  sleeveNumberFromHemCm: 4.5,
  archedName: true,
  archCurve: 26,
  maxNameWidthPercent: 68,
  longNameFitMode: 'squeeze',
};

export const DEFAULT_NESTING: NestingConfig = {
  rollWidthCm: 162.5, // 64" sublimation paper roll
  rollMarginCm: 2.0,
  pieceGapCm: 1.5,
  allow180Rotation: true,
  groupByPlayer: false,
  includePieces: {
    front: true,
    back: true,
    sleeveL: true,
    sleeveR: true,
    collar: true,
  },
};

export function makePanel(
  fillType: PanelArtwork['fillType'],
  primaryColor: string,
  secondaryColor: string,
  accentColor: string,
  gradientAngle = 165,
  stripeCount = 5
): PanelArtwork {
  return {
    fillType,
    primaryColor,
    secondaryColor,
    accentColor,
    gradientAngle,
    stripeCount,
    imageScale: 100,
    imageOffsetX: 0,
    imageOffsetY: 0,
  };
}

export function createDefaultKits(): KitVariant[] {
  const homeKit: KitVariant = {
    id: 'kit-home',
    name: 'Home — Royal Cobalt',
    badgeColor: '#1D4ED8',
    panels: {
      front: makePanel('chevron', '#14326E', '#1E4DB7', '#F59E0B', 170, 5),
      back: makePanel('gradient', '#14326E', '#1B3F8B', '#F59E0B', 180, 5),
      sleeveL: makePanel('solid', '#10295A', '#1E4DB7', '#F59E0B', 180, 4),
      sleeveR: makePanel('solid', '#10295A', '#1E4DB7', '#F59E0B', 180, 4),
      collar: makePanel('solid', '#F59E0B', '#14326E', '#FFFFFF', 0, 2),
    },
    typographyOverride: {
      fillColor: '#FFFFFF',
      innerStrokeColor: '#0F172A',
      outerStrokeColor: '#F59E0B',
    },
    logos: [
      {
        id: 'logo-crest-1',
        name: 'FC Aurora Crest',
        panel: 'front',
        anchor: 'left-chest',
        widthCm: 8.2,
        youthScale: 0.85,
        offsetXCm: 0,
        offsetYCm: 0,
        opacity: 1,
        builtInId: 'aurora-crest',
      },
      {
        id: 'logo-sponsor-1',
        name: 'APEX Front Sponsor',
        panel: 'front',
        anchor: 'center-chest',
        widthCm: 24.0,
        youthScale: 0.8,
        offsetXCm: 0,
        offsetYCm: 7.5,
        opacity: 0.96,
        builtInId: 'sponsor-apex',
      },
      {
        id: 'logo-league-1',
        name: 'League Sleeve Patch',
        panel: 'sleeveR',
        anchor: 'sleeve-center',
        widthCm: 7.0,
        youthScale: 0.85,
        offsetXCm: 0,
        offsetYCm: -2.0,
        opacity: 1,
        builtInId: 'league-patch',
      },
    ],
  };

  const gkKit: KitVariant = {
    id: 'kit-gk',
    name: 'Goalkeeper — Solar Volt',
    badgeColor: '#0F766E',
    panels: {
      front: makePanel('stripes', '#0F766E', '#14B8A6', '#111827', 135, 7),
      back: makePanel('gradient', '#0F766E', '#0D9488', '#111827', 180, 5),
      sleeveL: makePanel('solid', '#111827', '#0F766E', '#14B8A6', 180, 3),
      sleeveR: makePanel('solid', '#111827', '#0F766E', '#14B8A6', 180, 3),
      collar: makePanel('solid', '#111827', '#14B8A6', '#FFFFFF', 0, 2),
    },
    typographyOverride: {
      fillColor: '#111827',
      innerStrokeColor: '#FFFFFF',
      outerStrokeColor: '#0F766E',
    },
    logos: [
      {
        id: 'logo-gk-crest',
        name: 'FC Aurora Crest',
        panel: 'front',
        anchor: 'left-chest',
        widthCm: 8.2,
        youthScale: 0.85,
        offsetXCm: 0,
        offsetYCm: 0,
        opacity: 1,
        builtInId: 'aurora-crest',
      },
      {
        id: 'logo-gk-sponsor',
        name: 'APEX Front Sponsor',
        panel: 'front',
        anchor: 'center-chest',
        widthCm: 24.0,
        youthScale: 0.8,
        offsetXCm: 0,
        offsetYCm: 7.5,
        opacity: 0.96,
        builtInId: 'sponsor-apex',
      },
    ],
  };

  return [homeKit, gkKit];
}

export function createDemoOrder(): OrderProject {
  return {
    id: 'order-fc-aurora-2026',
    orderNumber: 'SUB-2026-0418',
    teamName: 'FC Aurora United',
    clientName: 'Aurora Youth & Senior Athletics',
    fabricSpec: '160gsm Dry-Fit Micro-Mesh Polyester (Warp 2.0% / Weft 1.5%)',
    dueDate: '2026-12-22',
    notes: 'Press at 200°C for 45s medium pressure. Check GK #1 contrast strokes.',
    sleeveStyle: 'set-in',
    neckStyle: 'crew',
    baseSizeId: 'M',
    sizes: DEFAULT_SIZES.map((s) => ({ ...s })),
    customPieces: {},
    tolerances: { ...DEFAULT_TOLERANCES },
    typography: { ...DEFAULT_TYPOGRAPHY },
    letteringLayout: JSON.parse(JSON.stringify(DEFAULT_LETTERING_LAYOUT)),
    kits: createDefaultKits(),
    roster: [
      { id: 'p-1', number: '1', name: 'NAVARRO', sizeId: 'L', kitVariantId: 'kit-gk', qty: 1, notes: 'Goalkeeper' },
      { id: 'p-2', number: '7', name: 'SANTOS', sizeId: 'M', kitVariantId: 'kit-home', qty: 1, notes: 'Captain' },
      { id: 'p-3', number: '10', name: 'SCHWEINSTEIGER', sizeId: 'XL', kitVariantId: 'kit-home', qty: 1, notes: 'Long surname auto-fit' },
      { id: 'p-4', number: '9', name: 'KOWALSKI', sizeId: 'L', kitVariantId: 'kit-home', qty: 1 },
      { id: 'p-5', number: '14', name: 'CHEN', sizeId: 'S', kitVariantId: 'kit-home', qty: 1 },
      { id: 'p-6', number: '22', name: 'OKAFOR', sizeId: '2XL', kitVariantId: 'kit-home', qty: 1 },
      { id: 'p-7', number: '4', name: 'DELGADO', sizeId: 'YL', kitVariantId: 'kit-home', qty: 1, notes: 'Youth call-up' },
      { id: 'p-8', number: '88', name: 'MORRISON', sizeId: '3XL', kitVariantId: 'kit-home', qty: 1 },
    ],
    nesting: JSON.parse(JSON.stringify(DEFAULT_NESTING)),
    updatedAt: new Date().toISOString(),
  };
}

export function createBlankOrder(index: number): OrderProject {
  const base = createDemoOrder();
  return {
    ...base,
    id: `order-${Date.now()}-${index}`,
    orderNumber: `SUB-2026-${String(500 + index).padStart(4, '0')}`,
    teamName: `New Team Order #${index}`,
    clientName: 'Custom Club',
    notes: '',
    roster: [
      { id: `p-${Date.now()}-1`, number: '10', name: 'PLAYER', sizeId: 'M', kitVariantId: 'kit-home', qty: 1 },
    ],
    updatedAt: new Date().toISOString(),
  };
}

/** Crisp built-in vector emblems (viewBox 0 0 120 120 or 0 0 280 70) */
export function getBuiltInLogoSvg(id: string): { viewBox: string; aspect: number; content: string } {
  switch (id) {
    case 'aurora-crest':
      return {
        viewBox: '0 0 120 132',
        aspect: 120 / 132,
        content: `
          <path d="M60 6 L110 22 V66 C110 98 86 118 60 126 C34 118 10 98 10 66 V22 Z" fill="#0F172A" stroke="#F59E0B" stroke-width="5"/>
          <path d="M60 14 L102 27 V65 C102 92 82 109 60 117 C38 109 18 92 18 65 V27 Z" fill="#1D4ED8"/>
          <path d="M18 46 H102 V64 H18 Z" fill="#F59E0B"/>
          <polygon points="60,21 64,33 77,33 66,40 70,52 60,44 50,52 54,40 43,33 56,33" fill="#FFFFFF"/>
          <text x="60" y="60" text-anchor="middle" font-family="Arial Black, sans-serif" font-size="15" font-weight="900" fill="#0F172A" letter-spacing="1.5">AURORA</text>
          <text x="60" y="92" text-anchor="middle" font-family="Arial Black, sans-serif" font-size="22" font-weight="900" fill="#FFFFFF">FC</text>
        `,
      };
    case 'star-shield':
      return {
        viewBox: '0 0 120 120',
        aspect: 1,
        content: `
          <circle cx="60" cy="60" r="54" fill="#111827" stroke="#FFFFFF" stroke-width="5"/>
          <circle cx="60" cy="60" r="44" fill="none" stroke="#F59E0B" stroke-width="2.5" stroke-dasharray="6 4"/>
          <polygon points="60,22 69,46 95,46 74,61 82,86 60,71 38,86 46,61 25,46 51,46" fill="#F59E0B"/>
        `,
      };
    case 'sponsor-apex':
      return {
        viewBox: '0 0 320 76',
        aspect: 320 / 76,
        content: `
          <polygon points="18,62 44,14 70,62 56,62 44,38 32,62" fill="#FFFFFF"/>
          <polygon points="36,62 44,48 52,62" fill="#F59E0B"/>
          <text x="82" y="54" font-family="Arial Black, Impact, sans-serif" font-size="42" font-weight="900" fill="#FFFFFF" letter-spacing="4">APEX</text>
          <text x="228" y="34" font-family="Arial, sans-serif" font-size="13" font-weight="700" fill="#F59E0B" letter-spacing="2">SPORTS</text>
          <text x="228" y="52" font-family="Arial, sans-serif" font-size="13" font-weight="700" fill="#E2E8F0" letter-spacing="2">LABS</text>
        `,
      };
    case 'league-patch':
    default:
      return {
        viewBox: '0 0 120 120',
        aspect: 1,
        content: `
          <rect x="10" y="10" width="100" height="100" rx="22" fill="#FFFFFF" stroke="#0F172A" stroke-width="5"/>
          <rect x="20" y="20" width="80" height="80" rx="14" fill="#1D4ED8"/>
          <text x="60" y="55" text-anchor="middle" font-family="Arial Black, sans-serif" font-size="22" font-weight="900" fill="#FFFFFF">PRO</text>
          <text x="60" y="79" text-anchor="middle" font-family="Arial, sans-serif" font-size="13" font-weight="800" fill="#FDE047" letter-spacing="1.5">LEAGUE</text>
        `,
      };
  }
}
