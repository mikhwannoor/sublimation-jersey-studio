import React, { useMemo, useState } from 'react';
import {
  BookOpen,
  Download,
  ExternalLink,
  FileCode2,
  FileImage,
  Image as ImageIcon,
  ImagePlus,
  Palette,
  Plus,
  RefreshCw,
  Sparkles,
  Trash2,
  Type,
  Unlink,
  Upload,
  X,
  ZoomIn,
  ZoomOut,
} from 'lucide-react';
import type {
  KitVariant,
  LogoAnchor,
  LogoItem,
  OrderProject,
  PanelArtwork,
  PanelFillType,
  PieceId,
  RosterPlayer,
  UnitSystem,
} from '../types';
import {
  ATHLETIC_FONT_PRESETS,
  PIECE_LABELS,
  PIECE_ORDER,
  makePanel,
} from '../data/defaults';
import {
  buildGradedPiece,
  cmToDisplay,
  formatDim,
  parseInputToCm,
} from '../engine/patternEngine';
import {
  buildFontFaceStyle,
  buildPieceInnerSvg,
  buildSinglePlayerSheetSvg,
  getSizeBracketForSize,
} from '../engine/panelSvgBuilder';
import {
  computeSmartPaletteFromSwatches,
  fetchCatalogImageAsDataUrl,
} from '../engine/catalogClient';
import { downloadSinglePlayerSvg, exportSinglePlayerPng } from '../engine/exporters';

interface Props {
  project: OrderProject;
  unit: UnitSystem;
  previewPlayerId: string;
  activeKitId: string;
  onSelectActiveKitId: (kitId: string) => void;
  onSelectPreviewPlayer: (id: string) => void;
  onOpenCatalog: () => void;
  onOpenAiExtractor: () => void;
  onChange: (updater: (prev: OrderProject) => OrderProject) => void;
  onNotify: (msg: string) => void;
}

type InspectorTab = 'panels' | 'logos' | 'lettering';

