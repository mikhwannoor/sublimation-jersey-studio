import type {
  CatalogData,
  CatalogDesign,
  KitCatalogDesignRef,
  KitVariant,
  NeckStyle,
  OrderProject,
  PanelArtwork,
  PieceId,
  RosterPlayer,
} from '../types';
import { createBlankOrder, makePanel, PIECE_ORDER } from '../data/defaults';

export const DEFAULT_CATALOG_BASE_URL = 'https://sublimation-design-catalog.vercel.app';
const CATALOG_URL_STORAGE_KEY = 'subligrade_catalog_base_url_v1';
const CATALOG_CACHE_PREFIX = 'subligrade_catalog_cache_v1::';

const memoryCache = new Map<string, { fetchedAt: number; data: CatalogData }>();

export function normalizeBaseUrl(raw: string): string {
  return (raw || DEFAULT_CATALOG_BASE_URL).trim().replace(/\/+$/, '');
}

export function loadSavedCatalogBaseUrl(): string {
  try {
    const saved = window.localStorage.getItem(CATALOG_URL_STORAGE_KEY);
    if (saved && /^https?:\/\//i.test(saved.trim())) {
      return normalizeBaseUrl(saved);
    }
  } catch {
    // Ignore sandbox storage errors
  }
  return DEFAULT_CATALOG_BASE_URL;
}

export function saveCatalogBaseUrl(url: string): string {
  const clean = normalizeBaseUrl(url);
  try {
    window.localStorage.setItem(CATALOG_URL_STORAGE_KEY, clean);
  } catch {
    // Ignore storage errors
  }
  return clean;
}

export function resolveCatalogAssetUrl(baseUrl: string, relPath: string): string {
  if (!relPath) return '';
  if (/^https?:\/\//i.test(relPath) || relPath.startsWith('data:')) return relPath;
  const cleanBase = normalizeBaseUrl(baseUrl);
  const cleanPath = relPath.startsWith('/') ? relPath : `/${relPath}`;
  return `${cleanBase}${cleanPath}`;
}

export async function fetchLiveCatalog(
  baseUrl: string,
  forceRefresh = false
): Promise<CatalogData> {
  const cleanBase = normalizeBaseUrl(baseUrl);
  const now = Date.now();
  const CACHE_TTL_MS = 5 * 60 * 1000;

  if (!forceRefresh) {
    const mem = memoryCache.get(cleanBase);
    if (mem && now - mem.fetchedAt < CACHE_TTL_MS) {
      return mem.data;
    }
    try {
      const cachedRaw = window.sessionStorage.getItem(`${CATALOG_CACHE_PREFIX}${cleanBase}`);
      if (cachedRaw) {
        const parsed = JSON.parse(cachedRaw) as { fetchedAt: number; data: CatalogData };
        if (parsed?.data?.designs && now - parsed.fetchedAt < CACHE_TTL_MS) {
          memoryCache.set(cleanBase, parsed);
          return parsed.data;
        }
      }
    } catch {
      // Ignore storage errors
    }
  }

  const endpoint = `${cleanBase}/api/catalog`;
  const resp = await fetch(endpoint, {
    method: 'GET',
    mode: 'cors',
    headers: { Accept: 'application/json' },
  });

  if (!resp.ok) {
    throw new Error(
      `Catalog API returned HTTP ${resp.status} from ${endpoint}. Ensure the /api/catalog update is deployed on Vercel.`
    );
  }

  const data = (await resp.json()) as CatalogData;
  if (!data || !Array.isArray(data.designs)) {
    throw new Error('Invalid catalog JSON response (missing designs array).');
  }

  const entry = { fetchedAt: now, data };
  memoryCache.set(cleanBase, entry);
  try {
    window.sessionStorage.setItem(`${CATALOG_CACHE_PREFIX}${cleanBase}`, JSON.stringify(entry));
  } catch {
    // Ignore quota errors
  }
  return data;
}

/**
 * Fetch a remote catalog WebP image with CORS enabled and convert to a base64 Data URL
 * so it embeds cleanly inside exported 1:1 SVGs, PDFs, and high-DPI PNGs without canvas tainting.
 */
export async function fetchCatalogImageAsDataUrl(imageUrl: string): Promise<string> {
  const resp = await fetch(imageUrl, { mode: 'cors' });
  if (!resp.ok) {
    throw new Error(`Could not fetch catalog image (HTTP ${resp.status}).`);
  }
  const blob = await resp.blob();
  return new Promise<string>((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result || ''));
    reader.onerror = () => reject(new Error('Failed to encode catalog image.'));
    reader.readAsDataURL(blob);
  });
}

