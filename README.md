# Regional Housing Burden in the Philippines (2009–2023) — Thesis Companion Website

Interactive research-grade companion website for a thesis on regional housing burden across all 17 Philippine regions (2009–2023) and its co-movement with GRDP per capita, Real GRDP, regional inflation, and projected mid-year population (2013–2023).

Built in the **Manila Broadsheet** editorial style with React, TypeScript (`strict: true`, zero `any`), Vite, and modular D3 (`d3-scale`, `d3-shape`, `d3-array`, `d3-format`).

---

## Single Source of Truth

Every figure, rank, mean, delta, and Pearson *r* on the site is derived **exclusively** from `./All Data for Housing Burden.xlsx` via the offline build script `scripts/build-data.ts`.

- **No browser Excel parsing**: The front-end imports only `src/data/housingData.json`.
- **No external data or imputation**: All exclusions, anomalies, and cross-sheet rounding differences are logged automatically in `DATA_NOTES.md` and surfaced on relevant figures.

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

## Editing Your Thesis Content (One File Only)

All author-supplied thesis metadata, research questions, hypotheses, variable definitions/units, econometric regression estimates, limitations notes, citation style, and references live in a single typed file:

- **`src/content/thesisConfig.ts`**

Any field still containing `[I WILL FILL IN]` is automatically highlighted in the UI with a scholarly **Author text pending** badge so draft placeholders are never mistaken for finalized claims. Once you replace `[I WILL FILL IN]` with your text, the badge disappears automatically.

---

## Updating the Excel Workbook Later

If you revise `All Data for Housing Burden.xlsx`:

1. Replace `./All Data for Housing Burden.xlsx` in the project root.
2. Run `npm run build:data`.
3. Inspect the console validation report and the regenerated `DATA_NOTES.md`.
4. Run `npm run build` to confirm strict TypeScript checking and rebuild `dist/`.

The pipeline regenerates:
- `src/data/housingData.json` (front-end bundle)
- `DATA_NOTES.md` (auto-generated cell-level cross-sheet audit log)
- `public/data/housing-burden-2009-2023.csv` (255 rows, 17 × 15)
- `public/data/panel-dataset-2013-2023.csv` (187 rows, 17 × 11; Ilocos GRDPpc blank + raw audit column)
- `public/data/housing-burden-cleaned.json` (self-documenting JSON export)

---

## Project Structure

```text
.
├── All Data for Housing Burden.xlsx   # Authoritative source workbook
├── DATA_NOTES.md                      # Auto-generated audit log & discrepancy tables
├── scripts/
│   └── build-data.ts                  # Rerunnable Excel -> JSON/CSV/DATA_NOTES pipeline
├── public/
│   ├── favicon.svg
│   ├── robots.txt
│   └── data/                          # Cleaned downloadable CSV & JSON exports
├── src/
│   ├── content/
│   │   └── thesisConfig.ts            # Centralized author fields & regression templates
│   ├── data/
│   │   └── housingData.json           # Generated dataset imported by the UI
│   ├── types/
│   │   └── data.ts                    # Shared strict TypeScript types
│   ├── lib/
│   │   ├── dataset.ts                 # Typed static dataset access
│   │   ├── dataSelectors.ts           # Pure workbook-derived calculations & formatters
│   │   ├── router.ts                  # Lightweight History API router + URL query sync
│   │   └── chartExport.ts             # Standalone SVG & 2x PNG publication exporter
│   ├── components/
│   │   ├── Masthead.tsx               # Section navigation + global Include/Exclude NCR switch
│   │   ├── FigurePlate.tsx            # Numbered broadsheet frame, Table toggle, SVG/PNG export
│   │   ├── HeroGapLedger.tsx          # Figure 1 — National Gap Ledger & dot-strip
│   │   ├── SchematicCartogram.tsx     # Figure 2 — 17-region 4x7 tile cartogram (Level | Delta)
│   │   ├── RegionExplorer.tsx         # Figure 3 — Single-region 5-metric profile
│   │   ├── CompareView.tsx            # Figure 4 — 2–4 region overlay comparison
│   │   ├── RelationshipScatterView.tsx# Figure 5 — Bivariate scatter + annual Pearson r strip
│   │   └── DescriptiveFindings.tsx    # 6 scroll-triggered workbook-computed findings
│   └── styles/
│       ├── tokens.css                 # Manila Broadsheet palette, typography & spacing tokens
│       └── global.css                 # Layout, responsive 360px rules & @media print stylesheet
├── vercel.json                        # SPA client-side route rewrites for Vercel
├── vite.config.ts
└── tsconfig.json                      # strict: true, noImplicitAny, noUncheckedIndexedAccess
```

---

## Deploying to Vercel

This project includes `vercel.json` configured with SPA rewrites so shareable URL query strings (such as `/?year=2021&region=16&mode=delta&from=2018&to=2021`) resolve cleanly, while `/data/*` serves the downloadable CSV/JSON files directly.

### Option A — Deploy via GitHub Import (Recommended)

1. Initialize Git and push your project to a GitHub repository:
   ```bash
   git init
   git add .
   git commit -m "Initial build: Philippine Housing Burden thesis companion site"
   git branch -M main
   git remote add origin https://github.com/<your-username>/<your-repo>.git
   git push -u origin main
   ```
   *(Keep `src/data/housingData.json` and `public/data/*` committed so Vercel builds cleanly without needing to re-parse Excel on every deploy.)*
2. Sign in to [vercel.com](https://vercel.com) and click **Add New… → Project**.
3. Select your GitHub repository and click **Import**.
4. Confirm the detected build settings (Vercel detects Vite automatically):
   - **Framework Preset**: `Vite`
   - **Build Command**: `npm run build`
   - **Output Directory**: `dist`
5. Click **Deploy**. Once deployed, copy your live `https://<project>.vercel.app` URL into `thesisConfig.meta.siteUrl` in `src/content/thesisConfig.ts`, commit, and push—Vercel automatically redeploys.

### Option B — Deploy via Vercel CLI

1. Install the Vercel CLI globally (or run with `npx`):
   ```bash
   npm install -g vercel
   ```
2. Log in to your Vercel account:
   ```bash
   vercel login
   ```
3. Run a preview deployment from the project root:
   ```bash
   vercel
   ```
   Accept the default prompts (Link to project, Framework: Vite, Build Command: `npm run build`, Output Directory: `dist`).
4. Verify your preview URL across `/`, `/model`, `/methodology`, `/limitations`, `/references`, and CSV/JSON downloads, then promote to production:
   ```bash
   vercel --prod
   ```
