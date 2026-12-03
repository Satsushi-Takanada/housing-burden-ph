import { format } from 'd3-format';
import { housingDataset, getRegionMeta } from './dataset';
import type {
  BurdenYear,
  CorrelationStat,
  DataFlag,
  MetricKey,
  PanelYear,
  RegionId,
  RegionMeta,
  YearAggregate,
} from '../types/data';

export const FIES_BENCHMARK_YEARS: ReadonlySet<number> = new Set([2009, 2012, 2015, 2018, 2021]);
export const CENSUS_BENCHMARK_YEARS: ReadonlySet<number> = new Set([2015, 2020]);

/**
 * Returns true if the year is estimated / interpolated or identical carry-forward
 * rather than a confirmed survey/census benchmark year.
 */
export function isEstimatedYear(metric: MetricKey, year: number): boolean {
  if (metric === 'housingBurden') {
    return !FIES_BENCHMARK_YEARS.has(year);
  }
  if (metric === 'population') {
    return !CENSUS_BENCHMARK_YEARS.has(year);
  }
  return false;
}

export function formatYearWithEst(metric: MetricKey, year: number): string {
  return isEstimatedYear(metric, year) ? `${year} est.` : String(year);
}

/**
 * Formats pooled or single-year observation counts without conflating
 * survey benchmark years (2015, 2018, 2021 in 2013–2023) with estimated years.
 */
export function formatPanelCountLabel(
  totalObs: number,
  scope: 'pooled' | PanelYear
): string {
  if (scope !== 'pooled') {
    const status = FIES_BENCHMARK_YEARS.has(scope) ? 'survey year' : 'est. year';
    return `${totalObs} regions (${status})`;
  }
  // 2013–2023 has 11 years: 3 survey years (2015, 2018, 2021) + 8 estimated/unconfirmed years
  const regionsCount = Math.round(totalObs / 11);
  const surveyCount = regionsCount * 3;
  const estCount = totalObs - surveyCount;
  return `${totalObs} region-years (${surveyCount} survey, ${estCount} est.)`;
}

const fmtTwoDec = format(',.2f');
const fmtOneDec = format(',.1f');
const fmtInt = format(',.0f');
const fmtSignedPct = format('+.1f');
const fmtSignedPts = format('+.2f');
const fmtMillions = format('.2f');

export function formatMetricValue(metric: MetricKey, value: number | null): string {
  if (value === null) return 'n/a';
  switch (metric) {
    case 'housingBurden':
      return fmtTwoDec(value);
    case 'grdpPerCapita':
      return `₱${fmtInt(value)}`;
    case 'realGrdp': {
      // Workbook stores Real GRDP in thousand Philippine pesos (constant 2018 prices)
      const pesos = value * 1_000;
      if (pesos >= 1_000_000_000_000) {
        return `₱${fmtTwoDec(pesos / 1_000_000_000_000)}T`;
      }
      return `₱${fmtOneDec(pesos / 1_000_000_000)}B`;
    }
    case 'inflation':
      return `${fmtOneDec(value)}%`;
    case 'population':
      return `${fmtMillions(value / 1_000_000)}M`;
  }
}

export function formatAxisTick(metric: MetricKey, value: number): string {
  switch (metric) {
    case 'housingBurden':
      return fmtInt(value);
    case 'grdpPerCapita':
      return value >= 1000 ? `₱${Math.round(value / 1000)}k` : `₱${fmtInt(value)}`;
    case 'realGrdp': {
      // Workbook values are in thousand pesos -> convert to ₱B / ₱T
      const pesos = value * 1_000;
      if (pesos >= 1_000_000_000_000) {
        const t = pesos / 1_000_000_000_000;
        return Number.isInteger(Number(t.toFixed(1))) ? `₱${Math.round(t)}T` : `₱${fmtOneDec(t)}T`;
      }
      return `₱${Math.round(pesos / 1_000_000_000)}B`;
    }
    case 'inflation':
      return `${fmtOneDec(value)}%`;
    case 'population': {
      const m = value / 1_000_000;
      return Number.isInteger(Number(m.toFixed(1))) ? `${Math.round(m)}M` : `${fmtOneDec(m)}M`;
    }
  }
}

/**
 * Single centralized helper for displaying region labels without duplicating
 * regions whose code equals their short/full name (e.g., NCR, CAR, BARMM).
 */
