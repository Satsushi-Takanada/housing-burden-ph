import { useEffect, useMemo, useRef, useState, type KeyboardEvent, type ReactNode } from 'react';
import { scaleLinear } from 'd3-scale';
import { line } from 'd3-shape';
import { housingDataset, getRegionMeta } from '../lib/dataset';
import {
  FIES_BENCHMARK_YEARS,
  formatMetricValue,
  formatRegionLabel,
  formatSignedDeltaPct,
  formatSignedDeltaPts,
  formatYearWithEst,
  getBurdenAggregate,
  getBurdenDeltaRows,
  getBurdenDomain,
  getBurdenValue,
  getRankedBurdenForYear,
  getRegionBurdenTrajectory,
  isEstimatedYear,
} from '../lib/dataSelectors';
import type { CartogramMode, DeltaUnit } from '../lib/router';
import type { BurdenYear, RegionId, RegionMeta } from '../types/data';
import { FigurePlate } from './FigurePlate';

interface SchematicCartogramProps {
  year: BurdenYear;
  selectedRegionId: RegionId;
  excludeNcr: boolean;
  mode: CartogramMode;
  deltaFrom: BurdenYear;
  deltaTo: BurdenYear;
  deltaUnit: DeltaUnit;
  highlighted?: boolean;
  onSelectYear: (year: BurdenYear, replace?: boolean) => void;
  onSelectRegion: (regionId: RegionId) => void;
  onChangeMode: (mode: CartogramMode) => void;
  onChangeDeltaSpan: (fromYear: BurdenYear, toYear: BurdenYear) => void;
  onChangeDeltaUnit: (unit: DeltaUnit) => void;
  onOpenInExplorer: (regionId: RegionId) => void;
}

const DELTA_PRESETS: Array<{ from: BurdenYear; to: BurdenYear; label: string }> = [
  { from: 2009, to: 2023, label: '2009 → 2023 (15 yrs)' },
  { from: 2018, to: 2021, label: '2018 → 2021 (Jump)' },
  { from: 2021, to: 2022, label: '2021 → 2022 (Drop)' },
];

// Luminance-monotonic slate-cobalt sequential ramp (deuteranopia & protanopia safe)
const SEQ_COLORS = ['#ECEFE9', '#B5C7D3', '#5E8AA8', '#2B5B84', '#122D4A'];

// Diverging cobalt <-> warm paper <-> terracotta-vermilion (red-green blind safe)
const DIV_COLORS = ['#1D4E89', '#7BA3C4', '#F4F1EA', '#DC9174', '#A83214'];

/**
 * Computes relative luminance of an RGB or hex color string returned by d3-scale
 * to ensure every cartogram tile's text strictly satisfies WCAG AA >= 4.5:1.
 */
function pickContrastInk(colorStr: string): string {
  let r = 240;
  let g = 240;
  let b = 240;
  const rgbMatch = colorStr.match(/rgb\(\s*(\d+)\s*,\s*(\d+)\s*,\s*(\d+)\s*\)/i);
  if (rgbMatch) {
    r = Number(rgbMatch[1]);
    g = Number(rgbMatch[2]);
    b = Number(rgbMatch[3]);
  } else if (colorStr.startsWith('#') && colorStr.length === 7) {
    r = parseInt(colorStr.slice(1, 3), 16);
    g = parseInt(colorStr.slice(3, 5), 16);
    b = parseInt(colorStr.slice(5, 7), 16);
  }
  const toLinear = (c: number): number => {
    const s = c / 255;
    return s <= 0.03928 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4;
  };
  const lum = 0.2126 * toLinear(r) + 0.7152 * toLinear(g) + 0.0722 * toLinear(b);
  // Exact WCAG crossover between #000000 and #FFFFFF guarantees >= 4.58:1 across all fills
  const contrastWhite = 1.05 / (lum + 0.05);
  const contrastDark = (lum + 0.05) / 0.05;
  return contrastWhite >= contrastDark ? '#FFFFFF' : '#000000';
}

function findSpatialNeighbor(
  current: RegionMeta,
  direction: 'ArrowUp' | 'ArrowDown' | 'ArrowLeft' | 'ArrowRight',
  regions: readonly RegionMeta[]
): RegionId | null {
  const { row, col } = current.tile;
  const candidates = regions.filter((r) => {
    if (r.id === current.id) return false;
    if (direction === 'ArrowUp') return r.tile.row < row;
    if (direction === 'ArrowDown') return r.tile.row > row;
    if (direction === 'ArrowLeft') return r.tile.col < col && r.tile.row === row;
    return r.tile.col > col && r.tile.row === row;
  });

  // Fallback for left/right across nearby rows if current row has no neighbor in that direction
  const pool =
    candidates.length > 0
      ? candidates
      : regions.filter((r) => {
          if (r.id === current.id) return false;
          if (direction === 'ArrowLeft') return r.tile.col < col;
          if (direction === 'ArrowRight') return r.tile.col > col;
          return false;
        });

  if (pool.length === 0) return null;

  let best = pool[0];
  let bestScore = Infinity;
  for (const r of pool) {
    const dr = Math.abs(r.tile.row - row);
    const dc = Math.abs(r.tile.col - col);
    // Prioritize same column for vertical moves and same row for horizontal moves
    const score =
      direction === 'ArrowUp' || direction === 'ArrowDown'
        ? dr * 2 + dc * 3
        : dc * 2 + dr * 3;
    if (score < bestScore) {
      bestScore = score;
      best = r;
    }
  }
  return best ? best.id : null;
}

