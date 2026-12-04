/**
 * Rerunnable Data Build & Audit Pipeline
 * ---------------------------------------------------------------------------
 * Source of truth: `./All Data for Housing Burden.xlsx` ONLY.
 *
 * Study scope: Balanced 2013–2023 panel across all 17 Philippine regions
 * (11 years × 17 regions = 187 region-years per variable) for the 4 active
 * study variables: Housing Burden, GRDP per capita, Real GRDP, and Total Population.
 * Regional Inflation (statistically insignificant in the study) and 2009–2012
 * pre-panel Housing Burden rows are explicitly excluded and logged in DATA_NOTES.md.
 *
 * Outputs:
 *   1. `src/data/housingData.json`         (typed front-end bundle)
 *   2. `DATA_NOTES.md`                     (auto-generated audit & provenance log)
 *   3. `public/data/housing-burden-2013-2023.csv`
 *   4. `public/data/panel-dataset-2013-2023.csv`
 *   5. `public/data/housing-burden-cleaned.json`
 *
 * Run via: `npm run build:data`
 */

import { createHash } from 'node:crypto';
import { mkdir, readFile, rm, writeFile } from 'node:fs/promises';
import path from 'node:path';
import ExcelJS from 'exceljs';
import type {
  AuditSummary,
  CellDiscrepancy,
  CorrelationStat,
  DataFlag,
  HousingDataset,
  MetricAggregates,
  MetricKey,
  NirBoundaryGap,
  PanelYear,
  RegionId,
  RegionMeta,
  RegionSeries,
  YearAggregate,
} from '../src/types/data.ts';

const WORKBOOK_FILENAME = 'All Data for Housing Burden.xlsx';
const WORKBOOK_PATH = path.resolve(process.cwd(), WORKBOOK_FILENAME);
const JSON_OUT_PATH = path.resolve(process.cwd(), 'src/data/housingData.json');
const DATA_NOTES_PATH = path.resolve(process.cwd(), 'DATA_NOTES.md');
const PUBLIC_DATA_DIR = path.resolve(process.cwd(), 'public/data');

const BOUNDARY_SOURCE =
  'faeldon/philippines-json-maps (release 2023-4q, lowres country.0.001.json), derived from NAMRIA & PSA via UN OCHA Philippines COD-AB';
const BOUNDARY_LICENSE =
  'MIT License (faeldon/philippines-json-maps) / CC BY-IGO (NAMRIA & PSA via UN OCHA COD-AB)';

const PANEL_YEARS: PanelYear[] = [
  2013, 2014, 2015, 2016, 2017, 2018, 2019, 2020, 2021, 2022, 2023,
];

const REGION_IDS: RegionId[] = [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13, 14, 15, 16, 17];

const REGION_STATIC_META: Record<
  RegionId,
  Omit<RegionMeta, 'id' | 'name' | 'officialName'>
> = {
  1: { code: 'I', shortName: 'Ilocos', islandGroup: 'Luzon' },
  2: { code: 'II', shortName: 'Cagayan Valley', islandGroup: 'Luzon' },
  3: { code: 'III', shortName: 'Central Luzon', islandGroup: 'Luzon' },
  4: { code: 'IV-A', shortName: 'CALABARZON', islandGroup: 'Luzon' },
  5: { code: 'V', shortName: 'Bicol', islandGroup: 'Luzon' },
  6: { code: 'VI', shortName: 'W. Visayas', islandGroup: 'Visayas' },
  7: { code: 'VII', shortName: 'C. Visayas', islandGroup: 'Visayas' },
  8: { code: 'VIII', shortName: 'E. Visayas', islandGroup: 'Visayas' },
  9: { code: 'IX', shortName: 'Zamboanga', islandGroup: 'Mindanao' },
  10: { code: 'X', shortName: 'N. Mindanao', islandGroup: 'Mindanao' },
  11: { code: 'XI', shortName: 'Davao', islandGroup: 'Mindanao' },
  12: { code: 'XII', shortName: 'SOCCSKSARGEN', islandGroup: 'Mindanao' },
  13: { code: 'NCR', shortName: 'NCR', islandGroup: 'Luzon' },
  14: { code: 'CAR', shortName: 'CAR', islandGroup: 'Luzon' },
  15: { code: 'BARMM', shortName: 'BARMM', islandGroup: 'Mindanao' },
  16: { code: 'XIII', shortName: 'Caraga', islandGroup: 'Mindanao' },
  17: { code: 'IV-B', shortName: 'MIMAROPA', islandGroup: 'Luzon' },
};

const ISLAND_SHEET_NAME_TO_ID: Record<string, RegionId> = {
  NCR: 13,
  CAR: 14,
  'Ilocos Region': 1,
  'Cagayan Valley': 2,
  'Central Luzon': 3,
  CALABARZON: 4,
  MIMAROPA: 17,
  Bicol: 5,
  'Western Visayas': 6,
  'Central Visayas': 7,
  'Eastern Visayas': 8,
  'Zamboanga Peninsula': 9,
  'Northern Mindanao': 10,
  Davao: 11,
  SOCCSKSARGEN: 12,
  BARMM: 15,
  Caraga: 16,
};

function assertCondition(condition: boolean, message: string): asserts condition {
  if (!condition) {
    throw new Error(`[build-data] Validation failed: ${message}`);
  }
}

function getRequiredSheet(wb: ExcelJS.Workbook, name: string): ExcelJS.Worksheet {
  const sheet = wb.getWorksheet(name);
  assertCondition(sheet !== undefined, `Missing required sheet "${name}"`);
  return sheet;
}

function cellToString(val: ExcelJS.CellValue): string {
  if (val === null || val === undefined) return '';
  if (typeof val === 'string') return val.trim();
  if (typeof val === 'number' || typeof val === 'boolean') return String(val);
  if (typeof val === 'object') {
    if ('richText' in val && Array.isArray(val.richText)) {
      return val.richText.map((part) => part.text).join('').trim();
    }
    if ('result' in val && val.result !== undefined && val.result !== null) {
      return cellToString(val.result);
    }
    if ('error' in val) {
      return String(val.error);
    }
  }
  return '';
}

function cellToNumber(val: ExcelJS.CellValue, context: string): number {
  if (typeof val === 'number' && Number.isFinite(val)) {
    return val;
  }
  if (typeof val === 'object' && val !== null && 'result' in val) {
    const res = val.result;
    if (typeof res === 'number' && Number.isFinite(res)) {
      return res;
    }
  }
  throw new Error(`[build-data] Expected finite number at ${context}, got: ${JSON.stringify(val)}`);
}

function roundTo(value: number, decimals: number): number {
  const factor = 10 ** decimals;
  return Math.round(value * factor) / factor;
}

function computeMean(values: number[]): number {
  assertCondition(values.length > 0, 'Cannot compute mean of empty array');
  return values.reduce((acc, v) => acc + v, 0) / values.length;
}

