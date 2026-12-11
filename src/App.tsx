import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  BookOpen,
  CheckCircle2,
  Copy,
  Download,
  FileCode2,
  FolderPlus,
  Layers,
  Palette,
  Printer,
  Scissors,
  Trash2,
  Upload,
  Users,
} from 'lucide-react';
import type { CatalogDesign, OrderProject, PieceId, UnitSystem } from './types';
import { createBlankOrder, createDemoOrder } from './data/defaults';
import { computeRollNesting } from './engine/nestingEngine';
import { exportProjectJson } from './engine/exporters';
import {
  applyCatalogDesignToKit,
  buildOrderFromCatalogDesign,
  buildOrderFromHandoff,
  fetchLiveCatalog,
  loadSavedCatalogBaseUrl,
  mapCatalogCutToNeckStyle,
  parseCatalogHandoffParams,
} from './engine/catalogClient';
import { PatternGradingView } from './components/PatternGradingView';
import { ArtworkLetteringView } from './components/ArtworkLetteringView';
import { RosterView } from './components/RosterView';
import { NestingExportView } from './components/NestingExportView';
import { CatalogBrowserModal } from './components/CatalogBrowserModal';
import { AiExtractorModal } from './components/AiExtractorModal';

type StudioTab = 'grading' | 'artwork' | 'roster' | 'nesting';

const STORAGE_KEY = 'subligrade_studio_orders_v1';

function loadInitialOrders(): OrderProject[] {
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (raw) {
      const parsed = JSON.parse(raw);
      if (Array.isArray(parsed) && parsed.length > 0) {
        return parsed as OrderProject[];
      }
    }
  } catch {
    // Ignore storage errors in sandboxed frames
  }
  return [createDemoOrder()];
}

