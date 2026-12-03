import { useCallback, useEffect, useState } from 'react';
import type { BurdenYear, MetricKey, PanelYear, RegionId } from '../types/data';
import { housingDataset } from './dataset';

export type SectionId =
  | 'overview'
  | 'findings'
  | 'map'
  | 'explorer'
  | 'compare'
  | 'relationships'
  | 'method';

export type CartogramMode = 'level' | 'delta';
export type DeltaUnit = 'pct' | 'pts';
export type ScatterScale = 'linear' | 'log';
export type ScatterScope = 'pooled' | PanelYear;

export interface UrlAppState {
  section: SectionId;
  year: BurdenYear;
  regionId: RegionId;
  metric: MetricKey;
  scatterCovariate: Exclude<MetricKey, 'housingBurden'>;
  scatterScale: ScatterScale;
  scatterScope: ScatterScope;
  excludeNcr: boolean;
  cartogramMode: CartogramMode;
  deltaFrom: BurdenYear;
  deltaTo: BurdenYear;
  deltaUnit: DeltaUnit;
  compareRegions: RegionId[];
}

const VALID_SECTIONS: ReadonlySet<string> = new Set([
  'overview',
  'findings',
  'map',
  'explorer',
  'compare',
  'relationships',
  'method',
]);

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
const VALID_PANEL_YEARS: ReadonlySet<number> = new Set(housingDataset.metadata.panelYears);

function parseSection(params: URLSearchParams): SectionId {
  const fromParam = params.get('section');
  if (fromParam && VALID_SECTIONS.has(fromParam)) return fromParam as SectionId;
  const fromHash = window.location.hash.replace(/^#/, '');
  if (fromHash && VALID_SECTIONS.has(fromHash)) return fromHash as SectionId;
  return 'overview';
}

function parseBurdenYear(raw: string | null, fallback: BurdenYear): BurdenYear {
  if (!raw) return fallback;
  const num = Number(raw);
  return VALID_BURDEN_YEARS.has(num) ? (num as BurdenYear) : fallback;
}

function parseScatterScope(raw: string | null): ScatterScope {
  if (!raw || raw === 'pooled') return 'pooled';
  const num = Number(raw);
  return VALID_PANEL_YEARS.has(num) ? (num as PanelYear) : 'pooled';
}

function parseRegionId(raw: string | null, fallback: RegionId): RegionId {
  if (!raw) return fallback;
  const num = Number(raw);
  return Number.isInteger(num) && num >= 1 && num <= 17 ? (num as RegionId) : fallback;
}

function parseCompareRegions(raw: string | null): RegionId[] {
  if (raw === null) return [13, 16, 14];
  if (raw.trim() === '') return [];
  const parsed = raw
    .split(',')
    .map((s) => Number(s.trim()))
    .filter((n): n is RegionId => Number.isInteger(n) && n >= 1 && n <= 17);
  return Array.from(new Set(parsed)).slice(0, 4);
}

export function readStateFromLocation(): UrlAppState {
  const params = new URLSearchParams(window.location.search);

  const section = parseSection(params);
  const year = parseBurdenYear(params.get('year'), 2023);
  const regionId = parseRegionId(params.get('region'), 13);
  const metricRaw = params.get('indicator') ?? params.get('metric');
  const metric: MetricKey =
    metricRaw && VALID_METRICS.has(metricRaw) ? (metricRaw as MetricKey) : 'housingBurden';
  const covRaw = params.get('cov');
  const scatterCovariate: Exclude<MetricKey, 'housingBurden'> =
    covRaw && VALID_COVARIATES.has(covRaw)
      ? (covRaw as Exclude<MetricKey, 'housingBurden'>)
      : 'realGrdp';
  const scatterScale: ScatterScale = params.get('scale') === 'log' ? 'log' : 'linear';
  const scatterScope = parseScatterScope(params.get('scope'));
  const excludeNcr = params.get('filter') === 'no-ncr' || params.get('ncr') === 'out';
  const cartogramMode: CartogramMode = params.get('mode') === 'delta' ? 'delta' : 'level';
  const deltaFrom = parseBurdenYear(params.get('from'), 2009);
  const deltaTo = parseBurdenYear(params.get('to'), 2023);
  const deltaUnit: DeltaUnit = params.get('unit') === 'pts' ? 'pts' : 'pct';
  const compareRegions = parseCompareRegions(params.get('compare'));

  return {
    section,
    year,
    regionId,
    metric,
    scatterCovariate,
    scatterScale,
    scatterScope,
    excludeNcr,
    cartogramMode,
    deltaFrom,
    deltaTo,
    deltaUnit,
    compareRegions,
  };
}

export function serializeStateToUrl(state: UrlAppState): string {
  const params = new URLSearchParams();
  if (state.section !== 'overview') {
    params.set('section', state.section);
  }
  params.set('year', String(state.year));
  params.set('region', String(state.regionId));
  if (state.metric !== 'housingBurden') {
    params.set('indicator', state.metric);
  }
  if (state.scatterCovariate !== 'realGrdp') {
    params.set('cov', state.scatterCovariate);
  }
  if (state.scatterScale === 'log') {
    params.set('scale', 'log');
  }
  if (state.scatterScope !== 'pooled') {
    params.set('scope', String(state.scatterScope));
  }
  if (state.excludeNcr) {
    params.set('filter', 'no-ncr');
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
  return qs ? `/?${qs}` : '/';
}

export function useAppRouter(): {
  state: UrlAppState;
  updateState: (patch: Partial<UrlAppState>, options?: { replace?: boolean }) => void;
} {
  const [state, setState] = useState<UrlAppState>(() => readStateFromLocation());

  // Restore section scroll on initial load if ?section= or #hash is present
  useEffect(() => {
    if (state.section !== 'overview') {
      const target = document.getElementById(state.section);
      if (target) {
        window.requestAnimationFrame(() => {
          target.scrollIntoView({ behavior: 'auto', block: 'start' });
        });
      }
    }
    // Run once on mount
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Browser Back / Forward restores full URL state and scrolls to target section
  useEffect(() => {
    const onPopState = (): void => {
      const restored = readStateFromLocation();
      setState(restored);
      const target = document.getElementById(restored.section);
      if (target) {
        const prefersReduced = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
        target.scrollIntoView({ behavior: prefersReduced ? 'auto' : 'smooth', block: 'start' });
      }
    };
    window.addEventListener('popstate', onPopState);
    return () => window.removeEventListener('popstate', onPopState);
  }, []);

  const updateState = useCallback(
    (patch: Partial<UrlAppState>, options?: { replace?: boolean }) => {
      setState((prev) => {
        const next: UrlAppState = { ...prev, ...patch };
        const nextUrl = serializeStateToUrl(next);
        const currentUrl = `${window.location.pathname}${window.location.search}`;
        if (nextUrl !== currentUrl) {
          if (options?.replace) {
            window.history.replaceState(null, '', nextUrl);
          } else {
            window.history.pushState(null, '', nextUrl);
          }
        }
        return next;
      });
    },
    []
  );

  return { state, updateState };
}