function computeMedian(values: number[]): number {
  assertCondition(values.length > 0, 'Cannot compute median of empty array');
  const sorted = [...values].sort((a, b) => a - b);
  const mid = Math.floor(sorted.length / 2);
  if (sorted.length % 2 === 1) {
    const v = sorted[mid];
    assertCondition(v !== undefined, 'Unexpected undefined median element');
    return v;
  }
  const a = sorted[mid - 1];
  const b = sorted[mid];
  assertCondition(a !== undefined && b !== undefined, 'Unexpected undefined median elements');
  return (a + b) / 2;
}

function computePearson(xs: number[], ys: number[]): number {
  assertCondition(xs.length === ys.length && xs.length >= 2, 'Invalid arrays for Pearson r');
  const mx = computeMean(xs);
  const my = computeMean(ys);
  let num = 0;
  let dx2 = 0;
  let dy2 = 0;
  for (let i = 0; i < xs.length; i += 1) {
    const x = xs[i];
    const y = ys[i];
    assertCondition(x !== undefined && y !== undefined, 'Missing element in Pearson array');
    const dx = x - mx;
    const dy = y - my;
    num += dx * dy;
    dx2 += dx * dx;
    dy2 += dy * dy;
  }
  const denom = Math.sqrt(dx2 * dy2);
  assertCondition(denom > 0, 'Zero variance in Pearson correlation');
  return num / denom;
}

/**
 * Extracts a year-by-region numeric matrix from rows [startRow..endRow] and cols 2..18.
 */
function extractWideMatrix(
  sheet: ExcelJS.Worksheet,
  startRow: number,
  expectedYears: readonly PanelYear[],
  tableLabel: string
): Record<number, Record<RegionId, number>> {
  const result: Record<number, Record<RegionId, number>> = {};
  for (let idx = 0; idx < expectedYears.length; idx += 1) {
    const rowNum = startRow + idx;
    const expectedYear = expectedYears[idx];
    assertCondition(expectedYear !== undefined, `Missing expected year at index ${idx}`);
    const yearVal = cellToNumber(
      sheet.getCell(rowNum, 1).value,
      `${sheet.name}!A${rowNum} (${tableLabel})`
    );
    assertCondition(
      yearVal === expectedYear,
      `${tableLabel}: expected year ${expectedYear} at row ${rowNum}, found ${yearVal}`
    );

    const yearRow = {} as Record<RegionId, number>;
    for (const rid of REGION_IDS) {
      const colNum = rid + 1; // col B (2) = Region 1 ... col R (18) = Region 17
      const val = cellToNumber(
        sheet.getCell(rowNum, colNum).value,
        `${sheet.name}!R${rowNum}C${colNum} (${tableLabel})`
      );
      yearRow[rid] = val;
    }
    result[expectedYear] = yearRow;
  }
  return result;
}

function buildRegionsFromDictionary(dictSheet: ExcelJS.Worksheet): RegionMeta[] {
  const officialById = new Map<RegionId, string>();
  const cleanById = new Map<RegionId, string>();

  for (let r = 4; r <= 20; r += 1) {
    const rawName = cellToString(dictSheet.getCell(r, 3).value).replace(/\s+/g, ' ');
    const idNum = cellToNumber(dictSheet.getCell(r, 4).value, `Dictionary!D${r}`);
    assertCondition(
      Number.isInteger(idNum) && idNum >= 1 && idNum <= 17,
      `Invalid FIES ID ${idNum} at Dictionary!D${r}`
    );
    const normalizedOfficial = rawName.replace('Region V- Bicol', 'Region V - Bicol');
    officialById.set(idNum as RegionId, normalizedOfficial);
  }

  for (let r = 22; r <= 38; r += 1) {
    const rawName = cellToString(dictSheet.getCell(r, 3).value).replace(/\s+/g, ' ');
    const idNum = cellToNumber(dictSheet.getCell(r, 4).value, `Dictionary!D${r}`);
    assertCondition(
      Number.isInteger(idNum) && idNum >= 1 && idNum <= 17,
      `Invalid FIES ID ${idNum} at Dictionary!D${r}`
    );
    cleanById.set(idNum as RegionId, rawName);
  }

  assertCondition(officialById.size === 17, `Expected 17 official region names, got ${officialById.size}`);
  assertCondition(cleanById.size === 17, `Expected 17 canonical region names, got ${cleanById.size}`);

  return REGION_IDS.map((id) => {
    const officialName = officialById.get(id);
    const name = cleanById.get(id);
    assertCondition(officialName !== undefined && name !== undefined, `Missing Dictionary name for ID ${id}`);
    const staticMeta = REGION_STATIC_META[id];
    return {
      id,
      code: staticMeta.code,
      shortName: staticMeta.shortName,
      name,
      officialName,
      islandGroup: staticMeta.islandGroup,
    };
  });
}

function computeMetricAggregates(
  years: readonly PanelYear[],
  getValue: (year: PanelYear, rid: RegionId) => number | null
): MetricAggregates {
  const allValid: YearAggregate[] = years.map((year) => {
    const pairs: Array<{ regionId: RegionId; value: number }> = [];
    for (const rid of REGION_IDS) {
      const val = getValue(year, rid);
      if (val !== null) {
        pairs.push({ regionId: rid, value: val });
      }
    }
    assertCondition(pairs.length > 0, `No valid values for year ${year}`);
    const values = pairs.map((p) => p.value);
    let minPair = pairs[0];
    let maxPair = pairs[0];
    assertCondition(minPair !== undefined && maxPair !== undefined, 'Empty pairs');
    for (const p of pairs) {
      if (p.value < minPair.value) minPair = p;
      if (p.value > maxPair.value) maxPair = p;
    }
    return {
      year,
      simpleMean: roundTo(computeMean(values), 4),
      median: roundTo(computeMedian(values), 4),
      min: minPair,
      max: maxPair,
      n: pairs.length,
    };
  });

  return { allValid };
}

function escapeCsvField(value: string | number | null): string {
  if (value === null) return '';
  const str = String(value);
  if (str.includes(',') || str.includes('"') || str.includes('\n')) {
    return `"${str.replace(/"/g, '""')}"`;
  }
  return str;
}

function getCellFlags(metric: MetricKey | 'panel', rid: RegionId, year: PanelYear): string[] {
  const tags: string[] = [];
  if (metric === 'housingBurden' || metric === 'panel') {
    if (year === 2023) tags.push('2023_CARRY_FORWARD');
    if (rid === 1 && (year === 2020 || year === 2021)) tags.push('ILOCOS_BURDEN_REPEAT_18_19');
    if (rid === 17 && year === 2014) tags.push('MIMAROPA_2014_SPIKE');
    if ((rid === 15 || rid === 16 || rid === 17) && (year === 2016 || year === 2017)) {
      tags.push('CONSECUTIVE_IDENTICAL_BURDEN');
    }
  }
  if (metric === 'panel') {
    if (rid === 1) tags.push('ILOCOS_GRDPPC_EXCLUDED_PLACEHOLDER');
    if (rid === 6 || rid === 7) tags.push('POP_NIR_BOUNDARY_MISMATCH');
  }
  return tags;
}

function formatNumber(n: number, decimals = 2): string {
  return n.toLocaleString('en-US', {
    minimumFractionDigits: decimals,
    maximumFractionDigits: decimals,
  });
}

