export type UnitSystem = 'cm' | 'in';

export type SleeveStyle = 'set-in' | 'raglan';
export type NeckStyle = 'crew' | 'v-neck';

export type PieceId = 'front' | 'back' | 'sleeveL' | 'sleeveR' | 'collar';

export type SizeGroup = 'youth' | 'adult' | 'custom';

export interface SizeSpec {
  id: string;
  label: string;
  group: SizeGroup;
  color: string;
  /** 1/2 Chest width (pit-to-pit) in cm */
  chestHalf: number;
  /** High point shoulder (HPS) to bottom hem in cm */
  bodyLength: number;
  /** Full across-shoulder width in cm */
  shoulderWidth: number;
  /** Neck opening width in cm */
  neckWidth: number;
  /** Front neck drop from HPS in cm */
  frontNeckDrop: number;
  /** Back neck drop from HPS in cm */
  backNeckDrop: number;
  /** Armhole vertical depth in cm */
  armholeDepth: number;
  /** 1/2 Bottom hem width in cm */
  hemHalf: number;
  /** Short sleeve outer length in cm */
  sleeveLength: number;
  /** 1/2 Upper arm / bicep width in cm */
  bicepHalf: number;
  /** 1/2 Sleeve cuff opening in cm */
  sleeveOpeningHalf: number;
}

export interface Point2D {
  x: number;
  y: number;
}

export interface CustomPiecePattern {
  pieceId: PieceId;
  fileName: string;
  /** Normalized contour points in cm relative to baseSizeId (origin at top-left of bbox) */
  points: Point2D[];
  baseWidthCm: number;
  baseHeightCm: number;
  baseSizeId: string;
  gradingMode: 'anchor-zone' | 'proportional';
}

export interface SublimationTolerances {
  seamAllowanceCm: number;
  bleedCm: number;
  /** Heat-press warp/width shrinkage % (e.g. 2.0 => prints 2.04% wider) */
  shrinkXPercent: number;
  /** Heat-press weft/length shrinkage % (e.g. 1.5 => prints 1.52% taller) */
  shrinkYPercent: number;
  showSewLine: boolean;
  showCutLine: boolean;
  showBleedLine: boolean;
  showGrainline: boolean;
  mirrorFlip: boolean;
  showPieceTags: boolean;
}

export type PanelFillType = 'solid' | 'gradient' | 'stripes' | 'chevron' | 'hoops' | 'image';

export interface PanelArtwork {
  fillType: PanelFillType;
  primaryColor: string;
  secondaryColor: string;
  accentColor: string;
  gradientAngle: number;
  stripeCount: number;
  imageDataUrl?: string;
  imageName?: string;
  imageScale: number;
  imageOffsetX: number;
  imageOffsetY: number;
}

export type LogoAnchor =
  | 'left-chest'
  | 'right-chest'
  | 'center-chest'
  | 'below-collar'
  | 'above-hem'
  | 'sleeve-center';

export interface LogoItem {
  id: string;
  name: string;
  panel: PieceId;
  anchor: LogoAnchor;
  widthCm: number;
  /** Scale multiplier when applied to youth sizes (e.g. 0.85) */
  youthScale: number;
  offsetXCm: number;
  offsetYCm: number;
  opacity: number;
  /** Either dataUrl (uploaded PNG/SVG) or builtInId */
  dataUrl?: string;
  builtInId?: 'aurora-crest' | 'star-shield' | 'sponsor-apex' | 'league-patch';
}

export interface TypographyConfig {
  fontFamily: string;
  fontLabel: string;
  customFontName?: string;
  customFontDataUrl?: string;
  customFontFormat?: string;
  fillColor: string;
  innerStrokeColor: string;
  innerStrokeMm: number;
  outerStrokeColor: string;
  outerStrokeMm: number;
  letterSpacingEm: number;
  uppercase: boolean;
  fontWeight: number;
  italic: boolean;
}

export interface SizeBracketRule {
  backNumberHeightCm: number;
  frontNumberHeightCm: number;
  sleeveNumberHeightCm: number;
  playerNameHeightCm: number;
}

export interface LetteringLayoutConfig {
  brackets: {
    youth: SizeBracketRule;
    adultStandard: SizeBracketRule; // XS - XL
    adultExtended: SizeBracketRule; // 2XL - 5XL
  };
  showBackName: boolean;
  showBackNumber: boolean;
  showFrontNumber: boolean;
  showSleeveNumber: boolean;
  /** Distance from back neck center down to top of name (cm) */
  backNameOffsetCm: number;
  /** Distance from back neck center down to top of back number (cm) */
  backNumberOffsetCm: number;
  /** Front number anchor & offsets */
  frontNumberAnchor: 'center-chest' | 'right-chest' | 'left-chest';
  frontNumberOffsetXCm: number;
  frontNumberOffsetYCm: number;
  /** Distance from sleeve hem up to sleeve number center (cm) */
  sleeveNumberFromHemCm: number;
  /** Name arching & auto-fit */
  archedName: boolean;
  archCurve: number; // 0 to 100
  maxNameWidthPercent: number; // e.g. 68% of chest width
  longNameFitMode: 'squeeze' | 'shrink';
}

