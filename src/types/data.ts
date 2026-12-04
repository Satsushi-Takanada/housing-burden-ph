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
  | 'population';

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

/** Study period standardized to 2013–2023 across all four active variables */
export type BurdenYear = PanelYear;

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

export interface RegionMeta {
  /** FIES Region ID (1-17) from the workbook `Dictionary` sheet */
  id: RegionId;
  /** Standard Philippine regional code (e.g., NCR, CAR, I, IV-A, BARMM) */
  code: string;
  /** Concise display label for compact axes and map callouts */
  shortName: string;
  /** Clean canonical name normalized from the `Dictionary` sheet */
  name: string;
  /** Full designation from `Dictionary` rows 4-20 */
  officialName: string;
  islandGroup: IslandGroup;
}

export interface RegionSeries {
  regionId: RegionId;
  /** 2013-2023 housing burden index */
  housingBurden: Record<string, number>;
  /**
   * 2013-2023 GRDP per capita (Philippine pesos, current prices).
   * `null` for Region 1 (Ilocos Region), which is excluded from GRDP per capita
   * charts and statistics due to placeholder +1/year values (59,312 -> 59,322).
   */
  grdpPerCapita: Record<string, number | null>;
  /** Unaltered raw GRDP per capita values from workbook, retained strictly for audit display */
  grdpPerCapitaRaw: Record<string, number>;
  /** 2013-2023 Real GRDP (thousand Philippine pesos, constant 2018 prices); includes all 17 regions */
  realGrdp: Record<string, number>;
  /** 2013-2023 Projected mid-year population (persons; post-NIR 2024 Census boundaries) */
  population: Record<string, number>;
}

export interface YearAggregate {
  year: PanelYear;
  /** Unweighted simple arithmetic mean across all valid regions */
  simpleMean: number;
  /** Median across all valid regions */
  median: number;
  min: { regionId: RegionId; value: number };
  max: { regionId: RegionId; value: number };
  /** Number of regions included in this aggregate (17, or 16 for GRDP per capita excluding Ilocos) */
  n: number;
}

export interface MetricAggregates {
  /** Unweighted simple mean across all valid regions (n=17, or n=16 for GRDPpc excl. Ilocos) */
  allValid: YearAggregate[];
}

export type FlagSeverity = 'exclusion' | 'warning' | 'caution' | 'method';

export interface DataFlag {
  /** Stable identifier */
  id: string;
  /** Short tag for audit tables & notes */
  badge: string;
  title: string;
  severity: FlagSeverity;
  summary: string;
  detail: string;
  affectedMetrics: MetricKey[];
  /** Empty array means all 17 regions */
  affectedRegions: RegionId[];
  /** Empty array means all years (2013–2023) */
  affectedYears: number[];
}

export interface CellDiscrepancy {
  sheet: string;
  metric: 'housingBurden';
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
    population: number;
    total: number;
  };
  dimensionsVerified: boolean;
  /** Exact cross-sheet rounding discrepancies vs. primary tables */
  crossSheetDiscrepancies: {
    islandSheetsHousingBurden: CellDiscrepancy[];
    sheet13HousingBurden: CellDiscrepancy[];
    perzStatDiffCount: number;
    withRealGrdpHousingBurdenDiffCount: number;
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
  /** Additional workbook audit findings logged in DATA_NOTES.md */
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
  year: PanelYear | null;
  r: number;
  n: number;
}

export interface HousingDataset {
  metadata: {
    sourceWorkbook: string;
    generatedAt: string;
    workbookSha256: string;
    defaultYear: PanelYear;
    burdenYears: PanelYear[];
    panelYears: PanelYear[];
    regionCount: 17;
    aggregateNote: string;
    boundarySource: string;
    boundaryLicense: string;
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
