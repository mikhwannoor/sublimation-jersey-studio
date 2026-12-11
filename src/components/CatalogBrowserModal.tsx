import React, { useEffect, useMemo, useState } from 'react';
import {
  AlertCircle,
  Check,
  ExternalLink,
  FolderPlus,
  RefreshCw,
  Search,
  Settings2,
  Sparkles,
  X,
} from 'lucide-react';
import type { CatalogData, CatalogDesign } from '../types';
import {
  DEFAULT_CATALOG_BASE_URL,
  fetchLiveCatalog,
  normalizeBaseUrl,
  resolveCatalogAssetUrl,
  saveCatalogBaseUrl,
} from '../engine/catalogClient';

interface Props {
  isOpen: boolean;
  catalogBaseUrl: string;
  activeKitName: string;
  activeLinkedSku?: string;
  onChangeCatalogBaseUrl: (url: string) => void;
  onApplyToKit: (design: CatalogDesign, baseUrl: string) => void;
  onCreateOrderFromDesign: (design: CatalogDesign, baseUrl: string) => void;
  onClose: () => void;
}

const CATEGORY_OPTIONS: Array<{ id: string; label: string }> = [
  { id: 'all', label: 'All Categories' },
  { id: 'jersey', label: 'Jersey' },
  { id: 'nfl-vneck', label: 'NFL / V-Neck' },
  { id: 'batik', label: 'Batik' },
  { id: 'corporate', label: 'Corporate' },
  { id: 'muslimah', label: 'Muslimah' },
  { id: 'superhero', label: 'Superhero' },
];

const COLOR_OPTIONS = [
  'black',
  'white',
  'navy',
  'blue',
  'teal',
  'green',
  'red',
  'maroon',
  'gold',
  'orange',
  'purple',
  'pink',
  'grey',
  'brown',
];

const PAGE_SIZE = 36;