function generateDataNotesMarkdown(dataset: HousingDataset): string {
  const { metadata, audit, flags } = dataset;
  const lines: string[] = [];

  lines.push('# DATA_NOTES — Workbook Extraction, Boundary Provenance & Audit Log');
  lines.push('');
  lines.push('> Auto-generated by `scripts/build-data.ts` directly from `All Data for Housing Burden.xlsx`.');
  lines.push('> Do not edit by hand; rerun `npm run build:data` whenever the source workbook is updated.');
  lines.push('');
  lines.push('## 1. Provenance & Dimension Verification (2013–2023 Balanced Panel)');
  lines.push('');
  lines.push(`- **Source workbook**: \`${metadata.sourceWorkbook}\``);
  lines.push(`- **SHA-256 checksum**: \`${metadata.workbookSha256}\``);
  lines.push(`- **Build timestamp (UTC)**: \`${metadata.generatedAt}\``);
  lines.push(`- **Active study period**: **2013–2023** (11 years × 17 regions = 187 region-years per variable)`);
  lines.push(`- **Sheets inspected (${audit.sheetNames.length})**: ${audit.sheetNames.map((s) => `\`${s}\``).join(', ')}`);
  lines.push(`- **Dimensions verified**: **${audit.dimensionsVerified ? 'PASS' : 'FAIL'}**`);
  lines.push('');
  lines.push('| Active Variable | Workbook Sheet & Range | Years | Dimensions | Cell Count |');
  lines.push('| --- | --- | --- | --- | ---: |');
  lines.push(`| Housing Burden | \`With GRDP per capita\`, Table 1 (rows 7–17, cols B–R) | 2013–2023 | 17 × 11 | ${audit.primaryCellCounts.housingBurden} |`);
  lines.push(`| GRDP per capita | \`With GRDP per capita\`, Table 2 (rows 20–30, cols B–R) | 2013–2023 | 17 × 11 | ${audit.primaryCellCounts.grdpPerCapita} |`);
  lines.push(`| Real GRDP | \`With Real GRDP\`, Table 2 (rows 20–30, cols B–R) | 2013–2023 | 17 × 11 | ${audit.primaryCellCounts.realGrdp} |`);
  lines.push(`| Total Population | \`With GRDP per capita\`, rows 47–57, cols B–R | 2013–2023 | 17 × 11 | ${audit.primaryCellCounts.population} |`);
  lines.push(`| **Total Active Cells** | — | 2013–2023 | 4 × 187 | **${audit.primaryCellCounts.total}** |`);
  lines.push('');
  lines.push('- **National aggregates**: Strictly the **unweighted simple mean** across all valid regions (`n = 17`; `n = 16` for GRDP per capita excluding Region I). Never population-weighted.');
  lines.push('- **Zero external statistical imputation**: All numerical observations come solely from `All Data for Housing Burden.xlsx`.');
  lines.push('');

  lines.push('## 2. Geographic Boundary Dataset (Figure 2 Choropleth Map)');
  lines.push('');
  lines.push('- **Bundled file**: `src/data/phRegions17.geo.json` (locally bundled GeoJSON; never fetched from an external API at runtime).');
  lines.push(`- **Boundary source**: ${metadata.boundarySource}`);
  lines.push('- **Release URL**: `https://github.com/faeldon/philippines-json-maps/releases/tag/2023-4q`');
  lines.push('- **Upstream COD-AB URL**: `https://data.humdata.org/dataset/cod-ab-phl`');
  lines.push(`- **License**: ${metadata.boundaryLicense}`);
  lines.push('- **Regional alignment**: Uses the pre-NIR 17-region PSGC `2023-4q` vintage matching all 17 FIES Region IDs (`1–17`: Regions I–XIII, NCR, CAR, BARMM, MIMAROPA; Negros Occidental in Region VI, Negros Oriental and Siquijor in Region VII). PSGC `1900000000` (BARMM) maps to FIES ID `15`. Coordinates are rounded to 3 decimals (4 decimals for NCR) while retaining Mapshaper shared-border topology.');
  lines.push('');

  lines.push('## 3. Explicitly Excluded Variables, Periods, Sheets & Scratch Cells');
  lines.push('');
  lines.push('| Item | Location | Reason for Exclusion |');
  lines.push('| --- | --- | --- |');
  lines.push('| Regional Inflation (`inflation rate`) | `inflation rate` (rows 2–12), `With GRDP per capita` (rows 33–43), `With Real GRDP` (rows 33–43) | **Omitted from the website and active exports**: statistically insignificant in the study and excluded from the final four-variable specification. |');
  lines.push('| Pre-panel Housing Burden rows (2009–2012) | `With GRDP per capita`, Table 1 (rows 3–6) | **Omitted from the website and active exports**: standardized all variables to the balanced `2013–2023` study window (11 years × 17 regions = 187 observations per variable). |');
  lines.push('| Negros Island Region (`NIR`) | `Sheet12!A14:L14` (`4,420,305`–`4,868,793`), blank `With GRDP per capita!A98` | Not one of the 17 FIES regions and has no housing burden series. |');
  lines.push(`| Corrupted Population Table | \`With Real GRDP\`, rows 45–56 | Corrupted: 2017 drops by >40% (~50%) across **${audit.corruptedRealGrdpPopulation.regionsWith2017DropOver40Pct} of 17** regions, and Eastern Visayas duplicates Zamboanga Peninsula across all 11 years (**${audit.corruptedRealGrdpPopulation.easternVisayasEqualsZamboangaAllYears ? 'verified' : 'not reproduced'}**). |`);
  lines.push('| `PG` and `GEH EXP` columns | `With Real GRDP`, rows 60–71 | Undefined scratch columns omitted from active dataset. |');
  lines.push('| Population growth-rate table | `With GRDP per capita`, rows 60–78 | Undefined scratch table with duplicate headers and numeric text strings; omitted from active dataset. |');
  lines.push('| Stray annotations & scratch tables | `PerzStat format` cols R–Z, `Heatmaps 1.0` rows 26–29, empty `TOTAL POP`, rounded thousands in `Heatmap totalpop 3.0` | Cross-check / scratch artifacts only. |');
  lines.push('');

  lines.push('## 4. Active Data Quality Notes & Flags (2013–2023)');
  lines.push('');
  for (const flag of flags) {
    lines.push(`### ${flag.id.toUpperCase()} — ${flag.title} (\`${flag.badge}\`)`);
    lines.push(`- **Severity**: \`${flag.severity}\``);
    lines.push(`- **Summary**: ${flag.summary}`);
    lines.push(`- **Detail**: ${flag.detail}`);
    lines.push('');
  }

  lines.push('## 5. Additional Workbook Audit Notes');
  lines.push('');
  lines.push(
    `- **Ilocos Region 2016 non-monotonic dip**: Inside the 2015–2018 FIES window, Ilocos reverses direction (${audit.additionalAuditNotes.ilocos2016NonMonotonicSequence.join(' → ')}).`
  );
  lines.push(
    `- **Cross-check sheet \`MINDANAO\` errors**: (a) The "Caraga" population column (\`MINDANAO!G18:G28\`) contains **CAR's** population across all 11 years (**${audit.mindanaoSheetErrors.caragaPopEqualsCarPopAllYears ? 'verified' : 'no'}**); (b) cell \`${audit.mindanaoSheetErrors.brokenFormulaCell ?? 'none'}\` contains a broken formula (\`${audit.mindanaoSheetErrors.brokenFormulaText ?? 'none'}\` → \`#NAME?\`). Primary data is unaffected because \`MINDANAO\` is cross-check only.`
  );
  lines.push(
    `- **Bicol Region 2020–2023 population decline**: Bicol is the only region whose interpolated population declines after 2020 (change of **${audit.additionalAuditNotes.bicol2020To2023PopChange.toLocaleString('en-US')}** persons from 2020 to 2023).`
  );
  lines.push('- **Quantitative NIR boundary gap in 2018 Population**: Comparing implied pre-NIR 2018 population (`(Real GRDP / GRDP per capita) × 1,000`) against the post-NIR workbook Population table:');
  lines.push('');
  lines.push('| Region | Workbook 2018 Pop (Post-NIR) | Implied 2018 Pop from GRDP Ratio (Pre-NIR) | Gap (%) |');
  lines.push('| --- | ---: | ---: | ---: |');
  for (const gap of audit.additionalAuditNotes.nirBoundaryGaps2018) {
    lines.push(
      `| ${gap.regionName} (ID ${gap.regionId}) | ${Math.round(gap.pop2018Workbook).toLocaleString('en-US')} | ${Math.round(gap.implied2018PopFromGrdp).toLocaleString('en-US')} | ${gap.pctDifference.toFixed(1)}% |`
    );
  }
  lines.push('');
  lines.push(
    `*(For reference, \`Sheet12\` lists Negros Island Region separately at ${audit.additionalAuditNotes.sheet12NirPopulationRange.year2013.toLocaleString('en-US')} in 2013 through ${audit.additionalAuditNotes.sheet12NirPopulationRange.year2023.toLocaleString('en-US')} in 2023.)*`
  );
  lines.push('');

  lines.push('## 6. Cross-Sheet Consistency Audit (2013–2023 Active Variables)');
  lines.push('');
  lines.push(`- \`With Real GRDP\` Housing Burden (2013–2023) vs. primary: **${audit.crossSheetDiscrepancies.withRealGrdpHousingBurdenDiffCount}** discrepancies.`);
  lines.push(`- \`PerzStat format\` (Housing Burden, GRDP per capita, Population; 187 × 3 = 561 active cells) vs. primary: **${audit.crossSheetDiscrepancies.perzStatDiffCount}** discrepancies.`);
  lines.push(`- \`LUZON\` / \`VISAYAS\` / \`MINDANAO\` Housing Burden vs. primary: **${audit.crossSheetDiscrepancies.islandSheetsHousingBurden.length}** rounded whole-number cells across **${new Set(audit.crossSheetDiscrepancies.islandSheetsHousingBurden.map((d) => d.regionId)).size}** regions.`);
  lines.push(`- \`Sheet13\` Housing Burden vs. primary: **${audit.crossSheetDiscrepancies.sheet13HousingBurden.length}** rounded whole-number cells across **${new Set(audit.crossSheetDiscrepancies.sheet13HousingBurden.map((d) => d.regionId)).size}** regions.`);
  lines.push('');

  lines.push('### 6.1 Cell-Level Log: `LUZON` / `VISAYAS` / `MINDANAO` Housing Burden Rounding Discrepancies');
  lines.push('');
  lines.push('| Cross-Check Sheet | Year | FIES ID | Region | Sheet Value | Primary Value | Difference |');
  lines.push('| --- | ---: | ---: | --- | ---: | ---: | ---: |');
  for (const d of audit.crossSheetDiscrepancies.islandSheetsHousingBurden) {
    lines.push(
      `| \`${d.sheet}\` | ${d.year} | ${d.regionId} | ${d.regionName} | ${formatNumber(d.sheetValue, 2)} | ${formatNumber(d.primaryValue, 2)} | ${d.difference >= 0 ? '+' : ''}${d.difference.toFixed(2)} |`
    );
  }
  lines.push('');

  lines.push('### 6.2 Cell-Level Log: `Sheet13` Housing Burden Rounding Discrepancies');
  lines.push('');
  lines.push('| Sheet | Year | FIES ID | Region | Sheet13 Value | Primary Value | Difference |');
  lines.push('| --- | ---: | ---: | --- | ---: | ---: | ---: |');
  for (const d of audit.crossSheetDiscrepancies.sheet13HousingBurden) {
    lines.push(
      `| \`${d.sheet}\` | ${d.year} | ${d.regionId} | ${d.regionName} | ${formatNumber(d.sheetValue, 2)} | ${formatNumber(d.primaryValue, 2)} | ${d.difference >= 0 ? '+' : ''}${d.difference.toFixed(2)} |`
    );
  }
  lines.push('');

  return lines.join('\n');
}

