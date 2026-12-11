import React, { useMemo, useState } from 'react';
import {
  AlertTriangle,
  ClipboardCheck,
  Download,
  FileImage,
  FileText,
  Layers,
  Printer,
  ZoomIn,
  ZoomOut,
} from 'lucide-react';
import type {
  NestingResult,
  OrderProject,
  PieceId,
  UnitSystem,
} from '../types';
import { PIECE_LABELS, PIECE_ORDER, ROLL_WIDTH_PRESETS } from '../data/defaults';
import { cmToDisplay, formatDim, parseInputToCm } from '../engine/patternEngine';
import {
  buildNestedRollSvg,
  downloadNestedRollSvg,
  downloadProductionCutSheet,
  exportNestedRollPdf,
  exportNestedRollPng,
  exportPerPlayerPdf,
} from '../engine/exporters';

interface Props {
  project: OrderProject;
  nesting: NestingResult;
  unit: UnitSystem;
  onChange: (updater: (prev: OrderProject) => OrderProject) => void;
  onNotify: (msg: string) => void;
}

export const NestingExportView: React.FC<Props> = ({
  project,
  nesting,
  unit,
  onChange,
  onNotify,
}) => {
  const [zoom, setZoom] = useState<number>(85);
  const [pngDpi, setPngDpi] = useState<number>(150);
  const [busyAction, setBusyAction] = useState<string | null>(null);

  const rollSvg = useMemo(
    () => buildNestedRollSvg(project, nesting, true),
    [project, nesting]
  );

  const rollMeters = nesting.rollLengthCm / 100;
  const rollYards = nesting.rollLengthCm / 91.44;
  const areaM2 = nesting.rollAreaCm2 / 10000;

  const updateNesting = (patch: Partial<OrderProject['nesting']>) => {
    onChange((prev) => ({
      ...prev,
      nesting: { ...prev.nesting, ...patch },
    }));
  };

  const toggleIncludePiece = (pid: PieceId) => {
    onChange((prev) => ({
      ...prev,
      nesting: {
        ...prev.nesting,
        includePieces: {
          ...prev.nesting.includePieces,
          [pid]: !prev.nesting.includePieces[pid],
        },
      },
    }));
  };

  const runAsyncExport = async (key: string, fn: () => Promise<void>) => {
    setBusyAction(key);
    try {
      await fn();
    } catch (err) {
      onNotify(`Export failed: ${err instanceof Error ? err.message : 'Unknown error'}`);
    } finally {
      setBusyAction(null);
    }
  };

  return (
    <div className="workspace-grid">
      {/* Left Inspector */}
      <aside className="inspector">
        {/* Roll Dimensions & Packing */}
        <section className="panel-section">
          <div className="section-head">
            <h2 className="section-title">
              <Layers size={14} /> Sublimation Paper Roll
            </h2>
          </div>

          <div className="chip-group">
            {ROLL_WIDTH_PRESETS.map((preset) => (
              <button
                key={preset.label}
                type="button"
                className={`chip ${Math.abs(project.nesting.rollWidthCm - preset.cm) < 0.5 ? 'active' : ''}`}
                onClick={() => updateNesting({ rollWidthCm: preset.cm })}
              >
                {preset.label}
              </button>
            ))}
          </div>

          <div className="field-row-3">
            <div className="field">
              <label>Roll W ({unit})</label>
              <input
                type="number"
                step={1}
                className="input mono"
                value={cmToDisplay(project.nesting.rollWidthCm, unit, 1)}
                onChange={(e) => {
                  const v = Number.parseFloat(e.target.value);
                  if (isFinite(v) && v >= 20) {
                    updateNesting({ rollWidthCm: parseInputToCm(v, unit) });
                  }
                }}
              />
            </div>
            <div className="field">
              <label>Margin ({unit})</label>
              <input
                type="number"
                step={0.5}
                className="input mono"
                value={cmToDisplay(project.nesting.rollMarginCm, unit, 1)}
                onChange={(e) => {
                  const v = Number.parseFloat(e.target.value);
                  if (isFinite(v) && v >= 0) {
                    updateNesting({ rollMarginCm: parseInputToCm(v, unit) });
                  }
                }}
              />
            </div>
            <div className="field">
              <label>Gap ({unit})</label>
              <input
                type="number"
                step={0.5}
                className="input mono"
                value={cmToDisplay(project.nesting.pieceGapCm, unit, 1)}
                onChange={(e) => {
                  const v = Number.parseFloat(e.target.value);
                  if (isFinite(v) && v >= 0) {
                    updateNesting({ pieceGapCm: parseInputToCm(v, unit) });
                  }
                }}
              />
            </div>
          </div>

          <div className="field">
            <label>Nesting Order</label>
            <div className="segmented full">
              <button
                type="button"
                className={`seg-btn ${!project.nesting.groupByPlayer ? 'active' : ''}`}
                onClick={() => updateNesting({ groupByPlayer: false })}
              >
                Max Density Pack
              </button>
              <button
                type="button"
                className={`seg-btn ${project.nesting.groupByPlayer ? 'active' : ''}`}
                onClick={() => updateNesting({ groupByPlayer: true })}
              >
                Group by Player
              </button>
            </div>
          </div>

          <label className="check-row">
            <span>Allow 180° Warp-Aligned Flip</span>
            <input
              type="checkbox"
              checked={project.nesting.allow180Rotation}
              onChange={(e) => updateNesting({ allow180Rotation: e.target.checked })}
            />
          </label>

          <label className="check-row">
            <span>
              <strong>Mirror Flip for Transfer Press</strong>
            </span>
            <input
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

          <div className="field">
            <label>Include Pattern Pieces</label>
            <div className="chip-group">
              {PIECE_ORDER.map((pid) => (
                <button
                  key={pid}
                  type="button"
                  className={`chip ${project.nesting.includePieces[pid] ? 'active' : ''}`}
                  onClick={() => toggleIncludePiece(pid)}
                >
                  {PIECE_LABELS[pid]}
                </button>
              ))}
            </div>
          </div>
        </section>

        {/* Export Suite */}
        <section className="panel-section">
          <div className="section-head">
            <h2 className="section-title">
              <Printer size={14} /> Print-Shop Export Suite
            </h2>
          </div>
          <p className="section-sub">
            All vector SVGs and PDFs export at exact <strong>1:1 millimeter physical scale</strong>{' '}
            for CorelDRAW, Illustrator, Wasatch, ErgoSoft & Caldera RIPs.
          </p>

          <button
            type="button"
            id="export-roll-svg-btn"
            className="btn btn-primary"
            disabled={nesting.placements.length === 0}
            onClick={() => {
              downloadNestedRollSvg(project, nesting);
              onNotify(
                `Exported 1:1 Roll SVG (${nesting.rollWidthCm.toFixed(1)}cm × ${rollMeters.toFixed(2)}m)`
              );
            }}
          >
            <Download size={14} /> Export 1:1 Nested Roll SVG
          </button>

          <button
            type="button"
            id="export-roll-pdf-btn"
            className="btn btn-teal"
            disabled={nesting.placements.length === 0 || busyAction !== null}
            onClick={() =>
              runAsyncExport('roll-pdf', async () => {
                const res = await exportNestedRollPdf(project, nesting, 110);
                onNotify(`Exported 1:1 Nested Roll PDF (${res.actualDpi} DPI raster embedded)`);
              })
            }
          >
            <FileText size={14} />{' '}
            {busyAction === 'roll-pdf' ? 'Generating Roll PDF...' : 'Export 1:1 Nested Roll PDF'}
          </button>

          <button
            type="button"
            id="export-player-pdf-btn"
            className="btn"
            disabled={project.roster.length === 0 || busyAction !== null}
            onClick={() =>
              runAsyncExport('player-pdf', async () => {
                await exportPerPlayerPdf(project, 120);
                onNotify(`Exported ${project.roster.length}-page Per-Player 1:1 PDF`);
              })
            }
          >
            <FileText size={14} />{' '}
            {busyAction === 'player-pdf'
              ? 'Generating Player PDFs...'
              : `Export Per-Player 1:1 PDF (${project.roster.length} pages)`}
          </button>

          <div
            style={{
              display: 'flex',
              gap: 6,
              alignItems: 'center',
              borderTop: '1px solid var(--border)',
              paddingTop: 10,
            }}
          >
            <select
              className="select"
              style={{ width: 108 }}
              value={pngDpi}
              onChange={(e) => setPngDpi(Number(e.target.value))}
            >
              <option value={150}>150 DPI</option>
              <option value={200}>200 DPI</option>
              <option value={300}>300 DPI</option>
            </select>
            <button
              type="button"
              className="btn"
              style={{ flex: 1 }}
              disabled={nesting.placements.length === 0 || busyAction !== null}
              onClick={() =>
                runAsyncExport('roll-png', async () => {
                  const res = await exportNestedRollPng(project, nesting, pngDpi);
                  onNotify(`Exported Nested Roll PNG (${res.actualDpi} effective DPI)`);
                })
              }
            >
              <FileImage size={14} />{' '}
              {busyAction === 'roll-png' ? 'Rendering...' : 'Export Roll PNG'}
            </button>
          </div>

          <button
            type="button"
            id="export-cutsheet-btn"
            className="btn"
            onClick={() => {
              downloadProductionCutSheet(project, nesting, unit);
              onNotify('Downloaded Printable Production Cut-Sheet & Shop QC Ticket (.html)');
            }}
          >
            <ClipboardCheck size={14} /> Download Production Cut-Sheet & QC Ticket
          </button>
        </section>
      </aside>

      {/* Right Stage: Efficiency Metrics + Live Sublimation Roll Marker Canvas */}
      <main className="stage">
        {nesting.overflowCount > 0 && (
          <div className="banner banner-warn">
            <AlertTriangle size={16} style={{ flexShrink: 0, marginTop: 1 }} />
            <span>
              <strong>{nesting.overflowCount} piece(s)</strong> exceed the usable roll width of{' '}
              {formatDim(project.nesting.rollWidthCm - project.nesting.rollMarginCm * 2, unit)}.
              Switch to a wider sublimation roll (60&quot; or 64&quot;) or reduce margins.
            </span>
          </div>
        )}

        <div className="metrics-strip">
          <div className="metric-tile">
            <div className="metric-label">Roll Length Needed</div>
            <div className="metric-value mono">{rollMeters.toFixed(2)} m</div>
            <div className="metric-note">{rollYards.toFixed(2)} yards linear</div>
          </div>
          <div className="metric-tile">
            <div className="metric-label">Paper Utilization</div>
            <div className="metric-value mono" style={{ color: 'var(--teal)' }}>
              {nesting.utilizationPercent.toFixed(1)}%
            </div>
            <div className="util-bar">
              <div
                className="util-bar-fill"
                style={{ width: `${Math.min(100, nesting.utilizationPercent)}%` }}
              />
            </div>
          </div>
          <div className="metric-tile">
            <div className="metric-label">Nested Pieces</div>
            <div className="metric-value mono">{nesting.placements.length}</div>
            <div className="metric-note">
              {project.tolerances.mirrorFlip ? 'Mirrored for Press' : 'Normal Orientation'}
            </div>
          </div>
          <div className="metric-tile">
            <div className="metric-label">Total Roll Area</div>
            <div className="metric-value mono">{areaM2.toFixed(2)} m²</div>
            <div className="metric-note">
              Waste: {nesting.wastePercent.toFixed(1)}% · Width {formatDim(nesting.rollWidthCm, unit)}
            </div>
          </div>
        </div>

        {/* Roll Marker Canvas */}
        <div className="cad-card">
          <div className="cad-toolbar">
            <div className="cad-toolbar-group">
              <strong style={{ fontSize: 13.5 }}>
                Sublimation Paper Roll Marker ({formatDim(nesting.rollWidthCm, unit)} ×{' '}
                {rollMeters.toFixed(2)} m)
              </strong>
              <span style={{ fontSize: 11.5, color: 'var(--ink-muted)' }}>
                Warp grainline aligned vertically · 1:1 true scale preview
              </span>
            </div>

            <div className="cad-toolbar-group">
              <button
                type="button"
                className="btn btn-icon"
                onClick={() => setZoom((z) => Math.max(40, z - 15))}
              >
                <ZoomOut size={14} />
              </button>
              <span className="mono" style={{ fontSize: 11.5, minWidth: 38, textAlign: 'center' }}>
                {zoom}%
              </span>
              <button
                type="button"
                className="btn btn-icon"
                onClick={() => setZoom((z) => Math.min(160, z + 15))}
              >
                <ZoomIn size={14} />
              </button>
            </div>
          </div>

          <div className="cad-mat align-top" style={{ maxHeight: 740 }}>
            {nesting.placements.length === 0 ? (
              <div style={{ padding: 40, color: 'var(--ink-muted)', textAlign: 'center' }}>
                Add at least one player in the Team Roster and enable pattern pieces to generate the
                roll marker.
              </div>
            ) : (
              <div
                className="svg-preview-frame"
                style={{
                  width: `${Math.round(820 * (zoom / 100))}px`,
                }}
                dangerouslySetInnerHTML={{ __html: rollSvg.svg }}
              />
            )}
          </div>

          <div className="cad-footer">
            <span className="mono">
              Scale 1:1 Physical · Roll Width {(nesting.rollWidthCm * 10).toFixed(0)} mm × Length{' '}
              {(nesting.rollLengthCm * 10).toFixed(0)} mm
            </span>
            <span className="mono">
              Shrink Compensation: X +{project.tolerances.shrinkXPercent}% · Y +
              {project.tolerances.shrinkYPercent}%
            </span>
          </div>
        </div>
      </main>
    </div>
  );
};