export const CatalogBrowserModal: React.FC<Props> = ({
  isOpen,
  catalogBaseUrl,
  activeKitName,
  activeLinkedSku,
  onChangeCatalogBaseUrl,
  onApplyToKit,
  onCreateOrderFromDesign,
  onClose,
}) => {
  const [data, setData] = useState<CatalogData | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const [showSettings, setShowSettings] = useState(false);
  const [urlDraft, setUrlDraft] = useState(catalogBaseUrl);

  const [search, setSearch] = useState('');
  const [category, setCategory] = useState('all');
  const [packCode, setPackCode] = useState('all');
  const [cutFilter, setCutFilter] = useState('all');
  const [colorFilter, setColorFilter] = useState('all');
  const [page, setPage] = useState(1);
  const [selectedSku, setSelectedSku] = useState<string | null>(activeLinkedSku || null);

  useEffect(() => {
    setUrlDraft(catalogBaseUrl);
  }, [catalogBaseUrl]);

  const loadCatalog = async (urlToLoad: string, force = false) => {
    setLoading(true);
    setError(null);
    try {
      const result = await fetchLiveCatalog(urlToLoad, force);
      setData(result);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to connect to catalog API.');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    if (!isOpen) return;
    loadCatalog(catalogBaseUrl, false);
  }, [isOpen, catalogBaseUrl]);

  // Reset pagination when filters change
  useEffect(() => {
    setPage(1);
  }, [search, category, packCode, cutFilter, colorFilter]);

  const availableCuts = useMemo(() => {
    if (!data) return [];
    const set = new Set<string>();
    for (const d of data.designs) {
      if (d.cut) set.add(d.cut);
    }
    return Array.from(set).sort();
  }, [data]);

  const filteredDesigns = useMemo(() => {
    if (!data) return [];
    const q = search.trim().toLowerCase();
    return data.designs.filter((d) => {
      if (category !== 'all' && d.category !== category) return false;
      if (packCode !== 'all' && d.packCode !== packCode) return false;
      if (cutFilter !== 'all' && d.cut !== cutFilter) return false;
      if (colorFilter !== 'all' && !(d.colors || []).includes(colorFilter)) return false;
      if (q) {
        const hay = `${d.sku} ${d.packCode} ${d.packTitleEn} ${d.packTitleBm} ${d.category} ${d.cut} ${(d.colors || []).join(' ')}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [data, search, category, packCode, cutFilter, colorFilter]);

  const totalPages = Math.max(1, Math.ceil(filteredDesigns.length / PAGE_SIZE));
  const safePage = Math.min(page, totalPages);
  const pagedDesigns = useMemo(() => {
    const start = (safePage - 1) * PAGE_SIZE;
    return filteredDesigns.slice(start, start + PAGE_SIZE);
  }, [filteredDesigns, safePage]);

  const selectedDesign = useMemo(() => {
    if (!data || !selectedSku) return null;
    return data.designs.find((d) => d.sku === selectedSku) ?? null;
  }, [data, selectedSku]);

  if (!isOpen) return null;

  const handleSaveCatalogUrl = () => {
    const clean = saveCatalogBaseUrl(urlDraft || DEFAULT_CATALOG_BASE_URL);
    onChangeCatalogBaseUrl(clean);
    setShowSettings(false);
    loadCatalog(clean, true);
  };

  return (
    <div className="modal-backdrop" onClick={onClose}>
      <div
        id="catalog-browser-modal"
        className="modal-card catalog-modal"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div className="catalog-modal-header">
          <div>
            <h2 style={{ margin: 0, fontSize: 16, display: 'flex', alignItems: 'center', gap: 8 }}>
              <Sparkles size={16} color="var(--accent)" />
              Sublimation Design Catalog
              {data && (
                <span className="nav-badge mono">
                  {data.totalDesigns} designs · {data.totalPacks} packs
                </span>
              )}
            </h2>
            <div style={{ fontSize: 11.5, color: 'var(--ink-muted)', marginTop: 2 }}>
              Source: <span className="mono">{normalizeBaseUrl(catalogBaseUrl)}</span>
            </div>
          </div>

          <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
            <button
              type="button"
              className="btn btn-sm"
              title="Configure Catalog Source URL"
              onClick={() => setShowSettings((v) => !v)}
            >
              <Settings2 size={13} /> Source URL
            </button>
            <button
              type="button"
              className="btn btn-sm"
              disabled={loading}
              onClick={() => loadCatalog(catalogBaseUrl, true)}
            >
              <RefreshCw size={13} className={loading ? 'spin' : ''} /> Refresh
            </button>
            <button type="button" className="btn btn-icon" onClick={onClose} title="Close">
              <X size={15} />
            </button>
          </div>
        </div>

        {/* Optional Source URL Config */}
        {showSettings && (
          <div
            style={{
              padding: '10px 14px',
              background: 'var(--bg-studio)',
              borderBottom: '1px solid var(--border)',
              display: 'flex',
              gap: 8,
              alignItems: 'center',
              flexWrap: 'wrap',
            }}
          >
            <span style={{ fontSize: 12, fontWeight: 600 }}>Catalog URL:</span>
            <input
              id="catalog-source-url-input"
              type="url"
              className="input mono"
              style={{ flex: 1, minWidth: 240 }}
              value={urlDraft}
              placeholder={DEFAULT_CATALOG_BASE_URL}
              onChange={(e) => setUrlDraft(e.target.value)}
              onKeyDown={(e) => e.key === 'Enter' && handleSaveCatalogUrl()}
            />
            <button type="button" className="btn btn-sm btn-primary" onClick={handleSaveCatalogUrl}>
              Connect &amp; Reload
            </button>
            <button
              type="button"
              className="btn btn-sm"
              onClick={() => {
                setUrlDraft(DEFAULT_CATALOG_BASE_URL);
                const clean = saveCatalogBaseUrl(DEFAULT_CATALOG_BASE_URL);
                onChangeCatalogBaseUrl(clean);
                loadCatalog(clean, true);
              }}
            >
              Reset Default
            </button>
          </div>
        )}

        {/* Filter Bar */}
        <div className="catalog-filters">
          <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', alignItems: 'center' }}>
            <div style={{ position: 'relative', flex: '1 1 220px' }}>
              <Search
                size={14}
                style={{
                  position: 'absolute',
                  left: 9,
                  top: '50%',
                  transform: 'translateY(-50%)',
                  color: 'var(--ink-muted)',
                }}
              />
              <input
                id="catalog-search-input"
                type="text"
                className="input"
                style={{ paddingLeft: 30 }}
                placeholder="Search SKU (e.g. SUB-V01-03), pack title, or color..."
                value={search}
                onChange={(e) => setSearch(e.target.value)}
              />
            </div>

            <select
              className="select"
              style={{ width: 175 }}
              value={packCode}
              onChange={(e) => setPackCode(e.target.value)}
            >
              <option value="all">All Packs ({data?.totalPacks ?? 0})</option>
              {(data?.packs || []).map((pk) => (
                <option key={pk.code} value={pk.code}>
                  {pk.code} — {pk.titleEn} ({pk.count})
                </option>
              ))}
            </select>

            <select
              className="select"
              style={{ width: 135 }}
              value={cutFilter}
              onChange={(e) => setCutFilter(e.target.value)}
            >
              <option value="all">All Cuts</option>
              {availableCuts.map((c) => (
                <option key={c} value={c}>
                  {c}
                </option>
              ))}
            </select>

            <select
              className="select"
              style={{ width: 125 }}
              value={colorFilter}
              onChange={(e) => setColorFilter(e.target.value)}
            >
              <option value="all">All Colors</option>
              {COLOR_OPTIONS.map((col) => (
                <option key={col} value={col}>
                  {col.charAt(0).toUpperCase() + col.slice(1)}
                </option>
              ))}
            </select>
          </div>

          <div className="chip-group">
            {CATEGORY_OPTIONS.map((opt) => (
              <button
                key={opt.id}
                type="button"
                className={`chip ${category === opt.id ? 'active' : ''}`}
                onClick={() => setCategory(opt.id)}
              >
                {opt.label}
              </button>
            ))}
          </div>
        </div>

        {/* Body / Grid */}
        <div className="catalog-body">
          {loading && !data && (
            <div style={{ padding: 48, textAlign: 'center', color: 'var(--ink-secondary)' }}>
              Connecting to live design catalog...
            </div>
          )}

          {error && (
            <div className="banner banner-warn" style={{ margin: 16 }}>
              <AlertCircle size={16} style={{ flexShrink: 0, marginTop: 2 }} />
              <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
                <strong>Unable to load live catalog API</strong>
                <span>{error}</span>
                <span style={{ fontSize: 11.5 }}>
                  Make sure PR #1 on <code>mikhwannoor/sublimation-design-catalog</code> is merged
                  so <code>/api/catalog</code> is live on Vercel, or click{' '}
                  <strong>Source URL</strong> above to point to a local catalog dev server.
                </span>
              </div>
            </div>
          )}

          {data && !error && filteredDesigns.length === 0 && (
            <div style={{ padding: 48, textAlign: 'center', color: 'var(--ink-muted)' }}>
              No designs match the current filters. Try clearing your search or category filter.
            </div>
          )}

          {data && pagedDesigns.length > 0 && (
            <div className="catalog-grid">
              {pagedDesigns.map((design) => {
                const isSelected = selectedSku === design.sku;
                const isLinked = activeLinkedSku === design.sku;
                const thumbSrc = resolveCatalogAssetUrl(catalogBaseUrl, design.thumb);
                return (
                  <div
                    key={design.sku}
                    className={`catalog-card ${isSelected ? 'selected' : ''}`}
                    onClick={() => setSelectedSku(design.sku)}
                    onDoubleClick={() => {
                      onApplyToKit(design, catalogBaseUrl);
                      onClose();
                    }}
                  >
                    <div className="catalog-thumb-wrap">
                      <img
                        src={thumbSrc}
                        alt={`${design.sku} ${design.packTitleEn}`}
                        loading="lazy"
                        crossOrigin="anonymous"
                      />
                      <span className="catalog-sku-pill mono">{design.sku}</span>
                      {isLinked && (
                        <span className="catalog-linked-pill">
                          <Check size={11} /> Linked
                        </span>
                      )}
                    </div>
                    <div className="catalog-card-meta">
                      <div className="catalog-card-title" title={design.packTitleEn}>
                        {design.packTitleEn}
                      </div>
                      <div className="catalog-card-sub">
                        <span>{design.cut}</span>
                        <div className="swatch-row">
                          {(design.swatches || []).slice(0, 3).map((hex, i) => (
                            <span
                              key={`${design.sku}-sw-${i}`}
                              className="swatch-dot"
                              style={{ background: hex }}
                              title={hex}
                            />
                          ))}
                        </div>
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>

        {/* Footer: Pagination + Apply Actions */}
        <div className="catalog-modal-footer">
          <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
            <span className="mono" style={{ fontSize: 12, color: 'var(--ink-secondary)' }}>
              Showing {pagedDesigns.length} of {filteredDesigns.length}
            </span>
            {totalPages > 1 && (
              <div style={{ display: 'flex', alignItems: 'center', gap: 4 }}>
                <button
                  type="button"
                  className="btn btn-sm"
                  disabled={safePage <= 1}
                  onClick={() => setPage((p) => Math.max(1, p - 1))}
                >
                  Prev
                </button>
                <span className="mono" style={{ fontSize: 11.5, padding: '0 6px' }}>
                  {safePage} / {totalPages}
                </span>
                <button
                  type="button"
                  className="btn btn-sm"
                  disabled={safePage >= totalPages}
                  onClick={() => setPage((p) => Math.min(totalPages, p + 1))}
                >
                  Next
                </button>
              </div>
            )}
          </div>

          <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
            {selectedDesign ? (
              <>
                <span style={{ fontSize: 12, color: 'var(--ink-secondary)' }}>
                  Selected: <strong className="mono">{selectedDesign.sku}</strong>
                </span>
                <a
                  className="btn btn-sm"
                  href={`${normalizeBaseUrl(catalogBaseUrl)}/?sku=${encodeURIComponent(selectedDesign.sku)}`}
                  target="_blank"
                  rel="noreferrer"
                >
                  <ExternalLink size={12} /> View in Catalog
                </a>
                <button
                  type="button"
                  id="catalog-create-order-btn"
                  className="btn btn-sm"
                  onClick={() => {
                    onCreateOrderFromDesign(selectedDesign, catalogBaseUrl);
                    onClose();
                  }}
                >
                  <FolderPlus size={13} /> New Order from SKU
                </button>
                <button
                  type="button"
                  id="catalog-apply-kit-btn"
                  className="btn btn-sm btn-primary"
                  onClick={() => {
                    onApplyToKit(selectedDesign, catalogBaseUrl);
                    onClose();
                  }}
                >
                  <Sparkles size={13} /> Apply to &ldquo;{activeKitName.slice(0, 22)}&rdquo;
                </button>
              </>
            ) : (
              <span style={{ fontSize: 12, color: 'var(--ink-muted)' }}>
                Click a design card to select (or double-click to apply immediately)
              </span>
            )}
          </div>
        </div>
      </div>
    </div>
  );
};
