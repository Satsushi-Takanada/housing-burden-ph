/**
 * Shared TypeScript types for the Philippine Housing Burden thesis companion site.
 * Used by both the offline build pipeline (scripts/build-data.ts) and the React UI.
 * Strict typing is enforced across the project (no `any`).
 */

export type IslandGroup = 'Luzon' | 'Visayas' | 'Mindanao';

export type MetricKey =
  | 'housingBurden'
  | 'grdpPerCapita'
  | 'realGrdp'
  | 'inflation'
  | 'population';

export type BurdenYear =
  | 2009
  | 2010
  | 2011
  | 2012
  | 2013
  | 2014
  | 2015
  | 2016
  | 2017
  | 2018
  | 2019
  | 2020
  | 2021
  | 2022
  | 2023;

export type PanelYear =
  | 2013
  | 2014
  | 2015
  | 2016
  | 2017
  | 2018
  | 2019
  | 2020
  | 2021
  | 2022
  | 2023;

export type RegionId =
  | 1
  | 2
  | 3
  | 4
  | 5
  | 6
  | 7
  | 8
  | 9
  | 10
  | 11
  | 12
  | 13
  | 14
  | 15
  | 16
  | 17;

export interface TilePosition {
  /** 0-indexed row in the 4-column x 7-row schematic archipelago grid (visual layout only) */
  row: number;
  /** 0-indexed column in the 4-column x 7-row schematic archipelago grid (visual layout only) */
  col: number;
}

export interface RegionMeta {
  /** FIES Region ID (1-17) from the workbook `Dictionary` sheet */
  id: RegionId;
  /** Standard Philippine regional code (e.g., NCR, CAR, I, IV-A, BARMM) */
  code: string;
  /** Concise display label for compact axes and cartogram tiles */
  shortName: string;
  /** Clean canonical name normalized from the `Dictionary` sheet */
  name: string;
  /** Full designation from `Dictionary` rows 4-20 */
  officialName: string;
  islandGroup: IslandGroup;
  tile: TilePosition;
}

export interface RegionSeries {
  regionId: RegionId;
  /** 2009-2023 housing burden index (as supplied) */
  housingBurden: Record<string, number>;
  /**
   * 2013-2023 GRDP per capita (as supplied).
   * `null` for Region 1 (Ilocos Region), which is excluded from GRDP per capita
   * charts and statistics due to placeholder +1/year values (59,312 -> 59,322).
   */
  grdpPerCapita: Record<string, number | null>;
  /** Unaltered raw GRDP per capita values from workbook, retained strictly for audit display */
  grdpPerCapitaRaw: Record<string, number>;
  /** 2013-2023 Real GRDP (as supplied); includes all 17 regions */
  realGrdp: Record<string, number>;
  /** 2013-2023 Regional inflation rate (as supplied; includes NCR 2015 = -0.1) */
  inflation: Record<string, number>;
  /** 2013-2023 Projected mid-year population (persons; post-NIR 2024 Census boundaries) */
  population: Record<string, number>;
}

export interface YearAggregate {
  year: number;
  /** Unweighted simple arithmetic mean across included regions */
  simpleMean: number;
  /** Median across included regions */
  median: number;
  min: { regionId: RegionId; value: number };
  max: { regionId: RegionId; value: number };
  /** Number of regions included in this aggregate (17, 16, or 15) */
  n: number;
}

export interface MetricAggregates {
  /** Unweighted simple mean across all valid regions (n=17, or n=16 for GRDPpc excl. Ilocos) */
  allValid: YearAggregate[];
  /** Unweighted simple mean excluding NCR (n=16, or n=15 for GRDPpc excl. Ilocos & NCR) */
  exclNcr: YearAggregate[];
}

export type FlagSeverity = 'exclusion' | 'warning' | 'caution' | 'method';

export interface DataFlag {
  /** Stable identifier (flag-1 through flag-11) */
  id: string;
  /** Short badge tag rendered in charts and tables */
  badge: string;
  title: string;
  severity: FlagSeverity;
  summary: string;
  detail: string;
  affectedMetrics: MetricKey[];
  /** Empty array means all 17 regions */
  affectedRegions: RegionId[];
  /** Empty array means all years for the metric */
  affectedYears: number[];
}

export interface CellDiscrepancy {
  sheet: string;
  metric: 'housingBurden' | 'inflation';
  year: number;
  regionId: RegionId;
  regionName: string;
  sheetValue: number;
  primaryValue: number;
  difference: number;
}

export interface NirBoundaryGap {
  regionId: RegionId;
  regionName: string;
  pop2018Workbook: number;
  implied2018PopFromGrdp: number;
  pctDifference: number;
}

export interface AuditSummary {
  workbookSha256: string;
  sheetNames: string[];
  primaryCellCounts: {
    housingBurden: number;
    grdpPerCapita: number;
    realGrdp: number;
    inflation: number;
    population: number;
    total: number;
  };
  dimensionsVerified: boolean;
  /** Exact cross-sheet rounding discrepancies vs. primary tables */
  crossSheetDiscrepancies: {
    islandSheetsHousingBurden: CellDiscrepancy[];
    sheet13HousingBurden: CellDiscrepancy[];
    sheet13Inflation: CellDiscrepancy[];
    perzStatDiffCount: number;
    withRealGrdpHousingBurdenDiffCount: number;
    withRealGrdpInflationDiffCount: number;
    mainInflationDiffCount: number;
  };
  /** Corrupted `With Real GRDP` population table verification */
  corruptedRealGrdpPopulation: {
    regionsWith2017DropOver40Pct: number;
    easternVisayasEqualsZamboangaAllYears: boolean;
  };
  /** Cross-check `MINDANAO` sheet errors logged in DATA_NOTES.md */
  mindanaoSheetErrors: {
    caragaPopEqualsCarPopAllYears: boolean;
    brokenFormulaCell: string | null;
    brokenFormulaText: string | null;
  };
  /** Additional workbook audit findings logged in DATA_NOTES.md only */
  additionalAuditNotes: {
    ilocos2016NonMonotonicSequence: number[];
    bicol2020To2023PopChange: number;
    nirBoundaryGaps2018: NirBoundaryGap[];
    sheet12NirPopulationRange: { year2013: number; year2023: number };
  };
}

export interface CorrelationStat {
  metric: Exclude<MetricKey, 'housingBurden'>;
  scope: 'pooled-2013-2023' | 'year';
  year: number | null;
  rAllValid: number;
  nAllValid: number;
  rExclNcr: number;
  nExclNcr: number;
}

export interface HousingDataset {
  metadata: {
    sourceWorkbook: string;
    generatedAt: string;
    workbookSha256: string;
    defaultYear: PanelYear;
    burdenYears: BurdenYear[];
    panelYears: PanelYear[];
    regionCount: 17;
    aggregateNote: string;
  };
  regions: RegionMeta[];
  series: Record<string, RegionSeries>;
  aggregates: Record<MetricKey, MetricAggregates>;
  correlations: {
    pooled: CorrelationStat[];
    byYear: Record<string, CorrelationStat[]>;
  };
  flags: DataFlag[];
  audit: AuditSummary;
}
