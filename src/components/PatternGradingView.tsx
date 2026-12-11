import React, { useMemo, useState } from 'react';
import {
  FileUp,
  Layers,
  Plus,
  RotateCcw,
  Ruler,
  Sliders,
  Trash2,
  ZoomIn,
  ZoomOut,
} from 'lucide-react';
import type {
  OrderProject,
  PieceId,
  SizeSpec,
  UnitSystem,
} from '../types';
import { DEFAULT_SIZES, PIECE_LABELS, PIECE_ORDER } from '../data/defaults';
import {
  buildGradedPiece,
  buildStackedGradeContour,
  cmToDisplay,
  formatDim,
  parseInputToCm,
  pointsToSvgPath,
  polygonBBox,
} from '../engine/patternEngine';
import { parseDxfPattern, parseSvgPattern } from '../engine/customPatternParser';

interface Props {
  project: OrderProject;
  unit: UnitSystem;
  onChange: (updater: (prev: OrderProject) => OrderProject) => void;
  onNotify: (msg: string) => void;
}

export const PatternGradingView: React.FC<Props> = ({
  project,
  unit,
  onChange,
  onNotify,
}) => {
  const [activePiece, setActivePiece] = useState<PieceId>('front');
  const [visibleSizes, setVisibleSizes] = useState<string[]>([
    'YS',
    'YL',
    'S',
    'M',
    'L',
    'XL',
    '2XL',
    '3XL',
  ]);
  const [inspectSizeId, setInspectSizeId] = useState<string>(project.baseSizeId || 'M');
  const [zoom, setZoom] = useState<number>(100);
  const [uploadPieceId, setUploadPieceId] = useState<PieceId>('front');
  const [calibrateWidthCm, setCalibrateWidthCm] = useState<number>(52);
  const [showAddSize, setShowAddSize] = useState(false);
  const [newSizeLabel, setNewSizeLabel] = useState('LTall');

  const validVisibleSizes = useMemo(() => {
    const idSet = new Set(project.sizes.map((s) => s.id));
    const filtered = visibleSizes.filter((id) => idSet.has(id));
    return filtered.length > 0 ? filtered : [project.sizes[0]?.id].filter(Boolean);
  }, [visibleSizes, project.sizes]);

  const contours = useMemo(() => {
    return validVisibleSizes.map((sid) =>
      buildStackedGradeContour(project, activePiece, sid)
    );
  }, [project, activePiece, validVisibleSizes]);

  const inspectedPiece = useMemo(
    () => buildGradedPiece(project, activePiece, inspectSizeId),
    [project, activePiece, inspectSizeId]
  );

  const baseSize = project.sizes.find((s) => s.id === project.baseSizeId) ?? project.sizes[0];
  const inspectedSize = project.sizes.find((s) => s.id === inspectSizeId) ?? baseSize;

  // Compute combined bounding box for SVG stacked grade nest
  const nestViewBox = useMemo(() => {
    let minX = Infinity,
      minY = Infinity,
      maxX = -Infinity,
      maxY = -Infinity;
    for (const c of contours) {
      const b = polygonBBox(c.cutLine);
      if (b.minX < minX) minX = b.minX;
      if (b.minY < minY) minY = b.minY;
      if (b.maxX > maxX) maxX = b.maxX;
      if (b.maxY > maxY) maxY = b.maxY;
    }
    if (!isFinite(minX)) return { x: -30, y: -5, w: 60, h: 80 };
    const pad = 6;
    return {
      x: minX - pad,
      y: minY - pad,
      w: maxX - minX + pad * 2,
      h: maxY - minY + pad * 2,
    };
  }, [contours]);

  const toggleSize = (id: string) => {
    setVisibleSizes((prev) =>
      prev.includes(id)
        ? prev.length > 1
          ? prev.filter((x) => x !== id)
          : prev
        : [...prev, id]
    );
  };

  const handlePatternUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    try {
      const text = await file.text();
      const lower = file.name.toLowerCase();
      const parsed = lower.endsWith('.dxf')
        ? parseDxfPattern(text, uploadPieceId, file.name, project.baseSizeId, calibrateWidthCm)
        : parseSvgPattern(text, uploadPieceId, file.name, project.baseSizeId, calibrateWidthCm);

      onChange((prev) => ({
        ...prev,
        customPieces: {
          ...prev.customPieces,
          [uploadPieceId]: parsed,
        },
      }));
      setActivePiece(uploadPieceId);
      onNotify(`Loaded custom ${PIECE_LABELS[uploadPieceId]} pattern from ${file.name}`);
    } catch (err) {
      onNotify(`Upload error: ${err instanceof Error ? err.message : 'Invalid file'}`);
    }
  };

  const updateSizeField = (sizeId: string, field: keyof SizeSpec, displayVal: string) => {
    const num = Number.parseFloat(displayVal);
    if (!isFinite(num) || num <= 0) return;
    const cmVal = parseInputToCm(num, unit);
    onChange((prev) => ({
      ...prev,
      sizes: prev.sizes.map((s) => (s.id === sizeId ? { ...s, [field]: Number(cmVal.toFixed(2)) } : s)),
    }));
  };

  const handleAddCustomSize = () => {
    const clean = newSizeLabel.trim().toUpperCase();
    if (!clean) return;
    if (project.sizes.some((s) => s.id.toUpperCase() === clean)) {
      onNotify(`Size "${clean}" already exists.`);
      return;
    }
    const template = project.sizes.find((s) => s.id === inspectSizeId) ?? baseSize;
    const added: SizeSpec = {
      ...template,
      id: clean,
      label: clean,
      group: 'custom',
      color: '#7C3AED',
      bodyLength: Number((template.bodyLength + 3.0).toFixed(1)),
    };
    onChange((prev) => ({
      ...prev,
      sizes: [...prev.sizes, added],
    }));
    setVisibleSizes((prev) => [...prev, clean]);
    setInspectSizeId(clean);
    setShowAddSize(false);
    setNewSizeLabel('');
    onNotify(`Added custom size ${clean}`);
  };

  const handleDeleteCustomSize = (id: string) => {
    if (project.sizes.length <= 1) return;
    onChange((prev) => ({
      ...prev,
      sizes: prev.sizes.filter((s) => s.id !== id),
      baseSizeId: prev.baseSizeId === id ? prev.sizes[0].id : prev.baseSizeId,
    }));
    setVisibleSizes((prev) => prev.filter((x) => x !== id));
    if (inspectSizeId === id) setInspectSizeId(project.baseSizeId);
  };

  const activeCustom = project.customPieces[uploadPieceId];

  const shrinkScaleX = (1 / Math.max(0.7, 1 - project.tolerances.shrinkXPercent / 100)) * 100;
  const shrinkScaleY = (1 / Math.max(0.7, 1 - project.tolerances.shrinkYPercent / 100)) * 100;

  return (
    <div className="workspace-grid">
      {/* Left Inspector */}
      <aside className="inspector">
        {/* Pattern Cut Block */}
        <section className="panel-section">
          <div className="section-head">
            <h2 className="section-title">
              <Layers size={14} /> Jersey Pattern Block
            </h2>
          </div>

          <div className="field">
            <label>Sleeve Construction</label>
            <div className="segmented full">
              <button
                type="button"
                id="sleeve-setin-btn"
                className={`seg-btn ${project.sleeveStyle === 'set-in' ? 'active' : ''}`}
                onClick={() => onChange((p) => ({ ...p, sleeveStyle: 'set-in' }))}
              >
                Set-in Sleeve
              </button>
              <button
                type="button"
                id="sleeve-raglan-btn"
                className={`seg-btn ${project.sleeveStyle === 'raglan' ? 'active' : ''}`}
                onClick={() => onChange((p) => ({ ...p, sleeveStyle: 'raglan' }))}
              >
                Raglan Sleeve
              </button>
            </div>
          </div>

          <div className="field">
            <label>Collar Neckline</label>
            <div className="segmented full">
              <button
                type="button"
                id="neck-crew-btn"
                className={`seg-btn ${project.neckStyle === 'crew' ? 'active' : ''}`}
                onClick={() => onChange((p) => ({ ...p, neckStyle: 'crew' }))}
              >
                Crew Neck
              </button>
              <button
                type="button"
                id="neck-vneck-btn"
                className={`seg-btn ${project.neckStyle === 'v-neck' ? 'active' : ''}`}
                onClick={() => onChange((p) => ({ ...p, neckStyle: 'v-neck' }))}
              >
                V-Neck
              </button>
            </div>
          </div>

          <div className="field">
            <label>Base Reference Size (Grade Origin)</label>
            <select
              id="base-size-select"
              className="select"
              value={project.baseSizeId}
              onChange={(e) => onChange((p) => ({ ...p, baseSizeId: e.target.value }))}
            >
              {project.sizes.map((s) => (
                <option key={s.id} value={s.id}>
                  {s.label} ({s.group}) — {formatDim(s.chestHalf, unit)} × {formatDim(s.bodyLength, unit)}
                </option>
              ))}
            </select>
          </div>
        </section>

        {/* Sublimation Tolerances */}
        <section className="panel-section">
          <div className="section-head">
            <h2 className="section-title">
              <Sliders size={14} /> Sublimation Tolerances
            </h2>
          </div>

          <div className="field-row">
            <div className="field">
              <label>Seam Allowance ({unit})</label>
              <input
                id="seam-allowance-input"
                type="number"
                step={unit === 'in' ? 0.05 : 0.1}
                min={0}
                max={5}
                className="input mono"
                value={cmToDisplay(project.tolerances.seamAllowanceCm, unit, unit === 'in' ? 2 : 1)}
                onChange={(e) => {
                  const v = Number.parseFloat(e.target.value);
                  if (isFinite(v) && v >= 0) {
                    onChange((p) => ({
                      ...p,
                      tolerances: { ...p.tolerances, seamAllowanceCm: parseInputToCm(v, unit) },
                    }));
                  }
                }}
              />
            </div>
            <div className="field">
              <label>Print Bleed ({unit})</label>
              <input
                id="bleed-input"
                type="number"
                step={unit === 'in' ? 0.05 : 0.1}
                min={0}
                max={5}
                className="input mono"
                value={cmToDisplay(project.tolerances.bleedCm, unit, unit === 'in' ? 2 : 1)}
                onChange={(e) => {
                  const v = Number.parseFloat(e.target.value);
                  if (isFinite(v) && v >= 0) {
                    onChange((p) => ({
                      ...p,
                      tolerances: { ...p.tolerances, bleedCm: parseInputToCm(v, unit) },
                    }));
                  }
                }}
              />
            </div>
          </div>

          <div className="field-row">
            <div className="field">
              <label>
                Shrink X / Warp <span>{project.tolerances.shrinkXPercent.toFixed(1)}%</span>
              </label>
              <input
                id="shrink-x-input"
                type="number"
                step={0.1}
                min={0}
                max={10}
                className="input mono"
                value={project.tolerances.shrinkXPercent}
                onChange={(e) => {
                  const v = Number.parseFloat(e.target.value);
                  if (isFinite(v) && v >= 0 && v <= 12) {
                    onChange((p) => ({
                      ...p,
                      tolerances: { ...p.tolerances, shrinkXPercent: v },
                    }));
                  }
                }}
              />
            </div>
            <div className="field">
              <label>
                Shrink Y / Weft <span>{project.tolerances.shrinkYPercent.toFixed(1)}%</span>
              </label>
              <input
                id="shrink-y-input"
                type="number"
                step={0.1}
                min={0}
                max={10}
                className="input mono"
                value={project.tolerances.shrinkYPercent}
                onChange={(e) => {
                  const v = Number.parseFloat(e.target.value);
                  if (isFinite(v) && v >= 0 && v <= 12) {
                    onChange((p) => ({
                      ...p,
                      tolerances: { ...p.tolerances, shrinkYPercent: v },
                    }));
                  }
                }}
              />
            </div>
          </div>

          <div className="banner banner-info">
            <span className="mono">
              Print Compensation: <strong>{shrinkScaleX.toFixed(2)}% W</strong> ×{' '}
              <strong>{shrinkScaleY.toFixed(2)}% H</strong>
            </span>
          </div>

          <label className="check-row">
            <span>Mirror Flip Horizontal (Transfer Paper)</span>
            <input
              id="mirror-flip-toggle"
              type="checkbox"
              checked={project.tolerances.mirrorFlip}
              onChange={(e) =>
                onChange((p) => ({
                  ...p,
                  tolerances: { ...p.tolerances, mirrorFlip: e.target.checked },
                }))
              }
            />
          </label>
          <label className="check-row">
            <span>Show Cut Line (Dashed Red)</span>
            <input
              type="checkbox"
              checked={project.tolerances.showCutLine}
              onChange={(e) =>
                onChange((p) => ({
                  ...p,
                  tolerances: { ...p.tolerances, showCutLine: e.target.checked },
                }))
              }
            />
          </label>
          <label className="check-row">
            <span>Show Sew Line (Teal)</span>
            <input
              type="checkbox"
              checked={project.tolerances.showSewLine}
              onChange={(e) =>
                onChange((p) => ({
                  ...p,
                  tolerances: { ...p.tolerances, showSewLine: e.target.checked },
                }))
              }
            />
          </label>
          <label className="check-row">
            <span>Print Piece ID Tag in Margin</span>
            <input
              type="checkbox"
              checked={project.tolerances.showPieceTags}
              onChange={(e) =>
                onChange((p) => ({
                  ...p,
                  tolerances: { ...p.tolerances, showPieceTags: e.target.checked },
                }))
              }
            />
          </label>
        </section>

        {/* Custom SVG/DXF Pattern Upload */}
        <section className="panel-section">
          <div className="section-head">
            <h2 className="section-title">
              <FileUp size={14} /> Custom SVG / DXF Pattern
            </h2>
          </div>
          <p className="section-sub">
            Replace any parametric piece with your own CAD sewing pattern. Auto-grades across all
            sizes using anatomical anchor zones.
          </p>

          <div className="field-row">
            <div className="field">
              <label>Target Piece</label>
              <select
                className="select"
                value={uploadPieceId}
                onChange={(e) => setUploadPieceId(e.target.value as PieceId)}
              >
                {PIECE_ORDER.map((pid) => (
                  <option key={pid} value={pid}>
                    {PIECE_LABELS[pid]} {project.customPieces[pid] ? '★ Custom' : ''}
                  </option>
                ))}
              </select>
            </div>
            <div className="field">
              <label>Base Width ({unit})</label>
              <input
                type="number"
                step={0.5}
                className="input mono"
                value={cmToDisplay(calibrateWidthCm, unit, 1)}
                onChange={(e) => {
                  const v = Number.parseFloat(e.target.value);
                  if (isFinite(v) && v > 5) setCalibrateWidthCm(parseInputToCm(v, unit));
                }}
              />
            </div>
          </div>

          <div style={{ display: 'flex', gap: 6 }}>
            <label className="btn btn-primary" style={{ flex: 1 }}>
              <FileUp size={14} /> Upload .SVG / .DXF
              <input
                type="file"
                accept=".svg,.dxf"
                onChange={handlePatternUpload}
                style={{ display: 'none' }}
              />
            </label>
            {activeCustom && (
              <button
                type="button"
                className="btn"
                title="Revert piece to built-in parametric block"
                onClick={() => {
                  onChange((p) => {
                    const next = { ...p.customPieces };
                    delete next[uploadPieceId];
                    return { ...p, customPieces: next };
                  });
                  onNotify(`Reverted ${PIECE_LABELS[uploadPieceId]} to parametric block.`);
                }}
              >
                <RotateCcw size={14} />
              </button>
            )}
          </div>

          {activeCustom && (
            <div className="banner banner-ok" style={{ flexDirection: 'column', gap: 6 }}>
              <div>
                Active custom contour: <strong>{activeCustom.fileName}</strong> (
                {formatDim(activeCustom.baseWidthCm, unit)} ×{' '}
                {formatDim(activeCustom.baseHeightCm, unit)})
              </div>
              <div className="segmented full">
                <button
                  type="button"
                  className={`seg-btn ${activeCustom.gradingMode === 'anchor-zone' ? 'active' : ''}`}
                  onClick={() =>
                    onChange((p) => ({
                      ...p,
                      customPieces: {
                        ...p.customPieces,
                        [uploadPieceId]: { ...activeCustom, gradingMode: 'anchor-zone' },
                      },
                    }))
                  }
                >
                  Anchor-Zone Grade
                </button>
                <button
                  type="button"
                  className={`seg-btn ${activeCustom.gradingMode === 'proportional' ? 'active' : ''}`}
                  onClick={() =>
                    onChange((p) => ({
                      ...p,
                      customPieces: {
                        ...p.customPieces,
                        [uploadPieceId]: { ...activeCustom, gradingMode: 'proportional' },
                      },
                    }))
                  }
                >
                  Proportional Scale
                </button>
              </div>
            </div>
          )}
        </section>
      </aside>

      {/* Right Stage: Stacked CAD Grade Nest + Live Grade Table */}
      <main className="stage">
        {/* Stacked Grade Nest CAD Viewport */}
        <div className="cad-card">
          <div className="cad-toolbar">
            <div className="cad-toolbar-group">
              <div className="segmented">
                {PIECE_ORDER.map((pid) => (
                  <button
                    key={pid}
                    type="button"
                    className={`seg-btn ${activePiece === pid ? 'active' : ''}`}
                    onClick={() => setActivePiece(pid)}
                  >
                    {PIECE_LABELS[pid]}
                    {project.customPieces[pid] ? ' ★' : ''}
                  </button>
                ))}
              </div>
            </div>

            <div className="cad-toolbar-group">
              <span style={{ fontSize: 11.5, color: 'var(--ink-secondary)', fontWeight: 600 }}>
                Inspect Size:
              </span>
              <select
                className="select"
                style={{ width: 90, padding: '4px 6px' }}
                value={inspectSizeId}
                onChange={(e) => {
                  setInspectSizeId(e.target.value);
                  if (!visibleSizes.includes(e.target.value)) {
                    setVisibleSizes((p) => [...p, e.target.value]);
                  }
                }}
              >
                {project.sizes.map((s) => (
                  <option key={s.id} value={s.id}>
                    {s.label}
                  </option>
                ))}
              </select>

              <button
                type="button"
                className="btn btn-icon"
                onClick={() => setZoom((z) => Math.max(55, z - 15))}
                title="Zoom Out"
              >
                <ZoomOut size={14} />
              </button>
              <span className="mono" style={{ fontSize: 11.5, minWidth: 38, textAlign: 'center' }}>
                {zoom}%
              </span>
              <button
                type="button"
                className="btn btn-icon"
                onClick={() => setZoom((z) => Math.min(180, z + 15))}
                title="Zoom In"
              >
                <ZoomIn size={14} />
              </button>
            </div>
          </div>

          {/* Size Overlay Toggles */}
          <div
            style={{
              padding: '8px 14px',
              borderBottom: '1px solid var(--border)',
              background: 'var(--bg-studio)',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'space-between',
              gap: 10,
              flexWrap: 'wrap',
            }}
          >
            <div className="chip-group">
              {project.sizes.map((s) => {
                const isOn = validVisibleSizes.includes(s.id);
                return (
                  <button
                    key={s.id}
                    type="button"
                    className={`chip ${isOn ? 'active' : ''}`}
                    onClick={() => toggleSize(s.id)}
                  >
                    <span className="chip-dot" style={{ background: s.color }} />
                    {s.label}
                  </button>
                );
              })}
            </div>
            <div style={{ display: 'flex', gap: 5 }}>
              <button
                type="button"
                className="btn btn-sm"
                onClick={() =>
                  setVisibleSizes(project.sizes.filter((s) => s.group === 'youth').map((s) => s.id))
                }
              >
                Youth Only
              </button>
              <button
                type="button"
                className="btn btn-sm"
                onClick={() => setVisibleSizes(['XS', 'S', 'M', 'L', 'XL', '2XL', '3XL'])}
              >
                Adult Core
              </button>
              <button
                type="button"
                className="btn btn-sm"
                onClick={() => setVisibleSizes(project.sizes.map((s) => s.id))}
              >
                All Sizes
              </button>
            </div>
          </div>

          {/* Drafting Canvas */}
          <div className="cad-mat">
            <svg
              width={`${Math.round(540 * (zoom / 100))}px`}
              height={`${Math.round(
                540 * (zoom / 100) * (nestViewBox.h / Math.max(1, nestViewBox.w))
              )}px`}
              viewBox={`${nestViewBox.x.toFixed(2)} ${nestViewBox.y.toFixed(2)} ${nestViewBox.w.toFixed(2)} ${nestViewBox.h.toFixed(2)}`}
              style={{ maxWidth: 'none', background: '#FFFFFF', borderRadius: 8, boxShadow: 'var(--shadow-sm)' }}
            >
              {/* Center symmetry axis & HPS horizontal datum */}
              <line
                x1="0"
                y1={nestViewBox.y}
                x2="0"
                y2={nestViewBox.y + nestViewBox.h}
                stroke="#94A3B8"
                strokeWidth="0.18"
                strokeDasharray="1.2 0.8"
              />
              <line
                x1={nestViewBox.x}
                y1="0"
                x2={nestViewBox.x + nestViewBox.w}
                y2="0"
                stroke="#94A3B8"
                strokeWidth="0.18"
                strokeDasharray="1.2 0.8"
              />
              <text
                x={nestViewBox.x + 1.2}
                y="-1.1"
                fontSize="1.6"
                fontFamily="ui-monospace, monospace"
                fill="#64748B"
              >
                HPS DATUM (Y = 0)
              </text>

              {/* Concentric Graded Size Contours */}
              {contours.map((c) => {
                const isInspected = c.size.id === inspectSizeId;
                const isBase = c.size.id === project.baseSizeId;
                return (
                  <g
                    key={c.size.id}
                    style={{ cursor: 'pointer' }}
                    onClick={() => setInspectSizeId(c.size.id)}
                  >
                    <path
                      d={pointsToSvgPath(c.sewLine)}
                      fill={isInspected ? c.size.color : 'none'}
                      fillOpacity={isInspected ? 0.08 : 0}
                      stroke={c.size.color}
                      strokeWidth={isInspected ? 0.55 : isBase ? 0.42 : 0.28}
                    />
                    {isInspected && project.tolerances.showCutLine && (
                      <path
                        d={pointsToSvgPath(c.cutLine)}
                        fill="none"
                        stroke="#DC2626"
                        strokeWidth="0.26"
                        strokeDasharray="1.1 0.6"
                      />
                    )}
                    {/* Hem size tag */}
                    <text
                      x={c.bbox.maxX - 1.6}
                      y={c.bbox.maxY - 1.4}
                      textAnchor="end"
                      fontSize={isInspected ? '2.0' : '1.45'}
                      fontWeight={isInspected ? '800' : '600'}
                      fontFamily="ui-monospace, monospace"
                      fill={c.size.color}
                    >
                      {c.size.label}
                    </text>
                  </g>
                );
              })}

              {/* Width & Height Dimension Callouts for Inspected Size */}
              {(() => {
                const target = contours.find((c) => c.size.id === inspectSizeId);
                if (!target) return null;
                const b = polygonBBox(target.sewLine);
                return (
                  <g>
                    {/* Width arrow across bottom */}
                    <line
                      x1={b.minX}
                      y1={b.maxY + 2.6}
                      x2={b.maxX}
                      y2={b.maxY + 2.6}
                      stroke="#1D4ED8"
                      strokeWidth="0.24"
                    />
                    <text
                      x={(b.minX + b.maxX) / 2}
                      y={b.maxY + 4.4}
                      textAnchor="middle"
                      fontSize="1.85"
                      fontWeight="700"
                      fontFamily="ui-monospace, monospace"
                      fill="#1D4ED8"
                    >
                      {target.size.label} Sew W: {formatDim(b.width, unit)}
                    </text>
                  </g>
                );
              })()}
            </svg>
          </div>

          {/* Live Grade Delta & Shrinkage Output Summary Bar */}
          <div className="cad-footer">
            <div style={{ display: 'flex', gap: 14, flexWrap: 'wrap' }}>
              <span>
                Inspected: <strong>{inspectedSize.label}</strong> ({PIECE_LABELS[activePiece]})
              </span>
              <span className="mono">
                Finished Sew: <strong>{formatDim(inspectedPiece.finishedWidthCm, unit)}</strong> ×{' '}
                <strong>{formatDim(inspectedPiece.finishedHeightCm, unit)}</strong>
              </span>
              <span className="mono" style={{ color: 'var(--accent)' }}>
                Print + Bleed + Shrink:{' '}
                <strong>{formatDim(inspectedPiece.widthCm, unit)}</strong> ×{' '}
                <strong>{formatDim(inspectedPiece.heightCm, unit)}</strong>
              </span>
            </div>
            <div className="mono" style={{ display: 'flex', gap: 10 }}>
              <span>
                ΔChest vs {baseSize.label}:{' '}
                <strong>
                  {inspectedSize.chestHalf - baseSize.chestHalf >= 0 ? '+' : ''}
                  {cmToDisplay(inspectedSize.chestHalf - baseSize.chestHalf, unit)} {unit}
                </strong>
              </span>
              <span>
                ΔLen:{' '}
                <strong>
                  {inspectedSize.bodyLength - baseSize.bodyLength >= 0 ? '+' : ''}
                  {cmToDisplay(inspectedSize.bodyLength - baseSize.bodyLength, unit)} {unit}
                </strong>
              </span>
            </div>
          </div>
        </div>

        {/* Editable Size Grading Chart */}
        <div className="cad-card">
          <div className="cad-toolbar">
            <div className="cad-toolbar-group">
              <Ruler size={15} />
              <strong style={{ fontSize: 13 }}>
                Master Garment Grading Table ({unit.toUpperCase()})
              </strong>
              <span style={{ fontSize: 11.5, color: 'var(--ink-muted)' }}>
                Click any measurement to edit — pattern curves & collar circumference update live
              </span>
            </div>

            <div className="cad-toolbar-group">
              <button
                type="button"
                id="add-custom-size-btn"
                className="btn btn-sm btn-primary"
                onClick={() => setShowAddSize((v) => !v)}
              >
                <Plus size={13} /> Add Custom Size
              </button>
              <button
                type="button"
                className="btn btn-sm"
                onClick={() => {
                  onChange((p) => ({
                    ...p,
                    sizes: DEFAULT_SIZES.map((s) => ({ ...s })),
                    baseSizeId: 'M',
                  }));
                  onNotify('Restored industry-standard Youth & Adult grading table.');
                }}
              >
                <RotateCcw size={13} /> Reset Standard
              </button>
            </div>
          </div>

          {showAddSize && (
            <div
              style={{
                padding: '10px 14px',
                background: 'var(--accent-soft)',
                borderBottom: '1px solid var(--accent-border)',
                display: 'flex',
                alignItems: 'center',
                gap: 8,
                flexWrap: 'wrap',
              }}
            >
              <span style={{ fontSize: 12, fontWeight: 600 }}>New Size Label:</span>
              <input
                type="text"
                className="input"
                style={{ width: 130 }}
                placeholder="e.g. 6XL, LTALL"
                value={newSizeLabel}
                onChange={(e) => setNewSizeLabel(e.target.value)}
                onKeyDown={(e) => e.key === 'Enter' && handleAddCustomSize()}
              />
              <span style={{ fontSize: 11.5, color: 'var(--ink-secondary)' }}>
                (Clones from {inspectSizeId} + 3cm length — edit any column after adding)
              </span>
              <button type="button" className="btn btn-sm btn-primary" onClick={handleAddCustomSize}>
                Create Size
              </button>
            </div>
          )}

          <div className="table-wrap" style={{ border: 'none', borderRadius: 0 }}>
            <table className="data-table">
              <thead>
                <tr>
                  <th>Size</th>
                  <th>Group</th>
                  <th style={{ textAlign: 'right' }}>1/2 Chest</th>
                  <th style={{ textAlign: 'right' }}>Length</th>
                  <th style={{ textAlign: 'right' }}>Shoulder</th>
                  <th style={{ textAlign: 'right' }}>Neck W</th>
                  <th style={{ textAlign: 'right' }}>Neck Drop</th>
                  <th style={{ textAlign: 'right' }}>Armhole</th>
                  <th style={{ textAlign: 'right' }}>1/2 Hem</th>
                  <th style={{ textAlign: 'right' }}>Sleeve L</th>
                  <th style={{ textAlign: 'right' }}>1/2 Bicep</th>
                  <th style={{ textAlign: 'right' }}>1/2 Cuff</th>
                  <th></th>
                </tr>
              </thead>
              <tbody>
                {project.sizes.map((s) => {
                  const isBase = s.id === project.baseSizeId;
                  const isSelected = s.id === inspectSizeId;
                  const numFields: Array<keyof SizeSpec> = [
                    'chestHalf',
                    'bodyLength',
                    'shoulderWidth',
                    'neckWidth',
                    'frontNeckDrop',
                    'armholeDepth',
                    'hemHalf',
                    'sleeveLength',
                    'bicepHalf',
                    'sleeveOpeningHalf',
                  ];
                  return (
                    <tr
                      key={s.id}
                      className={isSelected ? 'row-selected' : isBase ? 'row-base' : ''}
                      onClick={() => setInspectSizeId(s.id)}
                    >
                      <td>
                        <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
                          <span className="chip-dot" style={{ background: s.color }} />
                          <strong>{s.label}</strong>
                          {isBase && (
                            <span
                              style={{
                                fontSize: 10,
                                fontWeight: 700,
                                padding: '1px 5px',
                                borderRadius: 4,
                                background: 'var(--teal)',
                                color: '#fff',
                              }}
                            >
                              BASE
                            </span>
                          )}
                        </div>
                      </td>
                      <td style={{ textTransform: 'capitalize', color: 'var(--ink-muted)' }}>
                        {s.group}
                      </td>
                      {numFields.map((field) => (
                        <td key={field} style={{ textAlign: 'right', padding: '4px 4px' }}>
                          <input
                            type="number"
                            step={0.1}
                            className="cell-num-input"
                            value={cmToDisplay(s[field] as number, unit, 1)}
                            onChange={(e) => updateSizeField(s.id, field, e.target.value)}
                          />
                        </td>
                      ))}
                      <td>
                        {s.group === 'custom' && (
                          <button
                            type="button"
                            className="btn-danger-ghost"
                            title="Delete custom size"
                            onClick={(e) => {
                              e.stopPropagation();
                              handleDeleteCustomSize(s.id);
                            }}
                          >
                            <Trash2 size={13} />
                          </button>
                        )}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </div>
      </main>
    </div>
  );
};