/** Parse hex color (#rrggbb) and return WCAG relative luminance in [0, 1] */
function hexLuminance(hex: string): number {
  const clean = (hex || '').replace('#', '').trim();
  if (clean.length !== 6) return 0.2;
  const r = Number.parseInt(clean.slice(0, 2), 16) / 255;
  const g = Number.parseInt(clean.slice(2, 4), 16) / 255;
  const b = Number.parseInt(clean.slice(4, 6), 16) / 255;
  const lin = (c: number) => (c <= 0.03928 ? c / 12.92 : Math.pow((c + 0.055) / 1.055, 2.4));
  return 0.2126 * lin(r) + 0.7152 * lin(g) + 0.0722 * lin(b);
}

function normalizeHex(hex: string | undefined, fallback: string): string {
  if (!hex) return fallback;
  const clean = hex.trim();
  return /^#[0-9a-fA-F]{6}$/.test(clean) ? clean : fallback;
}

export function mapCatalogCutToNeckStyle(cut: string | undefined): NeckStyle {
  const lower = (cut || '').toLowerCase();
  if (lower.includes('v-neck') || lower.includes('vneck')) {
    return 'v-neck';
  }
  return 'crew';
}

export function computeSmartPaletteFromSwatches(swatches: string[]): {
  primary: string;
  secondary: string;
  accent: string;
  letteringFill: string;
  letteringInner: string;
  letteringOuter: string;
} {
  const primary = normalizeHex(swatches[0], '#14326E');
  const secondary = normalizeHex(swatches[1], '#1E4DB7');
  const accent = normalizeHex(swatches[2], '#F59E0B');

  const lumPrimary = hexLuminance(primary);
  const lumAccent = hexLuminance(accent);

  if (lumPrimary < 0.36) {
    // Dark jersey background -> crisp white athletic lettering
    return {
      primary,
      secondary,
      accent,
      letteringFill: '#FFFFFF',
      letteringInner: '#0F172A',
      letteringOuter: lumAccent > 0.22 ? accent : '#F59E0B',
    };
  }
  // Light jersey background -> high-contrast deep charcoal lettering
  return {
    primary,
    secondary,
    accent,
    letteringFill: '#111827',
    letteringInner: '#FFFFFF',
    letteringOuter: lumAccent < 0.55 ? accent : secondary,
  };
}

export function buildKitCatalogRef(
  design: CatalogDesign,
  baseUrl: string,
  aiUrl?: string
): KitCatalogDesignRef {
  return {
    sku: design.sku,
    packCode: design.packCode,
    packTitle: design.packTitleEn || design.packCode,
    category: design.category,
    cut: design.cut,
    swatches: design.swatches || [],
    thumbUrl: resolveCatalogAssetUrl(baseUrl, design.thumb),
    fullUrl: resolveCatalogAssetUrl(baseUrl, design.full),
    catalogBaseUrl: normalizeBaseUrl(baseUrl),
    aiUrl,
    linkedAt: new Date().toISOString(),
  };
}

/**
 * Sync a catalog design's extracted swatches, smart contrast lettering, and reference card
 * onto an existing KitVariant without losing the user's placed logos.
 */