export function formatRegionLabel(
  region: RegionMeta,
  variant: 'short' | 'chip' | 'tableHeader' | 'full' = 'short'
): string {
  const sameShort = region.code.trim().toLowerCase() === region.shortName.trim().toLowerCase();
  const sameFull = region.code.trim().toLowerCase() === region.name.trim().toLowerCase();

  switch (variant) {
    case 'chip':
      return sameShort ? region.code : `${region.code} ${region.shortName}`;
    case 'short':
      return sameShort ? region.code : `${region.code} · ${region.shortName}`;
    case 'tableHeader':
      return sameShort ? region.code : `${region.code} (${region.shortName})`;
    case 'full':
      return sameFull ? region.name : `${region.name} (${region.code})`;
  }
}

/** Map-consistent regional display order grouped by island (Luzon, Visayas, Mindanao). */
export const MAP_ORDERED_REGION_IDS: Readonly<Record<'Luzon' | 'Visayas' | 'Mindanao', readonly RegionId[]>> = {
  Luzon: [1, 14, 2, 3, 13, 4, 17, 5],
  Visayas: [6, 7, 8],
  Mindanao: [9, 10, 16, 15, 12, 11],
};

export function formatExactTableValue(metric: MetricKey, value: number | null): string {
  if (value === null) return 'n/a';
  switch (metric) {
    case 'housingBurden':
      return fmtTwoDec(value);
    case 'grdpPerCapita':
      return `₱${fmtInt(value)}`;
    case 'realGrdp':
      return `₱${fmtInt(value)}`;
    case 'inflation':
      return `${fmtOneDec(value)}%`;
    case 'population':
      return fmtInt(value);
  }
}

export function formatSignedDeltaPct(pct: number): string {
  if (Math.abs(pct) < 0.05) return '0.0%';
  return `${fmtSignedPct(pct)}%`;
}

export function formatSignedDeltaPts(pts: number): string {
  if (Math.abs(pts) < 0.005) return '0.00';
  return fmtSignedPts(pts);
}

export function formatCorrelationR(r: number): string {
  const sign = r > 0.0005 ? '+' : r < -0.0005 ? '−' : '';
  return `${sign}${Math.abs(r).toFixed(2)}`;
}

export function getMetricYears(metric: MetricKey): readonly number[] {
  return metric === 'housingBurden'
    ? housingDataset.metadata.burdenYears
    : housingDataset.metadata.panelYears;
}

export function getMetricValue(
  metric: MetricKey,
  regionId: RegionId,
  year: number
): number | null {
  const series = housingDataset.series[String(regionId)];
  if (!series) return null;
  const key = String(year);
  switch (metric) {
    case 'housingBurden':
      return series.housingBurden[key] ?? null;
    case 'grdpPerCapita':
      return series.grdpPerCapita[key] ?? null;
    case 'realGrdp':
      return series.realGrdp[key] ?? null;
    case 'inflation':
      return series.inflation[key] ?? null;
    case 'population':
      return series.population[key] ?? null;
  }
}

export function getMetricAggregate(
  metric: MetricKey,
  year: number,
  excludeNcr: boolean
): YearAggregate {
  const list = excludeNcr
    ? housingDataset.aggregates[metric].exclNcr
    : housingDataset.aggregates[metric].allValid;
  const agg = list.find((a) => a.year === year);
  if (!agg) {
    throw new Error(`Missing aggregate for ${metric} year ${year}`);
  }
  return agg;
}

export function getBurdenValue(regionId: RegionId, year: BurdenYear): number {
  const val = getMetricValue('housingBurden', regionId, year);
  if (val === null) {
    throw new Error(`Missing housing burden for region ${regionId}, year ${year}`);
  }
  return val;
}

export function getBurdenAggregate(year: BurdenYear, excludeNcr: boolean): YearAggregate {
  return getMetricAggregate('housingBurden', year, excludeNcr);
}

export interface RankedRegionRow {
  region: RegionMeta;
  value: number;
  rank: number | null;
  excludedByToggle: boolean;
  diffFromMean: number;
  pctFromMean: number;
  flags: DataFlag[];
}

