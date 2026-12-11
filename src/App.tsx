import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  CheckCircle2,
  Copy,
  Download,
  FolderPlus,
  Layers,
  Palette,
  Printer,
  Scissors,
  Trash2,
  Upload,
  Users,
} from 'lucide-react';
import type { OrderProject, UnitSystem } from './types';
import { createBlankOrder, createDemoOrder } from './data/defaults';
import { computeRollNesting } from './engine/nestingEngine';
import { exportProjectJson } from './engine/exporters';
import { PatternGradingView } from './components/PatternGradingView';
import { ArtworkLetteringView } from './components/ArtworkLetteringView';
import { RosterView } from './components/RosterView';
import { NestingExportView } from './components/NestingExportView';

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
  const [toast, setToast] = useState<string | null>(null);
  const toastTimer = useRef<number | null>(null);

  const activeOrder = useMemo(
    () => orders.find((o) => o.id === activeOrderId) ?? orders[0],
    [orders, activeOrderId]
  );

  // Persist orders safely to localStorage
  useEffect(() => {
    try {
      window.localStorage.setItem(STORAGE_KEY, JSON.stringify(orders));
    } catch {
      // Ignore quota or sandboxed iframe storage blocks
    }
  }, [orders]);

  // Re-register any custom uploaded jersey font in document.fonts
  useEffect(() => {
    const { customFontName, customFontDataUrl } = activeOrder.typography;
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
  }, [activeOrder.typography.customFontName, activeOrder.typography.customFontDataUrl]);

  const notify = useCallback((msg: string) => {
    setToast(msg);
    if (toastTimer.current) window.clearTimeout(toastTimer.current);
    toastTimer.current = window.setTimeout(() => setToast(null), 3600);
  }, []);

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

  const handleNewOrder = () => {
    const created = createBlankOrder(orders.length + 1);
    setOrders((prev) => [created, ...prev]);
    setActiveOrderId(created.id);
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
      setPreviewPlayerId(imported.roster[0]?.id ?? '');
      notify(`Imported order "${imported.teamName}" (${imported.roster.length} players).`);
    } catch (err) {
      notify(`JSON import error: ${err instanceof Error ? err.message : 'Invalid file'}`);
    }
  };

  const handleInspectPlayerFromRoster = (playerId: string) => {
    setPreviewPlayerId(playerId);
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
          onSelectPreviewPlayer={setPreviewPlayerId}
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