export function App() {
  const [orders, setOrders] = useState<OrderProject[]>(() => loadInitialOrders());
  const [activeOrderId, setActiveOrderId] = useState<string>(() => orders[0]?.id ?? '');
  const [activeTab, setActiveTab] = useState<StudioTab>('grading');
  const [unit, setUnit] = useState<UnitSystem>('cm');
  const [previewPlayerId, setPreviewPlayerId] = useState<string>(
    () => orders[0]?.roster[2]?.id ?? orders[0]?.roster[0]?.id ?? ''
  );
  const [activeKitId, setActiveKitId] = useState<string>(
    () => orders[0]?.kits[0]?.id ?? ''
  );
  const [catalogBaseUrl, setCatalogBaseUrl] = useState<string>(() =>
    loadSavedCatalogBaseUrl()
  );
  const [catalogOpen, setCatalogOpen] = useState(false);
  const [aiExtractorOpen, setAiExtractorOpen] = useState(false);
  const [toast, setToast] = useState<string | null>(null);
  const toastTimer = useRef<number | null>(null);
  const handoffProcessed = useRef(false);

  const activeOrder = useMemo(
    () => orders.find((o) => o.id === activeOrderId) ?? orders[0],
    [orders, activeOrderId]
  );

  // Keep activeKitId valid whenever activeOrder changes
  useEffect(() => {
    if (!activeOrder.kits.some((k) => k.id === activeKitId)) {
      setActiveKitId(activeOrder.kits[0]?.id ?? '');
    }
  }, [activeOrder, activeKitId]);

  // Persist orders safely to localStorage
  useEffect(() => {
    try {
      window.localStorage.setItem(STORAGE_KEY, JSON.stringify(orders));
    } catch {
      // Ignore quota or sandboxed iframe storage blocks
    }
  }, [orders]);

  // Re-register any custom uploaded jersey font in document.fonts
  const { customFontName, customFontDataUrl } = activeOrder.typography;
  useEffect(() => {
    if (!customFontName || !customFontDataUrl) return;
    let cancelled = false;
    const ff = new FontFace(customFontName, `url(${customFontDataUrl})`);
    ff.load()
      .then((loaded) => {
        if (!cancelled) document.fonts.add(loaded);
      })
      .catch(() => {});
    return () => {
      cancelled = true;
    };
  }, [customFontName, customFontDataUrl]);

  const notify = useCallback((msg: string) => {
    setToast(msg);
    if (toastTimer.current) window.clearTimeout(toastTimer.current);
    toastTimer.current = window.setTimeout(() => setToast(null), 4000);
  }, []);

  // Handle 1-click "Open in Pattern App" handoff URL from sublimation-design-catalog
  useEffect(() => {
    if (handoffProcessed.current) return;
    handoffProcessed.current = true;

    const handoff = parseCatalogHandoffParams(window.location.search);
    if (!handoff) return;

    const baseUrl = loadSavedCatalogBaseUrl();
    const newOrder = buildOrderFromHandoff(handoff, baseUrl, orders.length + 1);
    const createdOrderId = newOrder.id;

    setOrders((prev) => [newOrder, ...prev]);
    setActiveOrderId(createdOrderId);
    setActiveKitId(newOrder.kits[0]?.id ?? '');
    setPreviewPlayerId(newOrder.roster[0]?.id ?? '');
    setActiveTab('artwork');

    const totalQty = newOrder.roster.reduce((sum, p) => sum + Math.max(1, p.qty || 1), 0);
    notify(
      `Imported catalog job: ${newOrder.teamName} (${handoff.skus.join(', ')} · ${totalQty} jerseys)`
    );

    // Strip query string so refreshing does not duplicate the imported order
    try {
      const cleanUrl = `${window.location.pathname}${window.location.hash}`;
      window.history.replaceState({}, document.title, cleanUrl);
    } catch {
      // Ignore in restricted frames
    }

    // Enrich handed-off kit(s) asynchronously with live swatches, pack title & cut from /api/catalog
    fetchLiveCatalog(baseUrl)
      .then((catalog) => {
        const bySku = new Map(catalog.designs.map((d) => [d.sku.toUpperCase(), d]));
        setOrders((prevOrders) =>
          prevOrders.map((ord) => {
            if (ord.id !== createdOrderId) return ord;
            let neckStyle = ord.neckStyle;
            const enrichedKits = ord.kits.map((kit, idx) => {
              const sku = kit.catalogDesign?.sku?.toUpperCase();
              if (!sku) return kit;
              const match = bySku.get(sku);
              if (!match) return kit;
              if (idx === 0 && !handoff.cut) {
                neckStyle = mapCatalogCutToNeckStyle(match.cut);
              }
              return applyCatalogDesignToKit(kit, match, baseUrl, kit.catalogDesign?.aiUrl);
            });
            return {
              ...ord,
              neckStyle,
              kits: enrichedKits,
              updatedAt: new Date().toISOString(),
            };
          })
        );
      })
      .catch(() => {
        // Keep placeholder catalog reference card if live API is temporarily unreachable
      });
  }, [notify, orders.length]);

  const updateActiveOrder = useCallback(
    (updater: (prev: OrderProject) => OrderProject) => {
      setOrders((prevOrders) =>
        prevOrders.map((o) =>
          o.id === activeOrder.id
            ? { ...updater(o), updatedAt: new Date().toISOString() }
            : o
        )
      );
    },
    [activeOrder.id]
  );

  const nestingResult = useMemo(() => computeRollNesting(activeOrder), [activeOrder]);

  const totalJerseys = useMemo(
    () => activeOrder.roster.reduce((sum, p) => sum + Math.max(1, p.qty || 1), 0),
    [activeOrder.roster]
  );

  const currentKit = useMemo(
    () => activeOrder.kits.find((k) => k.id === activeKitId) ?? activeOrder.kits[0],
    [activeOrder.kits, activeKitId]
  );

  const handleApplyCatalogDesignToActiveKit = useCallback(
    (design: CatalogDesign, baseUrl: string) => {
      const targetKitId = currentKit?.id ?? activeOrder.kits[0]?.id;
      const mappedNeck = mapCatalogCutToNeckStyle(design.cut);

      updateActiveOrder((prev) => ({
        ...prev,
        neckStyle: mappedNeck,
        kits: prev.kits.map((k) =>
          k.id === targetKitId ? applyCatalogDesignToKit(k, design, baseUrl) : k
        ),
      }));
      setActiveTab('artwork');
      notify(
        `Applied ${design.sku} (${design.packTitleEn}) swatches & ${mappedNeck} cut to kit.`
      );
    },
    [currentKit?.id, activeOrder.kits, updateActiveOrder, notify]
  );

  const handleCreateOrderFromCatalogDesign = useCallback(
    (design: CatalogDesign, baseUrl: string) => {
      const created = buildOrderFromCatalogDesign(design, baseUrl, orders.length + 1);
      setOrders((prev) => [created, ...prev]);
      setActiveOrderId(created.id);
      setActiveKitId(created.kits[0]?.id ?? '');
      setPreviewPlayerId(created.roster[0]?.id ?? '');
      setActiveTab('artwork');
      notify(`Created order from Catalog SKU ${design.sku} (${design.packTitleEn}).`);
    },
    [orders.length, notify]
  );

  const handleApplyExtractedAiPanels = useCallback(
    (
      extracted: Partial<Record<PieceId, { dataUrl: string; widthPx: number; heightPx: number }>>,
      sourceFileName: string
    ) => {
      const targetKitId = currentKit?.id ?? activeOrder.kits[0]?.id;
      const appliedPieces = Object.keys(extracted) as PieceId[];
      if (appliedPieces.length === 0) return;

      updateActiveOrder((prev) => ({
        ...prev,
        kits: prev.kits.map((kit) => {
          if (kit.id !== targetKitId) return kit;
          const nextPanels = { ...kit.panels };
          for (const pid of appliedPieces) {
            const item = extracted[pid];
            if (!item) continue;
            nextPanels[pid] = {
              ...nextPanels[pid],
              fillType: 'image',
              imageDataUrl: item.dataUrl,
              imageName: `${sourceFileName} (${pid})`,
              imageScale: 100,
              imageOffsetX: 0,
              imageOffsetY: 0,
            };
          }
          return { ...kit, panels: nextPanels };
        }),
      }));
      setActiveTab('artwork');
      notify(
        `Applied ${appliedPieces.length} clean print panels from ${sourceFileName} to kit!`
      );
    },
    [currentKit?.id, activeOrder.kits, updateActiveOrder, notify]
  );

  const handleNewOrder = () => {
    const created = createBlankOrder(orders.length + 1);
    setOrders((prev) => [created, ...prev]);
    setActiveOrderId(created.id);
    setActiveKitId(created.kits[0]?.id ?? '');
    setPreviewPlayerId(created.roster[0]?.id ?? '');
    notify(`Created new team order "${created.teamName}".`);
  };

  const handleDuplicateOrder = () => {
    const copy: OrderProject = {
      ...JSON.parse(JSON.stringify(activeOrder)),
      id: `order-${Date.now()}`,
      orderNumber: `${activeOrder.orderNumber}-COPY`,
      teamName: `${activeOrder.teamName} (Copy)`,
      updatedAt: new Date().toISOString(),
    };
    setOrders((prev) => [copy, ...prev]);
    setActiveOrderId(copy.id);
    notify(`Duplicated order as "${copy.teamName}".`);
  };

  const handleDeleteOrder = () => {
    if (orders.length <= 1) {
      notify('At least one team order must remain.');
      return;
    }
    const next = orders.filter((o) => o.id !== activeOrder.id);
    setOrders(next);
    setActiveOrderId(next[0].id);
    setActiveKitId(next[0].kits[0]?.id ?? '');
    setPreviewPlayerId(next[0].roster[0]?.id ?? '');
    notify(`Deleted order "${activeOrder.teamName}".`);
  };

  const handleImportJson = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    try {
      const text = await file.text();
      const parsed = JSON.parse(text) as OrderProject;
      if (!parsed || !Array.isArray(parsed.sizes) || !Array.isArray(parsed.kits)) {
        throw new Error('Invalid SubliGrade project JSON file.');
      }
      const imported: OrderProject = {
        ...parsed,
        id: `order-imp-${Date.now()}`,
        updatedAt: new Date().toISOString(),
      };
      setOrders((prev) => [imported, ...prev]);
      setActiveOrderId(imported.id);
      setActiveKitId(imported.kits[0]?.id ?? '');
      setPreviewPlayerId(imported.roster[0]?.id ?? '');
      notify(`Imported order "${imported.teamName}" (${imported.roster.length} players).`);
    } catch (err) {
      notify(`JSON import error: ${err instanceof Error ? err.message : 'Invalid file'}`);
    }
  };

  const handleInspectPlayerFromRoster = (playerId: string) => {
    setPreviewPlayerId(playerId);
    const p = activeOrder.roster.find((r) => r.id === playerId);
    if (p) setActiveKitId(p.kitVariantId);
    setActiveTab('artwork');
  };

  return (
    <div className="app-shell">
      <header className="topbar">
        <div className="topbar-row">
          <div className="brand">
            <div className="brand-mark">
              <Scissors size={16} />
            </div>
            <div>
              <h1 className="brand-title">SubliGrade Studio</h1>
              <div className="brand-sub">
                Sublimation Jersey Pattern Grading · Custom Name &amp; Number Organizer
              </div>
            </div>
          </div>

          <div className="topbar-controls">
            {/* Pull from Sublimation Design Catalog */}
            <button
              type="button"
              id="open-catalog-btn"
              className="btn btn-sm btn-primary"
              title="Browse & pull designs from Sublimation Design Catalog"
              onClick={() => setCatalogOpen(true)}
            >
              <BookOpen size={13} /> Design Catalog
            </button>
            <button
              type="button"
              id="open-ai-extractor-btn"
              className="btn btn-sm btn-teal"
              title="Extract clean print panels from an Illustrator .AI or .PDF file with layer removal"
              onClick={() => setAiExtractorOpen(true)}
            >
              <FileCode2 size={13} /> .AI Panels
            </button>

            {/* Order Switcher */}
            <div className="order-select-wrap">
              <span style={{ fontSize: 11, fontWeight: 700, color: 'var(--ink-muted)' }}>
                ORDER
              </span>
              <select
                id="active-order-select"
                className="order-select"
                value={activeOrder.id}
                onChange={(e) => {
                  setActiveOrderId(e.target.value);
                  const found = orders.find((o) => o.id === e.target.value);
                  setActiveKitId(found?.kits[0]?.id ?? '');
                  setPreviewPlayerId(found?.roster[0]?.id ?? '');
                }}
              >
                {orders.map((o) => (
                  <option key={o.id} value={o.id}>
                    {o.teamName} ({o.orderNumber})
                  </option>
                ))}
              </select>
            </div>

            <button
              type="button"
              id="new-order-btn"
              className="btn btn-sm"
              title="Create new team order"
              onClick={handleNewOrder}
            >
              <FolderPlus size={13} /> New
            </button>
            <button
              type="button"
              className="btn btn-sm"
              title="Duplicate current order"
              onClick={handleDuplicateOrder}
            >
              <Copy size={13} />
            </button>
            {orders.length > 1 && (
              <button
                type="button"
                className="btn btn-danger-ghost"
                title="Delete current order"
                onClick={handleDeleteOrder}
              >
                <Trash2 size={14} />
              </button>
            )}

            <button
              type="button"
              className="btn btn-sm"
              title="Export project JSON backup"
              onClick={() => {
                exportProjectJson(activeOrder);
                notify(`Saved JSON backup for "${activeOrder.teamName}".`);
              }}
            >
              <Download size={13} /> JSON
            </button>
            <label className="btn btn-sm" title="Import project JSON backup">
              <Upload size={13} /> Load
              <input
                type="file"
                accept=".json"
                onChange={handleImportJson}
                style={{ display: 'none' }}
              />
            </label>

            {/* Metric / Imperial Switcher */}
            <div className="segmented" aria-label="Measurement units">
              <button
                type="button"
                id="unit-cm-btn"
                className={`seg-btn ${unit === 'cm' ? 'active' : ''}`}
                onClick={() => setUnit('cm')}
              >
                cm
              </button>
              <button
                type="button"
                id="unit-in-btn"
                className={`seg-btn ${unit === 'in' ? 'active' : ''}`}
                onClick={() => setUnit('in')}
              >
                in
              </button>
            </div>
          </div>
        </div>

        {/* 4-Step Studio Workflow Tabs */}
        <nav className="studio-nav" aria-label="Studio Workflow">
          <button
            type="button"
            id="tab-grading"
            className={`nav-tab ${activeTab === 'grading' ? 'active' : ''}`}
            onClick={() => setActiveTab('grading')}
          >
            <span className="nav-step">1</span>
            <Layers size={14} />
            Pattern &amp; Grading
            <span className="nav-badge mono">{activeOrder.sizes.length} sizes</span>
          </button>

          <button
            type="button"
            id="tab-artwork"
            className={`nav-tab ${activeTab === 'artwork' ? 'active' : ''}`}
            onClick={() => setActiveTab('artwork')}
          >
            <span className="nav-step">2</span>
            <Palette size={14} />
            Artwork, Logos &amp; Name/#
            <span className="nav-badge mono">{activeOrder.kits.length} kits</span>
          </button>

          <button
            type="button"
            id="tab-roster"
            className={`nav-tab ${activeTab === 'roster' ? 'active' : ''}`}
            onClick={() => setActiveTab('roster')}
          >
            <span className="nav-step">3</span>
            <Users size={14} />
            Team Roster
            <span className="nav-badge mono">{totalJerseys} jerseys</span>
          </button>

          <button
            type="button"
            id="tab-nesting"
            className={`nav-tab ${activeTab === 'nesting' ? 'active' : ''}`}
            onClick={() => setActiveTab('nesting')}
          >
            <span className="nav-step">4</span>
            <Printer size={14} />
            Roll Nesting &amp; Export
            <span className="nav-badge mono">
              {(nestingResult.rollLengthCm / 100).toFixed(2)}m
            </span>
          </button>
        </nav>
      </header>

      {activeTab === 'grading' && (
        <PatternGradingView
          project={activeOrder}
          unit={unit}
          onChange={updateActiveOrder}
          onNotify={notify}
        />
      )}

      {activeTab === 'artwork' && (
        <ArtworkLetteringView
          project={activeOrder}
          unit={unit}
          previewPlayerId={previewPlayerId}
          activeKitId={activeKitId}
          onSelectActiveKitId={setActiveKitId}
          onSelectPreviewPlayer={setPreviewPlayerId}
          onOpenCatalog={() => setCatalogOpen(true)}
          onOpenAiExtractor={() => setAiExtractorOpen(true)}
          onChange={updateActiveOrder}
          onNotify={notify}
        />
      )}

      {activeTab === 'roster' && (
        <RosterView
          project={activeOrder}
          nesting={nestingResult}
          unit={unit}
          onChange={updateActiveOrder}
          onInspectPlayer={handleInspectPlayerFromRoster}
          onNotify={notify}
        />
      )}

      {activeTab === 'nesting' && (
        <NestingExportView
          project={activeOrder}
          nesting={nestingResult}
          unit={unit}
          onChange={updateActiveOrder}
          onNotify={notify}
        />
      )}

      <CatalogBrowserModal
        isOpen={catalogOpen}
        catalogBaseUrl={catalogBaseUrl}
        activeKitName={currentKit?.name || 'Active Kit'}
        activeLinkedSku={currentKit?.catalogDesign?.sku}
        onChangeCatalogBaseUrl={setCatalogBaseUrl}
        onApplyToKit={handleApplyCatalogDesignToActiveKit}
        onCreateOrderFromDesign={handleCreateOrderFromCatalogDesign}
        onClose={() => setCatalogOpen(false)}
      />

      <AiExtractorModal
        isOpen={aiExtractorOpen}
        catalogBaseUrl={catalogBaseUrl}
        linkedSku={currentKit?.catalogDesign?.sku}
        activeKitName={currentKit?.name || 'Active Kit'}
        onApplyExtractedPanels={handleApplyExtractedAiPanels}
        onClose={() => setAiExtractorOpen(false)}
      />

      {toast && (
        <div className="toast" role="status">
          <CheckCircle2 size={15} color="#4ADE80" />
          <span>{toast}</span>
        </div>
      )}
    </div>
  );
}

export default App;
