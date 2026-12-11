import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  ArrowLeftRight,
  CheckCircle2,
  Download,
  Eraser,
  Eye,
  FileCode2,
  Layers,
  Lock,
  Sparkles,
  Trash2,
  Undo2,
  Upload,
  X,
} from 'lucide-react';
import type { PieceId } from '../types';
import { PIECE_LABELS } from '../data/defaults';
import {
  buildDefaultPanelAssignments,
  extractCleanPanelsFromAi,
  inspectAiBinary,
  renderAiArtboardToCanvas,
  type AiCleanOptions,
  type AiInspectionResult,
  type ManualCleanPatch,
  type PanelCropAssignment,
} from '../engine/aiPanelExtractor';
import {
  fetchStaffAiFileBuffer,
  loadSavedStaffPin,
  saveStaffPin,
} from '../engine/catalogClient';

interface Props {
  isOpen: boolean;
  catalogBaseUrl: string;
  linkedSku?: string;
  activeKitName: string;
  onApplyExtractedPanels: (
    panels: Partial<Record<PieceId, { dataUrl: string; widthPx: number; heightPx: number }>>,
    sourceFileName: string
  ) => void;
  onClose: () => void;
}

const PIECE_COLORS: Record<PieceId, string> = {
  front: '#1D4ED8',
  back: '#0F766E',
  sleeveL: '#D97706',
  sleeveR: '#EA580C',
  collar: '#7C3AED',
};