export interface CatalogPack {
  code: string;
  titleEn: string;
  titleBm: string;
  category: string;
  cut: string;
  count: number;
  order: number;
}

export interface CatalogDesign {
  sku: string;
  packCode: string;
  packTitleEn: string;
  packTitleBm: string;
  category: string;
  cut: string;
  colors: string[];
  swatches: string[];
  thumb: string;
  full: string;
  width: number;
  height: number;
  hasVector: boolean;
  hasMockup: boolean;
  hasExtras: boolean;
}

export interface CatalogData {
  generatedAt: string;
  totalDesigns: number;
  totalPacks: number;
  packs: CatalogPack[];
  designs: CatalogDesign[];
}

export interface KitCatalogDesignRef {
  sku: string;
  packCode: string;
  packTitle: string;
  category: string;
  cut: string;
  swatches: string[];
  thumbUrl: string;
  fullUrl: string;
  catalogBaseUrl: string;
  aiUrl?: string;
  linkedAt: string;
}

export interface KitVariant {
  id: string;
  name: string;
  badgeColor: string;
  panels: Record<PieceId, PanelArtwork>;
  typographyOverride: {
    fillColor: string;
    innerStrokeColor: string;
    outerStrokeColor: string;
  };
  logos: LogoItem[];
  catalogDesign?: KitCatalogDesignRef;
}

export interface RosterPlayer {
  id: string;
  number: string;
  name: string;
  sizeId: string;
  kitVariantId: string;
  qty: number;
  neckOverride?: NeckStyle | '';
  notes?: string;
}

export interface NestingConfig {
  rollWidthCm: number;
  rollMarginCm: number;
  pieceGapCm: number;
  allow180Rotation: boolean;
  groupByPlayer: boolean;
  includePieces: Record<PieceId, boolean>;
}

export interface OrderProject {
  id: string;
  orderNumber: string;
  teamName: string;
  clientName: string;
  fabricSpec: string;
  dueDate: string;
  notes: string;
  sleeveStyle: SleeveStyle;
  neckStyle: NeckStyle;
  baseSizeId: string;
  sizes: SizeSpec[];
  customPieces: Partial<Record<PieceId, CustomPiecePattern>>;
  tolerances: SublimationTolerances;
  typography: TypographyConfig;
  letteringLayout: LetteringLayoutConfig;
  kits: KitVariant[];
  roster: RosterPlayer[];
  nesting: NestingConfig;
  updatedAt: string;
}

export interface PieceLandmarks {
  centerX: number;
  topY: number;
  bottomY: number;
  neckCenterY: number;
  chestLineY: number;
  hemY: number;
  innerWidthCm: number;
  innerHeightCm: number;
}

export interface GradedPiece {
  pieceId: PieceId;
  label: string;
  sizeId: string;
  /** Sew line polygon in cm (origin shifted so bleed bbox starts at 0,0) */
  sewLine: Point2D[];
  /** Cut line polygon in cm (sewLine + seamAllowance) */
  cutLine: Point2D[];
  /** Outer print bleed boundary in cm (cutLine + bleed) */
  bleedLine: Point2D[];
  /** Final width in cm (includes bleed + heat-press shrinkage compensation) */
  widthCm: number;
  /** Final height in cm (includes bleed + heat-press shrinkage compensation) */
  heightCm: number;
  /** Uncompensated finished sew dimensions for display */
  finishedWidthCm: number;
  finishedHeightCm: number;
  /** Shrinkage multipliers applied */
  shrinkScaleX: number;
  shrinkScaleY: number;
  landmarks: PieceLandmarks;
  isCustom: boolean;
}

export interface NestedPlacement {
  id: string;
  playerId: string;
  playerNumber: string;
  playerName: string;
  copyIndex: number;
  sizeId: string;
  kitVariantId: string;
  pieceId: PieceId;
  piece: GradedPiece;
  xCm: number;
  yCm: number;
  widthCm: number;
  heightCm: number;
  rotated180: boolean;
}

export interface NestingResult {
  placements: NestedPlacement[];
  rollWidthCm: number;
  rollLengthCm: number;
  totalPieceAreaCm2: number;
  rollAreaCm2: number;
  utilizationPercent: number;
  wastePercent: number;
  overflowCount: number;
}
