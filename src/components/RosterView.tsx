import React, { useMemo, useState } from 'react';
import {
  ClipboardPaste,
  Copy,
  Download,
  Eye,
  FileSpreadsheet,
  Plus,
  Trash2,
  Upload,
} from 'lucide-react';
import type {
  NeckStyle,
  NestingResult,
  OrderProject,
  RosterPlayer,
  UnitSystem,
} from '../types';
import {
  downloadSinglePlayerSvg,
  exportRosterCsv,
  parseRosterText,
} from '../engine/exporters';
import { formatDim } from '../engine/patternEngine';

interface Props {
  project: OrderProject;
  nesting: NestingResult;
  unit: UnitSystem;
  onChange: (updater: (prev: OrderProject) => OrderProject) => void;
  onInspectPlayer: (playerId: string) => void;
  onNotify: (msg: string) => void;
}

export const RosterView: React.FC<Props> = ({
  project,
  nesting,
  unit,
  onChange,
  onInspectPlayer,
  onNotify,
}) => {
  const [showPasteModal, setShowPasteModal] = useState(false);
  const [pasteBuffer, setPasteBuffer] = useState(
    'Number,Name,Size,Kit,Qty,Notes\n11,MARTINEZ,M,Home,1,Winger\n18,TANAKA,L,Home,1,\n30,ALVAREZ,XL,Goalkeeper,1,Backup GK'
  );
  const [importMode, setImportMode] = useState<'append' | 'replace'>('append');

  const totalJerseys = useMemo(
    () => project.roster.reduce((sum, p) => sum + Math.max(1, p.qty || 1), 0),
    [project.roster]
  );

  const sizeTally = useMemo(() => {
    const map = new Map<string, number>();
    for (const p of project.roster) {
      const q = Math.max(1, p.qty || 1);
      map.set(p.sizeId, (map.get(p.sizeId) || 0) + q);
    }
    return project.sizes
      .map((s) => ({ size: s, count: map.get(s.id) || 0 }))
      .filter((x) => x.count > 0);
  }, [project.roster, project.sizes]);

  const kitTally = useMemo(() => {
    const map = new Map<string, number>();
    for (const p of project.roster) {
      const q = Math.max(1, p.qty || 1);
      map.set(p.kitVariantId, (map.get(p.kitVariantId) || 0) + q);
    }
    return project.kits.map((k) => ({ kit: k, count: map.get(k.id) || 0 }));
  }, [project.roster, project.kits]);

  const updatePlayer = (id: string, patch: Partial<RosterPlayer>) => {
    onChange((prev) => ({
      ...prev,
      roster: prev.roster.map((r) => (r.id === id ? { ...r, ...patch } : r)),
    }));
  };

  const addPlayer = () => {
    const nextNum = String(project.roster.length + 1);
    const created: RosterPlayer = {
      id: `p-${Date.now()}`,
      number: nextNum,
      name: '',
      sizeId: project.baseSizeId || 'M',
      kitVariantId: project.kits[0]?.id || 'kit-home',
      qty: 1,
    };
    onChange((prev) => ({ ...prev, roster: [...prev.roster, created] }));
  };

  const duplicatePlayer = (p: RosterPlayer) => {
    const dup: RosterPlayer = {
      ...p,
      id: `p-${Date.now()}-dup`,
    };
    onChange((prev) => {
      const idx = prev.roster.findIndex((r) => r.id === p.id);
      const next = [...prev.roster];
      next.splice(idx + 1, 0, dup);
      return { ...prev, roster: next };
    });
  };

  const deletePlayer = (id: string) => {
    onChange((prev) => ({
      ...prev,
      roster: prev.roster.filter((r) => r.id !== id),
    }));
  };

  const handleImportCsvFile = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    const text = await file.text();
    const parsed = parseRosterText(text, project);
    if (parsed.length === 0) {
      onNotify('No valid roster rows found in CSV file.');
      return;
    }
    onChange((prev) => ({
      ...prev,
      roster: [...prev.roster, ...parsed],
    }));
    onNotify(`Imported ${parsed.length} players from ${file.name}.`);
  };

  const handleApplyPaste = () => {
    const parsed = parseRosterText(pasteBuffer, project);
    if (parsed.length === 0) {
      onNotify('Could not parse any rows. Expected: Number,Name,Size,Kit,Qty');
      return;
    }
    onChange((prev) => ({
      ...prev,
      roster: importMode === 'replace' ? parsed : [...prev.roster, ...parsed],
    }));
    setShowPasteModal(false);
    onNotify(
      `${importMode === 'replace' ? 'Replaced roster with' : 'Added'} ${parsed.length} players.`
    );
  };

  return (
    <div className="workspace-single" style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
      {/* Metrics Strip */}
      <div className="metrics-strip">
        <div className="metric-tile">
          <div className="metric-label">Total Jerseys</div>
          <div className="metric-value mono">{totalJerseys}</div>
          <div className="metric-note">{project.roster.length} roster line items</div>
        </div>
        <div className="metric-tile">
          <div className="metric-label">Pattern Panels</div>
          <div className="metric-value mono">{nesting.placements.length}</div>
          <div className="metric-note">Graded with bleed & shrinkage</div>
        </div>
        <div className="metric-tile">
          <div className="metric-label">Estimated Paper Roll</div>
          <div className="metric-value mono">{(nesting.rollLengthCm / 100).toFixed(2)} m</div>
          <div className="metric-note">
            {(nesting.rollLengthCm / 91.44).toFixed(2)} yd on{' '}
            {formatDim(nesting.rollWidthCm, unit)} roll
          </div>
        </div>
        <div className="metric-tile">
          <div className="metric-label">Active Sizes & Kits</div>
          <div className="metric-value mono">
            {sizeTally.length} sizes · {kitTally.filter((k) => k.count > 0).length} kits
          </div>
          <div className="metric-note">
            {nesting.utilizationPercent.toFixed(1)}% roll utilization
          </div>
        </div>
      </div>

      {/* Order Details Card */}
      <section className="panel-section">
        <div className="section-head">
          <h2 className="section-title">Order & Production Metadata</h2>
          <span style={{ fontSize: 11.5, color: 'var(--ink-muted)' }}>
            Included automatically on Roll Headers & Printable Production Cut-Sheet
          </span>
        </div>

        <div className="field-row-3">
          <div className="field">
            <label>Order Number</label>
            <input
              type="text"
              className="input mono"
              value={project.orderNumber}
              onChange={(e) => onChange((p) => ({ ...p, orderNumber: e.target.value }))}
            />
          </div>
          <div className="field">
            <label>Team / Club Name</label>
            <input
              type="text"
              className="input"
              value={project.teamName}
              onChange={(e) => onChange((p) => ({ ...p, teamName: e.target.value }))}
            />
          </div>
          <div className="field">
            <label>Due Date</label>
            <input
              type="date"
              className="input"
              value={project.dueDate}
              onChange={(e) => onChange((p) => ({ ...p, dueDate: e.target.value }))}
            />
          </div>
        </div>

        <div className="field-row">
          <div className="field">
            <label>Fabric & Sublimation Spec</label>
            <input
              type="text"
              className="input"
              value={project.fabricSpec}
              onChange={(e) => onChange((p) => ({ ...p, fabricSpec: e.target.value }))}
            />
          </div>
          <div className="field">
            <label>Shop Floor / Heat-Press Notes</label>
            <input
              type="text"
              className="input"
              value={project.notes}
              onChange={(e) => onChange((p) => ({ ...p, notes: e.target.value }))}
            />
          </div>
        </div>
      </section>

      {/* Size Tally Summary Bar */}
      <section className="panel-section">
        <div className="section-head">
          <h2 className="section-title">Size & Kit Tally Breakdown</h2>
          <div style={{ display: 'flex', gap: 10, fontSize: 12 }}>
            {kitTally.map(({ kit, count }) => (
              <span key={kit.id} className="mono">
                <strong>{kit.name.split('—')[0].trim()}:</strong> {count}
              </span>
            ))}
          </div>
        </div>
        <div className="chip-group">
          {sizeTally.map(({ size, count }) => (
            <div
              key={size.id}
              style={{
                display: 'inline-flex',
                alignItems: 'center',
                gap: 6,
                padding: '4px 10px',
                borderRadius: 6,
                background: 'var(--bg-studio)',
                border: '1px solid var(--border)',
                fontSize: 12,
              }}
            >
              <span className="chip-dot" style={{ background: size.color }} />
              <strong>{size.label}</strong>
              <span className="mono" style={{ color: 'var(--accent)', fontWeight: 700 }}>
                ×{count}
              </span>
            </div>
          ))}
        </div>
      </section>

      {/* Player Roster Table */}
      <div className="cad-card">
        <div className="cad-toolbar">
          <div className="cad-toolbar-group">
            <FileSpreadsheet size={15} />
            <strong style={{ fontSize: 13.5 }}>Team Roster ({project.roster.length} rows)</strong>
          </div>
          <div className="cad-toolbar-group">
            <button
              type="button"
              id="add-player-btn"
              className="btn btn-sm btn-primary"
              onClick={addPlayer}
            >
              <Plus size={13} /> Add Player
            </button>
            <button
              type="button"
              id="paste-roster-btn"
              className="btn btn-sm"
              onClick={() => setShowPasteModal(true)}
            >
              <ClipboardPaste size={13} /> Quick Paste / Batch
            </button>
            <label className="btn btn-sm">
              <Upload size={13} /> Import CSV
              <input
                type="file"
                accept=".csv,.tsv,.txt"
                onChange={handleImportCsvFile}
                style={{ display: 'none' }}
              />
            </label>
            <button
              type="button"
              className="btn btn-sm"
              onClick={() => {
                exportRosterCsv(project);
                onNotify('Exported team roster CSV.');
              }}
            >
              <Download size={13} /> Export CSV
            </button>
          </div>
        </div>

        <div className="table-wrap" style={{ border: 'none', borderRadius: 0 }}>
          <table className="data-table">
            <thead>
              <tr>
                <th style={{ width: 42 }}>Row</th>
                <th style={{ width: 84 }}>Number</th>
                <th style={{ minWidth: 185 }}>Player Name</th>
                <th style={{ width: 105 }}>Size</th>
                <th style={{ minWidth: 165 }}>Kit Variant</th>
                <th style={{ width: 68 }}>Qty</th>
                <th style={{ width: 136 }}>Neck Override</th>
                <th style={{ minWidth: 140 }}>Notes</th>
                <th style={{ width: 135, textAlign: 'right' }}>Actions</th>
              </tr>
            </thead>
            <tbody>
              {project.roster.map((player, idx) => (
                <tr key={player.id}>
                  <td className="mono" style={{ color: 'var(--ink-muted)' }}>
                    {idx + 1}
                  </td>
                  <td>
                    <input
                      type="text"
                      className="input input-sm mono"
                      style={{ fontWeight: 700 }}
                      value={player.number}
                      placeholder="10"
                      onChange={(e) => updatePlayer(player.id, { number: e.target.value })}
                    />
                  </td>
                  <td>
                    <input
                      type="text"
                      className="input input-sm"
                      style={{ fontWeight: 600 }}
                      value={player.name}
                      placeholder="SURNAME"
                      onChange={(e) => updatePlayer(player.id, { name: e.target.value })}
                    />
                  </td>
                  <td>
                    <select
                      className="select input-sm"
                      value={player.sizeId}
                      onChange={(e) => updatePlayer(player.id, { sizeId: e.target.value })}
                    >
                      {project.sizes.map((s) => (
                        <option key={s.id} value={s.id}>
                          {s.label}
                        </option>
                      ))}
                    </select>
                  </td>
                  <td>
                    <select
                      className="select input-sm"
                      value={player.kitVariantId}
                      onChange={(e) => updatePlayer(player.id, { kitVariantId: e.target.value })}
                    >
                      {project.kits.map((k) => (
                        <option key={k.id} value={k.id}>
                          {k.name}
                        </option>
                      ))}
                    </select>
                  </td>
                  <td>
                    <input
                      type="number"
                      min={1}
                      max={50}
                      className="input input-sm mono"
                      value={player.qty}
                      onChange={(e) =>
                        updatePlayer(player.id, {
                          qty: Math.max(1, Number.parseInt(e.target.value, 10) || 1),
                        })
                      }
                    />
                  </td>
                  <td>
                    <select
                      className="select input-sm"
                      value={player.neckOverride || ''}
                      onChange={(e) =>
                        updatePlayer(player.id, {
                          neckOverride: e.target.value as NeckStyle | '',
                        })
                      }
                    >
                      <option value="">Default ({project.neckStyle})</option>
                      <option value="crew">Crew Neck</option>
                      <option value="v-neck">V-Neck</option>
                    </select>
                  </td>
                  <td>
                    <input
                      type="text"
                      className="input input-sm"
                      value={player.notes || ''}
                      placeholder="Optional note..."
                      onChange={(e) => updatePlayer(player.id, { notes: e.target.value })}
                    />
                  </td>
                  <td style={{ textAlign: 'right' }}>
                    <div style={{ display: 'inline-flex', gap: 4 }}>
                      <button
                        type="button"
                        className="btn btn-sm"
                        title="Preview this player in Designer"
                        onClick={() => onInspectPlayer(player.id)}
                      >
                        <Eye size={13} />
                      </button>
                      <button
                        type="button"
                        className="btn btn-sm"
                        title="Download 1:1 Player SVG"
                        onClick={() => {
                          downloadSinglePlayerSvg(project, player);
                          onNotify(`Downloaded 1:1 SVG for #${player.number} ${player.name}`);
                        }}
                      >
                        <Download size={13} />
                      </button>
                      <button
                        type="button"
                        className="btn btn-sm"
                        title="Duplicate row"
                        onClick={() => duplicatePlayer(player)}
                      >
                        <Copy size={13} />
                      </button>
                      <button
                        type="button"
                        className="btn-danger-ghost"
                        title="Delete player"
                        onClick={() => deletePlayer(player.id)}
                      >
                        <Trash2 size={13} />
                      </button>
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>

      {/* Paste / Batch Import Modal */}
      {showPasteModal && (
        <div className="modal-backdrop" onClick={() => setShowPasteModal(false)}>
          <div className="modal-card" onClick={(e) => e.stopPropagation()}>
            <div className="section-head">
              <h3 style={{ margin: 0, fontSize: 15 }}>Quick Paste Team Roster (CSV / Excel)</h3>
              <button
                type="button"
                className="btn btn-sm"
                onClick={() => setShowPasteModal(false)}
              >
                Close
              </button>
            </div>
            <p className="section-sub">
              Paste comma-separated or tab-separated rows copied from Excel or Google Sheets:
              <br />
              <code className="mono">Number, Name, Size, Kit (optional), Qty (optional), Notes</code>
            </p>
            <textarea
              className="textarea mono"
              rows={8}
              value={pasteBuffer}
              onChange={(e) => setPasteBuffer(e.target.value)}
            />
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
              <div className="segmented">
                <button
                  type="button"
                  className={`seg-btn ${importMode === 'append' ? 'active' : ''}`}
                  onClick={() => setImportMode('append')}
                >
                  Append to Roster
                </button>
                <button
                  type="button"
                  className={`seg-btn ${importMode === 'replace' ? 'active' : ''}`}
                  onClick={() => setImportMode('replace')}
                >
                  Replace Roster
                </button>
              </div>
              <button type="button" className="btn btn-primary" onClick={handleApplyPaste}>
                Import Players
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