export function SchematicCartogram({
  year,
  selectedRegionId,
  excludeNcr,
  mode,
  deltaFrom,
  deltaTo,
  deltaUnit,
  highlighted = false,
  onSelectYear,
  onSelectRegion,
  onChangeMode,
  onChangeDeltaSpan,
  onChangeDeltaUnit,
  onOpenInExplorer,
}: SchematicCartogramProps): ReactNode {
  const svgRef = useRef<SVGSVGElement | null>(null);
  const tileRefs = useRef<Partial<Record<RegionId, SVGGElement | null>>>({});
  const [isPlaying, setIsPlaying] = useState(false);
  const [playSpeed, setPlaySpeed] = useState<0.5 | 1 | 2>(1);
  const [levelScaleMode, setLevelScaleMode] = useState<'diverging' | 'sequential'>('diverging');
  const [prefersReducedMotion, setPrefersReducedMotion] = useState<boolean>(() =>
    typeof window !== 'undefined'
      ? window.matchMedia('(prefers-reduced-motion: reduce)').matches
      : false
  );

  const burdenYears = housingDataset.metadata.burdenYears;

  useEffect(() => {
    if (typeof window === 'undefined') return;
    const mq = window.matchMedia('(prefers-reduced-motion: reduce)');
    const onChange = (e: MediaQueryListEvent): void => {
      setPrefersReducedMotion(e.matches);
      if (e.matches) setIsPlaying(false);
    };
    mq.addEventListener('change', onChange);
    return () => mq.removeEventListener('change', onChange);
  }, []);

  // Pause auto-play when switching into Delta mode
  useEffect(() => {
    if (mode === 'delta' && isPlaying) {
      setIsPlaying(false);
    }
  }, [mode, isPlaying]);

  // Scrubber playback timer: honors prefers-reduced-motion, respects speed, and stops at 2023
  useEffect(() => {
    if (!isPlaying || prefersReducedMotion) return;
    const baseMs = playSpeed === 0.5 ? 1300 : playSpeed === 2 ? 360 : 700;

    const timer = window.setTimeout(() => {
      const idx = burdenYears.indexOf(year);
      if (idx < 0 || idx >= burdenYears.length - 1) {
        setIsPlaying(false);
        return;
      }
      const nextYear = burdenYears[idx + 1];
      if (nextYear !== undefined) {
        onSelectYear(nextYear, true);
        if (nextYear === burdenYears[burdenYears.length - 1]) {
          setIsPlaying(false);
        }
      }
    }, baseMs);

    return () => window.clearTimeout(timer);
  }, [isPlaying, prefersReducedMotion, playSpeed, year, burdenYears, onSelectYear]);

  const handleTogglePlay = (): void => {
    if (prefersReducedMotion) return;
    if (isPlaying) {
      setIsPlaying(false);
      return;
    }
    if (year === burdenYears[burdenYears.length - 1]) {
      onSelectYear(2009, true);
    }
    setIsPlaying(true);
  };

  // Level-mode data & sequential scale (rescales dynamically when Exclude NCR is active)
  const levelData = useMemo(
    () => getRankedBurdenForYear(year, excludeNcr),
    [year, excludeNcr]
  );
  const [seqMin, seqMax] = useMemo(() => getBurdenDomain(excludeNcr), [excludeNcr]);

  const seqScale = useMemo(() => {
    const step = (seqMax - seqMin) / (SEQ_COLORS.length - 1);
    const stops = SEQ_COLORS.map((_, i) => seqMin + i * step);
    return scaleLinear<string>().domain(stops).range(SEQ_COLORS).clamp(true);
  }, [seqMin, seqMax]);

  // Diverging level scale centered right on the active regional average (e.g. 108.60 in 2023)
  const levelCenter = levelData.aggregate.simpleMean;
  const levelMaxDev = useMemo(() => {
    const maxAbove = Math.max(15, seqMax - levelCenter);
    const maxBelow = Math.max(15, levelCenter - seqMin);
    return Math.max(maxAbove, maxBelow);
  }, [seqMin, seqMax, levelCenter]);

  const levelDivScale = useMemo(() => {
    const half = levelMaxDev / 2;
    return scaleLinear<string>()
      .domain([
        levelCenter - levelMaxDev,
        levelCenter - half,
        levelCenter,
        levelCenter + half,
        levelCenter + levelMaxDev,
      ])
      .range(DIV_COLORS)
      .clamp(true);
  }, [levelCenter, levelMaxDev]);

  // Delta-mode data & diverging scale
  const deltaData = useMemo(
    () => getBurdenDeltaRows(deltaFrom, deltaTo, excludeNcr),
    [deltaFrom, deltaTo, excludeNcr]
  );

  const deltaMaxAbs = deltaUnit === 'pct' ? deltaData.maxAbsPct : deltaData.maxAbsPts;

  const divScale = useMemo(() => {
    const half = deltaMaxAbs / 2;
    return scaleLinear<string>()
      .domain([-deltaMaxAbs, -half, 0, half, deltaMaxAbs])
      .range(DIV_COLORS)
      .clamp(true);
  }, [deltaMaxAbs]);

  const levelRowById = useMemo(
    () => new Map(levelData.rows.map((r) => [r.region.id, r])),
    [levelData.rows]
  );
  const deltaRowById = useMemo(
    () => new Map(deltaData.rows.map((r) => [r.region.id, r])),
    [deltaData.rows]
  );

  // Selected region inspector data
  const selectedRegion = getRegionMeta(selectedRegionId);
  const selectedLevelRow = levelRowById.get(selectedRegionId);
  const selectedDeltaRow = deltaRowById.get(selectedRegionId);
  const selectedTrajectory = useMemo(
    () => getRegionBurdenTrajectory(selectedRegionId),
    [selectedRegionId]
  );

  // Compute 2009 -> 2023 cumulative change for inspector
  const val2009 = getBurdenValue(selectedRegionId, 2009);
  const val2023 = getBurdenValue(selectedRegionId, 2023);
  const pct09To23 = ((val2023 - val2009) / val2009) * 100;

  // Mini sparkline geometry for Inspector
  const sparkW = 300;
  const sparkH = 104;
  const sparkPad = { top: 14, right: 16, bottom: 24, left: 34 };
  const sparkX = scaleLinear()
    .domain([2009, 2023])
    .range([sparkPad.left, sparkW - sparkPad.right]);
  const sparkValues = selectedTrajectory.flatMap((d) => [
    d.value,
    excludeNcr ? d.meanExclNcr : d.meanAll,
  ]);
  const sparkYMin = Math.floor((Math.min(...sparkValues) - 6) / 10) * 10;
  const sparkYMax = Math.ceil((Math.max(...sparkValues) + 6) / 10) * 10;
  const sparkY = scaleLinear()
    .domain([sparkYMin, sparkYMax])
    .range([sparkH - sparkPad.bottom, sparkPad.top]);

  const regionLinePath =
    line<{ year: BurdenYear; value: number }>()
      .x((d) => sparkX(d.year))
      .y((d) => sparkY(d.value))(selectedTrajectory) ?? '';

  const meanLinePath =
    line<{ year: BurdenYear; meanAll: number; meanExclNcr: number }>()
      .x((d) => sparkX(d.year))
      .y((d) => sparkY(excludeNcr ? d.meanExclNcr : d.meanAll))(selectedTrajectory) ?? '';

  // Schematic 4-col x 7-row cartogram geometry (hand-authored layout only)
  const tileW = 98;
  const tileH = 68;
  const gapX = 6;
  const gapY = 7;
  const groupSepVisayas = 14;
  const groupSepMindanao = 14;
  const leftRailW = 68;
  const padTop = 14;
  const padRight = 10;
  const padBottom = 14;

  const getTileY = (row: number): number => {
    let extra = 0;
    if (row >= 4) extra += groupSepVisayas;
    if (row >= 5) extra += groupSepMindanao;
    return padTop + row * (tileH + gapY) + extra;
  };
  const getTileX = (col: number): number => leftRailW + col * (tileW + gapX);

  const svgWidth = leftRailW + 4 * tileW + 3 * gapX + padRight;
  const svgHeight = getTileY(6) + tileH + padBottom;

  const visayasDividerY = getTileY(4) - groupSepVisayas / 2 - gapY / 2;
  const mindanaoDividerY = getTileY(5) - groupSepMindanao / 2 - gapY / 2;

  const handleTileKeyDown = (region: RegionMeta) => (e: KeyboardEvent<SVGGElement>): void => {
    if (e.key === 'Enter' || e.key === ' ') {
      e.preventDefault();
      onSelectRegion(region.id);
      return;
    }
    if (e.key === 'Escape') {
      e.preventDefault();
      setIsPlaying(false);
      (e.currentTarget as SVGGElement).blur();
      return;
    }
    if (
      e.key === 'ArrowUp' ||
      e.key === 'ArrowDown' ||
      e.key === 'ArrowLeft' ||
      e.key === 'ArrowRight'
    ) {
      e.preventDefault();
      const neighborId = findSpatialNeighbor(region, e.key, housingDataset.regions);
      if (neighborId !== null) {
        onSelectRegion(neighborId);
        tileRefs.current[neighborId]?.focus();
      }
    }
  };

  const topLevelRegion = getRegionMeta(levelData.aggregate.max.regionId);
  const lowLevelRegion = getRegionMeta(levelData.aggregate.min.regionId);
  const activeDeltaRows = deltaData.rows.filter((r) => !r.excludedByToggle);
  const topGrower = activeDeltaRows[0];
  const topDropper = activeDeltaRows[activeDeltaRows.length - 1];

  const figureTitle =
    mode === 'level'
      ? `${topLevelRegion.shortName} leads at ${formatMetricValue('housingBurden', levelData.aggregate.max.value)} while ${lowLevelRegion.shortName} is lowest at ${formatMetricValue('housingBurden', levelData.aggregate.min.value)}, ${year}${excludeNcr ? ' (without NCR)' : ''}`
      : deltaFrom === deltaTo
        ? `No change in housing burden (${deltaFrom} to ${deltaTo})`
        : topGrower && topDropper
          ? `${topGrower.region.shortName} shifted ${formatSignedDeltaPct(topGrower.deltaPct)} while ${topDropper.region.shortName} shifted ${formatSignedDeltaPct(topDropper.deltaPct)}, ${deltaFrom} to ${deltaTo}`
          : `Change in housing burden across regions, ${deltaFrom} to ${deltaTo}`;

  const figureSubtitle =
    mode === 'level'
      ? `Tile map of the 17 Philippine regions. ${
          levelScaleMode === 'diverging'
            ? `Centered on the ${year} regional average (${formatMetricValue('housingBurden', levelCenter)}): blue tiles sit below average, warm red tiles sit above average.`
            : excludeNcr
              ? `NCR is hidden so shading spans ${seqMin}–${seqMax} (16-region average: ${formatMetricValue('housingBurden', levelCenter)}).`
              : `Darker shades show higher housing burden (${seqMin}–${seqMax}; 17-region average: ${formatMetricValue('housingBurden', levelCenter)}).`
        } Click any tile to inspect its 2009–2023 trend.`
      : `Tile map of housing burden change from ${deltaFrom} to ${deltaTo} in ${
          deltaUnit === 'pct' ? 'percent (%)' : 'points'
        }. Regional average ${excludeNcr ? '(without NCR) ' : ''}moved ${formatSignedDeltaPct(deltaData.meanDeltaPct)} (${formatSignedDeltaPts(deltaData.meanDeltaPts)} pts).`;

  const figureCsvData = useMemo(
    () =>
      mode === 'level'
        ? {
            headers: [
              'Rank',
              'Code',
              'Region',
              'Island Group',
              `Housing Burden (${formatYearWithEst('housingBurden', year)})`,
              `Diff vs Regional Avg (${formatMetricValue('housingBurden', levelCenter)})`,
            ],
            rows: levelData.rows.map((r) => [
              r.excludedByToggle ? 'Excluded' : r.rank,
              r.region.code,
              r.region.name,
              r.region.islandGroup,
              r.value,
              r.excludedByToggle ? '' : Number(r.diffFromMean.toFixed(2)),
            ]),
          }
        : {
            headers: [
              'Rank (% Change)',
              'Code',
              'Region',
              formatYearWithEst('housingBurden', deltaFrom),
              formatYearWithEst('housingBurden', deltaTo),
              'Points Change',
              'Percent Change',
            ],
            rows: deltaData.rows.map((r) => [
              r.excludedByToggle ? 'Excluded' : r.rank,
              r.region.code,
              r.region.name,
              r.fromValue,
              r.toValue,
              Number(r.deltaPts.toFixed(2)),
              Number(r.deltaPct.toFixed(2)),
            ]),
          },
    [mode, year, levelCenter, levelData.rows, deltaFrom, deltaTo, deltaData.rows]
  );

  const tableView = (
    <div
      className="table-scroll"
      tabIndex={0}
      role="region"
      aria-label={
        mode === 'level'
          ? `Figure 2 data table: ${year} regional housing burden`
          : `Figure 2 data table: housing burden change from ${deltaFrom} to ${deltaTo}`
      }
    >
      {mode === 'level' ? (
        <table className="broadsheet-table">
          <caption>
            Figure 2 underlying data (Level mode): 17-region housing burden index in {year}
            {excludeNcr ? ' (NCR excluded from rank and simple mean)' : ''}.
          </caption>
          <thead>
            <tr>
              <th scope="col">Rank</th>
              <th scope="col">Code</th>
              <th scope="col">Region</th>
              <th scope="col">Island Group</th>
              <th scope="col" className="num">
                {formatYearWithEst('housingBurden', year)}
              </th>
              <th scope="col" className="num">
                vs. Mean ({formatMetricValue('housingBurden', levelData.aggregate.simpleMean)})
              </th>
            </tr>
          </thead>
          <tbody>
            {levelData.rows.map((r) => (
              <tr
                key={r.region.id}
                className={
                  r.excludedByToggle
                    ? 'row-excluded'
                    : r.region.id === selectedRegionId
                      ? 'row-selected'
                      : undefined
                }
              >
                <td className="mono">{r.excludedByToggle ? 'Excl.' : `#${r.rank}`}</td>
                <td className="mono">{r.region.code}</td>
                <th scope="row">{r.region.name}</th>
                <td>{r.region.islandGroup}</td>
                <td className="num">{formatMetricValue('housingBurden', r.value)}</td>
                <td className="num">
                  {r.excludedByToggle ? 'Excluded' : formatSignedDeltaPts(r.diffFromMean)}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      ) : (
        <table className="broadsheet-table">
          <caption>
            Figure 2 underlying data (Delta mode): Change in housing burden index from {deltaFrom} to{' '}
            {deltaTo}
            {excludeNcr ? ' (NCR excluded from rank and mean)' : ''}.
          </caption>
          <thead>
            <tr>
              <th scope="col">Rank (% Δ)</th>
              <th scope="col">Code</th>
              <th scope="col">Region</th>
              <th scope="col" className="num">
                {formatYearWithEst('housingBurden', deltaFrom)}
              </th>
              <th scope="col" className="num">
                {formatYearWithEst('housingBurden', deltaTo)}
              </th>
              <th scope="col" className="num">
                Points Δ
              </th>
              <th scope="col" className="num">
                % Δ
              </th>
            </tr>
          </thead>
          <tbody>
            {deltaData.rows.map((r) => (
              <tr
                key={r.region.id}
                className={
                  r.excludedByToggle
                    ? 'row-excluded'
                    : r.region.id === selectedRegionId
                      ? 'row-selected'
                      : undefined
                }
              >
                <td className="mono">{r.excludedByToggle ? 'Excl.' : `#${r.rank}`}</td>
                <td className="mono">{r.region.code}</td>
                <th scope="row">{r.region.name}</th>
                <td className="num">{formatMetricValue('housingBurden', r.fromValue)}</td>
                <td className="num">{formatMetricValue('housingBurden', r.toValue)}</td>
                <td className="num">{formatSignedDeltaPts(r.deltaPts)}</td>
                <td className="num">{formatSignedDeltaPct(r.deltaPct)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
      <p className="table-footnote">
        Note: FIES survey years are 2009, 2012, 2015, 2018, and 2021. Other years are estimated
        (est.); 2022 and 2023 values are identical across all 17 regions.
      </p>
    </div>
  );

  const stepYear = (delta: -1 | 1): void => {
    setIsPlaying(false);
    const idx = burdenYears.indexOf(year);
    const nextIdx = Math.max(0, Math.min(burdenYears.length - 1, idx + delta));
    const nextYr = burdenYears[nextIdx];
    if (nextYr !== undefined) onSelectYear(nextYr);
  };

  return (
    <section id="map" className="atlas-section" aria-labelledby="figure-2-title">
      <div className="container">
        <FigurePlate
          id="figure-2"
          figureNumber="Figure 2"
          title={figureTitle}
          subtitle={figureSubtitle}
          sourceLine="Source: PSA FIES series compiled in All Data for Housing Burden.xlsx. Tile map arranges the 17 Philippine regions north to south. FIES survey years: 2009, 2012, 2015, 2018, 2021; other years are estimated (2022–2023 identical across all regions)."
          filenameBase={
            mode === 'level'
              ? `figure-2-tile-map-level-${year}${excludeNcr ? '-excl-ncr' : ''}`
              : `figure-2-tile-map-delta-${deltaFrom}-${deltaTo}-${deltaUnit}${excludeNcr ? '-excl-ncr' : ''}`
          }
          svgRef={svgRef}
          csvData={figureCsvData}
          highlighted={highlighted}
          toolbar={
            <div className="cartogram-toolbar">
              {/* Row 1: Mode switcher + contextual sub-controls */}
              <div className="cartogram-toolbar-row">
                <div className="control-group">
                  <span className="control-label" id="carto-mode-label">
                    View
                  </span>
                  <div className="segmented" role="group" aria-labelledby="carto-mode-label">
                    <button
                      type="button"
                      className="segmented-btn"
                      aria-pressed={mode === 'level'}
                      onClick={() => onChangeMode('level')}
                    >
                      Single Year
                    </button>
                    <button
                      type="button"
                      className="segmented-btn"
                      aria-pressed={mode === 'delta'}
                      onClick={() => onChangeMode('delta')}
                    >
                      Change Over Time
                    </button>
                  </div>
                </div>

                {mode === 'level' && (
                  <div className="control-group">
                    <span className="control-label" id="level-scale-label">
                      Color scale
                    </span>
                    <div className="segmented" role="group" aria-labelledby="level-scale-label">
                      <button
                        type="button"
                        className="segmented-btn segmented-btn-sm"
                        aria-pressed={levelScaleMode === 'diverging'}
                        onClick={() => setLevelScaleMode('diverging')}
                      >
                        Centered on avg
                      </button>
                      <button
                        type="button"
                        className="segmented-btn segmented-btn-sm"
                        aria-pressed={levelScaleMode === 'sequential'}
                        onClick={() => setLevelScaleMode('sequential')}
                      >
                        Sequential
                      </button>
                    </div>
                  </div>
                )}

                {mode === 'delta' && (
                  <div className="control-group">
                    <span className="control-label" id="delta-unit-label">
                      Show As
                    </span>
                    <div className="segmented" role="group" aria-labelledby="delta-unit-label">
                      <button
                        type="button"
                        className="segmented-btn"
                        aria-pressed={deltaUnit === 'pct'}
                        onClick={() => onChangeDeltaUnit('pct')}
                      >
                        % Change
                      </button>
                      <button
                        type="button"
                        className="segmented-btn"
                        aria-pressed={deltaUnit === 'pts'}
                        onClick={() => onChangeDeltaUnit('pts')}
                      >
                        Points
                      </button>
                    </div>
                  </div>
                )}
              </div>

              {/* Row 2: Year Scrubber (Level) OR Delta Span Presets + Selects (Delta) */}
              {mode === 'level' ? (
                <div className="scrubber-bar">
                  <div className="scrubber-year-display">
                    <span className="scrubber-year-value" aria-live="polite">
                      {year}
                    </span>
                    {isEstimatedYear('housingBurden', year) && (
                      <span
                        className="num"
                        style={{ fontSize: '0.82rem', color: 'var(--ink-muted)' }}
                        title="Non-survey estimated or carried-forward year"
                      >
                        est.
                      </span>
                    )}
                  </div>

                  <div className="control-group" role="group" aria-label="Timeline playback controls">
                    <button
                      type="button"
                      className="btn btn-sm"
                      aria-label="Previous year"
                      disabled={year === 2009}
                      onClick={() => stepYear(-1)}
                    >
                      ← Prev
                    </button>
                    <button
                      type="button"
                      className="btn btn-sm btn-primary"
                      aria-pressed={isPlaying}
                      disabled={prefersReducedMotion}
                      aria-label={
                        prefersReducedMotion
                          ? 'Playback disabled because reduced motion is enabled'
                          : isPlaying
                            ? 'Pause playback'
                            : 'Play 2009 to 2023'
                      }
                      title={
                        prefersReducedMotion
                          ? 'Reduced motion is enabled — use Prev, Next, or the year slider'
                          : isPlaying
                            ? 'Pause timeline playback'
                            : 'Step from 2009 through 2023 and stop at 2023'
                      }
                      onClick={handleTogglePlay}
                    >
                      {isPlaying ? 'Pause' : 'Play 2009–23'}
                    </button>
                    <button
                      type="button"
                      className="btn btn-sm"
                      aria-label="Next year"
                      disabled={year === 2023}
                      onClick={() => stepYear(1)}
                    >
                      Next →
                    </button>
                    <label htmlFor="playback-speed-select" className="sr-only">
                      Playback speed
                    </label>
                    <select
                      id="playback-speed-select"
                      className="year-select"
                      style={{ minHeight: '36px', padding: '0.2rem 0.45rem', fontSize: '0.78rem' }}
                      aria-label="Playback speed"
                      disabled={prefersReducedMotion}
                      value={String(playSpeed)}
                      onChange={(e) => setPlaySpeed(Number(e.target.value) as 0.5 | 1 | 2)}
                    >
                      <option value="0.5">0.5× speed</option>
                      <option value="1">1× speed</option>
                      <option value="2">2× speed</option>
                    </select>
                  </div>

                  <div className="scrubber-range-wrap">
                    <label htmlFor="cartogram-year-slider" className="sr-only">
                      Select year between 2009 and 2023
                    </label>
                    <input
                      id="cartogram-year-slider"
                      type="range"
                      className="year-slider"
                      min={2009}
                      max={2023}
                      step={1}
                      value={year}
                      aria-valuetext={String(year)}
                      onChange={(e) => {
                        setIsPlaying(false);
                        onSelectYear(Number(e.target.value) as BurdenYear, true);
                      }}
                    />
                    <div className="slider-ticks-proportional" aria-hidden="true">
                      {[2009, 2012, 2015, 2018, 2021, 2023].map((yr) => {
                        const pct = ((yr - 2009) / (2023 - 2009)) * 100;
                        return (
                          <span
                            key={yr}
                            className={FIES_BENCHMARK_YEARS.has(yr) ? 'slider-tick-fies' : undefined}
                            style={{
                              left: `calc(9px + ${pct / 100} * (100% - 18px))`,
                            }}
                          >
                            {yr}
                          </span>
                        );
                      })}
                    </div>
                  </div>
                </div>
              ) : (
                <div className="delta-controls">
                  <span className="control-label">Quick Spans</span>
                  <div className="milestone-buttons" role="group" aria-label="Delta span presets">
                    {DELTA_PRESETS.map((p) => (
                      <button
                        key={p.label}
                        type="button"
                        className="btn btn-sm"
                        aria-pressed={deltaFrom === p.from && deltaTo === p.to}
                        onClick={() => onChangeDeltaSpan(p.from, p.to)}
                      >
                        {p.label}
                      </button>
                    ))}
                  </div>

                  <div className="control-group" style={{ marginLeft: 'auto' }}>
                    <label htmlFor="delta-from-select" className="control-label">
                      From
                    </label>
                    <select
                      id="delta-from-select"
                      className="year-select"
                      value={deltaFrom}
                      onChange={(e) =>
                        onChangeDeltaSpan(Number(e.target.value) as BurdenYear, deltaTo)
                      }
                    >
                      {burdenYears.map((y) => (
                        <option key={y} value={y}>
                          {y}
                        </option>
                      ))}
                    </select>

                    <label htmlFor="delta-to-select" className="control-label">
                      To
                    </label>
                    <select
                      id="delta-to-select"
                      className="year-select"
                      value={deltaTo}
                      onChange={(e) =>
                        onChangeDeltaSpan(deltaFrom, Number(e.target.value) as BurdenYear)
                      }
                    >
                      {burdenYears.map((y) => (
                        <option key={y} value={y}>
                          {y}
                        </option>
                      ))}
                    </select>
                  </div>
                </div>
              )}
            </div>
          }
          tableView={tableView}
        >
          <div className="cartogram-layout">
            {/* Left column: Hand-authored 17-region schematic SVG tile cartogram */}
            <div className="cartogram-stage">
              <svg
                ref={svgRef}
                viewBox={`0 0 ${svgWidth} ${svgHeight}`}
                width="100%"
                role="img"
                aria-label={
                  mode === 'level'
                    ? `Tile map of 17 Philippine regions in ${year}: ${topLevelRegion.name} is highest at ${formatMetricValue('housingBurden', levelData.aggregate.max.value)}, ${lowLevelRegion.name} is lowest at ${formatMetricValue('housingBurden', levelData.aggregate.min.value)}, and the regional average is ${formatMetricValue('housingBurden', levelData.aggregate.simpleMean)}.`
                    : `Tile map of housing burden change from ${deltaFrom} to ${deltaTo}: regional average moved ${formatSignedDeltaPct(deltaData.meanDeltaPct)}.`
                }
                style={{ display: 'block', maxWidth: '580px', width: '100%', height: 'auto', marginInline: 'auto' }}
              >
                <defs>
                  {/* Diagonal hatch for excluded NCR tile */}
                  <pattern
                    id="excl-hatch"
                    width="8"
                    height="8"
                    patternUnits="userSpaceOnUse"
                    patternTransform="rotate(45)"
                  >
                    <rect width="8" height="8" fill="#F1EDE4" />
                    <line x1="0" y1="0" x2="0" y2="8" stroke="#A9A193" strokeWidth="2.5" />
                  </pattern>
                </defs>

                {/* Island-group left marginalia labels & subtle sea-channel rules */}
                <text
                  x={8}
                  y={getTileY(1) + tileH / 2 + 2}
                  fontSize={12}
                  fontWeight={700}
                  fill="#333940"
                >
                  Luzon
                </text>
                <text x={8} y={getTileY(1) + tileH / 2 + 17} fontSize={10.5} fill="#485059">
                  8 regions
                </text>

                <line
                  x1={8}
                  y1={visayasDividerY}
                  x2={svgWidth - padRight}
                  y2={visayasDividerY}
                  stroke="#CFC8BC"
                  strokeWidth={1}
                  strokeDasharray="3 3"
                />

                <text
                  x={8}
                  y={getTileY(4) + tileH / 2 - 2}
                  fontSize={12}
                  fontWeight={700}
                  fill="#333940"
                >
                  Visayas
                </text>
                <text x={8} y={getTileY(4) + tileH / 2 + 13} fontSize={10.5} fill="#485059">
                  3 regions
                </text>

                <line
                  x1={8}
                  y1={mindanaoDividerY}
                  x2={svgWidth - padRight}
                  y2={mindanaoDividerY}
                  stroke="#CFC8BC"
                  strokeWidth={1}
                  strokeDasharray="3 3"
                />

                <text
                  x={8}
                  y={getTileY(5) + tileH - 2}
                  fontSize={12}
                  fontWeight={700}
                  fill="#333940"
                >
                  Mindanao
                </text>
                <text x={8} y={getTileY(5) + tileH + 13} fontSize={10.5} fill="#485059">
                  6 regions
                </text>

                {/* 17 Schematic Region Tiles */}
                {housingDataset.regions.map((region) => {
                  const x = getTileX(region.tile.col);
                  const y = getTileY(region.tile.row);
                  const isSelected = region.id === selectedRegionId;
                  const isExcluded = excludeNcr && region.id === 13;

                  const lvl = levelRowById.get(region.id);
                  const dlt = deltaRowById.get(region.id);

                  let fill = '#ECEFE9';
                  let ink = '#111315';
                  let primaryReadout = '';
                  let ariaDetail = '';

                  const isAboveAverage =
                    !isExcluded &&
                    mode === 'level' &&
                    lvl !== undefined &&
                    lvl.value > levelData.aggregate.simpleMean;

                  if (isExcluded) {
                    fill = 'url(#excl-hatch)';
                    ink = '#3F464E';
                    primaryReadout = 'Excluded';
                    ariaDetail = 'Excluded by NCR sensitivity switch';
                  } else if (mode === 'level' && lvl) {
                    fill =
                      levelScaleMode === 'diverging'
                        ? levelDivScale(lvl.value)
                        : seqScale(lvl.value);
                    ink = pickContrastInk(fill);
                    primaryReadout = formatMetricValue('housingBurden', lvl.value);
                    ariaDetail = `Housing burden ${primaryReadout} in ${year}, ${isAboveAverage ? 'above' : 'at or below'} regional average, rank ${lvl.rank} of ${levelData.aggregate.n}`;
                  } else if (mode === 'delta' && dlt) {
                    const metricVal = deltaUnit === 'pct' ? dlt.deltaPct : dlt.deltaPts;
                    fill = divScale(metricVal);
                    ink = pickContrastInk(fill);
                    const glyph =
                      Math.abs(metricVal) < 0.05 ? '=' : metricVal > 0 ? '▲' : '▼';
                    primaryReadout =
                      deltaUnit === 'pct'
                        ? `${glyph} ${formatSignedDeltaPct(dlt.deltaPct)}`
                        : `${glyph} ${formatSignedDeltaPts(dlt.deltaPts)}`;
                    ariaDetail = `Change ${deltaFrom} to ${deltaTo}: ${formatSignedDeltaPct(dlt.deltaPct)} (${formatSignedDeltaPts(dlt.deltaPts)} index points)`;
                  }

                  return (
                    <g
                      key={region.id}
                      ref={(el) => {
                        tileRefs.current[region.id] = el;
                      }}
                      className="carto-tile-group"
                      role="button"
                      tabIndex={0}
                      aria-pressed={isSelected}
                      aria-label={`${formatRegionLabel(region, 'full')}, ${region.islandGroup}. ${ariaDetail}.`}
                      onClick={() => onSelectRegion(region.id)}
                      onKeyDown={handleTileKeyDown(region)}
                    >
                      {/* Tile body */}
                      <rect
                        className="carto-tile-rect"
                        x={x}
                        y={y}
                        width={tileW}
                        height={tileH}
                        fill={fill}
                        stroke={isSelected ? '#111315' : '#766F63'}
                        strokeWidth={isSelected ? 2.5 : 1}
                      />

                      {/* Non-color above-average marker in top-right corner (WCAG 1.4.1) */}
                      {isAboveAverage && (
                        <text
                          x={x + tileW - 8}
                          y={y + 16}
                          textAnchor="end"
                          fontSize={10}
                          fontWeight={700}
                          fill={ink}
                          aria-hidden="true"
                        >
                          ▲
                        </text>
                      )}

                      {/* Keyboard focus outline */}
                      <rect
                        className="carto-tile-focus"
                        x={x - 3}
                        y={y - 3}
                        width={tileW + 6}
                        height={tileH + 6}
                        fill="none"
                        stroke="transparent"
                        strokeWidth={3}
                        opacity={0}
                      />

                      {/* Region Code (top-left) */}
                      <text
                        x={x + 8}
                        y={y + 17}
                        fontSize={11.5}
                        fontWeight={700}
                        fill={ink}
                        style={{ letterSpacing: '0.03em' }}
                      >
                        {region.code}
                      </text>

                      {/* Primary numeric readout (center) */}
                      <text
                        x={x + 8}
                        y={y + 40}
                        fontSize={mode === 'delta' ? 13 : 16}
                        fontWeight={700}
                        fill={ink}
                        className="data-num"
                      >
                        {primaryReadout}
                      </text>

                      {/* Concise region short name (bottom) */}
                      <text
                        x={x + 8}
                        y={y + 59}
                        fontSize={10.5}
                        fontWeight={600}
                        fill={ink}
                      >
                        {region.shortName}
                      </text>
                    </g>
                  );
                })}
              </svg>

              {/* Dynamic Color Scale Legend */}
              <div className="cartogram-legend" aria-label="Color scale legend">
                {mode === 'level' ? (
                  <>
                    <div className="legend-header">
                      <span>
                        Housing burden ({year}){excludeNcr ? ' — without NCR' : ''}
                      </span>
                      <span className="num">
                        Regional avg ({levelData.aggregate.n}):{' '}
                        <strong>{formatMetricValue('housingBurden', levelCenter)}</strong>
                      </span>
                    </div>
                    <div className="legend-ramp-wrap">
                      <div
                        className="legend-ramp"
                        style={{
                          background: `linear-gradient(to right, ${(levelScaleMode === 'diverging' ? DIV_COLORS : SEQ_COLORS).join(', ')})`,
                        }}
                      />
                      <span
                        className="legend-avg-pin"
                        style={{
                          left:
                            levelScaleMode === 'diverging'
                              ? '50%'
                              : `${Math.max(0, Math.min(100, ((levelCenter - seqMin) / (seqMax - seqMin)) * 100))}%`,
                        }}
                        aria-hidden="true"
                      />
                    </div>
                    <div className="legend-ticks">
                      {levelScaleMode === 'diverging' ? (
                        <>
                          <span>{Math.round(levelCenter - levelMaxDev)} (Below avg)</span>
                          <span style={{ fontWeight: 700, color: 'var(--ink-primary)' }}>
                            Avg {formatMetricValue('housingBurden', levelCenter)}
                          </span>
                          <span>{Math.round(levelCenter + levelMaxDev)} (Above avg)</span>
                        </>
                      ) : (
                        <>
                          <span>{seqMin} (Lower)</span>
                          <span style={{ fontWeight: 700, color: 'var(--ink-primary)' }}>
                            Avg {formatMetricValue('housingBurden', levelCenter)}
                          </span>
                          <span>{seqMax} (Higher)</span>
                        </>
                      )}
                    </div>
                    <div style={{ fontSize: '0.82rem', color: 'var(--ink-secondary)', marginTop: '0.15rem' }}>
                      <strong>▲</strong> Top-right triangle marks regions above the {year} regional
                      average ({formatMetricValue('housingBurden', levelCenter)}).
                    </div>
                  </>
                ) : (
                  <>
                    <div className="legend-header">
                      <span>
                        Change {deltaFrom} → {deltaTo} (
                        {deltaUnit === 'pct' ? '%' : 'Points'})
                      </span>
                      <span className="num">
                        Avg change:{' '}
                        {deltaUnit === 'pct'
                          ? formatSignedDeltaPct(deltaData.meanDeltaPct)
                          : formatSignedDeltaPts(deltaData.meanDeltaPts)}
                      </span>
                    </div>
                    <div
                      className="legend-ramp"
                      style={{
                        background: `linear-gradient(to right, ${DIV_COLORS.join(', ')})`,
                      }}
                    />
                    <div className="legend-ticks">
                      <span>
                        ▼{' '}
                        {deltaUnit === 'pct'
                          ? `-${Math.round(deltaMaxAbs)}%`
                          : `-${deltaMaxAbs.toFixed(0)} pts`}{' '}
                        (Declined)
                      </span>
                      <span>= 0 (No change)</span>
                      <span>
                        ▲{' '}
                        {deltaUnit === 'pct'
                          ? `+${Math.round(deltaMaxAbs)}%`
                          : `+${deltaMaxAbs.toFixed(0)} pts`}{' '}
                        (Increased)
                      </span>
                    </div>
                  </>
                )}
                {excludeNcr && (
                  <div style={{ fontSize: '0.72rem', color: 'var(--ink-muted)', marginTop: '0.15rem' }}>
                    Diagonal hatch = NCR excluded by toggle.
                  </div>
                )}
              </div>
            </div>

            {/* Right column: Selected Region Broadsheet Ledger & 15-Year Mini-Trajectory */}
            <aside
              className="region-inspector"
              aria-label={`Selected region details: ${selectedRegion.name}`}
            >
              <div>
                <div className="inspector-kicker">
                  <span>{selectedRegion.islandGroup}</span>
                  <span className="num">{selectedRegion.code}</span>
                </div>
                <h3 className="inspector-name">{selectedRegion.name}</h3>
                {selectedRegion.officialName.trim().toLowerCase() !==
                  selectedRegion.name.trim().toLowerCase() && (
                  <div className="inspector-official">{selectedRegion.officialName}</div>
                )}
              </div>

              <div className="inspector-stats-grid">
                <div>
                  <div className="inspector-stat-label">Housing Burden ({year})</div>
                  <div className="inspector-stat-val">
                    {formatMetricValue('housingBurden', getBurdenValue(selectedRegionId, year))}
                  </div>
                  <div className="inspector-stat-note">
                    {selectedLevelRow?.excludedByToggle
                      ? 'Hidden by NCR filter'
                      : `Rank #${selectedLevelRow?.rank ?? '—'} of ${levelData.aggregate.n}`}
                  </div>
                </div>

                <div>
                  <div className="inspector-stat-label">
                    vs. Regional Avg ({year})
                  </div>
                  <div className="inspector-stat-val">
                    {selectedLevelRow?.excludedByToggle
                      ? '—'
                      : formatSignedDeltaPts(selectedLevelRow?.diffFromMean ?? 0)}
                  </div>
                  <div className="inspector-stat-note">
                    Avg ={' '}
                    <span className="num">
                      {formatMetricValue('housingBurden', getBurdenAggregate(year, excludeNcr).simpleMean)}
                    </span>
                  </div>
                </div>

                <div>
                  <div className="inspector-stat-label">
                    {mode === 'delta'
                      ? `Change, ${deltaFrom} to ${deltaTo}`
                      : 'Change, 2009 to 2023'}
                  </div>
                  <div className="inspector-stat-val">
                    {mode === 'delta' && selectedDeltaRow
                      ? formatSignedDeltaPct(selectedDeltaRow.deltaPct)
                      : formatSignedDeltaPct(pct09To23)}
                  </div>
                  <div className="inspector-stat-note">
                    {mode === 'delta' && selectedDeltaRow
                      ? `${formatSignedDeltaPts(selectedDeltaRow.deltaPts)} pts`
                      : `${formatMetricValue('housingBurden', val2009)} → ${formatMetricValue('housingBurden', val2023)}`}
                  </div>
                </div>

                <div>
                  <div className="inspector-stat-label">2018–2021 Change</div>
                  <div className="inspector-stat-val">
                    {formatSignedDeltaPct(
                      ((getBurdenValue(selectedRegionId, 2021) -
                        getBurdenValue(selectedRegionId, 2018)) /
                        getBurdenValue(selectedRegionId, 2018)) *
                        100
                    )}
                  </div>
                  <div className="inspector-stat-note">
                    {formatMetricValue('housingBurden', getBurdenValue(selectedRegionId, 2018))} →{' '}
                    {formatMetricValue('housingBurden', getBurdenValue(selectedRegionId, 2021))}
                  </div>
                </div>
              </div>

              {/* 15-Year Mini-Trajectory Sparkline (D3) */}
              <div>
                <div
                  style={{
                    display: 'flex',
                    justifyContent: 'space-between',
                    alignItems: 'baseline',
                    marginBottom: '0.35rem',
                    fontSize: '0.73rem',
                  }}
                >
                  <strong style={{ color: 'var(--ink-secondary)' }}>
                    Housing Burden (2009–2023)
                  </strong>
                  <span style={{ color: 'var(--ink-muted)' }}>
                    Solid = {selectedRegion.code} · Dashed = Avg
                  </span>
                </div>
                <svg
                  viewBox={`0 0 ${sparkW} ${sparkH}`}
                  width="100%"
                  role="img"
                  aria-label={`Line trajectory for ${selectedRegion.name} from 2009 (${formatMetricValue('housingBurden', val2009)}) to 2023 (${formatMetricValue('housingBurden', val2023)}) compared with the unweighted regional simple mean.`}
                  style={{ display: 'block', background: '#FFFDF9', border: '1px solid #D6CFC2' }}
                >
                  {/* Y ticks */}
                  {[sparkYMin, Math.round((sparkYMin + sparkYMax) / 2), sparkYMax].map((tv) => (
                    <g key={tv}>
                      <line
                        x1={sparkPad.left}
                        y1={sparkY(tv)}
                        x2={sparkW - sparkPad.right}
                        y2={sparkY(tv)}
                        stroke="#ECE7DC"
                        strokeWidth={1}
                      />
                      <text
                        x={sparkPad.left - 5}
                        y={sparkY(tv) + 4}
                        textAnchor="end"
                        fontSize={10.5}
                        fill="#333940"
                        className="tick-label"
                      >
                        {tv}
                      </text>
                    </g>
                  ))}

                  {/* Highlighted Delta window shading when in Delta mode */}
                  {mode === 'delta' && deltaFrom !== deltaTo && (
                    <rect
                      x={Math.min(sparkX(deltaFrom), sparkX(deltaTo))}
                      y={sparkPad.top}
                      width={Math.abs(sparkX(deltaTo) - sparkX(deltaFrom))}
                      height={sparkH - sparkPad.top - sparkPad.bottom}
                      fill="#1D4E89"
                      opacity={0.1}
                    />
                  )}

                  {/* Active year vertical hairline in Level mode */}
                  {mode === 'level' && (
                    <line
                      x1={sparkX(year)}
                      y1={sparkPad.top}
                      x2={sparkX(year)}
                      y2={sparkH - sparkPad.bottom}
                      stroke="#B33A1A"
                      strokeWidth={1.2}
                      strokeDasharray="2 2"
                    />
                  )}

                  {/* Unweighted simple mean dashed trajectory */}
                  <path
                    d={meanLinePath}
                    fill="none"
                    stroke="#1D4E89"
                    strokeWidth={1.5}
                    strokeDasharray="4 3"
                  />

                  {/* Selected region solid trajectory */}
                  <path
                    d={regionLinePath}
                    fill="none"
                    stroke="#111315"
                    strokeWidth={2.2}
                  />

                  {/* All year dots: solid = FIES survey year, hollow = estimated year */}
                  {selectedTrajectory.map((pt) => {
                    const est = isEstimatedYear('housingBurden', pt.year);
                    return (
                      <circle
                        key={pt.year}
                        cx={sparkX(pt.year)}
                        cy={sparkY(pt.value)}
                        r={est ? 2.2 : 3}
                        fill={est ? '#FFFDF9' : '#111315'}
                        stroke="#111315"
                        strokeWidth={1.3}
                      />
                    );
                  })}

                  {/* Active year focal dot */}
                  {mode === 'level' && (
                    <circle
                      cx={sparkX(year)}
                      cy={sparkY(getBurdenValue(selectedRegionId, year))}
                      r={4.2}
                      fill="#B33A1A"
                      stroke="#FFFDF9"
                      strokeWidth={1.4}
                    />
                  )}

                  {/* X year labels */}
                  {[2009, 2015, 2018, 2021, 2023].map((yr) => (
                    <text
                      key={yr}
                      x={sparkX(yr)}
                      y={sparkH - 5}
                      textAnchor="middle"
                      fontSize={10.5}
                      fill="#333940"
                      className="tick-label"
                    >
                      {yr}
                    </text>
                  ))}
                </svg>
              </div>

              {/* Quick select dropdown & Open in Explorer button */}
              <div style={{ display: 'flex', flexDirection: 'column', gap: '0.6rem' }}>
                <div>
                  <label
                    htmlFor="inspector-region-select"
                    className="control-label"
                    style={{ display: 'block', marginBottom: '0.3rem' }}
                  >
                    Jump to Region
                  </label>
                  <select
                    id="inspector-region-select"
                    className="year-select"
                    style={{ width: '100%' }}
                    value={selectedRegionId}
                    onChange={(e) => onSelectRegion(Number(e.target.value) as RegionId)}
                  >
                    {housingDataset.regions.map((r) => (
                      <option key={r.id} value={r.id}>
                        {formatRegionLabel(r, 'full')} ({r.islandGroup})
                      </option>
                    ))}
                  </select>
                </div>

                <button
                  type="button"
                  className="btn btn-sm no-print"
                  style={{ width: '100%' }}
                  onClick={() => onOpenInExplorer(selectedRegionId)}
                >
                  Open {selectedRegion.shortName} in Explorer →
                </button>
              </div>
            </aside>
          </div>
        </FigurePlate>
      </div>
    </section>
  );
}