export const ArtworkLetteringView: React.FC<Props> = ({
  project,
  unit,
  previewPlayerId,
  activeKitId,
  onSelectActiveKitId,
  onSelectPreviewPlayer,
  onOpenCatalog,
  onOpenAiExtractor,
  onChange,
  onNotify,
}) => {
  const [subTab, setSubTab] = useState<InspectorTab>('panels');
  const [selectedPiece, setSelectedPiece] = useState<PieceId>('front');
  const [viewMode, setViewMode] = useState<'sheet' | PieceId>('sheet');
  const [zoom, setZoom] = useState<number>(100);
  const [exportingPng, setExportingPng] = useState(false);
  const [mappingCatalogImg, setMappingCatalogImg] = useState(false);
  const [lightboxOpen, setLightboxOpen] = useState(false);

  const activePlayer: RosterPlayer = useMemo(() => {
    return (
      project.roster.find((p) => p.id === previewPlayerId) ??
      project.roster[0] ?? {
        id: 'preview-fallback',
        number: '10',
        name: 'PREVIEW',
        sizeId: project.baseSizeId || 'M',
        kitVariantId: project.kits[0]?.id || 'kit-home',
        qty: 1,
      }
    );
  }, [project.roster, previewPlayerId, project.baseSizeId, project.kits]);

  const activeKit: KitVariant = useMemo(() => {
    return (
      project.kits.find((k) => k.id === activePlayer.kitVariantId) ?? project.kits[0]
    );
  }, [project.kits, activePlayer.kitVariantId]);

  const currentKit =
    project.kits.find((k) => k.id === activeKitId) ?? activeKit;

  // Keep editingKit synced when switching player
  const selectPlayer = (pid: string) => {
    onSelectPreviewPlayer(pid);
    const p = project.roster.find((r) => r.id === pid);
    if (p) onSelectActiveKitId(p.kitVariantId);
  };

  const updateCurrentKit = (updater: (kit: KitVariant) => KitVariant) => {
    onChange((prev) => ({
      ...prev,
      kits: prev.kits.map((k) => (k.id === currentKit.id ? updater(k) : k)),
    }));
  };

  const updatePanel = (pieceId: PieceId, patch: Partial<PanelArtwork>) => {
    updateCurrentKit((kit) => ({
      ...kit,
      panels: {
        ...kit.panels,
        [pieceId]: {
          ...kit.panels[pieceId],
          ...patch,
        },
      },
    }));
  };

  const applyColorsToAllPanels = () => {
    const src = currentKit.panels[selectedPiece];
    updateCurrentKit((kit) => {
      const nextPanels = { ...kit.panels };
      for (const pid of PIECE_ORDER) {
        nextPanels[pid] = {
          ...nextPanels[pid],
          primaryColor: src.primaryColor,
          secondaryColor: src.secondaryColor,
          accentColor: src.accentColor,
        };
      }
      return { ...kit, panels: nextPanels };
    });
    onNotify(`Applied ${PIECE_LABELS[selectedPiece]} color palette to all 5 panels.`);
  };

  const handlePanelImageUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      const dataUrl = String(reader.result || '');
      updatePanel(selectedPiece, {
        fillType: 'image',
        imageDataUrl: dataUrl,
        imageName: file.name,
      });
      onNotify(`Applied ${file.name} to ${PIECE_LABELS[selectedPiece]} panel.`);
    };
    reader.readAsDataURL(file);
  };

  const handleLogoUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      const dataUrl = String(reader.result || '');
      const newLogo: LogoItem = {
        id: `logo-${Date.now()}`,
        name: file.name.replace(/\.[^.]+$/, '').slice(0, 24),
        panel: selectedPiece,
        anchor:
          selectedPiece === 'sleeveL' || selectedPiece === 'sleeveR'
            ? 'sleeve-center'
            : 'center-chest',
        widthCm: selectedPiece === 'front' || selectedPiece === 'back' ? 14 : 7,
        youthScale: 0.85,
        offsetXCm: 0,
        offsetYCm: 0,
        opacity: 1,
        dataUrl,
      };
      updateCurrentKit((kit) => ({ ...kit, logos: [...kit.logos, newLogo] }));
      onNotify(`Added logo "${newLogo.name}" to ${PIECE_LABELS[selectedPiece]}.`);
    };
    reader.readAsDataURL(file);
  };

  const handleAddBuiltInLogo = (
    builtInId: NonNullable<LogoItem['builtInId']>,
    name: string
  ) => {
    const newLogo: LogoItem = {
      id: `logo-${Date.now()}`,
      name,
      panel: 'front',
      anchor: builtInId === 'sponsor-apex' ? 'center-chest' : 'left-chest',
      widthCm: builtInId === 'sponsor-apex' ? 22 : 8,
      youthScale: 0.85,
      offsetXCm: 0,
      offsetYCm: builtInId === 'sponsor-apex' ? 6 : 0,
      opacity: 1,
      builtInId,
    };
    updateCurrentKit((kit) => ({ ...kit, logos: [...kit.logos, newLogo] }));
    onNotify(`Added ${name} emblem.`);
  };

  const handleCustomFontUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    try {
      const ext = file.name.split('.').pop()?.toLowerCase() || 'ttf';
      const formatMap: Record<string, string> = {
        ttf: 'truetype',
        otf: 'opentype',
        woff: 'woff',
        woff2: 'woff2',
      };
      const fmt = formatMap[ext] || 'truetype';
      const fontName = `CustomJersey_${file.name.replace(/[^a-zA-Z0-9]/g, '').slice(0, 16) || 'Font'}`;
      const dataUrl = await new Promise<string>((resolve, reject) => {
        const reader = new FileReader();
        reader.onload = () => resolve(String(reader.result || ''));
        reader.onerror = () => reject(new Error('Failed to read font file.'));
        reader.readAsDataURL(file);
      });

      // Register live in browser document.fonts
      const fontFace = new FontFace(fontName, `url(${dataUrl})`);
      await fontFace.load();
      document.fonts.add(fontFace);

      onChange((prev) => ({
        ...prev,
        typography: {
          ...prev.typography,
          customFontName: fontName,
          customFontDataUrl: dataUrl,
          customFontFormat: fmt,
          fontLabel: file.name,
        },
      }));
      onNotify(`Loaded custom jersey font "${file.name}" — embedded for SVG & PDF export!`);
    } catch (err) {
      onNotify(`Font load failed: ${err instanceof Error ? err.message : 'Unsupported font'}`);
    }
  };

  const handleAddKitVariant = () => {
    const idx = project.kits.length + 1;
    const newKit: KitVariant = {
      id: `kit-${Date.now()}`,
      name: `Away Kit #${idx}`,
      badgeColor: '#DC2626',
      panels: {
        front: makePanel('solid', '#F8FAFC', '#E2E8F0', '#DC2626'),
        back: makePanel('solid', '#F8FAFC', '#E2E8F0', '#DC2626'),
        sleeveL: makePanel('solid', '#DC2626', '#991B1B', '#FFFFFF'),
        sleeveR: makePanel('solid', '#DC2626', '#991B1B', '#FFFFFF'),
        collar: makePanel('solid', '#DC2626', '#111827', '#FFFFFF'),
      },
      typographyOverride: {
        fillColor: '#111827',
        innerStrokeColor: '#FFFFFF',
        outerStrokeColor: '#DC2626',
      },
      logos: currentKit.logos.map((l) => ({ ...l, id: `${l.id}-${Date.now()}` })),
    };
    onChange((prev) => ({ ...prev, kits: [...prev.kits, newKit] }));
    onSelectActiveKitId(newKit.id);
    onNotify(`Created kit variant "${newKit.name}".`);
  };

  const handleReapplyCatalogSwatches = () => {
    const ref = currentKit.catalogDesign;
    if (!ref || ref.swatches.length === 0) return;
    const pal = computeSmartPaletteFromSwatches(ref.swatches);
    updateCurrentKit((kit) => {
      const nextPanels = { ...kit.panels };
      for (const pid of PIECE_ORDER) {
        const prevPanel = kit.panels[pid];
        nextPanels[pid] = {
          ...prevPanel,
          fillType:
            prevPanel.fillType === 'image'
              ? pid === 'front'
                ? 'chevron'
                : pid === 'back'
                ? 'gradient'
                : 'solid'
              : prevPanel.fillType,
          primaryColor:
            pid === 'collar'
              ? pal.accent
              : pid === 'sleeveL' || pid === 'sleeveR'
              ? pal.secondary
              : pal.primary,
          secondaryColor:
            pid === 'sleeveL' || pid === 'sleeveR' ? pal.primary : pal.secondary,
          accentColor: pal.accent,
        };
      }
      return {
        ...kit,
        badgeColor: pal.primary,
        panels: nextPanels,
        typographyOverride: {
          fillColor: pal.letteringFill,
          innerStrokeColor: pal.letteringInner,
          outerStrokeColor: pal.letteringOuter,
        },
      };
    });
    onNotify(`Re-applied ${ref.sku} swatches & contrast lettering to kit.`);
  };

  const handleMapCatalogMockupToPanels = async () => {
    const ref = currentKit.catalogDesign;
    if (!ref?.fullUrl) return;
    setMappingCatalogImg(true);
    try {
      const dataUrl = await fetchCatalogImageAsDataUrl(ref.fullUrl);
      updateCurrentKit((kit) => ({
        ...kit,
        panels: {
          ...kit.panels,
          front: {
            ...kit.panels.front,
            fillType: 'image',
            imageDataUrl: dataUrl,
            imageName: `${ref.sku}.webp`,
            imageScale: 105,
            imageOffsetX: 0,
            imageOffsetY: 0,
          },
          back: {
            ...kit.panels.back,
            fillType: 'image',
            imageDataUrl: dataUrl,
            imageName: `${ref.sku}.webp`,
            imageScale: 105,
            imageOffsetX: 0,
            imageOffsetY: 0,
          },
        },
      }));
      onNotify(`Mapped ${ref.sku} mockup texture onto Front & Back panels (embedded for 1:1 export).`);
    } catch (err) {
      onNotify(
        `Could not embed mockup image (check CORS on catalog): ${
          err instanceof Error ? err.message : 'Network error'
        }`
      );
    } finally {
      setMappingCatalogImg(false);
    }
  };

  // Build live graded pieces for active player (using currently edited kit so edits preview immediately!)
  const previewPlayerWithEditingKit: RosterPlayer = useMemo(
    () => ({ ...activePlayer, kitVariantId: currentKit.id }),
    [activePlayer, currentKit.id]
  );

  const gradedPieces = useMemo(
    () =>
      PIECE_ORDER.map((pid) =>
        buildGradedPiece(
          project,
          pid,
          previewPlayerWithEditingKit.sizeId,
          previewPlayerWithEditingKit.neckOverride
        )
      ),
    [project, previewPlayerWithEditingKit.sizeId, previewPlayerWithEditingKit.neckOverride]
  );

  const previewSvg = useMemo(() => {
    if (viewMode === 'sheet') {
      return buildSinglePlayerSheetSvg(project, previewPlayerWithEditingKit, gradedPieces);
    }
    const piece = gradedPieces.find((p) => p.pieceId === viewMode) ?? gradedPieces[0];
    const built = buildPieceInnerSvg({
      project,
      piece,
      player: previewPlayerWithEditingKit,
      kit: currentKit,
      uid: `zoom-${piece.pieceId}`,
      includeTechnicalLines: true,
      applyMirror: true,
    });
    const pad = 2;
    const w = piece.widthCm + pad * 2;
    const h = piece.heightCm + pad * 2;
    const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${w.toFixed(2)} ${h.toFixed(2)}">
      <defs>${buildFontFaceStyle(project)}${built.defs}</defs>
      <rect x="0" y="0" width="${w.toFixed(2)}" height="${h.toFixed(2)}" fill="#FFFFFF" />
      <g transform="translate(${pad}, ${pad})">${built.content}</g>
    </svg>`;
    return { svg, widthCm: w, heightCm: h };
  }, [project, previewPlayerWithEditingKit, gradedPieces, currentKit, viewMode]);

  const activeSizeSpec =
    project.sizes.find((s) => s.id === previewPlayerWithEditingKit.sizeId) ?? project.sizes[0];
  const activeBracket = getSizeBracketForSize(project, activeSizeSpec);
  const currentPanel = currentKit.panels[selectedPiece];

  return (
    <div className="workspace-grid wide-sidebar">
      {/* Left Inspector */}
      <aside className="inspector">
        {/* Kit Variant Selector */}
        <section className="panel-section">
          <div className="section-head">
            <h2 className="section-title">
              <Sparkles size={14} /> Kit Variant
            </h2>
            <div style={{ display: 'flex', gap: 4, flexWrap: 'wrap' }}>
              <button
                type="button"
                id="kit-extract-ai-btn"
                className="btn btn-sm btn-teal"
                title="Extract clean Front/Back/Sleeve print panels from an Illustrator .AI or .PDF file"
                onClick={onOpenAiExtractor}
              >
                <FileCode2 size={12} /> .AI Panels
              </button>
              <button
                type="button"
                id="kit-pull-catalog-btn"
                className="btn btn-sm btn-primary"
                onClick={onOpenCatalog}
              >
                <BookOpen size={12} /> Catalog
              </button>
              <button type="button" className="btn btn-sm" onClick={handleAddKitVariant} title="Add new kit variant">
                <Plus size={12} />
              </button>
            </div>
          </div>

          <div style={{ display: 'flex', gap: 6 }}>
            <select
              className="select"
              value={currentKit.id}
              onChange={(e) => onSelectActiveKitId(e.target.value)}
            >
              {project.kits.map((k) => (
                <option key={k.id} value={k.id}>
                  {k.name}
                </option>
              ))}
            </select>
            {project.kits.length > 1 && (
              <button
                type="button"
                className="btn btn-danger-ghost"
                title="Delete kit variant"
                onClick={() => {
                  const fallbackId = project.kits.find((k) => k.id !== currentKit.id)!.id;
                  onChange((prev) => ({
                    ...prev,
                    kits: prev.kits.filter((k) => k.id !== currentKit.id),
                    roster: prev.roster.map((r) =>
                      r.kitVariantId === currentKit.id ? { ...r, kitVariantId: fallbackId } : r
                    ),
                  }));
                  onSelectActiveKitId(fallbackId);
                }}
              >
                <Trash2 size={14} />
              </button>
            )}
          </div>

          <div className="field">
            <label>Kit Label</label>
            <input
              type="text"
              className="input input-sm"
              value={currentKit.name}
              onChange={(e) => updateCurrentKit((k) => ({ ...k, name: e.target.value }))}
            />
          </div>

          {/* Linked Catalog Design Reference Card */}
          {currentKit.catalogDesign && (
            <div id="catalog-design-ref-card" className="catalog-ref-card">
              <div className="catalog-ref-top">
                <button
                  type="button"
                  className="catalog-ref-thumb"
                  title="Click to inspect full-size catalog mockup"
                  onClick={() => setLightboxOpen(true)}
                >
                  <img
                    src={currentKit.catalogDesign.thumbUrl}
                    alt={currentKit.catalogDesign.sku}
                    crossOrigin="anonymous"
                  />
                </button>
                <div className="catalog-ref-info">
                  <div style={{ display: 'flex', alignItems: 'center', gap: 5, flexWrap: 'wrap' }}>
                    <span className="catalog-sku-inline mono">{currentKit.catalogDesign.sku}</span>
                    <span className="catalog-cut-tag">{currentKit.catalogDesign.cut}</span>
                  </div>
                  <div className="catalog-ref-pack">{currentKit.catalogDesign.packTitle}</div>
                  {currentKit.catalogDesign.swatches.length > 0 && (
                    <div className="swatch-row" style={{ marginTop: 4 }}>
                      {currentKit.catalogDesign.swatches.slice(0, 3).map((hex, idx) => (
                        <span
                          key={`${hex}-${idx}`}
                          className="swatch-pill mono"
                          title={`Catalog Swatch ${idx + 1}: ${hex}`}
                        >
                          <span className="swatch-dot" style={{ background: hex }} />
                          {hex}
                        </span>
                      ))}
                    </div>
                  )}
                </div>
              </div>

              <div className="catalog-ref-actions">
                <button
                  type="button"
                  id="ref-extract-ai-btn"
                  className="btn btn-sm btn-primary"
                  onClick={onOpenAiExtractor}
                  title="Load master .AI print file, strip logos/names/cutlines, and extract clean print panels"
                >
                  <FileCode2 size={11} /> Extract .AI Print Panels
                </button>
                {currentKit.catalogDesign.swatches.length > 0 && (
                  <button
                    type="button"
                    className="btn btn-sm"
                    onClick={handleReapplyCatalogSwatches}
                    title="Re-sync kit colors & contrast lettering from catalog swatches"
                  >
                    <RefreshCw size={11} /> Sync Colors
                  </button>
                )}
                <button
                  type="button"
                  id="map-catalog-mockup-btn"
                  className="btn btn-sm"
                  disabled={mappingCatalogImg}
                  onClick={handleMapCatalogMockupToPanels}
                  title="Quick preview: map mockup WebP onto Front & Back panels"
                >
                  <ImageIcon size={11} /> {mappingCatalogImg ? 'Mapping...' : 'Mockup Fill'}
                </button>
                {currentKit.catalogDesign.aiUrl ? (
                  <a
                    className="btn btn-sm btn-teal"
                    href={currentKit.catalogDesign.aiUrl}
                    target="_blank"
                    rel="noreferrer"
                    title="Open master .AI print file on Google Drive"
                  >
                    <ExternalLink size={11} /> Drive .AI
                  </a>
                ) : (
                  <a
                    className="btn btn-sm"
                    href={`${currentKit.catalogDesign.catalogBaseUrl}/?sku=${encodeURIComponent(currentKit.catalogDesign.sku)}`}
                    target="_blank"
                    rel="noreferrer"
                  >
                    <ExternalLink size={11} /> Catalog
                  </a>
                )}
                <button
                  type="button"
                  className="btn btn-danger-ghost"
                  title="Unlink catalog reference"
                  onClick={() => {
                    updateCurrentKit((kit) => ({ ...kit, catalogDesign: undefined }));
                    onNotify('Unlinked catalog design reference.');
                  }}
                >
                  <Unlink size={12} />
                </button>
              </div>
            </div>
          )}

          {/* Sub-Tab Switcher */}
          <div className="segmented full">
            <button
              type="button"
              className={`seg-btn ${subTab === 'panels' ? 'active' : ''}`}
              onClick={() => setSubTab('panels')}
            >
              <Palette size={12} style={{ verticalAlign: -2, marginRight: 4 }} />
              Panels
            </button>
            <button
              type="button"
              className={`seg-btn ${subTab === 'logos' ? 'active' : ''}`}
              onClick={() => setSubTab('logos')}
            >
              <ImagePlus size={12} style={{ verticalAlign: -2, marginRight: 4 }} />
              Logos ({currentKit.logos.length})
            </button>
            <button
              type="button"
              className={`seg-btn ${subTab === 'lettering' ? 'active' : ''}`}
              onClick={() => setSubTab('lettering')}
            >
              <Type size={12} style={{ verticalAlign: -2, marginRight: 4 }} />
              Name & #
            </button>
          </div>
        </section>

        {/* SUB-TAB 1: PANEL ARTWORK */}
        {subTab === 'panels' && (
          <section className="panel-section">
            <div className="section-head">
              <h3 className="section-title">Panel Sublimation Artwork</h3>
            </div>

            <div className="chip-group">
              {PIECE_ORDER.map((pid) => (
                <button
                  key={pid}
                  type="button"
                  className={`chip ${selectedPiece === pid ? 'active' : ''}`}
                  onClick={() => setSelectedPiece(pid)}
                >
                  {PIECE_LABELS[pid]}
                </button>
              ))}
            </div>

            <div className="field">
              <label>Fill / Graphic Pattern</label>
              <select
                className="select"
                value={currentPanel.fillType}
                onChange={(e) =>
                  updatePanel(selectedPiece, { fillType: e.target.value as PanelFillType })
                }
              >
                <option value="solid">Solid Base Color</option>
                <option value="gradient">Linear Sublimation Gradient</option>
                <option value="chevron">Athletic Chevron Graphic</option>
                <option value="stripes">Vertical / Diagonal Stripes</option>
                <option value="hoops">Horizontal Hoops</option>
                <option value="image">Custom Full-Panel Artwork (PNG/SVG)</option>
              </select>
            </div>

            <div className="field-row-3">
              <div className="field">
                <label>Primary</label>
                <div className="color-input-wrap">
                  <input
                    type="color"
                    value={currentPanel.primaryColor}
                    onChange={(e) => updatePanel(selectedPiece, { primaryColor: e.target.value })}
                  />
                  <span>{currentPanel.primaryColor}</span>
                </div>
              </div>
              <div className="field">
                <label>Secondary</label>
                <div className="color-input-wrap">
                  <input
                    type="color"
                    value={currentPanel.secondaryColor}
                    onChange={(e) => updatePanel(selectedPiece, { secondaryColor: e.target.value })}
                  />
                  <span>{currentPanel.secondaryColor}</span>
                </div>
              </div>
              <div className="field">
                <label>Accent</label>
                <div className="color-input-wrap">
                  <input
                    type="color"
                    value={currentPanel.accentColor}
                    onChange={(e) => updatePanel(selectedPiece, { accentColor: e.target.value })}
                  />
                  <span>{currentPanel.accentColor}</span>
                </div>
              </div>
            </div>

            {(currentPanel.fillType === 'gradient' || currentPanel.fillType === 'stripes') && (
              <div className="field">
                <label>
                  Angle <span>{currentPanel.gradientAngle}°</span>
                </label>
                <input
                  type="range"
                  min={0}
                  max={360}
                  value={currentPanel.gradientAngle}
                  onChange={(e) =>
                    updatePanel(selectedPiece, { gradientAngle: Number(e.target.value) })
                  }
                />
              </div>
            )}

            {(currentPanel.fillType === 'stripes' ||
              currentPanel.fillType === 'hoops' ||
              currentPanel.fillType === 'chevron') && (
              <div className="field">
                <label>
                  Band / Motif Count <span>{currentPanel.stripeCount}</span>
                </label>
                <input
                  type="range"
                  min={2}
                  max={12}
                  value={currentPanel.stripeCount}
                  onChange={(e) =>
                    updatePanel(selectedPiece, { stripeCount: Number(e.target.value) })
                  }
                />
              </div>
            )}

            <div className="field">
              <label>Upload Full-Panel Sublimation Graphic (PNG / SVG)</label>
              <label className="btn">
                <Upload size={14} />{' '}
                {currentPanel.imageName
                  ? `Replace (${currentPanel.imageName})`
                  : 'Upload Panel Artwork'}
                <input
                  type="file"
                  accept="image/png,image/jpeg,image/webp,image/svg+xml"
                  onChange={handlePanelImageUpload}
                  style={{ display: 'none' }}
                />
              </label>
            </div>

            {currentPanel.fillType === 'image' && currentPanel.imageDataUrl && (
              <div className="field-row">
                <div className="field">
                  <label>
                    Zoom <span>{currentPanel.imageScale}%</span>
                  </label>
                  <input
                    type="range"
                    min={50}
                    max={200}
                    value={currentPanel.imageScale}
                    onChange={(e) =>
                      updatePanel(selectedPiece, { imageScale: Number(e.target.value) })
                    }
                  />
                </div>
                <div className="field">
                  <label>
                    Y Offset <span>{currentPanel.imageOffsetY}cm</span>
                  </label>
                  <input
                    type="range"
                    min={-25}
                    max={25}
                    value={currentPanel.imageOffsetY}
                    onChange={(e) =>
                      updatePanel(selectedPiece, { imageOffsetY: Number(e.target.value) })
                    }
                  />
                </div>
              </div>
            )}

            <button type="button" className="btn btn-sm" onClick={applyColorsToAllPanels}>
              Apply Palette to All 5 Panels
            </button>
          </section>
        )}

        {/* SUB-TAB 2: LANDMARK-ANCHORED LOGOS */}
        {subTab === 'logos' && (
          <section className="panel-section">
            <div className="section-head">
              <h3 className="section-title">Landmark-Anchored Logos</h3>
            </div>
            <p className="section-sub">
              Logos stay at exact physical {unit} sizes anchored to garment landmarks across all
              graded sizes.
            </p>

            <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
              <label className="btn btn-primary btn-sm" style={{ flex: 1 }}>
                <ImagePlus size={13} /> Upload PNG / SVG Logo
                <input
                  type="file"
                  accept="image/png,image/svg+xml,image/webp"
                  onChange={handleLogoUpload}
                  style={{ display: 'none' }}
                />
              </label>
            </div>

            <div className="chip-group">
              <button
                type="button"
                className="chip"
                onClick={() => handleAddBuiltInLogo('aurora-crest', 'Club Crest')}
              >
                + Club Crest
              </button>
              <button
                type="button"
                className="chip"
                onClick={() => handleAddBuiltInLogo('sponsor-apex', 'Front Sponsor')}
              >
                + Sponsor
              </button>
              <button
                type="button"
                className="chip"
                onClick={() => handleAddBuiltInLogo('star-shield', 'Star Emblem')}
              >
                + Star Emblem
              </button>
              <button
                type="button"
                className="chip"
                onClick={() => handleAddBuiltInLogo('league-patch', 'League Patch')}
              >
                + Sleeve Patch
              </button>
            </div>

            {currentKit.logos.length === 0 && (
              <div className="banner banner-info">No logos on this kit yet.</div>
            )}

            {currentKit.logos.map((logo) => {
              const patchLogo = (patch: Partial<LogoItem>) => {
                updateCurrentKit((kit) => ({
                  ...kit,
                  logos: kit.logos.map((l) => (l.id === logo.id ? { ...l, ...patch } : l)),
                }));
              };
              return (
                <div
                  key={logo.id}
                  style={{
                    border: '1px solid var(--border)',
                    borderRadius: 'var(--radius-sm)',
                    padding: 9,
                    background: 'var(--bg-studio)',
                    display: 'flex',
                    flexDirection: 'column',
                    gap: 7,
                  }}
                >
                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                    <strong style={{ fontSize: 12 }}>{logo.name}</strong>
                    <button
                      type="button"
                      className="btn-danger-ghost"
                      onClick={() =>
                        updateCurrentKit((kit) => ({
                          ...kit,
                          logos: kit.logos.filter((l) => l.id !== logo.id),
                        }))
                      }
                    >
                      <Trash2 size={13} />
                    </button>
                  </div>

                  <div className="field-row">
                    <div className="field">
                      <label>Panel</label>
                      <select
                        className="select input-sm"
                        value={logo.panel}
                        onChange={(e) => patchLogo({ panel: e.target.value as PieceId })}
                      >
                        {PIECE_ORDER.map((pid) => (
                          <option key={pid} value={pid}>
                            {PIECE_LABELS[pid]}
                          </option>
                        ))}
                      </select>
                    </div>
                    <div className="field">
                      <label>Anchor Landmark</label>
                      <select
                        className="select input-sm"
                        value={logo.anchor}
                        onChange={(e) => patchLogo({ anchor: e.target.value as LogoAnchor })}
                      >
                        <option value="left-chest">Left Chest (Wearer)</option>
                        <option value="right-chest">Right Chest (Wearer)</option>
                        <option value="center-chest">Center Chest</option>
                        <option value="below-collar">Below Collar</option>
                        <option value="above-hem">Above Hem</option>
                        <option value="sleeve-center">Sleeve Center</option>
                      </select>
                    </div>
                  </div>

                  <div className="field-row-3">
                    <div className="field">
                      <label>Width ({unit})</label>
                      <input
                        type="number"
                        step={0.2}
                        className="input input-sm mono"
                        value={cmToDisplay(logo.widthCm, unit, 1)}
                        onChange={(e) => {
                          const v = Number.parseFloat(e.target.value);
                          if (isFinite(v) && v > 0.5) patchLogo({ widthCm: parseInputToCm(v, unit) });
                        }}
                      />
                    </div>
                    <div className="field">
                      <label>X Off ({unit})</label>
                      <input
                        type="number"
                        step={0.5}
                        className="input input-sm mono"
                        value={cmToDisplay(logo.offsetXCm, unit, 1)}
                        onChange={(e) => {
                          const v = Number.parseFloat(e.target.value);
                          if (isFinite(v)) patchLogo({ offsetXCm: parseInputToCm(v, unit) });
                        }}
                      />
                    </div>
                    <div className="field">
                      <label>Y Off ({unit})</label>
                      <input
                        type="number"
                        step={0.5}
                        className="input input-sm mono"
                        value={cmToDisplay(logo.offsetYCm, unit, 1)}
                        onChange={(e) => {
                          const v = Number.parseFloat(e.target.value);
                          if (isFinite(v)) patchLogo({ offsetYCm: parseInputToCm(v, unit) });
                        }}
                      />
                    </div>
                  </div>
                </div>
              );
            })}
          </section>
        )}

        {/* SUB-TAB 3: ATHLETIC NAME & NUMBERING */}
        {subTab === 'lettering' && (
          <>
            <section className="panel-section">
              <div className="section-head">
                <h3 className="section-title">Athletic Typography & Outlines</h3>
              </div>

              <div className="field">
                <label>Font Preset</label>
                <select
                  className="select"
                  value={project.typography.customFontName ? '__custom__' : project.typography.fontLabel}
                  onChange={(e) => {
                    const preset = ATHLETIC_FONT_PRESETS.find((f) => f.label === e.target.value);
                    if (!preset) return;
                    onChange((p) => ({
                      ...p,
                      typography: {
                        ...p.typography,
                        fontFamily: preset.family,
                        fontLabel: preset.label,
                        fontWeight: preset.weight,
                        letterSpacingEm: preset.letterSpacing,
                        customFontName: undefined,
                        customFontDataUrl: undefined,
                      },
                    }));
                  }}
                >
                  {project.typography.customFontName && (
                    <option value="__custom__">
                      Custom Uploaded: {project.typography.fontLabel}
                    </option>
                  )}
                  {ATHLETIC_FONT_PRESETS.map((f) => (
                    <option key={f.label} value={f.label}>
                      {f.label}
                    </option>
                  ))}
                </select>
              </div>

              <label className="btn btn-sm">
                <Upload size={13} /> Upload Custom Jersey Font (.TTF / .OTF / .WOFF)
                <input
                  type="file"
                  accept=".ttf,.otf,.woff,.woff2"
                  onChange={handleCustomFontUpload}
                  style={{ display: 'none' }}
                />
              </label>

              <div className="field-row-3">
                <div className="field">
                  <label>Fill</label>
                  <div className="color-input-wrap">
                    <input
                      type="color"
                      value={currentKit.typographyOverride.fillColor}
                      onChange={(e) =>
                        updateCurrentKit((k) => ({
                          ...k,
                          typographyOverride: { ...k.typographyOverride, fillColor: e.target.value },
                        }))
                      }
                    />
                    <span>Fill</span>
                  </div>
                </div>
                <div className="field">
                  <label>Inner</label>
                  <div className="color-input-wrap">
                    <input
                      type="color"
                      value={currentKit.typographyOverride.innerStrokeColor}
                      onChange={(e) =>
                        updateCurrentKit((k) => ({
                          ...k,
                          typographyOverride: {
                            ...k.typographyOverride,
                            innerStrokeColor: e.target.value,
                          },
                        }))
                      }
                    />
                    <span>In</span>
                  </div>
                </div>
                <div className="field">
                  <label>Outer</label>
                  <div className="color-input-wrap">
                    <input
                      type="color"
                      value={currentKit.typographyOverride.outerStrokeColor}
                      onChange={(e) =>
                        updateCurrentKit((k) => ({
                          ...k,
                          typographyOverride: {
                            ...k.typographyOverride,
                            outerStrokeColor: e.target.value,
                          },
                        }))
                      }
                    />
                    <span>Out</span>
                  </div>
                </div>
              </div>

              <div className="field-row">
                <div className="field">
                  <label>Inner Stroke (mm)</label>
                  <input
                    type="number"
                    step={0.2}
                    min={0}
                    max={8}
                    className="input mono"
                    value={project.typography.innerStrokeMm}
                    onChange={(e) => {
                      const v = Number.parseFloat(e.target.value);
                      if (isFinite(v) && v >= 0) {
                        onChange((p) => ({
                          ...p,
                          typography: { ...p.typography, innerStrokeMm: v },
                        }));
                      }
                    }}
                  />
                </div>
                <div className="field">
                  <label>Outer Stroke (mm)</label>
                  <input
                    type="number"
                    step={0.2}
                    min={0}
                    max={10}
                    className="input mono"
                    value={project.typography.outerStrokeMm}
                    onChange={(e) => {
                      const v = Number.parseFloat(e.target.value);
                      if (isFinite(v) && v >= 0) {
                        onChange((p) => ({
                          ...p,
                          typography: { ...p.typography, outerStrokeMm: v },
                        }));
                      }
                    }}
                  />
                </div>
              </div>

              <div className="field-row">
                <label className="check-row">
                  <span>Uppercase Names</span>
                  <input
                    type="checkbox"
                    checked={project.typography.uppercase}
                    onChange={(e) =>
                      onChange((p) => ({
                        ...p,
                        typography: { ...p.typography, uppercase: e.target.checked },
                      }))
                    }
                  />
                </label>
                <label className="check-row">
                  <span>Italic Speed Style</span>
                  <input
                    type="checkbox"
                    checked={project.typography.italic}
                    onChange={(e) =>
                      onChange((p) => ({
                        ...p,
                        typography: { ...p.typography, italic: e.target.checked },
                      }))
                    }
                  />
                </label>
              </div>
            </section>

            {/* Name Auto-Fit & Arch */}
            <section className="panel-section">
              <div className="section-head">
                <h3 className="section-title">Name Arch & Auto-Fit Rules</h3>
              </div>

              <div className="field-row">
                <label className="check-row">
                  <span>Back Name</span>
                  <input
                    type="checkbox"
                    checked={project.letteringLayout.showBackName}
                    onChange={(e) =>
                      onChange((p) => ({
                        ...p,
                        letteringLayout: { ...p.letteringLayout, showBackName: e.target.checked },
                      }))
                    }
                  />
                </label>
                <label className="check-row">
                  <span>Back #</span>
                  <input
                    type="checkbox"
                    checked={project.letteringLayout.showBackNumber}
                    onChange={(e) =>
                      onChange((p) => ({
                        ...p,
                        letteringLayout: { ...p.letteringLayout, showBackNumber: e.target.checked },
                      }))
                    }
                  />
                </label>
              </div>

              <div className="field-row">
                <label className="check-row">
                  <span>Front Chest #</span>
                  <input
                    type="checkbox"
                    checked={project.letteringLayout.showFrontNumber}
                    onChange={(e) =>
                      onChange((p) => ({
                        ...p,
                        letteringLayout: { ...p.letteringLayout, showFrontNumber: e.target.checked },
                      }))
                    }
                  />
                </label>
                <label className="check-row">
                  <span>Sleeve #</span>
                  <input
                    type="checkbox"
                    checked={project.letteringLayout.showSleeveNumber}
                    onChange={(e) =>
                      onChange((p) => ({
                        ...p,
                        letteringLayout: {
                          ...p.letteringLayout,
                          showSleeveNumber: e.target.checked,
                        },
                      }))
                    }
                  />
                </label>
              </div>

              <label className="check-row">
                <span>Arched / Curved Player Name</span>
                <input
                  id="arched-name-toggle"
                  type="checkbox"
                  checked={project.letteringLayout.archedName}
                  onChange={(e) =>
                    onChange((p) => ({
                      ...p,
                      letteringLayout: { ...p.letteringLayout, archedName: e.target.checked },
                    }))
                  }
                />
              </label>

              {project.letteringLayout.archedName && (
                <div className="field">
                  <label>
                    Arch Curvature <span>{project.letteringLayout.archCurve}%</span>
                  </label>
                  <input
                    type="range"
                    min={0}
                    max={80}
                    value={project.letteringLayout.archCurve}
                    onChange={(e) =>
                      onChange((p) => ({
                        ...p,
                        letteringLayout: {
                          ...p.letteringLayout,
                          archCurve: Number(e.target.value),
                        },
                      }))
                    }
                  />
                </div>
              )}

              <div className="field">
                <label>Long-Name Auto-Fit Strategy</label>
                <div className="segmented full">
                  <button
                    type="button"
                    className={`seg-btn ${project.letteringLayout.longNameFitMode === 'squeeze' ? 'active' : ''}`}
                    onClick={() =>
                      onChange((p) => ({
                        ...p,
                        letteringLayout: { ...p.letteringLayout, longNameFitMode: 'squeeze' },
                      }))
                    }
                  >
                    Horizontal Squeeze
                  </button>
                  <button
                    type="button"
                    className={`seg-btn ${project.letteringLayout.longNameFitMode === 'shrink' ? 'active' : ''}`}
                    onClick={() =>
                      onChange((p) => ({
                        ...p,
                        letteringLayout: { ...p.letteringLayout, longNameFitMode: 'shrink' },
                      }))
                    }
                  >
                    Shrink Font Size
                  </button>
                </div>
              </div>

              <div className="field">
                <label>
                  Max Name Span (% of Back Width){' '}
                  <span>{project.letteringLayout.maxNameWidthPercent}%</span>
                </label>
                <input
                  type="range"
                  min={45}
                  max={82}
                  value={project.letteringLayout.maxNameWidthPercent}
                  onChange={(e) =>
                    onChange((p) => ({
                      ...p,
                      letteringLayout: {
                        ...p.letteringLayout,
                        maxNameWidthPercent: Number(e.target.value),
                      },
                    }))
                  }
                />
              </div>

              <div className="field-row">
                <div className="field">
                  <label>Name Below Collar ({unit})</label>
                  <input
                    type="number"
                    step={0.5}
                    className="input mono"
                    value={cmToDisplay(project.letteringLayout.backNameOffsetCm, unit, 1)}
                    onChange={(e) => {
                      const v = Number.parseFloat(e.target.value);
                      if (isFinite(v)) {
                        onChange((p) => ({
                          ...p,
                          letteringLayout: {
                            ...p.letteringLayout,
                            backNameOffsetCm: parseInputToCm(v, unit),
                          },
                        }));
                      }
                    }}
                  />
                </div>
                <div className="field">
                  <label>Back # Below Collar ({unit})</label>
                  <input
                    type="number"
                    step={0.5}
                    className="input mono"
                    value={cmToDisplay(project.letteringLayout.backNumberOffsetCm, unit, 1)}
                    onChange={(e) => {
                      const v = Number.parseFloat(e.target.value);
                      if (isFinite(v)) {
                        onChange((p) => ({
                          ...p,
                          letteringLayout: {
                            ...p.letteringLayout,
                            backNumberOffsetCm: parseInputToCm(v, unit),
                          },
                        }));
                      }
                    }}
                  />
                </div>
              </div>
            </section>

            {/* Size-Bracket Heights */}
            <section className="panel-section">
              <div className="section-head">
                <h3 className="section-title">Size-Bracket Letter Heights ({unit})</h3>
              </div>

              {(
                [
                  ['youth', 'Youth (YXS–YXL)'],
                  ['adultStandard', 'Adult (XS–XL)'],
                  ['adultExtended', 'Extended (2XL–5XL)'],
                ] as const
              ).map(([bKey, label]) => {
                const rule = project.letteringLayout.brackets[bKey];
                const patchBracket = (
                  field: keyof typeof rule,
                  displayVal: string
                ) => {
                  const v = Number.parseFloat(displayVal);
                  if (!isFinite(v) || v <= 0) return;
                  onChange((p) => ({
                    ...p,
                    letteringLayout: {
                      ...p.letteringLayout,
                      brackets: {
                        ...p.letteringLayout.brackets,
                        [bKey]: {
                          ...p.letteringLayout.brackets[bKey],
                          [field]: parseInputToCm(v, unit),
                        },
                      },
                    },
                  }));
                };
                return (
                  <div
                    key={bKey}
                    style={{
                      border: '1px solid var(--border)',
                      borderRadius: 6,
                      padding: 8,
                      background: 'var(--bg-studio)',
                    }}
                  >
                    <div style={{ fontSize: 11.5, fontWeight: 700, marginBottom: 6 }}>{label}</div>
                    <div className="field-row">
                      <div className="field">
                        <label>Back #</label>
                        <input
                          type="number"
                          step={0.5}
                          className="input input-sm mono"
                          value={cmToDisplay(rule.backNumberHeightCm, unit, 1)}
                          onChange={(e) => patchBracket('backNumberHeightCm', e.target.value)}
                        />
                      </div>
                      <div className="field">
                        <label>Name H</label>
                        <input
                          type="number"
                          step={0.2}
                          className="input input-sm mono"
                          value={cmToDisplay(rule.playerNameHeightCm, unit, 1)}
                          onChange={(e) => patchBracket('playerNameHeightCm', e.target.value)}
                        />
                      </div>
                      <div className="field">
                        <label>Front #</label>
                        <input
                          type="number"
                          step={0.5}
                          className="input input-sm mono"
                          value={cmToDisplay(rule.frontNumberHeightCm, unit, 1)}
                          onChange={(e) => patchBracket('frontNumberHeightCm', e.target.value)}
                        />
                      </div>
                      <div className="field">
                        <label>Sleeve #</label>
                        <input
                          type="number"
                          step={0.5}
                          className="input input-sm mono"
                          value={cmToDisplay(rule.sleeveNumberHeightCm, unit, 1)}
                          onChange={(e) => patchBracket('sleeveNumberHeightCm', e.target.value)}
                        />
                      </div>
                    </div>
                  </div>
                );
              })}
            </section>
          </>
        )}
      </aside>

      {/* Right Stage: Live Player 5-Piece Sublimation Proof */}
      <main className="stage">
        <div className="cad-card">
          <div className="cad-toolbar">
            <div className="cad-toolbar-group">
              <span style={{ fontSize: 12, fontWeight: 700, color: 'var(--ink-secondary)' }}>
                Preview Player:
              </span>
              <select
                id="preview-player-select"
                className="select"
                style={{ width: 260, fontWeight: 600 }}
                value={activePlayer.id}
                onChange={(e) => selectPlayer(e.target.value)}
              >
                {project.roster.map((r) => (
                  <option key={r.id} value={r.id}>
                    #{r.number || '-'} {r.name || 'BLANK'} — {r.sizeId} (
                    {project.kits.find((k) => k.id === r.kitVariantId)?.name.split('—')[0].trim()})
                  </option>
                ))}
              </select>

              <div className="segmented">
                <button
                  type="button"
                  className={`seg-btn ${viewMode === 'sheet' ? 'active' : ''}`}
                  onClick={() => setViewMode('sheet')}
                >
                  All 5 Pieces
                </button>
                <button
                  type="button"
                  className={`seg-btn ${viewMode === 'front' ? 'active' : ''}`}
                  onClick={() => setViewMode('front')}
                >
                  Front
                </button>
                <button
                  type="button"
                  className={`seg-btn ${viewMode === 'back' ? 'active' : ''}`}
                  onClick={() => setViewMode('back')}
                >
                  Back
                </button>
                <button
                  type="button"
                  className={`seg-btn ${viewMode === 'sleeveL' ? 'active' : ''}`}
                  onClick={() => setViewMode('sleeveL')}
                >
                  Sleeve
                </button>
              </div>
            </div>

            <div className="cad-toolbar-group">
              <button
                type="button"
                className="btn btn-icon"
                onClick={() => setZoom((z) => Math.max(55, z - 15))}
              >
                <ZoomOut size={14} />
              </button>
              <span className="mono" style={{ fontSize: 11.5, minWidth: 36, textAlign: 'center' }}>
                {zoom}%
              </span>
              <button
                type="button"
                className="btn btn-icon"
                onClick={() => setZoom((z) => Math.min(180, z + 15))}
              >
                <ZoomIn size={14} />
              </button>

              <button
                type="button"
                className="btn btn-sm btn-primary"
                onClick={() => {
                  downloadSinglePlayerSvg(project, previewPlayerWithEditingKit);
                  onNotify(`Downloaded 1:1 SVG for #${activePlayer.number} ${activePlayer.name}`);
                }}
              >
                <Download size={13} /> 1:1 Player SVG
              </button>
              <button
                type="button"
                className="btn btn-sm"
                disabled={exportingPng}
                onClick={async () => {
                  setExportingPng(true);
                  try {
                    const res = await exportSinglePlayerPng(
                      project,
                      previewPlayerWithEditingKit,
                      200
                    );
                    onNotify(`Downloaded ${res.actualDpi} DPI PNG for #${activePlayer.number}`);
                  } finally {
                    setExportingPng(false);
                  }
                }}
              >
                <FileImage size={13} /> {exportingPng ? 'Rendering...' : '200 DPI PNG'}
              </button>
            </div>
          </div>

          <div className="cad-mat">
            <div
              className="svg-preview-frame"
              style={{
                width: `${Math.round((viewMode === 'sheet' ? 820 : 480) * (zoom / 100))}px`,
              }}
              dangerouslySetInnerHTML={{ __html: previewSvg.svg }}
            />
          </div>

          <div className="cad-footer">
            <div style={{ display: 'flex', gap: 14, flexWrap: 'wrap' }}>
              <span>
                Active Bracket ({activeSizeSpec.label}):{' '}
                <strong className="mono">
                  Back # {formatDim(activeBracket.backNumberHeightCm, unit)} · Name{' '}
                  {formatDim(activeBracket.playerNameHeightCm, unit)} · Front #{' '}
                  {formatDim(activeBracket.frontNumberHeightCm, unit)}
                </strong>
              </span>
            </div>
            <div style={{ display: 'flex', gap: 12, flexWrap: 'wrap' }}>
              <span className="legend-item">
                <span className="legend-swatch" style={{ background: '#0F766E' }} /> Sew Line
              </span>
              <span className="legend-item">
                <span
                  className="legend-swatch"
                  style={{ borderTop: '2px dashed #DC2626', background: 'transparent' }}
                />{' '}
                Cut Line
              </span>
              <span className="legend-item">
                <span
                  className="legend-swatch"
                  style={{ borderTop: '2px dotted #2563EB', background: 'transparent' }}
                />{' '}
                Print Bleed
              </span>
            </div>
          </div>
        </div>
      </main>

      {lightboxOpen && currentKit.catalogDesign && (
        <div className="modal-backdrop" onClick={() => setLightboxOpen(false)}>
          <div
            className="modal-card"
            style={{ maxWidth: 680 }}
            onClick={(e) => e.stopPropagation()}
          >
            <div className="section-head">
              <div>
                <strong className="mono">{currentKit.catalogDesign.sku}</strong> —{' '}
                {currentKit.catalogDesign.packTitle} ({currentKit.catalogDesign.cut})
              </div>
              <button
                type="button"
                className="btn btn-icon"
                onClick={() => setLightboxOpen(false)}
              >
                <X size={15} />
              </button>
            </div>
            <img
              src={currentKit.catalogDesign.fullUrl}
              alt={currentKit.catalogDesign.sku}
              crossOrigin="anonymous"
              style={{
                width: '100%',
                height: 'auto',
                borderRadius: 8,
                border: '1px solid var(--border)',
                background: '#f8fafc',
              }}
            />
          </div>
        </div>
      )}
    </div>
  );
};