export function getRankedBurdenForYear(
  year: BurdenYear,
  excludeNcr: boolean
): {
  rows: RankedRegionRow[];
  aggregate: YearAggregate;
} {
  const aggregate = getBurdenAggregate(year, excludeNcr);
  const activeRegions = housingDataset.regions.filter((r) => !(excludeNcr && r.id === 13));
  const sortedActive = [...activeRegions].sort(
    (a, b) => getBurdenValue(b.id, year) - getBurdenValue(a.id, year)
  );
  const rankMap = new Map<RegionId, number>();
  sortedActive.forEach((r, idx) => {
    rankMap.set(r.id, idx + 1);
  });

  const rows: RankedRegionRow[] = housingDataset.regions.map((region) => {
    const value = getBurdenValue(region.id, year);
    const excludedByToggle = excludeNcr && region.id === 13;
    const diffFromMean = value - aggregate.simpleMean;
    const pctFromMean = (diffFromMean / aggregate.simpleMean) * 100;
    return {
      region,
      value,
      rank: excludedByToggle ? null : (rankMap.get(region.id) ?? null),
      excludedByToggle,
      diffFromMean,
      pctFromMean,
      flags: getActiveFlagsForCell('housingBurden', region.id, year),
    };
  });

  rows.sort((a, b) => {
    if (a.excludedByToggle !== b.excludedByToggle) return a.excludedByToggle ? 1 : -1;
    return b.value - a.value;
  });

  return { rows, aggregate };
}

export interface RegionDeltaRow {
  region: RegionMeta;
  fromValue: number;
  toValue: number;
  deltaPts: number;
  deltaPct: number;
  rank: number | null;
  excludedByToggle: boolean;
  flags: DataFlag[];
}

export function getBurdenDeltaRows(
  fromYear: BurdenYear,
  toYear: BurdenYear,
  excludeNcr: boolean
): {
  rows: RegionDeltaRow[];
  meanFrom: number;
  meanTo: number;
  meanDeltaPts: number;
  meanDeltaPct: number;
  maxAbsPct: number;
  maxAbsPts: number;
} {
  const aggFrom = getBurdenAggregate(fromYear, excludeNcr);
  const aggTo = getBurdenAggregate(toYear, excludeNcr);
  const meanDeltaPts = aggTo.simpleMean - aggFrom.simpleMean;
  const meanDeltaPct = (meanDeltaPts / aggFrom.simpleMean) * 100;

  const baseRows = housingDataset.regions.map((region) => {
    const fromValue = getBurdenValue(region.id, fromYear);
    const toValue = getBurdenValue(region.id, toYear);
    const deltaPts = toValue - fromValue;
    const deltaPct = (deltaPts / fromValue) * 100;
    const excludedByToggle = excludeNcr && region.id === 13;
    const flags = getActiveFlagsForSpan('housingBurden', region.id, fromYear, toYear);
    return {
      region,
      fromValue,
      toValue,
      deltaPts,
      deltaPct,
      rank: null as number | null,
      excludedByToggle,
      flags,
    };
  });

  const active = baseRows.filter((r) => !r.excludedByToggle);
  const sortedByPct = [...active].sort((a, b) => b.deltaPct - a.deltaPct);
  const rankMap = new Map<RegionId, number>();
  sortedByPct.forEach((r, idx) => rankMap.set(r.region.id, idx + 1));

  const rows: RegionDeltaRow[] = baseRows.map((r) => ({
    ...r,
    rank: r.excludedByToggle ? null : (rankMap.get(r.region.id) ?? null),
  }));

  rows.sort((a, b) => {
    if (a.excludedByToggle !== b.excludedByToggle) return a.excludedByToggle ? 1 : -1;
    return b.deltaPct - a.deltaPct;
  });

  const maxAbsPct = Math.max(5, ...active.map((r) => Math.abs(r.deltaPct)));
  const maxAbsPts = Math.max(2, ...active.map((r) => Math.abs(r.deltaPts)));

  return {
    rows,
    meanFrom: aggFrom.simpleMean,
    meanTo: aggTo.simpleMean,
    meanDeltaPts,
    meanDeltaPct,
    maxAbsPct,
    maxAbsPts,
  };
}

export function getActiveFlagsForCell(
  metric: MetricKey,
  regionId: RegionId,
  year: number
): DataFlag[] {
  return housingDataset.flags.filter((f) => {
    if (f.severity === 'method') return false;
    if (!f.affectedMetrics.includes(metric)) return false;
    const regionMatch = f.affectedRegions.length === 0 || f.affectedRegions.includes(regionId);
    const yearMatch = f.affectedYears.length === 0 || f.affectedYears.includes(year);
    if (f.id === 'flag-1' && year !== 2023) return false;
    if (f.id === 'flag-3' && year !== 2020 && year !== 2021) return false;
    if (f.id === 'flag-5') {
      const isCaragaRepeat =
        regionId === 16 && (year === 2011 || year === 2012 || year === 2016 || year === 2017);
      const isMimaropaRepeat =
        regionId === 17 && (year === 2011 || year === 2012 || year === 2016 || year === 2017);
      const isBarmmRepeat = regionId === 15 && (year === 2016 || year === 2017);
      return isCaragaRepeat || isMimaropaRepeat || isBarmmRepeat;
    }
    return regionMatch && yearMatch;
  });
}