export function applyCatalogDesignToKit(
  kit: KitVariant,
  design: CatalogDesign,
  baseUrl: string,
  aiUrl?: string
): KitVariant {
  const pal = computeSmartPaletteFromSwatches(design.swatches || []);
  const nextPanels = { ...kit.panels } as Record<PieceId, PanelArtwork>;

  for (const pid of PIECE_ORDER) {
    const existing = kit.panels[pid];
    // Preserve panel artwork fill style unless it was an image from a previous catalog mapping
    const fillType = existing.fillType === 'image' ? (pid === 'front' ? 'chevron' : pid === 'back' ? 'gradient' : 'solid') : existing.fillType;
    nextPanels[pid] = {
      ...existing,
      fillType,
      primaryColor: pid === 'collar' ? pal.accent : pid === 'sleeveL' || pid === 'sleeveR' ? pal.secondary : pal.primary,
      secondaryColor: pid === 'sleeveL' || pid === 'sleeveR' ? pal.primary : pal.secondary,
      accentColor: pal.accent,
    };
  }

  return {
    ...kit,
    name: `${design.sku} — ${design.packTitleEn || design.packCode}`,
    badgeColor: pal.primary,
    panels: nextPanels,
    typographyOverride: {
      fillColor: pal.letteringFill,
      innerStrokeColor: pal.letteringInner,
      outerStrokeColor: pal.letteringOuter,
    },
    catalogDesign: buildKitCatalogRef(design, baseUrl, aiUrl || kit.catalogDesign?.aiUrl),
  };
}

export interface CatalogHandoffPayload {
  skus: string[];
  cut: string;
  fabric: string;
  sizes: Array<{ sizeId: string; qty: number }>;
  totalQty: number;
  client: string;
  aiUrl: string;
}

/**
 * Parse incoming query parameters from sublimation-design-catalog's "Open in Pattern App" button:
 * ?source=sublimation-catalog&sku=SUB-V16-04&cut=collar-polo-ss&fabric=microfiber-eyelet&sizes=M:12,L:15&qty=27&client=SK+Taman+Melati&ai=<drive_url>
 */
export function parseCatalogHandoffParams(search: string): CatalogHandoffPayload | null {
  const params = new URLSearchParams(search);
  if (params.get('source') !== 'sublimation-catalog') return null;

  const skus = (params.get('sku') || '')
    .split(',')
    .map((s) => s.trim().toUpperCase())
    .filter(Boolean);

  if (skus.length === 0) return null;

  const cut = (params.get('cut') || '').trim();
  const fabric = (params.get('fabric') || '').trim();
  const client = (params.get('client') || '').trim();
  const aiUrl = (params.get('ai') || '').trim();

  const sizes: Array<{ sizeId: string; qty: number }> = [];
  const rawSizes = (params.get('sizes') || '').trim();
  if (rawSizes) {
    for (const pair of rawSizes.split(',')) {
      const [rawSz, rawN] = pair.split(':');
      const sz = (rawSz || '').trim().toUpperCase();
      const n = Number.parseInt((rawN || '').trim(), 10);
      if (sz && isFinite(n) && n > 0) {
        sizes.push({ sizeId: sz, qty: n });
      }
    }
  }

  const parsedQty = Number.parseInt(params.get('qty') || '0', 10) || 0;
  const sumFromSizes = sizes.reduce((acc, s) => acc + s.qty, 0);
  const totalQty = sumFromSizes > 0 ? sumFromSizes : parsedQty;

  return {
    skus,
    cut,
    fabric,
    sizes,
    totalQty,
    client,
    aiUrl,
  };
}

/**
 * Create a new SubliGrade OrderProject pre-configured from a Catalog handoff payload.
 */
