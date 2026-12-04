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
import {
  phRegionsGeo,
  projectPhilippinesMap,
  projectSingleFeatureToBox,
  type ProjectedRegion,
} from '../lib/geoProject';
import type { CartogramMode, DeltaUnit } from '../lib/router';
import type { BurdenYear, RegionId } from '../types/data';
import { FigurePlate } from './FigurePlate';

interface PhilippineChoroplethMapProps {
  year: BurdenYear;
  selectedRegionId: RegionId;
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
  { from: 2013, to: 2023, label: '2013 → 2023 (11 yrs)' },
  { from: 2018, to: 2021, label: '2018 → 2021 (Jump)' },
  { from: 2021, to: 2022, label: '2021 → 2022 (Drop)' },
];

// Green-to-Red sequential choropleth ramp (low burden = green -> moderate = yellow/amber -> high = red)
const LEVEL_G2R_COLORS = ['#1B7837', '#78B86A', '#F2D675', '#E07A3D', '#B2182B'];

// Diverging green <-> warm paper <-> red ramp for Change Over Time mode
const DELTA_G2R_COLORS = ['#1B7837', '#86C278', '#F4F1EA', '#E07A3D', '#B2182B'];

/**
 * Hand-tuned geographic label offsets (dx, dy) from region centroid for uncluttered
 * direct region code placement on the 560x700 Philippine archipelago projection.
 */
const LABEL_OFFSETS: Partial<Record<RegionId, { dx: number; dy: number; leader?: boolean }>> = {
  1: { dx: -26, dy: -4, leader: true },   // Ilocos (west coast)
  2: { dx: 24, dy: -8, leader: true },    // Cagayan Valley (NE Luzon)
  14: { dx: 0, dy: -2 },                  // CAR (center N Luzon)
  3: { dx: 0, dy: 2 },                    // Central Luzon
  4: { dx: 36, dy: 4, leader: true },     // CALABARZON
  5: { dx: 26, dy: 12, leader: true },    // Bicol
  17: { dx: -16, dy: 2 },                 // MIMAROPA (Palawan)
  6: { dx: -26, dy: -10, leader: true },  // W. Visayas
  7: { dx: 8, dy: 2 },                    // C. Visayas
  8: { dx: 28, dy: -4, leader: true },    // E. Visayas
  9: { dx: -24, dy: 6, leader: true },    // Zamboanga
  10: { dx: 0, dy: -2 },                  // N. Mindanao
  16: { dx: 30, dy: -8, leader: true },   // Caraga
  11: { dx: 28, dy: 10, leader: true },   // Davao
  12: { dx: 4, dy: 16 },                  // SOCCSKSARGEN
  15: { dx: -36, dy: 26, leader: true },  // BARMM
};