async function main(): Promise<void> {
  const workbookBuffer = await readFile(WORKBOOK_PATH);
  const workbookSha256 = createHash('sha256').update(workbookBuffer).digest('hex');

  const wb = new ExcelJS.Workbook();
  await wb.xlsx.readFile(WORKBOOK_PATH);

  const sheetNames = wb.worksheets.map((ws) => ws.name);
  const dictSheet = getRequiredSheet(wb, 'Dictionary');
  const mainSheet = getRequiredSheet(wb, 'With GRDP per capita');
  const realGrdpSheet = getRequiredSheet(wb, 'With Real GRDP');
  const luzonSheet = getRequiredSheet(wb, 'LUZON');
  const visayasSheet = getRequiredSheet(wb, 'VISAYAS');
  const mindanaoSheet = getRequiredSheet(wb, 'MINDANAO');
  const perzStatSheet = getRequiredSheet(wb, 'PerzStat format');
  const sheet12 = getRequiredSheet(wb, 'Sheet12');
  const sheet13 = getRequiredSheet(wb, 'Sheet13');

  // 1. Regions from Dictionary
  const regions = buildRegionsFromDictionary(dictSheet);
  const regionNameById = new Map<RegionId, string>(regions.map((r) => [r.id, r.name]));

  // 2. Active primary tables — strictly 2013–2023 (11 years × 17 regions = 187 cells each)
  // Housing Burden rows 7..17 correspond to 2013..2023 in `With GRDP per capita` Table 1
  const hbMatrix = extractWideMatrix(mainSheet, 7, PANEL_YEARS, 'Housing Burden (2013-2023)');
  const grdpPcRawMatrix = extractWideMatrix(mainSheet, 20, PANEL_YEARS, 'GRDP per capita');
  const realGrdpMatrix = extractWideMatrix(realGrdpSheet, 20, PANEL_YEARS, 'Real GRDP');
  const popMatrix = extractWideMatrix(mainSheet, 47, PANEL_YEARS, 'Total Population');

  // Verify population values are whole integers
  for (const year of PANEL_YEARS) {
    for (const rid of REGION_IDS) {
      const popVal = popMatrix[year]?.[rid];
      assertCondition(
        popVal !== undefined && Number.isInteger(popVal),
        `Expected integer population for region ${rid} in ${year}, got ${popVal}`
      );
    }
  }

  // 3. Verify Flag 1: 2022 == 2023 across all 17 regions
  const identical22To23Count = REGION_IDS.filter(
    (rid) => hbMatrix[2022]?.[rid] === hbMatrix[2023]?.[rid]
  ).length;
  assertCondition(
    identical22To23Count === 17,
    `Expected all 17 regions identical in 2022 and 2023, found ${identical22To23Count}`
  );

  // 4. Verify Flag 2: Ilocos GRDP per capita strictly +1/yr (59,312 -> 59,322)
  const ilocosGrdpPcSeq = PANEL_YEARS.map((y) => grdpPcRawMatrix[y]?.[1] ?? NaN);
  const ilocosStepDiffs = ilocosGrdpPcSeq.slice(1).map((v, i) => v - (ilocosGrdpPcSeq[i] ?? 0));
  assertCondition(
    ilocosGrdpPcSeq[0] === 59312 &&
      ilocosGrdpPcSeq[ilocosGrdpPcSeq.length - 1] === 59322 &&
      ilocosStepDiffs.every((d) => d === 1),
    `Unexpected Ilocos GRDP per capita sequence: ${ilocosGrdpPcSeq.join(', ')}`
  );

  const ilocosRealDiffs = PANEL_YEARS.slice(1).map(
    (y, idx) => (realGrdpMatrix[y]?.[1] ?? 0) - (realGrdpMatrix[PANEL_YEARS[idx]!]?.[1] ?? 0)
  );
  assertCondition(
    ilocosRealDiffs.some((d) => Math.abs(d) > 1_000_000),
    'Ilocos Real GRDP appears unexpectedly flat'
  );

  // 5. Verify Flag 3: Ilocos 2020/2021 repeat of 2018/2019
  assertCondition(
    hbMatrix[2018]?.[1] === 93.43 &&
      hbMatrix[2020]?.[1] === 93.43 &&
      hbMatrix[2019]?.[1] === 96.55 &&
      hbMatrix[2021]?.[1] === 96.55,
    'Ilocos 2018-2021 repeat pattern check failed'
  );

  // 6. Verify Flag 4: MIMAROPA 2014 spike
  assertCondition(
    hbMatrix[2013]?.[17] === 85.45 &&
      hbMatrix[2014]?.[17] === 94.2 &&
      hbMatrix[2015]?.[17] === 83.1,
    'MIMAROPA 2014 spike check failed'
  );

  // 7. Verify Flag 5: 2016->2017 consecutive identical burden values (Caraga, MIMAROPA, BARMM)
  assertCondition(
    hbMatrix[2016]?.[16] === hbMatrix[2017]?.[16] &&
      hbMatrix[2016]?.[17] === hbMatrix[2017]?.[17] &&
      hbMatrix[2016]?.[15] === hbMatrix[2017]?.[15],
    '2016-2017 consecutive identical burden check failed'
  );

  // 8. Cross-sheet audit checks (2013–2023 active variables)
  const realHbMatrix = extractWideMatrix(realGrdpSheet, 7, PANEL_YEARS, 'Real GRDP Sheet HB (2013-2023)');

  let withRealGrdpHousingBurdenDiffCount = 0;
  for (const year of PANEL_YEARS) {
    for (const rid of REGION_IDS) {
      if (Math.abs((realHbMatrix[year]?.[rid] ?? 0) - (hbMatrix[year]?.[rid] ?? 0)) > 1e-9) {
        withRealGrdpHousingBurdenDiffCount += 1;
      }
    }
  }

  // PerzStat format cross-check (rows 4..190, active cols: B=id, C=yr, D=HB, E=GRDPpc, G=Pop)
  let perzStatDiffCount = 0;
  for (let r = 4; r <= 190; r += 1) {
    const rid = cellToNumber(perzStatSheet.getCell(r, 2).value, `PerzStat!B${r}`) as RegionId;
    const yr = cellToNumber(perzStatSheet.getCell(r, 3).value, `PerzStat!C${r}`);
    const vHb = cellToNumber(perzStatSheet.getCell(r, 4).value, `PerzStat!D${r}`);
    const vGrdp = cellToNumber(perzStatSheet.getCell(r, 5).value, `PerzStat!E${r}`);
    const vPop = cellToNumber(perzStatSheet.getCell(r, 7).value, `PerzStat!G${r}`);
    if (Math.abs(vHb - (hbMatrix[yr]?.[rid] ?? 0)) > 1e-6) perzStatDiffCount += 1;
    if (Math.abs(vGrdp - (grdpPcRawMatrix[yr]?.[rid] ?? 0)) > 1e-6) perzStatDiffCount += 1;
    if (Math.abs(vPop - (popMatrix[yr]?.[rid] ?? 0)) > 1e-6) perzStatDiffCount += 1;
  }

  // Island cross-check sheets (2013..2023 rows 4..14)
  const islandSheetsHousingBurden: CellDiscrepancy[] = [];
  const islandSpecs: Array<{ sheet: ExcelJS.Worksheet; endCol: number }> = [
    { sheet: luzonSheet, endCol: 9 },
    { sheet: visayasSheet, endCol: 4 },
    { sheet: mindanaoSheet, endCol: 7 },
  ];
  for (const spec of islandSpecs) {
    for (let c = 2; c <= spec.endCol; c += 1) {
      const header = cellToString(spec.sheet.getCell(3, c).value);
      const rid = ISLAND_SHEET_NAME_TO_ID[header];
      assertCondition(rid !== undefined, `Unmapped region header "${header}" on ${spec.sheet.name}`);
      for (let r = 4; r <= 14; r += 1) {
        const yr = cellToNumber(spec.sheet.getCell(r, 1).value, `${spec.sheet.name}!A${r}`);
        const val = cellToNumber(spec.sheet.getCell(r, c).value, `${spec.sheet.name}!R${r}C${c}`);
        const primaryVal = hbMatrix[yr]?.[rid];
        assertCondition(primaryVal !== undefined, `Missing primary HB for ${yr}/${rid}`);
        if (Math.abs(val - primaryVal) > 1e-6) {
          islandSheetsHousingBurden.push({
            sheet: spec.sheet.name,
            metric: 'housingBurden',
            year: yr,
            regionId: rid,
            regionName: regionNameById.get(rid) ?? String(rid),
            sheetValue: val,
            primaryValue: primaryVal,
            difference: roundTo(val - primaryVal, 4),
          });
        }
      }
    }
  }

  // Sheet13 cross-check (Housing Burden col C, rows 2..188)
  const sheet13HousingBurden: CellDiscrepancy[] = [];
  for (let r = 2; r <= 188; r += 1) {
    const rid = cellToNumber(sheet13.getCell(r, 1).value, `Sheet13!A${r}`) as RegionId;
    const yr = cellToNumber(sheet13.getCell(r, 2).value, `Sheet13!B${r}`);
    const vHb = cellToNumber(sheet13.getCell(r, 3).value, `Sheet13!C${r}`);
    const primaryHb = hbMatrix[yr]?.[rid];
    assertCondition(primaryHb !== undefined, `Missing primary for Sheet13 row ${r}`);
    if (Math.abs(vHb - primaryHb) > 1e-6) {
      sheet13HousingBurden.push({
        sheet: 'Sheet13',
        metric: 'housingBurden',
        year: yr,
        regionId: rid,
        regionName: regionNameById.get(rid) ?? String(rid),
        sheetValue: vHb,
        primaryValue: primaryHb,
        difference: roundTo(vHb - primaryHb, 4),
      });
    }
  }

  // Corrupted `With Real GRDP` population audit (rows 46..56)
  const corruptedPopMatrix = extractWideMatrix(realGrdpSheet, 46, PANEL_YEARS, 'Corrupted Real GRDP Pop');
  const regionsWith2017DropOver40Pct = REGION_IDS.filter((rid) => {
    const p16 = corruptedPopMatrix[2016]?.[rid] ?? 0;
    const p17 = corruptedPopMatrix[2017]?.[rid] ?? 0;
    return p16 > 0 && (p17 - p16) / p16 < -0.4;
  }).length;
  const easternVisayasEqualsZamboangaAllYears = PANEL_YEARS.every(
    (y) => corruptedPopMatrix[y]?.[8] === corruptedPopMatrix[y]?.[9]
  );

  // MINDANAO sheet Caraga=CAR pop mix-up & broken K35 formula
  const caragaPopEqualsCarPopAllYears = PANEL_YEARS.every((y, idx) => {
    const mindanaoCaragaPop = cellToNumber(
      mindanaoSheet.getCell(18 + idx, 7).value,
      `MINDANAO!G${18 + idx}`
    );
    return mindanaoCaragaPop === popMatrix[y]?.[14];
  });
  const k35Val = mindanaoSheet.getCell('K35').value;
  let brokenFormulaCell: string | null = null;
  let brokenFormulaText: string | null = null;
  if (typeof k35Val === 'object' && k35Val !== null && 'formula' in k35Val) {
    brokenFormulaCell = 'MINDANAO!K35';
    brokenFormulaText = `=${k35Val.formula}`;
  }

  // Additional audit notes
  const ilocos2016NonMonotonicSequence = [2015, 2016, 2017, 2018].map(
    (y) => hbMatrix[y]?.[1] ?? NaN
  );
  const bicol2020To2023PopChange = (popMatrix[2023]?.[5] ?? 0) - (popMatrix[2020]?.[5] ?? 0);
  const nirBoundaryGaps2018: NirBoundaryGap[] = ([6, 7] as RegionId[]).map((rid) => {
    const pop2018 = popMatrix[2018]?.[rid] ?? 0;
    const real2018 = realGrdpMatrix[2018]?.[rid] ?? 0;
    const pc2018 = grdpPcRawMatrix[2018]?.[rid] ?? 1;
    const impliedPop = (real2018 / pc2018) * 1000;
    const pctDifference = roundTo(((pop2018 - impliedPop) / impliedPop) * 100, 1);
    return {
      regionId: rid,
      regionName: regionNameById.get(rid) ?? String(rid),
      pop2018Workbook: pop2018,
      implied2018PopFromGrdp: Math.round(impliedPop),
      pctDifference,
    };
  });
  const sheet12Nir2013 = cellToNumber(sheet12.getCell(14, 2).value, 'Sheet12!B14');
  const sheet12Nir2023 = cellToNumber(sheet12.getCell(14, 12).value, 'Sheet12!L14');

  // 9. Assemble typed per-region series (2013–2023 only; 4 active variables)
  const series: Record<string, RegionSeries> = {};
  for (const rid of REGION_IDS) {
    const housingBurden: Record<string, number> = {};
    const grdpPerCapita: Record<string, number | null> = {};
    const grdpPerCapitaRaw: Record<string, number> = {};
    const realGrdp: Record<string, number> = {};
    const population: Record<string, number> = {};

    for (const y of PANEL_YEARS) {
      const yKey = String(y);
      housingBurden[yKey] = hbMatrix[y]![rid];
      const rawPc = grdpPcRawMatrix[y]![rid];
      grdpPerCapitaRaw[yKey] = rawPc;
      // Flag 2: Exclude Ilocos (FIES ID 1) from GRDP per capita charts and stats
      grdpPerCapita[yKey] = rid === 1 ? null : rawPc;
      realGrdp[yKey] = realGrdpMatrix[y]![rid];
      population[yKey] = popMatrix[y]![rid];
    }

    series[String(rid)] = {
      regionId: rid,
      housingBurden,
      grdpPerCapita,
      grdpPerCapitaRaw,
      realGrdp,
      population,
    };
  }

  // 10. Compute strictly workbook-derived unweighted simple-mean aggregates (all valid regions)
  const aggregates: Record<MetricKey, MetricAggregates> = {
    housingBurden: computeMetricAggregates(
      PANEL_YEARS,
      (y, rid) => series[String(rid)]?.housingBurden[String(y)] ?? null
    ),
    grdpPerCapita: computeMetricAggregates(
      PANEL_YEARS,
      (y, rid) => series[String(rid)]?.grdpPerCapita[String(y)] ?? null
    ),
    realGrdp: computeMetricAggregates(
      PANEL_YEARS,
      (y, rid) => series[String(rid)]?.realGrdp[String(y)] ?? null
    ),
    population: computeMetricAggregates(
      PANEL_YEARS,
      (y, rid) => series[String(rid)]?.population[String(y)] ?? null
    ),
  };

  // 11. Compute pooled (2013–2023) and annual Pearson r across all valid regions
  const covariates: Array<Exclude<MetricKey, 'housingBurden'>> = [
    'grdpPerCapita',
    'realGrdp',
    'population',
  ];

  const getMetricValue = (
    metric: Exclude<MetricKey, 'housingBurden'>,
    y: PanelYear,
    rid: RegionId
  ): number | null => {
    const reg = series[String(rid)];
    if (!reg) return null;
    if (metric === 'grdpPerCapita') return reg.grdpPerCapita[String(y)] ?? null;
    if (metric === 'realGrdp') return reg.realGrdp[String(y)] ?? null;
    return reg.population[String(y)] ?? null;
  };

  const pooledCorrelations: CorrelationStat[] = covariates.map((metric) => {
    const xs: number[] = [];
    const ys: number[] = [];
    for (const y of PANEL_YEARS) {
      for (const rid of REGION_IDS) {
        const x = getMetricValue(metric, y, rid);
        const hbVal = series[String(rid)]?.housingBurden[String(y)];
        if (x !== null && hbVal !== undefined) {
          xs.push(x);
          ys.push(hbVal);
        }
      }
    }
    return {
      metric,
      scope: 'pooled-2013-2023',
      year: null,
      r: roundTo(computePearson(xs, ys), 4),
      n: xs.length,
    };
  });

  const correlationsByYear: Record<string, CorrelationStat[]> = {};
  for (const y of PANEL_YEARS) {
    correlationsByYear[String(y)] = covariates.map((metric) => {
      const xs: number[] = [];
      const ys: number[] = [];
      for (const rid of REGION_IDS) {
        const x = getMetricValue(metric, y, rid);
        const hbVal = series[String(rid)]?.housingBurden[String(y)];
        if (x !== null && hbVal !== undefined) {
          xs.push(x);
          ys.push(hbVal);
        }
      }
      return {
        metric,
        scope: 'year',
        year: y,
        r: roundTo(computePearson(xs, ys), 4),
        n: xs.length,
      };
    });
  }

  // 12. Structured registry of active 2013–2023 data flags
  const flags: DataFlag[] = [
    {
      id: 'flag-1',
      badge: '2023 Carry-Forward',
      title: 'Identical 2022 and 2023 Housing Burden Across All 17 Regions',
      severity: 'warning',
      summary: '2023 housing burden values are identical to 2022 for all 17 regions.',
      detail:
        'Every region shows zero change between 2022 and 2023 in the primary Housing Burden table (17/17 exact matches). Both years are marked est. pending confirmation of whether 2023 was carried forward from 2022.',
      affectedMetrics: ['housingBurden'],
      affectedRegions: [],
      affectedYears: [2022, 2023],
    },
    {
      id: 'flag-2',
      badge: 'Ilocos Excluded (GRDPpc)',
      title: 'Ilocos Region GRDP per Capita Placeholder Series (+1/year)',
      severity: 'exclusion',
      summary:
        'Region I (Ilocos) GRDP per capita runs 59,312 to 59,322 (+1/year) and is excluded from GRDP per capita charts and averages.',
      detail:
        'Because strictly +1/year increments indicate placeholder entries, Ilocos is excluded from GRDP per capita charts, unweighted means (n = 16), and correlations (n = 176 pooled). Ilocos is retained in Real GRDP views, where it exhibits normal annual variation.',
      affectedMetrics: ['grdpPerCapita'],
      affectedRegions: [1],
      affectedYears: PANEL_YEARS,
    },
    {
      id: 'flag-3',
      badge: 'Ilocos 2020–21 Repeat',
      title: 'Ilocos Housing Burden Repeats 2018–2019 Values in 2020–2021',
      severity: 'warning',
      summary: 'Ilocos repeats 93.43 (2018 & 2020) and 96.55 (2019 & 2021).',
      detail:
        'Unlike other regions that rose monotonically across 2018–2021, Ilocos housing burden alternates 93.43, 96.55, 93.43, 96.55 across 2018–2021.',
      affectedMetrics: ['housingBurden'],
      affectedRegions: [1],
      affectedYears: [2018, 2019, 2020, 2021],
    },
    {
      id: 'flag-4',
      badge: 'MIMAROPA 2014 Spike',
      title: 'MIMAROPA 2014 Single-Year Housing Burden Spike',
      severity: 'warning',
      summary: 'MIMAROPA jumps to 94.20 in 2014 vs. 85.45 in 2013 and 83.10 in 2015.',
      detail:
        'This +8.75 / −11.10 reversal is the only sharp single-year spike in a non-FIES year inside 2013–2023 and is flagged as a potential data-entry anomaly.',
      affectedMetrics: ['housingBurden'],
      affectedRegions: [17],
      affectedYears: [2014],
    },
    {
      id: 'flag-5',
      badge: 'Repeated 2016–17 Values',
      title: 'Identical 2016–2017 Housing Burden Values (Caraga, MIMAROPA, BARMM)',
      severity: 'caution',
      summary:
        'Flat two-year repeats appear in 2016→2017 for Caraga (86.68), MIMAROPA (83.94), and BARMM (77.91).',
      detail:
        'Exact two-year repeats inside 2013–2023: Caraga 86.68 (2016–2017), MIMAROPA 83.94 (2016–2017), and BARMM 77.91 (2016–2017).',
      affectedMetrics: ['housingBurden'],
      affectedRegions: [15, 16, 17],
      affectedYears: [2016, 2017],
    },
    {
      id: 'flag-6',
      badge: 'NIR Boundary Mismatch',
      title: 'Post-NIR 2024 Census Boundaries in Population (Regions VI & VII)',
      severity: 'warning',
      summary:
        'Population uses post-NIR boundaries, giving Western Visayas (−40.4%) and Central Visayas (−18.6%) smaller footprints than their pre-NIR Burden & GRDP series.',
      detail:
        'Separating Negros Occidental and Negros Oriental into the Negros Island Region (excluded from the 17-region panel) reduces Western Visayas and Central Visayas population relative to the pre-NIR boundaries used by Housing Burden, GRDP, and the geographic map.',
      affectedMetrics: ['population'],
      affectedRegions: [6, 7],
      affectedYears: PANEL_YEARS,
    },
    {
      id: 'flag-7',
      badge: 'Interpolated Inter-Survey Years',
      title: 'FIES 3-Year Windows (Burden) & Census Piecewise Linearity (Population)',
      severity: 'method',
      summary:
        'Non-survey years are estimated between benchmark rounds rather than independent annual surveys.',
      detail:
        'Within 2013–2023, FIES survey years are 2015, 2018, and 2021 (solid markers); inter-survey years and 2022–2023 are marked est. (hollow markers). Population is piecewise linearly interpolated between 2015 and 2020 Census benchmarks.',
      affectedMetrics: ['housingBurden', 'population'],
      affectedRegions: [],
      affectedYears: [],
    },
    {
      id: 'flag-8',
      badge: 'Cross-Sheet Rounding Logged',
      title: 'Cross-Sheet Rounding Discrepancies Resolved in Favor of Primary Sheets',
      severity: 'method',
      summary:
        '36 rounded Housing Burden cells (LUZON/VISAYAS/MINDANAO & Sheet13) are logged; unrounded primary tables are used.',
      detail:
        'Island sheets and Sheet13 contain whole-number rounded Housing Burden entries for 2020–2023 across 10 regions (36 cells). PerzStat format matches primary tables with 0 discrepancies across all 561 active cells.',
      affectedMetrics: ['housingBurden'],
      affectedRegions: [],
      affectedYears: PANEL_YEARS,
    },
    {
      id: 'flag-9',
      badge: 'Confirmed Units',
      title: 'Confirmed Currency, Price Basis, and Units',
      severity: 'method',
      summary:
        'Real GRDP is in thousand Philippine pesos (constant 2018 prices); GRDP per capita is in Philippine pesos (current prices); Population is in persons.',
      detail:
        'Workbook Real GRDP values are stored in thousand pesos (e.g., 4,339,858,704 thousand pesos = ₱4.34 trillion) and formatted consistently across charts and tables.',
      affectedMetrics: ['grdpPerCapita', 'realGrdp', 'population'],
      affectedRegions: [],
      affectedYears: [],
    },
    {
      id: 'flag-10',
      badge: 'Unweighted Simple Mean',
      title: 'Regional Averages Are Unweighted Simple Means Across All Valid Regions',
      severity: 'method',
      summary:
        'Regional benchmarks represent the unweighted arithmetic mean of valid regions (n = 17; n = 16 for GRDP per capita excluding Ilocos).',
      detail:
        'Simple means give equal weight to each valid Philippine region and are never population-weighted.',
      affectedMetrics: ['housingBurden', 'grdpPerCapita', 'realGrdp', 'population'],
      affectedRegions: [],
      affectedYears: [],
    },
  ];

  const audit: AuditSummary = {
    workbookSha256,
    sheetNames,
    primaryCellCounts: {
      housingBurden: PANEL_YEARS.length * REGION_IDS.length,
      grdpPerCapita: PANEL_YEARS.length * REGION_IDS.length,
      realGrdp: PANEL_YEARS.length * REGION_IDS.length,
      population: PANEL_YEARS.length * REGION_IDS.length,
      total: 4 * PANEL_YEARS.length * REGION_IDS.length,
    },
    dimensionsVerified: true,
    crossSheetDiscrepancies: {
      islandSheetsHousingBurden,
      sheet13HousingBurden,
      perzStatDiffCount,
      withRealGrdpHousingBurdenDiffCount,
    },
    corruptedRealGrdpPopulation: {
      regionsWith2017DropOver40Pct,
      easternVisayasEqualsZamboangaAllYears,
    },
    mindanaoSheetErrors: {
      caragaPopEqualsCarPopAllYears,
      brokenFormulaCell,
      brokenFormulaText,
    },
    additionalAuditNotes: {
      ilocos2016NonMonotonicSequence,
      bicol2020To2023PopChange,
      nirBoundaryGaps2018,
      sheet12NirPopulationRange: {
        year2013: sheet12Nir2013,
        year2023: sheet12Nir2023,
      },
    },
  };

  const dataset: HousingDataset = {
    metadata: {
      sourceWorkbook: WORKBOOK_FILENAME,
      generatedAt: new Date().toISOString(),
      workbookSha256,
      defaultYear: 2023,
      burdenYears: PANEL_YEARS,
      panelYears: PANEL_YEARS,
      regionCount: 17,
      aggregateNote:
        'National averages are unweighted simple means across all valid regions (n = 17; n = 16 for GRDP per capita excluding Ilocos).',
      boundarySource: BOUNDARY_SOURCE,
      boundaryLicense: BOUNDARY_LICENSE,
    },
    regions,
    series,
    aggregates,
    correlations: {
      pooled: pooledCorrelations,
      byYear: correlationsByYear,
    },
    flags,
    audit,
  };

  // 13. Write src/data/housingData.json
  await mkdir(path.dirname(JSON_OUT_PATH), { recursive: true });
  await writeFile(JSON_OUT_PATH, JSON.stringify(dataset, null, 2) + '\n', 'utf8');

  // 14. Write DATA_NOTES.md
  const dataNotesMd = generateDataNotesMarkdown(dataset);
  await writeFile(DATA_NOTES_PATH, dataNotesMd, 'utf8');

  // 15. Write cleaned downloadable CSV & JSON exports to public/data/ (remove legacy 2009-2023 CSV)
  await mkdir(PUBLIC_DATA_DIR, { recursive: true });
  await rm(path.join(PUBLIC_DATA_DIR, 'housing-burden-2009-2023.csv'), { force: true });

  // 15a. Housing Burden 2013–2023 CSV (187 rows)
  const burdenCsvLines: string[] = [
    'region_id,region_code,region_name,island_group,year,housing_burden,data_flags',
  ];
  for (const reg of regions) {
    const regSeries = series[String(reg.id)]!;
    for (const y of PANEL_YEARS) {
      const val = regSeries.housingBurden[String(y)]!;
      const rowFlags = getCellFlags('housingBurden', reg.id, y).join(';');
      burdenCsvLines.push(
        [reg.id, reg.code, reg.name, reg.islandGroup, y, val.toFixed(2), rowFlags]
          .map(escapeCsvField)
          .join(',')
      );
    }
  }
  await writeFile(
    path.join(PUBLIC_DATA_DIR, 'housing-burden-2013-2023.csv'),
    burdenCsvLines.join('\n') + '\n',
    'utf8'
  );

  // 15b. Balanced Panel 2013–2023 CSV (187 rows, 4 active variables; no Regional Inflation)
  const panelCsvLines: string[] = [
    'region_id,region_code,region_name,island_group,year,housing_burden,grdp_per_capita,grdp_per_capita_raw_audit,real_grdp,total_population,data_flags',
  ];
  for (const reg of regions) {
    const regSeries = series[String(reg.id)]!;
    for (const y of PANEL_YEARS) {
      const yKey = String(y);
      const rowFlags = getCellFlags('panel', reg.id, y).join(';');
      panelCsvLines.push(
        [
          reg.id,
          reg.code,
          reg.name,
          reg.islandGroup,
          y,
          regSeries.housingBurden[yKey]!.toFixed(2),
          regSeries.grdpPerCapita[yKey] ?? null,
          regSeries.grdpPerCapitaRaw[yKey]!,
          regSeries.realGrdp[yKey]!,
          regSeries.population[yKey]!,
          rowFlags,
        ]
          .map(escapeCsvField)
          .join(',')
      );
    }
  }
  await writeFile(
    path.join(PUBLIC_DATA_DIR, 'panel-dataset-2013-2023.csv'),
    panelCsvLines.join('\n') + '\n',
    'utf8'
  );

  // 15c. Self-documenting JSON export
  const publicJsonExport = {
    metadata: dataset.metadata,
    regions: dataset.regions,
    series: dataset.series,
    aggregates: dataset.aggregates,
    correlations: dataset.correlations,
    flags: dataset.flags,
  };
  await writeFile(
    path.join(PUBLIC_DATA_DIR, 'housing-burden-cleaned.json'),
    JSON.stringify(publicJsonExport, null, 2) + '\n',
    'utf8'
  );

  console.log('=== build-data.ts validation report (2013–2023, 4 active variables) ===');
  console.log(`Source: ${WORKBOOK_FILENAME} (SHA-256: ${workbookSha256.slice(0, 16)}...)`);
  console.log(
    `Active cells verified: HB=${audit.primaryCellCounts.housingBurden} (17x11), GRDPpc=${audit.primaryCellCounts.grdpPerCapita} (17x11), RealGRDP=${audit.primaryCellCounts.realGrdp} (17x11), Pop=${audit.primaryCellCounts.population} (17x11) | Total=${audit.primaryCellCounts.total}`
  );
  console.log(
    `Cross-sheet checks: PerzStat active diffs=${perzStatDiffCount}, RealGRDP-sheet HB diffs=${withRealGrdpHousingBurdenDiffCount}`
  );
  console.log(
    `Cross-sheet rounding logged: Island sheets HB=${islandSheetsHousingBurden.length} cells, Sheet13 HB=${sheet13HousingBurden.length} cells`
  );
  console.log('Pooled 2013-2023 Pearson r with Housing Burden (all valid regions):');
  for (const c of pooledCorrelations) {
    console.log(`  ${c.metric.padEnd(14)} r=${c.r.toFixed(4)} (n=${c.n})`);
  }
  console.log('Outputs written:');
  console.log(`  - ${path.relative(process.cwd(), JSON_OUT_PATH)}`);
  console.log(`  - ${path.relative(process.cwd(), DATA_NOTES_PATH)}`);
  console.log('  - public/data/housing-burden-2013-2023.csv (187 rows)');
  console.log('  - public/data/panel-dataset-2013-2023.csv (187 rows)');
  console.log('  - public/data/housing-burden-cleaned.json');
}

main().catch((err: unknown) => {
  console.error(err);
  process.exit(1);
});