export const AiExtractorModal: React.FC<Props> = ({
  isOpen,
  catalogBaseUrl,
  linkedSku,
  activeKitName,
  onApplyExtractedPanels,
  onClose,
}) => {
  const [skuInput, setSkuInput] = useState(linkedSku || 'SUB-V01-01');
  const [staffPin, setStaffPin] = useState(() => loadSavedStaffPin());
  const [loadingAi, setLoadingAi] = useState(false);
  const [extracting, setExtracting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const [inspected, setInspected] = useState<AiInspectionResult | null>(null);
  const [previewMode, setPreviewMode] = useState<'cleaned' | 'original'>('cleaned');
  const [showCropBoxes, setShowCropBoxes] = useState(true);
  const [renderWidthPx, setRenderWidthPx] = useState<number>(2200);

  // Cleaning state
  const [hiddenOcgIds, setHiddenOcgIds] = useState<string[]>([]);
  const [hiddenClipIds, setHiddenClipIds] = useState<string[]>([]);
  const [removeTextBlocks, setRemoveTextBlocks] = useState(true);
  const [patches, setPatches] = useState<ManualCleanPatch[]>([]);
  const [patchMode, setPatchMode] = useState(false);
  const [assignments, setAssignments] = useState<PanelCropAssignment[]>([]);

  // Live preview image URL generated from pdfjs-dist canvas
  const [previewDataUrl, setPreviewDataUrl] = useState<string | null>(null);
  const [renderingPreview, setRenderingPreview] = useState(false);

  // Interactive patch dragging state
  const previewWrapRef = useRef<HTMLDivElement | null>(null);
  const [dragStart, setDragStart] = useState<{ x: number; y: number } | null>(null);
  const [dragCurr, setDragCurr] = useState<{ x: number; y: number } | null>(null);

  useEffect(() => {
    if (linkedSku) setSkuInput(linkedSku);
  }, [linkedSku]);

  const applyInspection = (res: AiInspectionResult) => {
    setInspected(res);
    setPatches([]);
    setPatchMode(false);
    setPreviewMode('cleaned');
    if (!res.isPdfCompatible) {
      setHiddenOcgIds([]);
      setHiddenClipIds([]);
      setAssignments([]);
      setPreviewDataUrl(null);
      return;
    }

    // Default clean preset: hide auto-flagged OCG layers + hide overlay clip masks + remove text
    const autoHideOcgs = res.ocgLayers
      .filter((l) => l.autoHideRecommended)
      .map((l) => l.id);
    const overlayClips = res.clipRegions
      .filter((c) => c.kind === 'overlay')
      .map((c) => c.id);

    setHiddenOcgIds(autoHideOcgs);
    setHiddenClipIds(overlayClips);
    setRemoveTextBlocks(true);
    setAssignments(buildDefaultPanelAssignments(res));
  };

  const handleLoadLocalFile = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    setLoadingAi(true);
    setError(null);
    try {
      const buf = await file.arrayBuffer();
      const res = await inspectAiBinary(buf, file.name);
      applyInspection(res);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to parse .AI / .PDF file.');
    } finally {
      setLoadingAi(false);
    }
  };

  const handleFetchFromCatalog = async () => {
    const cleanSku = skuInput.trim().toUpperCase();
    if (!cleanSku) {
      setError('Enter a Catalog SKU (e.g. SUB-V01-01).');
      return;
    }
    if (!staffPin.trim()) {
      setError('Enter your Catalog Staff PIN to fetch master .AI files.');
      return;
    }
    saveStaffPin(staffPin);
    setLoadingAi(true);
    setError(null);
    try {
      const { buffer, fileName } = await fetchStaffAiFileBuffer(
        catalogBaseUrl,
        cleanSku,
        staffPin
      );
      const res = await inspectAiBinary(buffer, fileName);
      applyInspection(res);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to fetch .AI from catalog.');
    } finally {
      setLoadingAi(false);
    }
  };

  const effectiveCleanOptions: AiCleanOptions = useMemo(() => {
    if (previewMode === 'original') {
      return { hiddenOcgIds: [], hiddenClipIds: [], removeTextBlocks: false };
    }
    return { hiddenOcgIds, hiddenClipIds, removeTextBlocks };
  }, [previewMode, hiddenOcgIds, hiddenClipIds, removeTextBlocks]);

  // Re-render artboard preview whenever cleaning options or patches change
  useEffect(() => {
    if (!isOpen || !inspected || !inspected.isPdfCompatible) return;
    let cancelled = false;
    setRenderingPreview(true);

    renderAiArtboardToCanvas(
      inspected,
      effectiveCleanOptions,
      previewMode === 'original' ? [] : patches,
      1150
    )
      .then((canvas) => {
        if (!cancelled) {
          setPreviewDataUrl(canvas.toDataURL('image/png'));
        }
      })
      .catch((err) => {
        if (!cancelled) {
          setError(err instanceof Error ? err.message : 'Failed to render .AI preview.');
        }
      })
      .finally(() => {
        if (!cancelled) setRenderingPreview(false);
      });

    return () => {
      cancelled = true;
    };
  }, [isOpen, inspected, effectiveCleanOptions, patches, previewMode]);

  if (!isOpen) return null;

  const toggleOcg = (id: string) => {
    setHiddenOcgIds((prev) =>
      prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id]
    );
  };

  const toggleClip = (id: string) => {
    setHiddenClipIds((prev) =>
      prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id]
    );
  };

  const swapPieces = (a: PieceId, b: PieceId) => {
    setAssignments((prev) => {
      const itemA = prev.find((x) => x.pieceId === a);
      const itemB = prev.find((x) => x.pieceId === b);
      if (!itemA || !itemB) return prev;
      return prev.map((x) => {
        if (x.pieceId === a) {
          return {
            ...x,
            nx: itemB.nx,
            ny: itemB.ny,
            nw: itemB.nw,
            nh: itemB.nh,
            enabled: itemB.enabled,
            sourceLabel: itemB.sourceLabel,
          };
        }
        if (x.pieceId === b) {
          return {
            ...x,
            nx: itemA.nx,
            ny: itemA.ny,
            nw: itemA.nw,
            nh: itemA.nh,
            enabled: itemA.enabled,
            sourceLabel: itemA.sourceLabel,
          };
        }
        return x;
      });
    });
  };

  const handleApplyCleanPreset = () => {
    if (!inspected) return;
    setHiddenOcgIds(
      inspected.ocgLayers.filter((l) => l.autoHideRecommended).map((l) => l.id)
    );
    setHiddenClipIds(
      inspected.clipRegions.filter((c) => c.kind === 'overlay').map((c) => c.id)
    );
    setRemoveTextBlocks(true);
    setPreviewMode('cleaned');
  };

  const getRelCoords = (e: React.MouseEvent<HTMLDivElement>) => {
    const rect = previewWrapRef.current?.getBoundingClientRect();
    if (!rect) return null;
    const x = Math.max(0, Math.min(1, (e.clientX - rect.left) / rect.width));
    const y = Math.max(0, Math.min(1, (e.clientY - rect.top) / rect.height));
    return { x, y };
  };

  const handleMouseDown = (e: React.MouseEvent<HTMLDivElement>) => {
    if (!patchMode || previewMode === 'original') return;
    const pt = getRelCoords(e);
    if (!pt) return;
    setDragStart(pt);
    setDragCurr(pt);
  };

  const handleMouseMove = (e: React.MouseEvent<HTMLDivElement>) => {
    if (!dragStart) return;
    const pt = getRelCoords(e);
    if (pt) setDragCurr(pt);
  };

  const handleMouseUp = () => {
    if (!dragStart || !dragCurr) return;
    const nx = Math.min(dragStart.x, dragCurr.x);
    const ny = Math.min(dragStart.y, dragCurr.y);
    const nw = Math.abs(dragCurr.x - dragStart.x);
    const nh = Math.abs(dragCurr.y - dragStart.y);
    setDragStart(null);
    setDragCurr(null);
    if (nw > 0.008 && nh > 0.008) {
      setPatches((prev) => [
        ...prev,
        { id: `patch-${Date.now()}`, nx, ny, nw, nh, fillColor: 'auto' },
      ]);
    }
  };

  const handleExtractAndApply = async () => {
    if (!inspected || !inspected.isPdfCompatible) return;
    const enabledCount = assignments.filter((a) => a.enabled).length;
    if (enabledCount === 0) {
      setError('Enable at least one panel region to extract.');
      return;
    }
    setExtracting(true);
    setError(null);
    try {
      const extracted = await extractCleanPanelsFromAi(
        inspected,
        { hiddenOcgIds, hiddenClipIds, removeTextBlocks },
        patches,
        assignments,
        renderWidthPx
      );
      onApplyExtractedPanels(extracted, inspected.fileName);
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to extract print panels.');
    } finally {
      setExtracting(false);
    }
  };

  const enabledPanelsCount = assignments.filter((a) => a.enabled).length;
  const overlayRegions = inspected?.clipRegions.filter((c) => c.kind === 'overlay') || [];
  const panelRegions = inspected?.clipRegions.filter((c) => c.kind === 'panel') || [];

  return (
    <div className="modal-backdrop" onClick={onClose}>
      <div
        id="ai-extractor-modal"
        className="modal-card catalog-modal"
        style={{ maxWidth: 1180 }}
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div className="catalog-modal-header">
          <div>
            <h2 style={{ margin: 0, fontSize: 16, display: 'flex', alignItems: 'center', gap: 8 }}>
              <FileCode2 size={16} color="var(--accent)" />
              .AI / .PDF Print-Panel Extractor &amp; Layer Cleaner
              {inspected && (
                <span className="nav-badge mono">
                  {inspected.fileName} ({(inspected.fileSizeBytes / 1024 / 1024).toFixed(2)} MB)
                </span>
              )}
            </h2>
            <div style={{ fontSize: 11.5, color: 'var(--ink-muted)', marginTop: 2 }}>
              Strip placeholder logos, names, numbers &amp; cutlines from master Illustrator print
              files and map clean panels onto graded sizes (YXS–5XL)
            </div>
          </div>
          <button type="button" className="btn btn-icon" onClick={onClose} title="Close">
            <X size={15} />
          </button>
        </div>

        {/* Source Loader Strip */}
        <div className="catalog-filters">
          <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', alignItems: 'center' }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: 6, flex: '1 1 360px', flexWrap: 'wrap' }}>
              <span style={{ fontSize: 12, fontWeight: 700, color: 'var(--ink-secondary)' }}>
                Catalog SKU:
              </span>
              <input
                id="ai-sku-input"
                type="text"
                className="input mono"
                style={{ width: 130 }}
                value={skuInput}
                placeholder="SUB-V01-01"
                onChange={(e) => setSkuInput(e.target.value)}
              />
              <div style={{ position: 'relative', width: 125 }}>
                <Lock
                  size={12}
                  style={{
                    position: 'absolute',
                    left: 8,
                    top: '50%',
                    transform: 'translateY(-50%)',
                    color: 'var(--ink-muted)',
                  }}
                />
                <input
                  id="ai-staff-pin-input"
                  type="password"
                  className="input mono"
                  style={{ paddingLeft: 25 }}
                  value={staffPin}
                  placeholder="Staff PIN"
                  onChange={(e) => setStaffPin(e.target.value)}
                  onKeyDown={(e) => e.key === 'Enter' && handleFetchFromCatalog()}
                />
              </div>
              <button
                type="button"
                id="ai-fetch-catalog-btn"
                className="btn btn-sm btn-primary"
                disabled={loadingAi}
                onClick={handleFetchFromCatalog}
              >
                <Download size={13} /> {loadingAi ? 'Fetching .AI...' : 'Load .AI from Catalog'}
              </button>
            </div>

            <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
              <span style={{ fontSize: 11.5, color: 'var(--ink-muted)' }}>or</span>
              <label className="btn btn-sm">
                <Upload size={13} /> Upload Local .AI / .PDF
                <input
                  id="ai-local-upload-input"
                  type="file"
                  accept=".ai,.pdf,application/pdf,application/postscript"
                  onChange={handleLoadLocalFile}
                  style={{ display: 'none' }}
                />
              </label>
            </div>
          </div>
        </div>

        {/* Main Workspace */}
        <div
          style={{
            flex: 1,
            display: 'grid',
            gridTemplateColumns: inspected?.isPdfCompatible ? '330px minmax(0, 1fr)' : '1fr',
            overflow: 'hidden',
            minHeight: 0,
          }}
        >
          {/* Left Layer & Panel Controls */}
          {inspected?.isPdfCompatible && (
            <div
              style={{
                borderRight: '1px solid var(--border)',
                background: 'var(--bg-panel)',
                padding: 12,
                overflowY: 'auto',
                display: 'flex',
                flexDirection: 'column',
                gap: 12,
              }}
            >
              {/* Layer & Element Cleaner */}
              <div className="panel-section">
                <div className="section-head">
                  <h3 className="section-title">
                    <Layers size={13} /> Layer &amp; Overlay Removal
                  </h3>
                  <button
                    type="button"
                    className="btn btn-sm"
                    onClick={handleApplyCleanPreset}
                    title="Auto-hide overlays, placeholder text, and logo/name/number layers"
                  >
                    <Sparkles size={11} /> Auto-Clean
                  </button>
                </div>

                {/* Placeholder text removal */}
                <label className="check-row">
                  <span>
                    Remove Placeholder Text{' '}
                    <span className="mono" style={{ fontSize: 11, color: 'var(--ink-muted)' }}>
                      ({inspected.textBlockCount} blocks
                      {inspected.textSamples.length > 0
                        ? `: ${inspected.textSamples.slice(0, 3).join(', ')}`
                        : ''}
                      )
                    </span>
                  </span>
                  <input
                    id="ai-remove-text-toggle"
                    type="checkbox"
                    checked={removeTextBlocks}
                    onChange={(e) => setRemoveTextBlocks(e.target.checked)}
                  />
                </label>

                {/* Overlay Clip Masks (Cutlines, Logos, Sponsors) */}
                {overlayRegions.length > 0 && (
                  <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
                    <div
                      style={{
                        fontSize: 11,
                        fontWeight: 700,
                        color: 'var(--ink-muted)',
                        textTransform: 'uppercase',
                      }}
                    >
                      Overlay Masks (Logos / Sponsors / Cutlines)
                    </div>
                    {overlayRegions.map((clip) => {
                      const isRemoved = hiddenClipIds.includes(clip.id);
                      return (
                        <label key={clip.id} className="check-row">
                          <span style={{ fontSize: 12 }}>
                            Hide {clip.label}
                          </span>
                          <input
                            type="checkbox"
                            checked={isRemoved}
                            onChange={() => toggleClip(clip.id)}
                          />
                        </label>
                      );
                    })}
                  </div>
                )}

                {/* Illustrator OCG Layers */}
                {inspected.ocgLayers.length > 1 && (
                  <div style={{ display: 'flex', flexDirection: 'column', gap: 5 }}>
                    <div
                      style={{
                        fontSize: 11,
                        fontWeight: 700,
                        color: 'var(--ink-muted)',
                        textTransform: 'uppercase',
                      }}
                    >
                      Illustrator Layers ({inspected.ocgLayers.length})
                    </div>
                    {inspected.ocgLayers.map((layer) => {
                      const isHidden = hiddenOcgIds.includes(layer.id);
                      return (
                        <label key={layer.id} className="check-row">
                          <span style={{ fontSize: 12 }}>
                            {layer.name}
                            {layer.autoHideRecommended && (
                              <span
                                style={{
                                  marginLeft: 5,
                                  fontSize: 10,
                                  color: 'var(--amber)',
                                  fontWeight: 700,
                                }}
                              >
                                (Logo/Text)
                              </span>
                            )}
                          </span>
                          <input
                            type="checkbox"
                            checked={!isHidden}
                            onChange={() => toggleOcg(layer.id)}
                          />
                        </label>
                      );
                    })}
                  </div>
                )}

                {/* Individual panel clip toggles (if needed) */}
                {panelRegions.length > 0 && (
                  <details style={{ fontSize: 12 }}>
                    <summary style={{ cursor: 'pointer', color: 'var(--ink-secondary)', fontWeight: 600 }}>
                      Detected Vector Panel Clips ({panelRegions.length})
                    </summary>
                    <div style={{ display: 'flex', flexDirection: 'column', gap: 4, marginTop: 6 }}>
                      {panelRegions.map((clip) => {
                        const isVisible = !hiddenClipIds.includes(clip.id);
                        return (
                          <label key={clip.id} className="check-row">
                            <span style={{ fontSize: 11.5 }}>{clip.label}</span>
                            <input
                              type="checkbox"
                              checked={isVisible}
                              onChange={() => toggleClip(clip.id)}
                            />
                          </label>
                        );
                      })}
                    </div>
                  </details>
                )}
              </div>

              {/* Manual Clean-Patch Eraser for baked-in logos */}
              <div className="panel-section">
                <div className="section-head">
                  <h3 className="section-title">
                    <Eraser size={13} /> Baked-In Logo Patch Tool
                  </h3>
                  <span className="mono" style={{ fontSize: 11, color: 'var(--ink-muted)' }}>
                    {patches.length} patch{patches.length === 1 ? '' : 'es'}
                  </span>
                </div>
                <p className="section-sub">
                  If a logo or number is merged inside a panel, click below and drag a box over it
                  to cover it with auto-sampled jersey color.
                </p>
                <div style={{ display: 'flex', gap: 6 }}>
                  <button
                    type="button"
                    className={`btn btn-sm ${patchMode ? 'btn-primary' : ''}`}
                    style={{ flex: 1 }}
                    onClick={() => {
                      setPreviewMode('cleaned');
                      setPatchMode((v) => !v);
                    }}
                  >
                    <Eraser size={12} /> {patchMode ? 'Drawing Patch (Active)' : 'Draw Cover Patch'}
                  </button>
                  {patches.length > 0 && (
                    <>
                      <button
                        type="button"
                        className="btn btn-sm"
                        title="Undo last patch"
                        onClick={() => setPatches((p) => p.slice(0, -1))}
                      >
                        <Undo2 size={12} />
                      </button>
                      <button
                        type="button"
                        className="btn btn-danger-ghost"
                        title="Clear all patches"
                        onClick={() => setPatches([])}
                      >
                        <Trash2 size={13} />
                      </button>
                    </>
                  )}
                </div>
              </div>

              {/* Panel Region Mapping */}
              <div className="panel-section">
                <div className="section-head">
                  <h3 className="section-title">Panel Crop Assignment</h3>
                </div>
                <div style={{ display: 'flex', gap: 5 }}>
                  <button
                    type="button"
                    className="btn btn-sm"
                    style={{ flex: 1 }}
                    onClick={() => swapPieces('front', 'back')}
                  >
                    <ArrowLeftRight size={11} /> Swap Front/Back
                  </button>
                  <button
                    type="button"
                    className="btn btn-sm"
                    style={{ flex: 1 }}
                    onClick={() => swapPieces('sleeveL', 'sleeveR')}
                  >
                    <ArrowLeftRight size={11} /> Swap Sleeves
                  </button>
                </div>

                {assignments.map((a) => (
                  <label
                    key={a.pieceId}
                    className="check-row"
                    style={{
                      padding: '4px 6px',
                      borderRadius: 5,
                      background: 'var(--bg-studio)',
                    }}
                  >
                    <span style={{ display: 'flex', alignItems: 'center', gap: 6, fontSize: 12 }}>
                      <span
                        className="chip-dot"
                        style={{ background: PIECE_COLORS[a.pieceId] }}
                      />
                      <strong>{PIECE_LABELS[a.pieceId]}</strong>
                      <span className="mono" style={{ fontSize: 10.5, color: 'var(--ink-muted)' }}>
                        {Math.round(a.nw * 100)}%×{Math.round(a.nh * 100)}%
                      </span>
                    </span>
                    <input
                      type="checkbox"
                      checked={a.enabled}
                      onChange={(e) =>
                        setAssignments((prev) =>
                          prev.map((x) =>
                            x.pieceId === a.pieceId ? { ...x, enabled: e.target.checked } : x
                          )
                        )
                      }
                    />
                  </label>
                ))}

                <div className="field">
                  <label>Extraction Quality</label>
                  <select
                    className="select input-sm"
                    value={renderWidthPx}
                    onChange={(e) => setRenderWidthPx(Number(e.target.value))}
                  >
                    <option value={1600}>Standard Fast (1600px artboard)</option>
                    <option value={2200}>Print HD (2200px artboard)</option>
                    <option value={3000}>Ultra Crisp (3000px artboard)</option>
                  </select>
                </div>
              </div>
            </div>
          )}

          {/* Right Preview Stage */}
          <div
            style={{
              background: 'var(--bg-canvas)',
              display: 'flex',
              flexDirection: 'column',
              overflow: 'hidden',
              minHeight: 0,
            }}
          >
            {error && (
              <div className="banner banner-warn" style={{ margin: 12 }}>
                <AlertTriangle size={16} style={{ flexShrink: 0, marginTop: 1 }} />
                <span>{error}</span>
              </div>
            )}

            {!inspected && !loadingAi && !error && (
              <div
                style={{
                  flex: 1,
                  display: 'flex',
                  flexDirection: 'column',
                  alignItems: 'center',
                  justifyContent: 'center',
                  padding: 32,
                  textAlign: 'center',
                  color: 'var(--ink-secondary)',
                  gap: 10,
                }}
              >
                <FileCode2 size={34} color="var(--accent)" />
                <div style={{ fontSize: 15, fontWeight: 700, color: 'var(--ink)' }}>
                  Load a Master .AI Print File to Extract Clean Panels
                </div>
                <p style={{ maxWidth: 480, margin: 0, fontSize: 12.5 }}>
                  Enter your Catalog Staff PIN above to pull <strong>{skuInput}</strong> directly
                  from Google Drive, or upload any PDF-compatible <code>.ai</code> /{' '}
                  <code>.pdf</code> jersey print file from your computer.
                </p>
              </div>
            )}

            {inspected && !inspected.isPdfCompatible && (
              <div style={{ padding: 24 }}>
                <div className="banner banner-warn">
                  <AlertTriangle size={18} style={{ flexShrink: 0, marginTop: 2 }} />
                  <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
                    <strong>Non-PDF-Compatible .AI File Detected ({inspected.fileName})</strong>
                    <span>{inspected.warningMessage}</span>
                  </div>
                </div>
              </div>
            )}

            {inspected?.isPdfCompatible && (
              <>
                <div
                  style={{
                    padding: '8px 14px',
                    background: 'var(--bg-panel)',
                    borderBottom: '1px solid var(--border)',
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'space-between',
                    gap: 10,
                    flexWrap: 'wrap',
                  }}
                >
                  <div className="segmented">
                    <button
                      type="button"
                      id="ai-preview-cleaned-btn"
                      className={`seg-btn ${previewMode === 'cleaned' ? 'active' : ''}`}
                      onClick={() => setPreviewMode('cleaned')}
                    >
                      <CheckCircle2 size={12} style={{ verticalAlign: -2, marginRight: 4 }} />
                      Cleaned Print View
                    </button>
                    <button
                      type="button"
                      id="ai-preview-original-btn"
                      className={`seg-btn ${previewMode === 'original' ? 'active' : ''}`}
                      onClick={() => setPreviewMode('original')}
                    >
                      <Eye size={12} style={{ verticalAlign: -2, marginRight: 4 }} />
                      Original .AI View
                    </button>
                  </div>

                  <label className="check-row" style={{ fontSize: 12 }}>
                    <span>Show Panel Crop Frames</span>
                    <input
                      type="checkbox"
                      checked={showCropBoxes}
                      onChange={(e) => setShowCropBoxes(e.target.checked)}
                    />
                  </label>
                </div>

                <div
                  style={{
                    flex: 1,
                    overflow: 'auto',
                    padding: 16,
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'center',
                  }}
                >
                  {previewDataUrl ? (
                    <div
                      ref={previewWrapRef}
                      onMouseDown={handleMouseDown}
                      onMouseMove={handleMouseMove}
                      onMouseUp={handleMouseUp}
                      style={{
                        position: 'relative',
                        display: 'inline-block',
                        maxWidth: '100%',
                        boxShadow: 'var(--shadow-md)',
                        borderRadius: 6,
                        overflow: 'hidden',
                        background: '#ffffff',
                        cursor: patchMode ? 'crosshair' : 'default',
                        userSelect: 'none',
                      }}
                    >
                      <img
                        src={previewDataUrl}
                        alt="AI Artboard Preview"
                        draggable={false}
                        style={{
                          display: 'block',
                          maxWidth: '100%',
                          maxHeight: '56vh',
                          width: 'auto',
                          height: 'auto',
                          opacity: renderingPreview ? 0.65 : 1,
                        }}
                      />

                      {/* Color-coded Panel Crop Overlays */}
                      {showCropBoxes &&
                        assignments
                          .filter((a) => a.enabled)
                          .map((a) => (
                            <div
                              key={a.pieceId}
                              style={{
                                position: 'absolute',
                                left: `${a.nx * 100}%`,
                                top: `${a.ny * 100}%`,
                                width: `${a.nw * 100}%`,
                                height: `${a.nh * 100}%`,
                                border: `2px solid ${PIECE_COLORS[a.pieceId]}`,
                                background: `${PIECE_COLORS[a.pieceId]}14`,
                                pointerEvents: 'none',
                                boxSizing: 'border-box',
                              }}
                            >
                              <span
                                className="mono"
                                style={{
                                  position: 'absolute',
                                  top: 3,
                                  left: 3,
                                  background: PIECE_COLORS[a.pieceId],
                                  color: '#fff',
                                  fontSize: 10,
                                  fontWeight: 700,
                                  padding: '1px 5px',
                                  borderRadius: 3,
                                }}
                              >
                                {PIECE_LABELS[a.pieceId].toUpperCase()}
                              </span>
                            </div>
                          ))}

                      {/* Live Dragging Patch Rectangle */}
                      {dragStart && dragCurr && (
                        <div
                          style={{
                            position: 'absolute',
                            left: `${Math.min(dragStart.x, dragCurr.x) * 100}%`,
                            top: `${Math.min(dragStart.y, dragCurr.y) * 100}%`,
                            width: `${Math.abs(dragCurr.x - dragStart.x) * 100}%`,
                            height: `${Math.abs(dragCurr.y - dragStart.y) * 100}%`,
                            border: '2px dashed #dc2626',
                            background: 'rgba(220,38,38,0.18)',
                            pointerEvents: 'none',
                          }}
                        />
                      )}
                    </div>
                  ) : (
                    <div style={{ color: 'var(--ink-secondary)' }}>
                      Rendering vector artboard...
                    </div>
                  )}
                </div>
              </>
            )}
          </div>
        </div>

        {/* Footer */}
        <div className="catalog-modal-footer">
          <div style={{ fontSize: 12, color: 'var(--ink-secondary)' }}>
            {inspected?.isPdfCompatible ? (
              <span className="mono">
                {enabledPanelsCount} clean panels selected · {hiddenClipIds.length} overlay(s)
                hidden · {removeTextBlocks ? `${inspected.textBlockCount} text block(s) stripped` : 'text kept'}
              </span>
            ) : (
              <span>Supports Adobe Illustrator (.ai with PDF compatibility) and .pdf print files</span>
            )}
          </div>

          <div style={{ display: 'flex', gap: 8 }}>
            <button type="button" className="btn btn-sm" onClick={onClose}>
              Cancel
            </button>
            <button
              type="button"
              id="ai-apply-panels-btn"
              className="btn btn-sm btn-primary"
              disabled={!inspected?.isPdfCompatible || enabledPanelsCount === 0 || extracting}
              onClick={handleExtractAndApply}
            >
              <Sparkles size={13} />{' '}
              {extracting
                ? 'Extracting Print Panels...'
                : `Apply ${enabledPanelsCount} Clean Panels to "${activeKitName.slice(0, 22)}"`}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};