export function buildOrderFromHandoff(
  handoff: CatalogHandoffPayload,
  catalogBaseUrl: string,
  orderIndex: number
): OrderProject {
  const base = createBlankOrder(orderIndex);
  const validSizeIds = new Set(base.sizes.map((s) => s.id.toUpperCase()));
  const primarySku = handoff.skus[0];

  // Build 1 KitVariant per handed-off SKU
  const kits: KitVariant[] = handoff.skus.map((sku, idx) => {
    const templateKit = base.kits[idx % base.kits.length] ?? base.kits[0];
    return {
      ...JSON.parse(JSON.stringify(templateKit)),
      id: `kit-cat-${Date.now()}-${idx}`,
      name: `${sku} — Catalog Design`,
      catalogDesign: {
        sku,
        packCode: sku.split('-').slice(0, 2).join('-'),
        packTitle: 'Loading from catalog...',
        category: 'jersey',
        cut: handoff.cut || 'round-neck',
        swatches: [],
        thumbUrl: resolveCatalogAssetUrl(catalogBaseUrl, `/catalog/thumbs/${sku}.webp`),
        fullUrl: resolveCatalogAssetUrl(catalogBaseUrl, `/catalog/full/${sku}.webp`),
        catalogBaseUrl: normalizeBaseUrl(catalogBaseUrl),
        aiUrl: idx === 0 && handoff.aiUrl ? handoff.aiUrl : undefined,
        linkedAt: new Date().toISOString(),
      },
    };
  });

  const primaryKitId = kits[0].id;
  const roster: RosterPlayer[] = [];

  // Expand size breakdown into individual numbered player rows when total qty <= 40
  // so team names & numbers can be typed immediately; otherwise keep compact grouped rows.
  if (handoff.sizes.length > 0) {
    const sumQty = handoff.sizes.reduce((acc, s) => acc + s.qty, 0);
    const expandIndividual = sumQty <= 40;
    let jerseyCounter = 1;

    handoff.sizes.forEach((entry, sIdx) => {
      const normalizedSize = validSizeIds.has(entry.sizeId) ? entry.sizeId : 'M';
      if (expandIndividual) {
        for (let i = 0; i < entry.qty; i++) {
          roster.push({
            id: `p-ho-${Date.now()}-${sIdx}-${i}`,
            number: String(jerseyCounter++),
            name: '',
            sizeId: normalizedSize,
            kitVariantId: primaryKitId,
            qty: 1,
          });
        }
      } else {
        roster.push({
          id: `p-ho-${Date.now()}-${sIdx}`,
          number: '',
          name: `Batch ${normalizedSize}`,
          sizeId: normalizedSize,
          kitVariantId: primaryKitId,
          qty: entry.qty,
        });
      }
    });
  } else if (handoff.totalQty > 0) {
    roster.push({
      id: `p-ho-${Date.now()}-0`,
      number: '10',
      name: '',
      sizeId: 'M',
      kitVariantId: primaryKitId,
      qty: handoff.totalQty,
    });
  } else {
    roster.push({
      id: `p-ho-${Date.now()}-0`,
      number: '10',
      name: 'PLAYER',
      sizeId: 'M',
      kitVariantId: primaryKitId,
      qty: 1,
    });
  }

  const cleanFabric = handoff.fabric
    ? handoff.fabric.replace(/-/g, ' ').replace(/\b\w/g, (c) => c.toUpperCase())
    : base.fabricSpec;

  const notesParts = [`Imported from Sublimation Design Catalog (${handoff.skus.join(', ')})`];
  if (handoff.cut) notesParts.push(`Requested Cut: ${handoff.cut}`);
  if (handoff.aiUrl) notesParts.push(`Master .AI: ${handoff.aiUrl}`);

  return {
    ...base,
    id: `order-cat-${Date.now()}`,
    orderNumber: `CAT-${primarySku}`,
    teamName: handoff.client || `${primarySku} Team Order`,
    clientName: handoff.client || 'Catalog Inquiry',
    fabricSpec: cleanFabric,
    neckStyle: mapCatalogCutToNeckStyle(handoff.cut),
    notes: notesParts.join(' · '),
    kits,
    roster,
    updatedAt: new Date().toISOString(),
  };
}