export function getActiveFlagsForSpan(
  metric: MetricKey,
  regionId: RegionId,
  fromYear: number,
  toYear: number
): DataFlag[] {
  const combined = [
    ...getActiveFlagsForCell(metric, regionId, fromYear),
    ...getActiveFlagsForCell(metric, regionId, toYear),
  ];
  const seen = new Set<string>();
  return combined.filter((f) => {
    if (seen.has(f.id)) return false;
    seen.add(f.id);
    return true;
  });
}

export function getFlagsForYearOverview(year: BurdenYear): DataFlag[] {
  const ids = new Set<string>();
  const out: DataFlag[] = [];
  for (const reg of housingDataset.regions) {
    for (const f of getActiveFlagsForCell('housingBurden', reg.id, year)) {
      if (!ids.has(f.id)) {
        ids.add(f.id);
        out.push(f);
      }
    }
  }
  return out;
}

export function getBurdenDomain(excludeNcr: boolean): [number, number] {
  const values: number[] = [];
  for (const reg of housingDataset.regions) {
    if (excludeNcr && reg.id === 13) continue;
    for (const year of housingDataset.metadata.burdenYears) {
      values.push(getBurdenValue(reg.id, year));
    }
  }
  const minVal = Math.min(...values);
  const maxVal = Math.max(...values);
  return [Math.floor(minVal / 5) * 5, Math.ceil(maxVal / 5) * 5];
}

export function getRegionBurdenTrajectory(
  regionId: RegionId
): Array<{ year: BurdenYear; value: number; meanAll: number; meanExclNcr: number }> {
  return housingDataset.metadata.burdenYears.map((year) => ({
    year,
    value: getBurdenValue(regionId, year),
    meanAll: getBurdenAggregate(year, false).simpleMean,
    meanExclNcr: getBurdenAggregate(year, true).simpleMean,
  }));
}

export interface ExplorerPoint {
  year: number;
  value: number | null;
  simpleMean: number;
  meanN: number;
  flags: DataFlag[];
}

export function getRegionMetricSeries(
  regionId: RegionId,
  metric: MetricKey,
  excludeNcr: boolean
): ExplorerPoint[] {
  const years = getMetricYears(metric);
  return years.map((year) => {
    const agg = getMetricAggregate(metric, year, excludeNcr);
    return {
      year,
      value: getMetricValue(metric, regionId, year),
      simpleMean: agg.simpleMean,
      meanN: agg.n,
      flags: getActiveFlagsForCell(metric, regionId, year),
    };
  });
}

export interface ScatterObservation {
  key: string;
  region: RegionMeta;
  year: PanelYear;
  x: number;
  y: number;
  flags: DataFlag[];
}

export interface LinearTrend {
  slope: number;
  intercept: number;
}

function computeOlsFit(points: ReadonlyArray<{ x: number; y: number }>): LinearTrend | null {
  if (points.length < 2) return null;
  let sx = 0;
  let sy = 0;
  for (const p of points) {
    sx += p.x;
    sy += p.y;
  }
  const mx = sx / points.length;
  const my = sy / points.length;
  let num = 0;
  let den = 0;
  for (const p of points) {
    const dx = p.x - mx;
    num += dx * (p.y - my);
    den += dx * dx;
  }
  if (den === 0) return null;
  const slope = num / den;
  return { slope, intercept: my - slope * mx };
}

