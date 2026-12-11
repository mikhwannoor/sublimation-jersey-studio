# SubliGrade Studio

A browser-based **sublimation jersey organizer** for sewing pattern size grading, heat-press shrinkage compensation, custom team names & numbering, and 1:1 physical-scale roll nesting export.

## Key Features

- **Hybrid Sewing Pattern & Grading Engine**
  - Built-in parametric short-sleeve athletic jersey blocks (**Set-in** & **Raglan** sleeves, **Crew** & **V-Neck** collars across Front, Back, Left/Right Sleeves, and dynamically calculated Collar Band circumference).
  - **Custom `.svg` / `.dxf` pattern upload** with base-width calibration and **Anchor-Zone Anatomical Grading** or Proportional scaling.
  - Editable **Youth (`YXS`–`YXL`)** & **Adult (`XS`–`5XL`)** garment grading charts with custom size creation, live `cm`/`in` toggle, and a **Stacked Grade Nest CAD Viewport**.
- **Sublimation Production Tolerances**
  - Configurable Seam Allowance, outer Print Bleed polygon offsetting, independent **X (Warp) & Y (Weft) Heat-Press Shrinkage % Compensation**, Cut/Sew/Bleed/Grainline toggles, Horizontal Mirror Flip, and Margin Piece ID Tags.
- **Artwork, Landmark Logos & Athletic Typography**
  - Multi-kit variants (e.g., Home / Away / Goalkeeper) with per-panel Solid, Gradient, Chevron, Stripes, Hoops, or uploaded full-panel PNG/SVG graphics.
  - Fixed physical-size logos anchored to garment landmarks (`Left/Right/Center Chest`, `Below Collar`, `Above Hem`, `Sleeve Center`) with Youth scaling.
  - Athletic font presets + **custom `.ttf`/`.otf`/`.woff` upload** (embedded in exported SVGs), double outline strokes, straight or arched names, long-name **Horizontal Squeeze / Shrink** auto-fit, and Youth / Adult / Extended size-bracket height rules.
- **Multi-Order Team Roster & 1:1 Print-Shop Export**
  - Multi-order project storage (`localStorage` + JSON backup/restore), inline roster editor, CSV/Excel paste & import/export, and size-tally matrix.
  - **2D MaxRects Roll Auto-Nesting** for `44"`, `60"`, `64"`, `72"`, or custom rolls with 0°/180° warp-aligned packing and utilization metrics.
  - **1:1 Physical-Scale Exports**: Nested Roll SVG, Single-Player 5-Piece SVG, Nested Roll PDF, Per-Player Multi-Page PDF, High-DPI PNG (`150`–`300 DPI`), and Printable Production Cut-Sheet & Shop QC Ticket.

## Local Development

```bash
npm install
npm run dev          # Start local dev server
npm run build        # Standard production build (dist/)
npm run build:single # Self-contained single-file HTML bundle (dist-single/index.html)
```