/**
 * Picks black or white text strictly maximizing WCAG contrast (>= 4.58:1 everywhere).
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
  const contrastWhite = 1.05 / (lum + 0.05);
  const contrastDark = (lum + 0.05) / 0.05;
  return contrastWhite >= contrastDark ? '#FFFFFF' : '#000000';
}

function findGeographicNeighbor(
  current: ProjectedRegion,
  direction: 'ArrowUp' | 'ArrowDown' | 'ArrowLeft' | 'ArrowRight',
  all: readonly ProjectedRegion[]
): RegionId | null {
  const candidates = all.filter((r) => {
    if (r.regionId === current.regionId) return false;
    const dx = r.anchorX - current.anchorX;
    const dy = r.anchorY - current.anchorY;
    if (direction === 'ArrowUp') return dy < -6;
    if (direction === 'ArrowDown') return dy > 6;
    if (direction === 'ArrowLeft') return dx < -6;
    return dx > 6;
  });
  if (candidates.length === 0) return null;

  let best = candidates[0]!;
  let bestScore = Infinity;
  for (const r of candidates) {
    const dx = Math.abs(r.anchorX - current.anchorX);
    const dy = Math.abs(r.anchorY - current.anchorY);
    const score =
      direction === 'ArrowUp' || direction === 'ArrowDown'
        ? dy + dx * 1.8
        : dx + dy * 1.8;
    if (score < bestScore) {
      bestScore = score;
      best = r;
    }
  }
  return best.regionId;
}

export function PhilippineChoroplethMap({
  year,
  selectedRegionId,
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
}: PhilippineChoroplethMapProps): ReactNode {
  const svgRef = useRef<SVGSVGElement | null>(null);
  const regionRefs = useRef<Partial<Record<RegionId, SVGGElement | null>>>({});
  const [hoveredId, setHoveredId] = useState<RegionId | null>(null);
  const [isPlaying, setIsPlaying] = useState(false);
  const [playSpeed, setPlaySpeed] = useState<0.5 | 1 | 2>(1);
  const [prefersReducedMotion, setPrefersReducedMotion] = useState<boolean>(() =>
    typeof window !== 'undefined'
      ? window.matchMedia('(prefers-reduced-motion: reduce)').matches
      : false
  );

  const studyYears = housingDataset.metadata.panelYears;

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

  useEffect(() => {
    if (mode === 'delta' && isPlaying) {
      setIsPlaying(false);
    }
  }, [mode, isPlaying]);

  useEffect(() => {
    if (!isPlaying || prefersReducedMotion) return;
    const baseMs = playSpeed === 0.5 ? 1300 : playSpeed === 2 ? 360 : 700;

    const timer = window.setTimeout(() => {
      const idx = studyYears.indexOf(year);
      if (idx < 0 || idx >= studyYears.length - 1) {
        setIsPlaying(false);
        return;
      }
      const nextYear = studyYears[idx + 1];
      if (nextYear !== undefined) {
        onSelectYear(nextYear, true);
        if (nextYear === studyYears[studyYears.length - 1]) {
          setIsPlaying(false);
        }
      }
    }, baseMs);

    return () => window.clearTimeout(timer);
  }, [isPlaying, prefersReducedMotion, playSpeed, year, studyYears, onSelectYear]);

  const handleTogglePlay = (): void => {
    if (prefersReducedMotion) return;
    if (isPlaying) {
      setIsPlaying(false);
      return;
    }
    if (year === studyYears[studyYears.length - 1]) {
      onSelectYear(2013, true);
    }
    setIsPlaying(true);
  };

  // Level-mode data & green-to-red sequential scale across 2013–2023 domain
  const levelData = useMemo(() => getRankedBurdenForYear(year), [year]);
  const [seqMin, seqMax] = useMemo(() => getBurdenDomain(), []);
  const levelMean = levelData.aggregate.simpleMean;

  const levelScale = useMemo(() => {
    const step = (seqMax - seqMin) / (LEVEL_G2R_COLORS.length - 1);
    const stops = LEVEL_G2R_COLORS.map((_, i) => seqMin + i * step);
    return scaleLinear<string>().domain(stops).range(LEVEL_G2R_COLORS).clamp(true);
  }, [seqMin, seqMax]);

  // Delta-mode data & green-to-red diverging scale
  const deltaData = useMemo(() => getBurdenDeltaRows(deltaFrom, deltaTo), [deltaFrom, deltaTo]);
  const deltaMaxAbs = deltaUnit === 'pct' ? deltaData.maxAbsPct : deltaData.maxAbsPts;

  const deltaScale = useMemo(() => {
    const half = deltaMaxAbs / 2;
    return scaleLinear<string>()
      .domain([-deltaMaxAbs, -half, 0, half, deltaMaxAbs])
      .range(DELTA_G2R_COLORS)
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

  // Geographic SVG projection (560 × 700 archipelago canvas + enlarged NCR inset box in open sea)
  const svgWidth = 560;
  const svgHeight = 700;
  const mapProjection = useMemo(
    () =>
      projectPhilippinesMap(svgWidth, svgHeight, {
        top: 24,
        right: 24,
        bottom: 24,
        left: 34,
      }),
    []
  );

  const ncrInsetBox = { x: 16, y: 186, width: 168, height: 118 };
  const ncrInsetPolygonD = useMemo(
    () =>
      projectSingleFeatureToBox(13, {
        x: ncrInsetBox.x + 8,
        y: ncrInsetBox.y + 28,
        width: 56,
        height: 82,
        pad: 4,
      }),
    []
  );

  const ncrProjected = mapProjection.regions.find((r) => r.regionId === 13);

  // Selected region inspector data
  const selectedRegion = getRegionMeta(selectedRegionId);
  const selectedLevelRow = levelRowById.get(selectedRegionId);
  const selectedDeltaRow = deltaRowById.get(selectedRegionId);
  const selectedTrajectory = useMemo(
    () => getRegionBurdenTrajectory(selectedRegionId),
    [selectedRegionId]
  );

  const val2013 = getBurdenValue(selectedRegionId, 2013);
  const val2023 = getBurdenValue(selectedRegionId, 2023);
  const pct13To23 = ((val2023 - val2013) / val2013) * 100;

  // Mini sparkline geometry for Inspector (2013–2023)
  const sparkW = 300;
  const sparkH = 104;
  const sparkPad = { top: 14, right: 16, bottom: 24, left: 34 };
  const sparkX = scaleLinear().domain([2013, 2023]).range([sparkPad.left, sparkW - sparkPad.right]);
  const sparkValues = selectedTrajectory.flatMap((d) => [d.value, d.meanAll]);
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
    line<{ year: BurdenYear; meanAll: number }>()
      .x((d) => sparkX(d.year))
      .y((d) => sparkY(d.meanAll))(selectedTrajectory) ?? '';

  const handleRegionKeyDown =
    (proj: ProjectedRegion) =>
    (e: KeyboardEvent<SVGGElement>): void => {
      if (e.key === 'Enter' || e.key === ' ') {
        e.preventDefault();
        onSelectRegion(proj.regionId);
        return;
      }
      if (e.key === 'Escape') {
        e.preventDefault();
        setIsPlaying(false);
        setHoveredId(null);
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
        const neighborId = findGeographicNeighbor(proj, e.key, mapProjection.regions);
        if (neighborId !== null) {
          onSelectRegion(neighborId);
          setHoveredId(neighborId);
          regionRefs.current[neighborId]?.focus();
        }
      }
    };

  const topLevelRegion = getRegionMeta(levelData.aggregate.max.regionId);
  const lowLevelRegion = getRegionMeta(levelData.aggregate.min.regionId);
  const topGrower = deltaData.rows[0];
  const topDropper = deltaData.rows[deltaData.rows.length - 1];

  const figureTitle =
    mode === 'level'
      ? `${topLevelRegion.shortName} leads at ${formatMetricValue('housingBurden', levelData.aggregate.max.value)} while ${lowLevelRegion.shortName} is lowest at ${formatMetricValue('housingBurden', levelData.aggregate.min.value)}, ${year}`
      : deltaFrom === deltaTo
        ? `No change in housing burden (${deltaFrom} to ${deltaTo})`
        : topGrower && topDropper
          ? `${topGrower.region.shortName} shifted ${formatSignedDeltaPct(topGrower.deltaPct)} while ${topDropper.region.shortName} shifted ${formatSignedDeltaPct(topDropper.deltaPct)}, ${deltaFrom} to ${deltaTo}`
          : `Change in housing burden across regions, ${deltaFrom} to ${deltaTo}`;

  const figureSubtitle =
    mode === 'level'
      ? `Geographic choropleth map of all 17 Philippine regions (green = lower burden, yellow/amber = moderate, red = higher burden; regional average: ${formatMetricValue('housingBurden', levelMean)}). Click any region or the enlarged NCR inset to inspect its 2013–2023 trend.`
      : `Geographic map of housing burden change from ${deltaFrom} to ${deltaTo} (${deltaUnit === 'pct' ? '%' : 'index points'}). Regional average shifted ${formatSignedDeltaPct(deltaData.meanDeltaPct)} (${formatSignedDeltaPts(deltaData.meanDeltaPts)} pts).`;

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
              `Diff vs Regional Avg (${formatMetricValue('housingBurden', levelMean)})`,
              'Data Flags',
            ],
            rows: levelData.rows.map((r) => [
              r.rank,
              r.region.code,
              r.region.name,
              r.region.islandGroup,
              r.value,
              Number(r.diffFromMean.toFixed(2)),
              r.flags.map((f) => f.badge).join('; '),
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
              r.rank,
              r.region.code,
              r.region.name,
              r.fromValue,
              r.toValue,
              Number(r.deltaPts.toFixed(2)),
              Number(r.deltaPct.toFixed(2)),
            ]),
          },
    [mode, year, levelMean, levelData.rows, deltaFrom, deltaTo, deltaData.rows]
  );

  // Check if any specific regional anomaly flag applies in the current view (dashed/hatched outline)
  const isRegionSpecificallyFlagged = (rid: RegionId): boolean => {
    const flags =
      mode === 'level'
        ? (levelRowById.get(rid)?.flags ?? [])
        : (deltaRowById.get(rid)?.flags ?? []);
    // Region-specific flags: flag-3 (Ilocos 2020-21 repeat), flag-4 (MIMAROPA 2014 spike), flag-5 (2016-17 repeats)
    return flags.some((f) => f.id === 'flag-3' || f.id === 'flag-4' || f.id === 'flag-5');
  };

  const anyRegionSpecificallyFlagged = useMemo(
    () => housingDataset.regions.some((r) => isRegionSpecificallyFlagged(r.id)),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [mode, year, deltaFrom, deltaTo, levelRowById, deltaRowById]
  );

  const isCarryForward2023 =
    (mode === 'level' && year === 2023) ||
    (mode === 'delta' && (deltaFrom === 2023 || deltaTo === 2023));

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
            Figure 2 underlying data: 17-region housing burden index in {year} (all 17 Philippine
            regions).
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
                vs. Avg ({formatMetricValue('housingBurden', levelMean)})
              </th>
              <th scope="col">Notes</th>
            </tr>
          </thead>
          <tbody>
            {levelData.rows.map((r) => (
              <tr
                key={r.region.id}
                className={r.region.id === selectedRegionId ? 'row-selected' : undefined}
              >
                <td className="mono">#{r.rank}</td>
                <td className="mono">{r.region.code}</td>
                <th scope="row">{r.region.name}</th>
                <td>{r.region.islandGroup}</td>
                <td className="num">{formatMetricValue('housingBurden', r.value)}</td>
                <td className="num">{formatSignedDeltaPts(r.diffFromMean)}</td>
                <td>{r.flags.map((f) => f.badge).join(', ') || '—'}</td>
              </tr>
            ))}
          </tbody>
        </table>
      ) : (
        <table className="broadsheet-table">
          <caption>
            Figure 2 underlying data (Change mode): Change in housing burden index from {deltaFrom}{' '}
            to {deltaTo} across all 17 Philippine regions.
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
                className={r.region.id === selectedRegionId ? 'row-selected' : undefined}
              >
                <td className="mono">#{r.rank}</td>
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
        Note: Within 2013–2023, FIES survey years are 2015, 2018, and 2021; other years are marked
        est. (2022 and 2023 values are identical across all 17 regions).
      </p>
    </div>
  );

  const stepYear = (delta: -1 | 1): void => {
    setIsPlaying(false);
    const idx = studyYears.indexOf(year);
    const nextIdx = Math.max(0, Math.min(studyYears.length - 1, idx + delta));
    const nextYr = studyYears[nextIdx];
    if (nextYr !== undefined) onSelectYear(nextYr);
  };

  // NCR inset values
  const ncrLvl = levelRowById.get(13);
  const ncrDlt = deltaRowById.get(13);
  const ncrFill =
    mode === 'level' && ncrLvl
      ? levelScale(ncrLvl.value)
      : mode === 'delta' && ncrDlt
        ? deltaScale(deltaUnit === 'pct' ? ncrDlt.deltaPct : ncrDlt.deltaPts)
        : '#B2182B';
  const ncrReadout =
    mode === 'level' && ncrLvl
      ? formatMetricValue('housingBurden', ncrLvl.value)
      : mode === 'delta' && ncrDlt
        ? deltaUnit === 'pct'
          ? formatSignedDeltaPct(ncrDlt.deltaPct)
          : `${formatSignedDeltaPts(ncrDlt.deltaPts)} pts`
        : '';
  const ncrAboveAvg = mode === 'level' && ncrLvl !== undefined && ncrLvl.value > levelMean;

  // Hovered tooltip region (excluding NCR since NCR already has its dedicated enlarged inset)
  const hoveredProj =
    hoveredId !== null && hoveredId !== 13
      ? mapProjection.regions.find((r) => r.regionId === hoveredId) ?? null
      : null;

  return (
    <section id="map" className="atlas-section" aria-labelledby="figure-2-title">
      <div className="container">
        <FigurePlate
          id="figure-2"
          figureNumber="Figure 2"
          title={figureTitle}
          subtitle={figureSubtitle}
          sourceLine={`Source: PSA FIES series (2013–2023) compiled in All Data for Housing Burden.xlsx. Map boundaries: ${phRegionsGeo.metadata.source} (${phRegionsGeo.metadata.license}).`}
          filenameBase={
            mode === 'level'
              ? `figure-2-philippines-map-level-${year}`
              : `figure-2-philippines-map-delta-${deltaFrom}-${deltaTo}-${deltaUnit}`
          }
          svgRef={svgRef}
          csvData={figureCsvData}
          highlighted={highlighted}
          toolbar={
            <div className="cartogram-toolbar">
              <div className="cartogram-toolbar-row">
                <div className="control-group">
                  <span className="control-label" id="map-mode-label">
                    View
                  </span>
                  <div className="segmented" role="group" aria-labelledby="map-mode-label">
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

                {mode === 'delta' && (
                  <div className="control-group">
                    <span className="control-label" id="delta-unit-label">
                      Show as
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
                      disabled={year === 2013}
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
                            : 'Play 2013 to 2023'
                      }
                      title={
                        prefersReducedMotion
                          ? 'Reduced motion is enabled — use Prev, Next, or the year slider'
                          : isPlaying
                            ? 'Pause timeline playback'
                            : 'Step from 2013 through 2023 and stop at 2023'
                      }
                      onClick={handleTogglePlay}
                    >
                      {isPlaying ? 'Pause' : 'Play 2013–23'}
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
                      style={{ minHeight: '36px', padding: '0.2rem 0.45rem', fontSize: '0.8rem' }}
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
                    <label htmlFor="map-year-slider" className="sr-only">
                      Select year between 2013 and 2023
                    </label>
                    <input
                      id="map-year-slider"
                      type="range"
                      className="year-slider"
                      min={2013}
                      max={2023}
                      step={1}
                      value={year}
                      aria-valuetext={formatYearWithEst('housingBurden', year)}
                      onChange={(e) => {
                        setIsPlaying(false);
                        onSelectYear(Number(e.target.value) as BurdenYear, true);
                      }}
                    />
                    <div className="slider-ticks-proportional" aria-hidden="true">
                      {[2013, 2015, 2018, 2021, 2023].map((yr) => {
                        const pct = ((yr - 2013) / (2023 - 2013)) * 100;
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
                  <span className="control-label">Quick spans</span>
                  <div className="milestone-buttons" role="group" aria-label="Change period presets">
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
                      {studyYears.map((y) => (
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
                      {studyYears.map((y) => (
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
            {/* Left column: Geographic 17-region Philippine Choropleth Map + Enlarged NCR Inset */}
            <div className="cartogram-stage">
              <svg
                ref={svgRef}
                viewBox={`0 0 ${svgWidth} ${svgHeight}`}
                width="100%"
                role="img"
                aria-label={
                  mode === 'level'
                    ? `Geographic choropleth map of housing burden across all 17 Philippine regions in ${year}: ${topLevelRegion.name} is highest at ${formatMetricValue('housingBurden', levelData.aggregate.max.value)}, ${lowLevelRegion.name} is lowest at ${formatMetricValue('housingBurden', levelData.aggregate.min.value)}, and the regional average is ${formatMetricValue('housingBurden', levelMean)}.`
                    : `Geographic map of housing burden change from ${deltaFrom} to ${deltaTo} across all 17 Philippine regions: regional average moved ${formatSignedDeltaPct(deltaData.meanDeltaPct)}.`
                }
                className="geo-choropleth-svg"
                style={{
                  display: 'block',
                  maxWidth: '580px',
                  width: '100%',
                  height: 'auto',
                  marginInline: 'auto',
                }}
              >
                <defs>
                  {/* Non-color diagonal hatch overlay for flagged regional observations */}
                  <pattern
                    id="flag-hatch"
                    width="7"
                    height="7"
                    patternUnits="userSpaceOnUse"
                    patternTransform="rotate(45)"
                  >
                    <line x1="0" y1="0" x2="0" y2="7" stroke="#111315" strokeWidth="1.4" strokeOpacity="0.45" />
                  </pattern>
                </defs>

                {/* Subtle warm-paper maritime canvas */}
                <rect
                  x={1}
                  y={1}
                  width={svgWidth - 2}
                  height={svgHeight - 2}
                  fill="#F5F3EE"
                  stroke="#D6CFC2"
                  strokeWidth={1}
                />

                {/* Subtle cartographic sea labels */}
                <text x={32} y={136} fontSize={11} fontStyle="italic" fill="#485059" opacity={0.78}>
                  West Philippine Sea
                </text>
                <text x={412} y={248} fontSize={11} fontStyle="italic" fill="#485059" opacity={0.78}>
                  Philippine Sea
                </text>
                <text x={208} y={536} fontSize={11} fontStyle="italic" fill="#485059" opacity={0.78}>
                  Sulu Sea
                </text>

                {/* 17 Geographic Region Polygons */}
                {mapProjection.regions.map((proj) => {
                  const region = getRegionMeta(proj.regionId);
                  const isSelected = proj.regionId === selectedRegionId;
                  const isHovered = proj.regionId === hoveredId;
                  const lvl = levelRowById.get(proj.regionId);
                  const dlt = deltaRowById.get(proj.regionId);
                  const isFlagged = isRegionSpecificallyFlagged(proj.regionId);

                  let fill = '#ECEFE9';
                  let ariaDetail = '';
                  const isAboveAvg =
                    mode === 'level' && lvl !== undefined && lvl.value > levelMean;

                  if (mode === 'level' && lvl) {
                    fill = levelScale(lvl.value);
                    ariaDetail = `Housing burden ${formatMetricValue('housingBurden', lvl.value)} in ${year}, ${isAboveAvg ? 'above' : 'at or below'} regional average, rank ${lvl.rank} of 17`;
                  } else if (mode === 'delta' && dlt) {
                    const metricVal = deltaUnit === 'pct' ? dlt.deltaPct : dlt.deltaPts;
                    fill = deltaScale(metricVal);
                    ariaDetail = `Change ${deltaFrom} to ${deltaTo}: ${formatSignedDeltaPct(dlt.deltaPct)} (${formatSignedDeltaPts(dlt.deltaPts)} index points)`;
                  }

                  const flagBadges =
                    mode === 'level'
                      ? (lvl?.flags.map((f) => f.badge) ?? [])
                      : (dlt?.flags.map((f) => f.badge) ?? []);

                  return (
                    <g
                      key={proj.regionId}
                      ref={(el) => {
                        // NCR focuses via the generous inset button below so tiny polygon isn't a duplicate tab stop
                        if (proj.regionId !== 13) {
                          regionRefs.current[proj.regionId] = el;
                        }
                      }}
                      className="geo-region-group"
                      role={proj.regionId === 13 ? undefined : 'button'}
                      tabIndex={proj.regionId === 13 ? undefined : 0}
                      aria-pressed={proj.regionId === 13 ? undefined : isSelected}
                      aria-label={
                        proj.regionId === 13
                          ? undefined
                          : `${formatRegionLabel(region, 'full')}, ${region.islandGroup}. ${ariaDetail}${flagBadges.length > 0 ? `. Note: ${flagBadges.join(', ')}` : ''}. Use arrow keys to move geographically, Enter to select.`
                      }
                      onClick={() => onSelectRegion(proj.regionId)}
                      onMouseEnter={() => setHoveredId(proj.regionId)}
                      onMouseLeave={() => setHoveredId(null)}
                      onFocus={proj.regionId === 13 ? undefined : () => setHoveredId(proj.regionId)}
                      onBlur={proj.regionId === 13 ? undefined : () => setHoveredId(null)}
                      onKeyDown={proj.regionId === 13 ? undefined : handleRegionKeyDown(proj)}
                    >
                      <path
                        d={proj.pathD}
                        className="geo-region-path"
                        fill={fill}
                        stroke={isSelected ? '#111315' : isHovered ? '#111315' : '#FAF8F4'}
                        strokeWidth={isSelected ? 2.4 : isHovered ? 1.8 : 0.9}
                        strokeDasharray={isFlagged && !isSelected ? '4 2' : undefined}
                        strokeLinejoin="round"
                      />
                      {isFlagged && (
                        <path
                          d={proj.pathD}
                          fill="url(#flag-hatch)"
                          stroke="#111315"
                          strokeWidth={isSelected ? 2.4 : 1.1}
                          strokeDasharray="4 2"
                          style={{ pointerEvents: 'none' }}
                        />
                      )}
                    </g>
                  );
                })}

                {/* Direct Region Code & Selected-Value Callouts (all regions except NCR which has the enlarged inset) */}
                {mapProjection.regions
                  .filter((p) => p.regionId !== 13)
                  .map((proj) => {
                    const region = getRegionMeta(proj.regionId);
                    const off = LABEL_OFFSETS[proj.regionId] ?? { dx: 0, dy: 0 };
                    const lx = proj.anchorX + off.dx;
                    const ly = proj.anchorY + off.dy;
                    const isSelected = proj.regionId === selectedRegionId;
                    const lvl = levelRowById.get(proj.regionId);
                    const dlt = deltaRowById.get(proj.regionId);
                    const aboveAvg =
                      mode === 'level' && lvl !== undefined && lvl.value > levelMean;

                    const readout =
                      mode === 'level' && lvl
                        ? formatMetricValue('housingBurden', lvl.value)
                        : mode === 'delta' && dlt
                          ? deltaUnit === 'pct'
                            ? formatSignedDeltaPct(dlt.deltaPct)
                            : formatSignedDeltaPts(dlt.deltaPts)
                          : '';

                    return (
                      <g key={`lbl-${proj.regionId}`} style={{ pointerEvents: 'none' }} aria-hidden="true">
                        {off.leader && (
                          <line
                            x1={proj.anchorX}
                            y1={proj.anchorY}
                            x2={lx}
                            y2={ly - 3}
                            stroke="#485059"
                            strokeWidth={0.9}
                          />
                        )}
                        <text
                          x={lx}
                          y={ly}
                          textAnchor="middle"
                          fontSize={isSelected ? 12 : 10.5}
                          fontWeight={isSelected ? 700 : 600}
                          fill="#111315"
                          className="data-num"
                          style={{
                            paintOrder: 'stroke',
                            stroke: '#FFFDF9',
                            strokeWidth: 3.8,
                            strokeLinejoin: 'round',
                          }}
                        >
                          {region.code}
                          {aboveAvg ? '▲' : ''}
                        </text>
                        {isSelected && (
                          <text
                            x={lx}
                            y={ly + 13}
                            textAnchor="middle"
                            fontSize={11}
                            fontWeight={700}
                            fill="#111315"
                            className="data-num"
                            style={{
                              paintOrder: 'stroke',
                              stroke: '#FFFDF9',
                              strokeWidth: 4,
                              strokeLinejoin: 'round',
                            }}
                          >
                            {readout}
                          </text>
                        )}
                      </g>
                    );
                  })}

                {/* Pinpoint Locator & Leader Line from Enlarged NCR Inset Box to Metro Manila */}
                {ncrProjected && (
                  <g style={{ pointerEvents: 'none' }} aria-hidden="true">
                    <polyline
                      points={`${ncrInsetBox.x + ncrInsetBox.width},${ncrInsetBox.y + 74} ${ncrProjected.anchorX - 24},${ncrInsetBox.y + 74} ${ncrProjected.anchorX},${ncrProjected.anchorY}`}
                      fill="none"
                      stroke="#111315"
                      strokeWidth={1.3}
                    />
                    <circle
                      cx={ncrProjected.anchorX}
                      cy={ncrProjected.anchorY}
                      r={4}
                      fill={ncrFill}
                      stroke="#111315"
                      strokeWidth={1.4}
                    />
                  </g>
                )}

                {/* Enlarged Clickable & Keyboard-Focusable NCR Inset Box (generous tap target on 360px mobile) */}
                {ncrProjected && (
                  <g
                    ref={(el) => {
                      regionRefs.current[13] = el;
                    }}
                    className="geo-ncr-inset"
                    role="button"
                    tabIndex={0}
                    aria-pressed={selectedRegionId === 13}
                    aria-label={`National Capital Region (NCR), Luzon (enlarged inset). ${
                      mode === 'level' && ncrLvl
                        ? `Housing burden ${ncrReadout} in ${year}, ${ncrAboveAvg ? 'above' : 'at or below'} regional average, rank ${ncrLvl.rank} of 17.`
                        : mode === 'delta' && ncrDlt
                          ? `Change ${deltaFrom} to ${deltaTo}: ${formatSignedDeltaPct(ncrDlt.deltaPct)} (${formatSignedDeltaPts(ncrDlt.deltaPts)} index points).`
                          : ''
                    } Press Enter to select or arrow keys to move to neighboring regions.`}
                    onClick={() => onSelectRegion(13)}
                    onMouseEnter={() => setHoveredId(13)}
                    onMouseLeave={() => setHoveredId(null)}
                    onFocus={() => setHoveredId(13)}
                    onBlur={() => setHoveredId(null)}
                    onKeyDown={handleRegionKeyDown(ncrProjected)}
                    style={{ cursor: 'pointer' }}
                  >
                    {/* Focus halo */}
                    <rect
                      className="ncr-inset-focus"
                      x={ncrInsetBox.x - 3}
                      y={ncrInsetBox.y - 3}
                      width={ncrInsetBox.width + 6}
                      height={ncrInsetBox.height + 6}
                      fill="none"
                      stroke="transparent"
                      strokeWidth={3}
                      opacity={0}
                    />
                    {/* Inset frame */}
                    <rect
                      x={ncrInsetBox.x}
                      y={ncrInsetBox.y}
                      width={ncrInsetBox.width}
                      height={ncrInsetBox.height}
                      fill="#FFFDF9"
                      stroke={selectedRegionId === 13 || hoveredId === 13 ? '#111315' : '#766F63'}
                      strokeWidth={selectedRegionId === 13 ? 2.4 : 1.3}
                    />
                    {/* Inset header */}
                    <text
                      x={ncrInsetBox.x + 10}
                      y={ncrInsetBox.y + 18}
                      fontSize={12}
                      fontWeight={700}
                      fill="#111315"
                    >
                      NCR (Enlarged){ncrAboveAvg ? ' ▲' : ''}
                    </text>
                    <line
                      x1={ncrInsetBox.x + 8}
                      y1={ncrInsetBox.y + 24}
                      x2={ncrInsetBox.x + ncrInsetBox.width - 8}
                      y2={ncrInsetBox.y + 24}
                      stroke="#D6CFC2"
                      strokeWidth={1}
                    />
                    {/* Enlarged NCR geographic polygon */}
                    <path
                      d={ncrInsetPolygonD}
                      fill={ncrFill}
                      stroke="#111315"
                      strokeWidth={1.3}
                      strokeLinejoin="round"
                    />
                    {/* Direct NCR readout */}
                    <text
                      x={ncrInsetBox.x + 72}
                      y={ncrInsetBox.y + 52}
                      fontSize={18}
                      fontWeight={700}
                      fill="#111315"
                      className="data-num"
                    >
                      {ncrReadout}
                    </text>
                    <text
                      x={ncrInsetBox.x + 72}
                      y={ncrInsetBox.y + 70}
                      fontSize={11.5}
                      fontWeight={600}
                      fill="#333940"
                    >
                      {mode === 'level' && ncrLvl
                        ? `Rank #${ncrLvl.rank} of 17`
                        : mode === 'delta' && ncrDlt
                          ? `Rank #${ncrDlt.rank} of 17`
                          : ''}
                    </text>
                    <text
                      x={ncrInsetBox.x + 72}
                      y={ncrInsetBox.y + 88}
                      fontSize={10.5}
                      fill="#485059"
                    >
                      Metro Manila
                    </text>
                    <text
                      x={ncrInsetBox.x + 72}
                      y={ncrInsetBox.y + 104}
                      fontSize={10}
                      fontWeight={600}
                      fill={selectedRegionId === 13 ? '#111315' : '#485059'}
                    >
                      {selectedRegionId === 13 ? 'Selected' : 'Tap to inspect'}
                    </text>
                  </g>
                )}

                {/* Contextual Hover / Focus Tooltip on Map (for non-NCR regions) */}
                {hoveredProj && (() => {
                  const reg = getRegionMeta(hoveredProj.regionId);
                  const lvl = levelRowById.get(hoveredProj.regionId);
                  const dlt = deltaRowById.get(hoveredProj.regionId);
                  const fillColor =
                    mode === 'level' && lvl
                      ? levelScale(lvl.value)
                      : mode === 'delta' && dlt
                        ? deltaScale(deltaUnit === 'pct' ? dlt.deltaPct : dlt.deltaPts)
                        : '#FFFDF9';
                  const swatchInk = pickContrastInk(fillColor);
                  const tipW = 204;
                  const tipH = 52;
                  const tx =
                    hoveredProj.anchorX > svgWidth * 0.55
                      ? Math.max(12, hoveredProj.anchorX - tipW - 14)
                      : Math.min(svgWidth - tipW - 12, hoveredProj.anchorX + 14);
                  const ty = Math.max(
                    12,
                    Math.min(svgHeight - tipH - 12, hoveredProj.anchorY - tipH / 2)
                  );
                  const valText =
                    mode === 'level' && lvl
                      ? `${formatMetricValue('housingBurden', lvl.value)} · #${lvl.rank}/17 (${formatSignedDeltaPts(lvl.diffFromMean)} vs avg)`
                      : mode === 'delta' && dlt
                        ? `${formatSignedDeltaPct(dlt.deltaPct)} (${formatSignedDeltaPts(dlt.deltaPts)} pts)`
                        : '';
                  return (
                    <g style={{ pointerEvents: 'none' }} aria-hidden="true">
                      <rect
                        x={tx}
                        y={ty}
                        width={tipW}
                        height={tipH}
                        fill="#FFFDF9"
                        stroke="#111315"
                        strokeWidth={1.3}
                      />
                      <rect x={tx + 8} y={ty + 9} width={14} height={14} fill={fillColor} stroke="#111315" strokeWidth={0.8} />
                      <text
                        x={tx + 15}
                        y={ty + 19.5}
                        textAnchor="middle"
                        fontSize={9}
                        fontWeight={700}
                        fill={swatchInk}
                      >
                        {mode === 'level' && lvl && lvl.value > levelMean ? '▲' : ''}
                      </text>
                      <text x={tx + 28} y={ty + 20} fontSize={12} fontWeight={700} fill="#111315">
                        {formatRegionLabel(reg, 'chip')}
                      </text>
                      <text x={tx + 8} y={ty + 40} fontSize={11.5} fill="#333940" className="data-num">
                        {valText}
                      </text>
                    </g>
                  );
                })()}
              </svg>

              {/* Green-to-Red Choropleth Legend with Midpoint / Average Pin & Non-Color Key */}
              <div className="cartogram-legend" aria-label="Choropleth color scale legend">
                {mode === 'level' ? (
                  <>
                    <div className="legend-header">
                      <span>Housing burden ({year}) — Green (lower) to Red (higher)</span>
                      <span className="num">
                        Regional avg (17):{' '}
                        <strong>{formatMetricValue('housingBurden', levelMean)}</strong>
                      </span>
                    </div>
                    <div className="legend-ramp-wrap">
                      <div
                        className="legend-ramp"
                        style={{
                          background: `linear-gradient(to right, ${LEVEL_G2R_COLORS.join(', ')})`,
                        }}
                      />
                      <span
                        className="legend-avg-pin"
                        style={{
                          left: `${Math.max(0, Math.min(100, ((levelMean - seqMin) / (seqMax - seqMin)) * 100))}%`,
                        }}
                        aria-hidden="true"
                      />
                    </div>
                    <div className="legend-ticks">
                      <span>{seqMin} (Lower)</span>
                      <span style={{ fontWeight: 700, color: 'var(--ink-primary)' }}>
                        Avg {formatMetricValue('housingBurden', levelMean)}
                      </span>
                      <span>{seqMax} (Higher)</span>
                    </div>
                    <div style={{ fontSize: '0.82rem', color: 'var(--ink-secondary)', marginTop: '0.15rem' }}>
                      <strong>▲</strong> Marks regions above the {year} regional average.
                      {anyRegionSpecificallyFlagged && (
                        <>
                          {' '}
                          <strong>Dashed/hatched outline</strong> marks regions with a workbook
                          data-quality note in {year}.
                        </>
                      )}
                      {isCarryForward2023 && (
                        <> Note: 2023 values match 2022 across all 17 regions (marked est.).</>
                      )}
                    </div>
                  </>
                ) : (
                  <>
                    <div className="legend-header">
                      <span>
                        Change {deltaFrom} → {deltaTo} ({deltaUnit === 'pct' ? '%' : 'Points'})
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
                        background: `linear-gradient(to right, ${DELTA_G2R_COLORS.join(', ')})`,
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
              </div>
            </div>

            {/* Right column: Selected Region Broadsheet Ledger & 2013–2023 Sparkline */}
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
                  <div className="inspector-stat-label">Housing burden ({year})</div>
                  <div className="inspector-stat-val">
                    {formatMetricValue('housingBurden', getBurdenValue(selectedRegionId, year))}
                  </div>
                  <div className="inspector-stat-note">
                    Rank #{selectedLevelRow?.rank ?? '—'} of 17
                  </div>
                </div>

                <div>
                  <div className="inspector-stat-label">vs. Regional avg ({year})</div>
                  <div className="inspector-stat-val">
                    {formatSignedDeltaPts(selectedLevelRow?.diffFromMean ?? 0)}
                  </div>
                  <div className="inspector-stat-note">
                    Avg ={' '}
                    <span className="num">
                      {formatMetricValue('housingBurden', getBurdenAggregate(year).simpleMean)}
                    </span>
                  </div>
                </div>

                <div>
                  <div className="inspector-stat-label">
                    {mode === 'delta'
                      ? `Change, ${deltaFrom} to ${deltaTo}`
                      : 'Change, 2013 to 2023'}
                  </div>
                  <div className="inspector-stat-val">
                    {mode === 'delta' && selectedDeltaRow
                      ? formatSignedDeltaPct(selectedDeltaRow.deltaPct)
                      : formatSignedDeltaPct(pct13To23)}
                  </div>
                  <div className="inspector-stat-note">
                    {mode === 'delta' && selectedDeltaRow
                      ? `${formatSignedDeltaPts(selectedDeltaRow.deltaPts)} pts`
                      : `${formatMetricValue('housingBurden', val2013)} → ${formatMetricValue('housingBurden', val2023)}`}
                  </div>
                </div>

                <div>
                  <div className="inspector-stat-label">2018–2021 change</div>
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

              {/* 11-Year Mini-Trajectory Sparkline (2013–2023) */}
              <div>
                <div
                  style={{
                    display: 'flex',
                    justifyContent: 'space-between',
                    alignItems: 'baseline',
                    marginBottom: '0.35rem',
                    fontSize: '0.82rem',
                  }}
                >
                  <strong style={{ color: 'var(--ink-secondary)' }}>
                    Housing burden (2013–2023)
                  </strong>
                  <span style={{ color: 'var(--ink-muted)' }}>
                    Solid = {selectedRegion.code} · Dashed = Avg
                  </span>
                </div>
                <svg
                  viewBox={`0 0 ${sparkW} ${sparkH}`}
                  width="100%"
                  role="img"
                  aria-label={`Line trajectory for ${selectedRegion.name} from 2013 (${formatMetricValue('housingBurden', val2013)}) to 2023 (${formatMetricValue('housingBurden', val2023)}) compared with the 17-region average.`}
                  style={{ display: 'block', background: '#FFFDF9', border: '1px solid #D6CFC2' }}
                >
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

                  <path
                    d={meanLinePath}
                    fill="none"
                    stroke="#1D4E89"
                    strokeWidth={1.6}
                    strokeDasharray="4 3"
                  />

                  <path d={regionLinePath} fill="none" stroke="#111315" strokeWidth={2.2} />

                  {selectedTrajectory.map((pt) => {
                    const est = isEstimatedYear('housingBurden', pt.year);
                    return (
                      <circle
                        key={pt.year}
                        cx={sparkX(pt.year)}
                        cy={sparkY(pt.value)}
                        r={est ? 2.4 : 3.2}
                        fill={est ? '#FFFDF9' : '#111315'}
                        stroke="#111315"
                        strokeWidth={1.3}
                      />
                    );
                  })}

                  {mode === 'level' && (
                    <circle
                      cx={sparkX(year)}
                      cy={sparkY(getBurdenValue(selectedRegionId, year))}
                      r={4.4}
                      fill="#B33A1A"
                      stroke="#FFFDF9"
                      strokeWidth={1.4}
                    />
                  )}

                  {[2013, 2015, 2018, 2021, 2023].map((yr) => (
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
                    Jump to region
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
