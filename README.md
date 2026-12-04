# Regional Housing Burden in the Philippines (2013–2023) — Thesis Companion Website

Interactive research-grade companion website for a Bachelor of Science in Accounting thesis on regional housing burden across all 17 Philippine regions (2013–2023) and its co-movement with GRDP per capita, Real GRDP, and projected mid-year population.

Built in the **Manila Broadsheet** editorial style with React, TypeScript (`strict: true`, zero `any`), Vite, and modular D3 (`d3-scale`, `d3-shape`, `d3-array`, `d3-format`).

---

## Single Source of Truth

Every figure, rank, mean, delta, and Pearson *r* on the site is derived **exclusively** from `./All Data for Housing Burden.xlsx` via the offline build script `scripts/build-data.ts`.

- **Balanced 2013–2023 study window**: All four active variables cover `2013–2023` (`11 years × 17 regions = 187 observations` per variable; `n = 16` regions / `176 observations` for GRDP per capita excluding Region I). Regional Inflation was omitted as statistically insignificant in the study.
- **No browser Excel parsing**: The front-end imports only `src/data/housingData.json`.
- **Bundled geographic boundaries**: Simplified 17-region pre-NIR Philippine regional polygons are bundled locally in `src/data/phRegions17.geo.json` (sourced from `faeldon/philippines-json-maps` release `2023-4q`, MIT License, derived from NAMRIA & PSA via UN OCHA Philippines COD-AB, CC BY-IGO). Never fetched at runtime.

---

## Quick Start (Local Development)

```bash
# 1. Install dependencies
npm install

# 2. Rebuild typed JSON, DATA_NOTES.md, and cleaned CSV/JSON exports from the Excel workbook
npm run build:data

# 3. Start local dev server (http://localhost:5173)
npm run dev

# 4. Run strict TypeScript check + production Vite build
npm run build

# 5. Preview the production build locally
npm run preview
```

---

## Updating the Excel Workbook Later

If you revise `All Data for Housing Burden.xlsx`:

1. Replace `./All Data for Housing Burden.xlsx` in the project root.
2. Run `npm run build:data`.
3. Inspect the console validation report and the regenerated `DATA_NOTES.md`.
4. Run `npm run build` to confirm strict TypeScript checking and rebuild `dist/`.

The pipeline regenerates:
- `src/data/housingData.json` (front-end bundle)
- `DATA_NOTES.md` (auto-generated cell-level cross-sheet audit log & boundary provenance)
- `public/data/housing-burden-2013-2023.csv` (187 rows, 17 × 11)
- `public/data/panel-dataset-2013-2023.csv` (187 rows, 17 × 11; 4 active variables)
- `public/data/housing-burden-cleaned.json` (self-documenting JSON export)

---

## Project Structure

```text
.
├── All Data for Housing Burden.xlsx      # Authoritative source workbook
├── DATA_NOTES.md                         # Auto-generated audit log & boundary provenance
├── scripts/
│   └── build-data.ts                     # Rerunnable Excel -> JSON/CSV/DATA_NOTES pipeline
├── public/
│   ├── favicon.svg
│   ├── robots.txt
│   └── data/                             # Cleaned downloadable 2013–2023 CSV & JSON exports
├── src/
│   ├── content/
│   │   └── thesisConfig.ts               # Centralized variable definitions & thesis templates
│   ├── data/
│   │   ├── housingData.json              # Generated 2013–2023 dataset imported by the UI
│   │   └── phRegions17.geo.json          # Locally bundled 17-region pre-NIR Philippine GeoJSON
│   ├── types/
│   │   └── data.ts                       # Shared strict TypeScript types
│   ├── lib/
│   │   ├── dataset.ts                    # Typed static dataset access
│   │   ├── dataSelectors.ts              # Pure workbook-derived calculations & formatters
│   │   ├── geoProject.ts                 # Pure TypeScript Web Mercator projector + NCR inset
│   │   ├── router.ts                     # Lightweight History API router + URL query sync
│   │   └── chartExport.ts                # Standalone CSV, SVG & 2x PNG publication exporter
│   ├── components/
│   │   ├── Masthead.tsx                  # Sticky section navigation & active selection summary
│   │   ├── FigurePlate.tsx               # Broadsheet plate, Chart|Table, Download menu, Cite
│   │   ├── HeroGapLedger.tsx             # Figure 1 — National Gap Ledger & dot-strip
│   │   ├── DescriptiveFindings.tsx       # 5 scroll-triggered 2013–2023 findings
│   │   ├── PhilippineChoroplethMap.tsx   # Figure 2 — Geographic PH map (green-to-red + NCR inset)
│   │   ├── RegionExplorer.tsx            # Figure 3 — Single-region profile + 3-panel indicators
│   │   ├── CompareView.tsx               # Figure 4 — 2–4 region overlay comparison
│   │   ├── RelationshipScatterView.tsx   # Figure 5 — Bivariate scatter + annual Pearson r strip
│   │   └── MethodAndData.tsx             # Definitions, boundary license, limitations, downloads
│   └── styles/
│       ├── tokens.css                    # Manila Broadsheet palette, typography & spacing tokens
│       └── global.css                    # Layout, responsive 360px rules & @media print stylesheet
├── vercel.json                           # SPA client-side route rewrites for Vercel
├── vite.config.ts
└── tsconfig.json                         # strict: true, noImplicitAny, noUncheckedIndexedAccess
```

---

## Deploying to Vercel

This project includes `vercel.json` configured with SPA rewrites so shareable URL query strings (such as `/?year=2021&region=16&mode=delta&from=2018&to=2021`) resolve cleanly, while `/data/*` serves the downloadable CSV/JSON files directly.

1. Push `main` to GitHub (`git push origin main`).
2. Import the repository in [vercel.com](https://vercel.com) with Framework Preset `Vite`, Build Command `npm run build`, Output Directory `dist`, or deploy via `vercel --prod`.
