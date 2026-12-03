import { useCallback, useEffect, useState } from 'react';
import type { BurdenYear, MetricKey, RegionId } from '../types/data';
import { housingDataset } from './dataset';

export type CartogramMode = 'level' | 'delta';
export type DeltaUnit = 'pct' | 'pts';

export interface UrlAppState {
  year: BurdenYear;
  regionId: RegionId;
  metric: MetricKey;
  scatterCovariate: Exclude<MetricKey, 'housingBurden'>;
  excludeNcr: boolean;
  cartogramMode: CartogramMode;
  deltaFrom: BurdenYear;
  deltaTo: BurdenYear;
  deltaUnit: DeltaUnit;
  compareRegions: RegionId[];
}

const VALID_METRICS: ReadonlySet<string> = new Set([
  'housingBurden',
  'grdpPerCapita',
  'realGrdp',
  'inflation',
  'population',
]);

const VALID_COVARIATES: ReadonlySet<string> = new Set([
  'grdpPerCapita',
  'realGrdp',
  'inflation',
  'population',
]);

const VALID_BURDEN_YEARS: ReadonlySet<number> = new Set(housingDataset.metadata.burdenYears);

function parseBurdenYear(raw: string | null, fallback: BurdenYear): BurdenYear {
  if (!raw) return fallback;
  const num = Number(raw);
  return VALID_BURDEN_YEARS.has(num) ? (num as BurdenYear) : fallback;
}

function parseRegionId(raw: string | null, fallback: RegionId): RegionId {
  if (!raw) return fallback;
  const num = Number(raw);
  return Number.isInteger(num) && num >= 1 && num <= 17 ? (num as RegionId) : fallback;
}

function parseCompareRegions(raw: string | null): RegionId[] {
  if (!raw) return [13, 16, 14];
  const parsed = raw
    .split(',')
    .map((s) => Number(s.trim()))
    .filter((n): n is RegionId => Number.isInteger(n) && n >= 1 && n <= 17);
  const unique = Array.from(new Set(parsed)).slice(0, 4);
  return unique.length >= 2 ? unique : [13, 16, 14];
}

export function readStateFromLocation(): UrlAppState {
  const params = new URLSearchParams(window.location.search);

  const year = parseBurdenYear(params.get('year'), 2023);
  const regionId = parseRegionId(params.get('region'), 13);
  const metricRaw = params.get('metric');
  const metric: MetricKey =
    metricRaw && VALID_METRICS.has(metricRaw) ? (metricRaw as MetricKey) : 'housingBurden';
  const covRaw = params.get('cov');
  const scatterCovariate: Exclude<MetricKey, 'housingBurden'> =
    covRaw && VALID_COVARIATES.has(covRaw)
      ? (covRaw as Exclude<MetricKey, 'housingBurden'>)
      : 'realGrdp';
  const excludeNcr = params.get('ncr') === 'out';
  const cartogramMode: CartogramMode = params.get('mode') === 'delta' ? 'delta' : 'level';
  const deltaFrom = parseBurdenYear(params.get('from'), 2009);
  const deltaTo = parseBurdenYear(params.get('to'), 2023);
  const deltaUnit: DeltaUnit = params.get('unit') === 'pts' ? 'pts' : 'pct';
  const compareRegions = parseCompareRegions(params.get('compare'));

  return {
    year,
    regionId,
    metric,
    scatterCovariate,
    excludeNcr,
    cartogramMode,
    deltaFrom,
    deltaTo,
    deltaUnit,
    compareRegions,
  };
}

function serializeStateToUrl(state: UrlAppState): string {
  const params = new URLSearchParams();
  params.set('year', String(state.year));
  params.set('region', String(state.regionId));
  if (state.metric !== 'housingBurden') {
    params.set('metric', state.metric);
  }
  if (state.scatterCovariate !== 'realGrdp') {
    params.set('cov', state.scatterCovariate);
  }
  if (state.excludeNcr) {
    params.set('ncr', 'out');
  }
  if (state.cartogramMode === 'delta') {
    params.set('mode', 'delta');
    params.set('from', String(state.deltaFrom));
    params.set('to', String(state.deltaTo));
    if (state.deltaUnit === 'pts') {
      params.set('unit', 'pts');
    }
  }
  const compareStr = state.compareRegions.join(',');
  if (compareStr !== '13,16,14') {
    params.set('compare', compareStr);
  }
  const qs = params.toString();
  const hash = window.location.hash;
  return `${qs ? `/?${qs}` : '/'}${hash}`;
}

export function useAppRouter(): {
  state: UrlAppState;
  updateState: (patch: Partial<UrlAppState>) => void;
} {
  const [state, setState] = useState<UrlAppState>(() => readStateFromLocation());

  useEffect(() => {
    const onPopState = (): void => {
      setState(readStateFromLocation());
    };
    window.addEventListener('popstate', onPopState);
    return () => window.removeEventListener('popstate', onPopState);
  }, []);

  const updateState = useCallback((patch: Partial<UrlAppState>) => {
    setState((prev) => {
      const next: UrlAppState = { ...prev, ...patch };
      window.history.replaceState(null, '', serializeStateToUrl(next));
      return next;
    });
  }, []);

  return { state, updateState };
}