/** Create a brand-new order seeded directly from a selected CatalogDesign in the in-app browser */
export function buildOrderFromCatalogDesign(
  design: CatalogDesign,
  baseUrl: string,
  orderIndex: number
): OrderProject {
  const base = createBlankOrder(orderIndex);
  const syncedKit = applyCatalogDesignToKit(base.kits[0], design, baseUrl);
  syncedKit.id = `kit-${Date.now()}`;

  // Also keep a secondary complementary kit optional or start cleanly with the synced kit
  const pal = computeSmartPaletteFromSwatches(design.swatches || []);
  const gkKit: KitVariant = {
    ...base.kits[1],
    id: `kit-gk-${Date.now()}`,
    panels: {
      front: makePanel('stripes', pal.accent, pal.secondary, pal.primary, 135, 6),
      back: makePanel('gradient', pal.accent, pal.secondary, pal.primary, 180, 5),
      sleeveL: makePanel('solid', pal.primary, pal.secondary, pal.accent, 180, 3),
      sleeveR: makePanel('solid', pal.primary, pal.secondary, pal.accent, 180, 3),
      collar: makePanel('solid', pal.primary, pal.accent, '#FFFFFF', 0, 2),
    },
  };

  return {
    ...base,
    id: `order-cat-${Date.now()}`,
    orderNumber: `CAT-${design.sku}`,
    teamName: `${design.sku} — ${design.packTitleEn || design.packCode}`,
    clientName: 'Catalog Selection',
    neckStyle: mapCatalogCutToNeckStyle(design.cut),
    notes: `Linked to Catalog SKU ${design.sku} (${design.packTitleEn}, ${design.cut})`,
    kits: [syncedKit, gkKit],
    roster: [
      { id: `p-${Date.now()}-1`, number: '10', name: 'CAPTAIN', sizeId: 'M', kitVariantId: syncedKit.id, qty: 1 },
      { id: `p-${Date.now()}-2`, number: '7', name: 'STRIKER', sizeId: 'L', kitVariantId: syncedKit.id, qty: 1 },
      { id: `p-${Date.now()}-3`, number: '1', name: 'KEEPER', sizeId: 'XL', kitVariantId: gkKit.id, qty: 1 },
    ],
    updatedAt: new Date().toISOString(),
  };
}

const STAFF_PIN_SESSION_KEY = 'subligrade_catalog_staff_pin_v1';

export function loadSavedStaffPin(): string {
  try {
    return window.sessionStorage.getItem(STAFF_PIN_SESSION_KEY) || '';
  } catch {
    return '';
  }
}

export function saveStaffPin(pin: string): void {
  try {
    if (pin.trim()) {
      window.sessionStorage.setItem(STAFF_PIN_SESSION_KEY, pin.trim());
    } else {
      window.sessionStorage.removeItem(STAFF_PIN_SESSION_KEY);
    }
  } catch {
    // Ignore sessionStorage restrictions
  }
}

/**
 * Fetch the master .AI binary for a catalog SKU via the catalog's PIN-protected
 * CORS streaming proxy (GET /api/staff/ai-file?sku=...).
 */
export async function fetchStaffAiFileBuffer(
  catalogBaseUrl: string,
  sku: string,
  staffPin: string
): Promise<{ buffer: ArrayBuffer; fileName: string }> {
  const cleanBase = normalizeBaseUrl(catalogBaseUrl);
  const endpoint = `${cleanBase}/api/staff/ai-file?sku=${encodeURIComponent(sku.trim().toUpperCase())}`;

  const resp = await fetch(endpoint, {
    method: 'GET',
    mode: 'cors',
    headers: {
      'x-staff-pin': staffPin.trim(),
    },
  });

  if (!resp.ok) {
    let errMsg = `HTTP ${resp.status}`;
    try {
      const json = (await resp.json()) as { error?: string };
      if (json.error) errMsg = json.error;
    } catch {
      // Ignore non-JSON error body
    }
    throw new Error(errMsg);
  }

  const headerName = resp.headers.get('x-ai-filename');
  const fileName = headerName || `${sku}.ai`;
  const buffer = await resp.arrayBuffer();
  return { buffer, fileName };
}