export function getScatterDataset(
  covariate: Exclude<MetricKey, 'housingBurden'>,
  scope: 'pooled' | PanelYear,
  excludeNcr: boolean
): {
  points: ScatterObservation[];
  allPoints: ScatterObservation[];
  trendAll: LinearTrend | null;
  trendExclNcr: LinearTrend | null;
  pooledCorr: CorrelationStat;
  activeCorr: CorrelationStat;
  yearlyCorrs: Array<{ year: PanelYear; rAllValid: number; rExclNcr: number }>;
  hasNonPositiveX: boolean;
} {
  const years: PanelYear[] =
    scope === 'pooled' ? housingDataset.metadata.panelYears : [scope];

  const allPoints: ScatterObservation[] = [];
  for (const year of years) {
    for (const region of housingDataset.regions) {
      const x = getMetricValue(covariate, region.id, year);
      const y = getMetricValue('housingBurden', region.id, year);
      if (x === null || y === null) continue;
      const flags = [
        ...getActiveFlagsForCell(covariate, region.id, year),
        ...getActiveFlagsForCell('housingBurden', region.id, year),
      ];
      const seen = new Set<string>();
      const uniqueFlags = flags.filter((f) => {
        if (seen.has(f.id)) return false;
        seen.add(f.id);
        return true;
      });
      allPoints.push({
        key: `${region.id}-${year}`,
        region,
        year,
        x,
        y,
        flags: uniqueFlags,
      });
    }
  }

  const pointsExclNcr = allPoints.filter((p) => p.region.id !== 13);
  const points = excludeNcr ? pointsExclNcr : allPoints;

  const pooledCorr = housingDataset.correlations.pooled.find((c) => c.metric === covariate);
  if (!pooledCorr) {
    throw new Error(`Missing pooled correlation for ${covariate}`);
  }

  const activeCorr =
    scope === 'pooled'
      ? pooledCorr
      : housingDataset.correlations.byYear[String(scope)]?.find((c) => c.metric === covariate) ??
        pooledCorr;

  const yearlyCorrs = housingDataset.metadata.panelYears.map((yr) => {
    const entry = housingDataset.correlations.byYear[String(yr)]?.find(
      (c) => c.metric === covariate
    );
    return {
      year: yr,
      rAllValid: entry?.rAllValid ?? 0,
      rExclNcr: entry?.rExclNcr ?? 0,
    };
  });

  const hasNonPositiveX = allPoints.some((p) => p.x <= 0);
  const trendAll = computeOlsFit(allPoints);
  const trendExclNcr = computeOlsFit(pointsExclNcr);

  return {
    points,
    allPoints,
    trendAll,
    trendExclNcr,
    pooledCorr,
    activeCorr,
    yearlyCorrs,
    hasNonPositiveX,
  };
}

export interface PanelSummaryStatRow {
  metric: MetricKey;
  label: string;
  yearsLabel: string;
  n: number;
  mean: number;
  sd: number;
  min: number;
  median: number;
  max: number;
  note: string;
}

export function getPanelSummaryStats(excludeNcr: boolean): PanelSummaryStatRow[] {
  const specs: Array<{ metric: MetricKey; label: string; yearsLabel: string; note: string }> = [
    {
      metric: 'housingBurden',
      label: 'Housing Burden (2013–2023 panel)',
      yearsLabel: '2013–2023',
      note: '2023 values identical to 2022 across all regions; smooth FIES intervals',
    },
    {
      metric: 'grdpPerCapita',
      label: 'GRDP per Capita (excl. Ilocos)',
      yearsLabel: '2013–2023',
      note: 'Region I (Ilocos) excluded (+1/yr placeholder); units as supplied',
    },
    {
      metric: 'realGrdp',
      label: 'Real GRDP (Regional Total)',
      yearsLabel: '2013–2023',
      note: 'All regions included; units as supplied',
    },
    {
      metric: 'inflation',
      label: 'Regional Inflation Rate',
      yearsLabel: '2013–2023',
      note: 'Includes NCR 2015 = -0.1 (sole negative observation)',
    },
    {
      metric: 'population',
      label: 'Projected Mid-Year Population',
      yearsLabel: '2013–2023',
      note: 'Post-NIR boundaries affect Regions VI & VII; piecewise-linear Census series',
    },
  ];

  return specs.map((spec) => {
    const vals: number[] = [];
    for (const yr of housingDataset.metadata.panelYears) {
      for (const reg of housingDataset.regions) {
        if (excludeNcr && reg.id === 13) continue;
        const v = getMetricValue(spec.metric, reg.id, yr);
        if (v !== null) vals.push(v);
      }
    }
    const sorted = [...vals].sort((a, b) => a - b);
    const mean = vals.reduce((a, b) => a + b, 0) / vals.length;
    const variance =
      vals.reduce((acc, v) => acc + (v - mean) ** 2, 0) / Math.max(1, vals.length - 1);
    const mid = Math.floor(sorted.length / 2);
    const median =
      sorted.length % 2 === 1
        ? (sorted[mid] ?? 0)
        : ((sorted[mid - 1] ?? 0) + (sorted[mid] ?? 0)) / 2;

    return {
      metric: spec.metric,
      label: spec.label,
      yearsLabel: spec.yearsLabel,
      n: vals.length,
      mean,
      sd: Math.sqrt(variance),
      min: sorted[0] ?? 0,
      median,
      max: sorted[sorted.length - 1] ?? 0,
      note: spec.note,
    };
  });
}

export function describeRegionPair(regionId: RegionId): string {
  const r = getRegionMeta(regionId);
  return `${r.name} (${r.code}, FIES ID ${r.id})`;
}
