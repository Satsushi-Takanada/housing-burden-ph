import { useMemo, useRef, useState, type KeyboardEvent, type ReactNode } from 'react';
import { extent } from 'd3-array';
import { scaleLinear } from 'd3-scale';
import { line } from 'd3-shape';
import { thesisConfig } from '../content/thesisConfig';
import { getRegionMeta } from '../lib/dataset';
import {
  formatAxisTick,
  formatExactTableValue,
  formatMetricValue,
  formatRegionLabel,
  formatYearWithEst,
  getMetricAggregate,
  getMetricValue,
  getMetricYears,
  isEstimatedYear,
  MAP_ORDERED_REGION_IDS,
} from '../lib/dataSelectors';
import type { IslandGroup, MetricKey, RegionId } from '../types/data';
import { FigurePlate } from './FigurePlate';

interface CompareViewProps {
  compareRegions: RegionId[];
  metric: MetricKey;
  excludeNcr: boolean;
  highlighted?: boolean;
  onChangeCompareRegions: (regions: RegionId[]) => void;
  onChangeMetric: (metric: MetricKey) => void;
}

const METRIC_OPTIONS: Array<{ key: MetricKey; label: string }> = [
  { key: 'housingBurden', label: 'Housing Burden (2009–23)' },
  { key: 'grdpPerCapita', label: 'GRDP per Capita (2013–23)' },
  { key: 'realGrdp', label: 'Real GRDP (2013–23)' },
  { key: 'inflation', label: 'Regional Inflation (2013–23)' },
  { key: 'population', label: 'Total Population (2013–23)' },
];

const COMPARE_PRESETS: Array<{ label: string; ids: RegionId[] }> = [
  { label: 'NCR · Caraga · CAR', ids: [13, 16, 14] },
  { label: 'Luzon Core (NCR · IV-A · III)', ids: [13, 4, 3] },
  { label: 'Visayas (VI · VII · VIII)', ids: [6, 7, 8] },
  { label: 'Mindanao (XIII · XI · BARMM)', ids: [16, 11, 15] },
];

// 4-series color-blind-safe palette (cobalt #1D4E89 reserved strictly for Regional Average)
const SERIES_STYLES: Array<{
  color: string;
  dash: string | undefined;
  shape: 'circle' | 'square' | 'diamond' | 'triangle';
}> = [
  { color: '#B33A1A', dash: undefined, shape: 'diamond' },   // Vermilion, solid (NCR / Series 1)
  { color: '#111315', dash: '8 3', shape: 'circle' },        // Charcoal ink, long-dash
  { color: '#1B6B5A', dash: '3 3', shape: 'square' },        // Deep teal, short-dash
  { color: '#6A3D9A', dash: '8 3 2 3', shape: 'triangle' },  // Deep plum, dash-dot
];

function SeriesMarker({
  shape,
  cx,
  cy,
  color,
  hollow = false,
  size = 4,
}: {
  shape: 'circle' | 'square' | 'diamond' | 'triangle';
  cx: number;
  cy: number;
  color: string;
  hollow?: boolean;
  size?: number;
}): ReactNode {
  const fill = hollow ? '#FFFDF9' : color;
  const stroke = hollow ? color : '#FFFDF9';
  const strokeWidth = hollow ? 1.8 : 1.2;
  if (shape === 'circle') {
    return <circle cx={cx} cy={cy} r={size} fill={fill} stroke={stroke} strokeWidth={strokeWidth} />;
  }
  if (shape === 'square') {
    return (
      <rect
        x={cx - size}
        y={cy - size}
        width={size * 2}
        height={size * 2}
        fill={fill}
        stroke={stroke}
        strokeWidth={strokeWidth}
      />
    );
  }
  if (shape === 'diamond') {
    return (
      <rect
        x={cx - size}
        y={cy - size}
        width={size * 2}
        height={size * 2}
        transform={`rotate(45 ${cx} ${cy})`}
        fill={fill}
        stroke={stroke}
        strokeWidth={strokeWidth}
      />
    );
  }
  return (
    <polygon
      points={`${cx},${cy - size - 1} ${cx - size - 1},${cy + size} ${cx + size + 1},${cy + size}`}
      fill={fill}
      stroke={stroke}
      strokeWidth={strokeWidth}
    />
  );
}

export function CompareView({
  compareRegions,
  metric,
  excludeNcr,
  highlighted = false,
  onChangeCompareRegions,
  onChangeMetric,
}: CompareViewProps): ReactNode {
  const svgRef = useRef<SVGSVGElement | null>(null);
  const yearColRefs = useRef<Partial<Record<number, SVGGElement | null>>>({});
  const [indexedMode, setIndexedMode] = useState(false);
  const [limitNotice, setLimitNotice] = useState<string>('');

  const years = useMemo(() => getMetricYears(metric), [metric]);
  const startYear = years[0] ?? 2013;
  const endYear = years[years.length - 1] ?? 2023;
  const [inspectYear, setInspectYear] = useState<number | null>(null);
  const [tooltipVisible, setTooltipVisible] = useState(false);
  const activeYear = inspectYear && years.includes(inspectYear) ? inspectYear : endYear;

  const canIndex = metric !== 'inflation';
  const effectiveIndexed = canIndex && indexedMode;

  const varDoc = thesisConfig.variables[metric];

  const toggleRegion = (rid: RegionId): void => {
    if (compareRegions.includes(rid)) {
      setLimitNotice('');
      onChangeCompareRegions(compareRegions.filter((id) => id !== rid));
    } else {
      if (compareRegions.length >= 4) {
        setLimitNotice('Maximum of 4 regions selected. Deselect one or click Clear to add another.');
        return;
      }
      const next = [...compareRegions, rid];
      onChangeCompareRegions(next);
      setLimitNotice(
        next.length === 4
          ? '4-region limit reached. Remove a region or click Clear to pick another.'
          : ''
      );
    }
  };

  const clearRegions = (): void => {
    onChangeCompareRegions([]);
    setLimitNotice('Selection cleared. Choose 1 to 4 regions to compare.');
  };

  // Build series per selected region (respecting Ilocos GRDPpc exclusion)
  const regionSeriesList = useMemo(() => {
    return compareRegions.map((rid, idx) => {
      const region = getRegionMeta(rid);
      const style = SERIES_STYLES[idx % SERIES_STYLES.length]!;
      const isExcludedIlocos = metric === 'grdpPerCapita' && rid === 1;
      const baseVal = isExcludedIlocos ? null : getMetricValue(metric, rid, startYear);

      const points = years.map((yr) => {
        const raw = isExcludedIlocos ? null : getMetricValue(metric, rid, yr);
        const plotVal =
          raw === null
            ? null
            : effectiveIndexed && baseVal && baseVal !== 0
              ? (raw / baseVal) * 100
              : raw;
        return { year: yr, raw, plotVal };
      });
      return { region, style, isExcludedIlocos, points };
    });
  }, [compareRegions, metric, years, startYear, effectiveIndexed]);

  // National unweighted simple mean series
  const meanSeries = useMemo(() => {
    const baseMean = getMetricAggregate(metric, startYear, excludeNcr).simpleMean;
    return years.map((yr) => {
      const agg = getMetricAggregate(metric, yr, excludeNcr);
      const plotVal =
        effectiveIndexed && baseMean !== 0 ? (agg.simpleMean / baseMean) * 100 : agg.simpleMean;
      return { year: yr, raw: agg.simpleMean, plotVal, n: agg.n };
    });
  }, [metric, years, startYear, excludeNcr, effectiveIndexed]);

  // SVG chart layout
  const svgW = 800;
  const svgH = 340;
  const pad = { top: 26, right: 142, bottom: 48, left: 70 };

  const allPlotVals = [
    ...meanSeries.map((m) => m.plotVal),
    ...regionSeriesList.flatMap((s) =>
      s.points.map((p) => p.plotVal).filter((v): v is number => v !== null)
    ),
  ];
  const [minPlot, maxPlot] = extent(allPlotVals);
  const lo = minPlot ?? 0;
  const hi = maxPlot ?? 100;
  const span = Math.max(hi - lo, 1);

  const isInflation = metric === 'inflation';
  const yMin = isInflation
    ? Math.min(-0.5, Math.floor(lo - 0.5))
    : Math.max(0, lo - span * 0.1);
  const yMax = hi + span * 0.1;
  const needsBreak = !isInflation && yMin > 0;

  const xScale = scaleLinear().domain([startYear, endYear]).range([pad.left, svgW - pad.right]);
  const yScale = scaleLinear()
    .domain([yMin, yMax])
    .range([svgH - pad.bottom - (needsBreak ? 14 : 0), pad.top]);

  const yTicks = yScale.ticks(5);

  // Right-edge direct labels with simple greedy collision avoidance
  const rightLabels = useMemo(() => {
    const items: Array<{ id: string; text: string; color: string; targetY: number }> = [];
    for (const s of regionSeriesList) {
      if (s.isExcludedIlocos) continue;
      const last = s.points[s.points.length - 1];
      if (!last || last.plotVal === null) continue;
      items.push({
        id: String(s.region.id),
        text: `${s.region.code} ${
          effectiveIndexed ? last.plotVal.toFixed(1) : formatMetricValue(metric, last.raw)
        }`,
        color: s.style.color,
        targetY: yScale(last.plotVal),
      });
    }
    const lastM = meanSeries[meanSeries.length - 1];
    if (lastM) {
      items.push({
        id: 'mean',
        text: `Avg ${
          effectiveIndexed ? lastM.plotVal.toFixed(1) : formatMetricValue(metric, lastM.raw)
        }`,
        color: '#1D4E89',
        targetY: yScale(lastM.plotVal),
      });
    }

    items.sort((a, b) => a.targetY - b.targetY);
    const placed: Array<{ id: string; text: string; color: string; y: number }> = [];
    for (const item of items) {
      const prev = placed[placed.length - 1];
      const y = prev ? Math.max(item.targetY, prev.y + 15) : item.targetY;
      placed.push({ id: item.id, text: item.text, color: item.color, y });
    }
    return placed;
  }, [regionSeriesList, meanSeries, effectiveIndexed, metric, yScale]);

  const compareFindingTitle = useMemo(() => {
    const validEnd = regionSeriesList
      .filter((s) => !s.isExcludedIlocos)
      .map((s) => {
        const last = s.points[s.points.length - 1];
        return {
          region: s.region,
          val: last?.plotVal ?? null,
          raw: last?.raw ?? null,
        };
      })
      .filter((x): x is { region: ReturnType<typeof getRegionMeta>; val: number; raw: number } => x.val !== null && x.raw !== null)
      .sort((a, b) => b.val - a.val);

    if (validEnd.length === 0) {
      return `Select 1 to 4 regions to compare ${varDoc.shortLabel.toLowerCase()} (${startYear}–${endYear})`;
    }
    const leader = validEnd[0]!;
    if (effectiveIndexed) {
      return `${leader.region.shortName} shows the largest ${varDoc.shortLabel.toLowerCase()} gain since ${startYear} (${leader.val.toFixed(1)} vs. 100)`;
    }
    const leaderStr = formatMetricValue(metric, leader.raw);
    if (validEnd.length === 1) {
      return `${leader.region.shortName} reaches ${leaderStr} in ${varDoc.shortLabel.toLowerCase()}, ${endYear}`;
    }
    const trailer = validEnd[validEnd.length - 1]!;
    return `${leader.region.shortName} leads selected regions in ${varDoc.shortLabel.toLowerCase()} at ${leaderStr} vs. ${trailer.region.shortName} at ${formatMetricValue(metric, trailer.raw)}, ${endYear}`;
  }, [regionSeriesList, varDoc.shortLabel, startYear, endYear, effectiveIndexed, metric]);
  const figureCsvData = useMemo(
    () => ({
      headers: [
        'Year',
        ...regionSeriesList.map((s) => formatRegionLabel(s.region, 'tableHeader')),
        `Regional Avg (${meanSeries[0]?.n ?? 17})`,
      ],
      rows: years.map((yr, idx) => [
        formatYearWithEst(metric, yr),
        ...regionSeriesList.map((s) => {
          if (s.isExcludedIlocos) return 'n/a';
          const pt = s.points[idx];
          if (effectiveIndexed && pt?.plotVal !== null && pt?.plotVal !== undefined) {
            return Number(pt.plotVal.toFixed(1));
          }
          return pt?.raw ?? '';
        }),
        effectiveIndexed
          ? Number((meanSeries[idx]?.plotVal ?? 100).toFixed(1))
          : Number((meanSeries[idx]?.raw ?? 0).toFixed(2)),
      ]),
    }),
    [years, metric, regionSeriesList, meanSeries, effectiveIndexed]
  );

  const tableView = (
    <div
      className="table-scroll"
      tabIndex={0}
      role="region"
      aria-label={`Figure 4 data table: ${varDoc.label} region comparison (${startYear} to ${endYear})`}
    >
      <table className="broadsheet-table">
        <caption>
          Figure 4 region comparison ({varDoc.label}, {startYear}–{endYear}):{' '}
          {compareRegions.length > 0
            ? compareRegions.map((id) => formatRegionLabel(getRegionMeta(id), 'tableHeader')).join(', ')
            : 'no regions selected'}{' '}
          and regional average.
        </caption>
        <thead>
          <tr>
            <th scope="col">Year</th>
            {regionSeriesList.map((s) => (
              <th key={s.region.id} scope="col" className="num">
                {formatRegionLabel(s.region, 'tableHeader')}
              </th>
            ))}
            <th scope="col" className="num">
              Regional Avg ({meanSeries[0]?.n ?? 17})
            </th>
          </tr>
        </thead>
        <tbody>
          {years.map((yr, idx) => (
            <tr key={yr} className={yr === activeYear ? 'row-selected' : undefined}>
              <th scope="row" className="mono">
                {formatYearWithEst(metric, yr)}
              </th>
              {regionSeriesList.map((s) => {
                const pt = s.points[idx];
                return (
                  <td key={s.region.id} className="num">
                    {s.isExcludedIlocos
                      ? 'n/a'
                      : effectiveIndexed && pt?.plotVal !== null && pt?.plotVal !== undefined
                        ? pt.plotVal.toFixed(1)
                        : formatExactTableValue(metric, pt?.raw ?? null)}
                  </td>
                );
              })}
              <td className="num">
                {effectiveIndexed
                  ? (meanSeries[idx]?.plotVal ?? 100).toFixed(1)
                  : formatExactTableValue(metric, meanSeries[idx]?.raw ?? null)}
              </td>
            </tr>
          ))}
        </tbody>
      </table>
      {(metric === 'housingBurden' || metric === 'population') && (
        <p className="table-footnote">
          {metric === 'housingBurden'
            ? 'Note: Solid markers = FIES survey years (2009, 2012, 2015, 2018, 2021); hollow markers and est. = estimated or carried-forward years (2022–2023 identical across all 17 regions).'
            : 'Note: Solid markers = Census benchmark years (2015, 2020); hollow markers and est. = linearly interpolated years.'}
        </p>
      )}
    </div>
  );

  return (
    <section id="compare" className="content-section" aria-labelledby="compare-heading">
      <div className="container">
        <div className="section-header-row">
          <div>
            <div className="section-kicker">Side-by-Side Comparison</div>
            <h2 id="compare-heading" className="section-title" tabIndex={-1}>
              Compare 2 to 4 Regions Across Indicators &amp; Years
            </h2>
            <p className="section-lead">
              Select two to four regions to compare their trends side by side against the regional
              average.
            </p>
          </div>
        </div>

        <FigurePlate
          id="figure-4"
          figureNumber="Figure 4"
          headingLevel="h3"
          title={compareFindingTitle}
          subtitle={
            regionSeriesList.length > 0
              ? `Comparing ${regionSeriesList
                  .map((s) => formatRegionLabel(s.region, 'tableHeader'))
                  .join(', ')} alongside the regional average (${varDoc.unitDisplay}).`
              : `Select 1 to 4 regions below to compare ${varDoc.label.toLowerCase()} alongside the regional average.`
          }
          sourceLine="Source: PSA series compiled in All Data for Housing Burden.xlsx. Dotted gray line shows the simple average across regions."
          filenameBase={`figure-4-compare-${metric}-${compareRegions.join('-')}${effectiveIndexed ? '-idx' : ''}`}
          svgRef={svgRef}
          csvData={figureCsvData}
          highlighted={highlighted}
          toolbar={
            <div className="cartogram-toolbar">
              {/* Row 1: Indicator selector + Actual/Growth switch */}
              <div className="cartogram-toolbar-row">
                <div className="control-group">
                  <label htmlFor="compare-metric-select" className="control-label">
                    Indicator
                  </label>
                  <select
                    id="compare-metric-select"
                    className="year-select"
                    value={metric}
                    onChange={(e) => onChangeMetric(e.target.value as MetricKey)}
                  >
                    {METRIC_OPTIONS.map((opt) => (
                      <option key={opt.key} value={opt.key}>
                        {opt.label}
                      </option>
                    ))}
                  </select>
                </div>

                <div className="control-group">
                  <span className="control-label" id="compare-scale-label">
                    Show As
                  </span>
                  <div className="segmented" role="group" aria-labelledby="compare-scale-label">
                    <button
                      type="button"
                      className="segmented-btn"
                      aria-pressed={!effectiveIndexed}
                      onClick={() => setIndexedMode(false)}
                    >
                      Actual Values
                    </button>
                    <button
                      type="button"
                      className="segmented-btn"
                      aria-pressed={effectiveIndexed}
                      disabled={!canIndex}
                      title={
                        canIndex
                          ? `Set every region to 100 in ${startYear} to compare growth rates`
                          : 'Growth index is not available for inflation rates'
                      }
                      onClick={() => setIndexedMode(true)}
                    >
                      Growth ({startYear}=100)
                    </button>
                  </div>
                </div>
              </div>

              {/* Row 2: Quick comparison presets */}
              <div className="cartogram-toolbar-row">
                <div className="control-group">
                  <span className="control-label" id="compare-presets-label">
                    Quick Picks
                  </span>
                  <div
                    className="milestone-buttons"
                    role="group"
                    aria-labelledby="compare-presets-label"
                  >
                    {COMPARE_PRESETS.map((preset) => (
                      <button
                        key={preset.label}
                        type="button"
                        className="btn btn-sm"
                        aria-pressed={preset.ids.join(',') === compareRegions.join(',')}
                        onClick={() => onChangeCompareRegions(preset.ids)}
                      >
                        {preset.label}
                      </button>
                    ))}
                  </div>
                </div>
              </div>

              {/* Row 3: 17-region chip selector grouped by island (same order as tile map) */}
              <div>
                <div
                  style={{
                    display: 'flex',
                    flexWrap: 'wrap',
                    justifyContent: 'space-between',
                    alignItems: 'center',
                    gap: '0.5rem',
                    marginBottom: '0.5rem',
                  }}
                >
                  <span
                    style={{
                      fontSize: '0.74rem',
                      fontWeight: 700,
                      color: 'var(--ink-secondary)',
                    }}
                  >
                    Select up to 4 regions ({compareRegions.length}/4 selected)
                  </span>
                  <div style={{ display: 'flex', alignItems: 'center', gap: '0.65rem' }}>
                    <span
                      role="status"
                      aria-live="polite"
                      style={{
                        fontSize: '0.82rem',
                        color: 'var(--ink-secondary)',
                        fontWeight: compareRegions.length >= 4 ? 600 : 400,
                      }}
                    >
                      {limitNotice ||
                        (compareRegions.length >= 4
                          ? 'Maximum of 4 regions selected. Remove one or click Clear to pick another.'
                          : '')}
                    </span>
                    <button
                      type="button"
                      className="btn btn-sm btn-subtle"
                      disabled={compareRegions.length === 0}
                      onClick={clearRegions}
                    >
                      Clear
                    </button>
                  </div>
                </div>

                <div style={{ display: 'flex', flexDirection: 'column', gap: '0.45rem' }}>
                  {(['Luzon', 'Visayas', 'Mindanao'] as IslandGroup[]).map((group) => (
                    <div
                      key={group}
                      role="group"
                      aria-label={`${group} regions`}
                      style={{
                        display: 'flex',
                        flexWrap: 'wrap',
                        alignItems: 'center',
                        gap: '0.35rem',
                      }}
                    >
                      <span
                        style={{
                          width: '68px',
                          fontSize: '0.74rem',
                          fontWeight: 700,
                          color: 'var(--ink-muted)',
                          flexShrink: 0,
                        }}
                      >
                        {group}
                      </span>
                      <div className="chip-grid" style={{ flex: 1 }}>
                        {MAP_ORDERED_REGION_IDS[group].map((rid) => {
                          const r = getRegionMeta(rid);
                          const idx = compareRegions.indexOf(r.id);
                          const isSelected = idx !== -1;
                          const style = isSelected
                            ? SERIES_STYLES[idx % SERIES_STYLES.length]
                            : null;
                          const disabled = !isSelected && compareRegions.length >= 4;
                          return (
                            <button
                              key={r.id}
                              type="button"
                              className="region-chip"
                              aria-pressed={isSelected}
                              disabled={disabled}
                              onClick={() => toggleRegion(r.id)}
                            >
                              {style && (
                                <span
                                  className="chip-swatch"
                                  style={{ backgroundColor: style.color }}
                                  aria-hidden="true"
                                />
                              )}
                              <span>{formatRegionLabel(r, 'chip')}</span>
                            </button>
                          );
                        })}
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            </div>
          }
          tableView={tableView}
        >
          {compareRegions.length === 0 && (
            <div
              role="note"
              style={{
                padding: '0.75rem 0.95rem',
                marginBottom: '0.75rem',
                background: 'var(--bg-band)',
                border: '1px solid var(--rule-hairline)',
                fontSize: '0.84rem',
                color: 'var(--ink-secondary)',
              }}
            >
              No regions selected. Choose 1 to 4 regions above (or a Quick Pick) to overlay them
              against the regional average.
            </div>
          )}
          <div className="chart-scroll-x">
            <svg
              ref={svgRef}
              viewBox={`0 0 ${svgW} ${svgH}`}
              width="100%"
              className="dotstrip-svg"
              role="img"
              aria-label={`Line comparison of ${varDoc.label} from ${startYear} to ${endYear}: ${compareFindingTitle}.`}
              style={{ display: 'block', width: '100%', height: 'auto' }}
            >
              {/* Y-axis gridlines & labels */}
              {yTicks.map((tick, i) => (
                <g key={i}>
                  <line
                    x1={pad.left}
                    y1={yScale(tick)}
                    x2={svgW - pad.right}
                    y2={yScale(tick)}
                    stroke="#E5DFD3"
                    strokeWidth={1}
                  />
                  <text
                    x={pad.left - 8}
                    y={yScale(tick) + 4}
                    textAnchor="end"
                    fontSize={12.5}
                    fill="#333940"
                    className="tick-label"
                  >
                    {effectiveIndexed ? tick.toFixed(0) : formatAxisTick(metric, tick)}
                  </text>
                </g>
              ))}

              {/* Y-axis spine + explicit non-zero break (//) */}
              <line
                x1={pad.left}
                y1={pad.top}
                x2={pad.left}
                y2={svgH - pad.bottom - (needsBreak ? 14 : 0)}
                stroke="#111315"
                strokeWidth={1.1}
              />
              {needsBreak && (
                <>
                  <path
                    d={`M ${pad.left - 5} ${svgH - pad.bottom - 5} L ${pad.left + 5} ${svgH - pad.bottom - 9} M ${pad.left - 5} ${svgH - pad.bottom - 10} L ${pad.left + 5} ${svgH - pad.bottom - 14}`}
                    stroke="#111315"
                    strokeWidth={1.3}
                    fill="none"
                  />
                  <text
                    x={pad.left - 8}
                    y={svgH - pad.bottom + 4}
                    textAnchor="end"
                    fontSize={12}
                    fill="#333940"
                    className="tick-label"
                  >
                    0
                  </text>
                </>
              )}
              <line
                x1={pad.left}
                y1={svgH - pad.bottom}
                x2={svgW - pad.right}
                y2={svgH - pad.bottom}
                stroke="#111315"
                strokeWidth={1.1}
              />

              {/* Zero reference line for Inflation or 100 baseline for Indexed mode */}
              {isInflation && (
                <line
                  x1={pad.left}
                  y1={yScale(0)}
                  x2={svgW - pad.right}
                  y2={yScale(0)}
                  stroke="#111315"
                  strokeWidth={1.2}
                  strokeDasharray="3 3"
                />
              )}
              {effectiveIndexed && (
                <line
                  x1={pad.left}
                  y1={yScale(100)}
                  x2={svgW - pad.right}
                  y2={yScale(100)}
                  stroke="#A9A193"
                  strokeWidth={1.2}
                  strokeDasharray="3 3"
                />
              )}

              {/* Active inspection vertical hairline */}
              <line
                x1={xScale(activeYear)}
                y1={pad.top}
                x2={xScale(activeYear)}
                y2={svgH - pad.bottom}
                stroke="#A9A193"
                strokeWidth={1}
                strokeDasharray="2 2"
              />

              {/* Unweighted simple mean reference line (cobalt blue reserved for regional average) */}
              <path
                d={
                  line<{ year: number; plotVal: number }>()
                    .x((d) => xScale(d.year))
                    .y((d) => yScale(d.plotVal))(meanSeries) ?? ''
                }
                fill="none"
                stroke="#1D4E89"
                strokeWidth={1.9}
                strokeDasharray="5 4"
              />

              {/* Selected region lines & geometric markers */}
              {regionSeriesList.map((s) => {
                if (s.isExcludedIlocos) return null;
                const valid = s.points.filter(
                  (p): p is { year: number; raw: number; plotVal: number } => p.plotVal !== null
                );
                const dPath =
                  line<{ year: number; plotVal: number }>()
                    .x((d) => xScale(d.year))
                    .y((d) => yScale(d.plotVal))(valid) ?? '';
                return (
                  <g key={s.region.id}>
                    <path
                      d={dPath}
                      fill="none"
                      stroke={s.style.color}
                      strokeWidth={2.4}
                      strokeDasharray={s.style.dash}
                    />
                    {valid.map((pt) => (
                      <SeriesMarker
                        key={pt.year}
                        shape={s.style.shape}
                        cx={xScale(pt.year)}
                        cy={yScale(pt.plotVal)}
                        color={s.style.color}
                        hollow={isEstimatedYear(metric, pt.year)}
                        size={pt.year === activeYear ? 4.8 : 3.2}
                      />
                    ))}
                  </g>
                );
              })}

              {/* Direct collision-resolved right-edge labels */}
              {rightLabels.map((lbl) => (
                <text
                  key={lbl.id}
                  x={svgW - pad.right + 8}
                  y={lbl.y + 4}
                  fontSize={12}
                  fontWeight={lbl.id === 'mean' ? 600 : 700}
                  fill={lbl.color}
                  className="data-num"
                >
                  {lbl.text}
                </text>
              ))}

              {/* Focusable & hoverable year columns for interactive tooltips + keyboard navigation */}
              {years.map((yr, yrIdx) => {
                const colW = (svgW - pad.right - pad.left) / Math.max(1, years.length - 1);
                const cx = xScale(yr);
                const handleColKeyDown = (e: KeyboardEvent<SVGGElement>): void => {
                  if (e.key === 'ArrowRight' || e.key === 'ArrowLeft') {
                    const nextYr = years[yrIdx + (e.key === 'ArrowRight' ? 1 : -1)];
                    if (nextYr !== undefined) {
                      e.preventDefault();
                      setInspectYear(nextYr);
                      setTooltipVisible(true);
                      yearColRefs.current[nextYr]?.focus();
                    }
                  } else if (e.key === 'Escape') {
                    e.preventDefault();
                    setTooltipVisible(false);
                    (e.currentTarget as SVGGElement).blur();
                  } else if (e.key === 'Enter' || e.key === ' ') {
                    e.preventDefault();
                    setInspectYear(yr);
                    setTooltipVisible(true);
                  }
                };
                return (
                  <g
                    key={yr}
                    ref={(el) => {
                      yearColRefs.current[yr] = el;
                    }}
                    className="dot-btn-group"
                    role="button"
                    tabIndex={0}
                    aria-label={`Inspect ${formatYearWithEst(metric, yr)}: ${regionSeriesList
                      .map((s) => {
                        const pt = s.points[yrIdx];
                        const v = s.isExcludedIlocos
                          ? 'n/a'
                          : effectiveIndexed && pt?.plotVal !== null && pt?.plotVal !== undefined
                            ? pt.plotVal.toFixed(1)
                            : formatMetricValue(metric, pt?.raw ?? null);
                        return `${s.region.code} ${v}`;
                      })
                      .join(', ')}. Use left or right arrow keys to move years.`}
                    style={{ cursor: 'crosshair' }}
                    onMouseEnter={() => {
                      setInspectYear(yr);
                      setTooltipVisible(true);
                    }}
                    onMouseLeave={() => setTooltipVisible(false)}
                    onFocus={() => {
                      setInspectYear(yr);
                      setTooltipVisible(true);
                    }}
                    onBlur={() => setTooltipVisible(false)}
                    onClick={() => {
                      setInspectYear(yr);
                      setTooltipVisible(true);
                    }}
                    onKeyDown={handleColKeyDown}
                  >
                    <rect
                      x={cx - colW / 2}
                      y={pad.top}
                      width={colW}
                      height={svgH - pad.bottom - pad.top}
                      fill="transparent"
                    />
                    <rect
                      className="bar-focus-ring"
                      x={cx - 4}
                      y={pad.top}
                      width={8}
                      height={svgH - pad.bottom - pad.top}
                      fill="none"
                      stroke="transparent"
                      strokeWidth={2}
                      opacity={0}
                    />
                  </g>
                );
              })}

              {/* Interactive Hover & Keyboard Focus Tooltip inside Chart */}
              {tooltipVisible && (() => {
                const yrIdx = years.indexOf(activeYear);
                if (yrIdx < 0) return null;
                const activeX = xScale(activeYear);
                const rowCount = regionSeriesList.length + 1;
                const tipW = 196;
                const tipH = 26 + rowCount * 17 + 6;
                const flipLeft = activeX + tipW + 16 > svgW - pad.right;
                const tx = flipLeft ? Math.max(pad.left + 4, activeX - tipW - 12) : activeX + 12;
                const ty = pad.top + 6;
                const meanPt = meanSeries[yrIdx];
                return (
                  <g style={{ pointerEvents: 'none' }} aria-hidden="true">
                    <rect
                      x={tx}
                      y={ty}
                      width={tipW}
                      height={tipH}
                      fill="#FFFDF9"
                      stroke="#111315"
                      strokeWidth={1.2}
                    />
                    <text x={tx + 9} y={ty + 17} fontSize={12} fontWeight={700} fill="#111315">
                      {formatYearWithEst(metric, activeYear)}
                    </text>
                    {regionSeriesList.map((s, i) => {
                      const pt = s.points[yrIdx];
                      const valStr = s.isExcludedIlocos
                        ? 'n/a'
                        : effectiveIndexed && pt?.plotVal !== null && pt?.plotVal !== undefined
                          ? pt.plotVal.toFixed(1)
                          : formatMetricValue(metric, pt?.raw ?? null);
                      return (
                        <g key={s.region.id}>
                          <circle cx={tx + 12} cy={ty + 32 + i * 17} r={3.5} fill={s.style.color} />
                          <text
                            x={tx + 21}
                            y={ty + 36 + i * 17}
                            fontSize={11.5}
                            fontWeight={600}
                            fill="#111315"
                          >
                            {s.region.code}
                          </text>
                          <text
                            x={tx + tipW - 9}
                            y={ty + 36 + i * 17}
                            textAnchor="end"
                            fontSize={11.5}
                            fontWeight={600}
                            fill="#111315"
                            className="data-num"
                          >
                            {valStr}
                          </text>
                        </g>
                      );
                    })}
                    {meanPt && (
                      <g>
                        <line
                          x1={tx + 8}
                          y1={ty + 32 + regionSeriesList.length * 17}
                          x2={tx + 17}
                          y2={ty + 32 + regionSeriesList.length * 17}
                          stroke="#1D4E89"
                          strokeWidth={2}
                          strokeDasharray="3 2"
                        />
                        <text
                          x={tx + 21}
                          y={ty + 36 + regionSeriesList.length * 17}
                          fontSize={11.5}
                          fill="#1D4E89"
                          fontWeight={600}
                        >
                          Regional avg
                        </text>
                        <text
                          x={tx + tipW - 9}
                          y={ty + 36 + regionSeriesList.length * 17}
                          textAnchor="end"
                          fontSize={11.5}
                          fill="#1D4E89"
                          fontWeight={600}
                          className="data-num"
                        >
                          {effectiveIndexed
                            ? meanPt.plotVal.toFixed(1)
                            : formatMetricValue(metric, meanPt.raw)}
                        </text>
                      </g>
                    )}
                  </g>
                );
              })()}

              {/* X-axis ticks */}
              {years
                .filter((yr, i) => years.length <= 11 || i % 2 === 0 || yr === endYear)
                .map((yr) => (
                  <text
                    key={yr}
                    x={xScale(yr)}
                    y={svgH - pad.bottom + 20}
                    textAnchor="middle"
                    fontSize={12.5}
                    fill="#333940"
                    className="tick-label"
                  >
                    {yr}
                  </text>
                ))}
            </svg>
          </div>

          {/* Interactive Year Readout Strip + Accessible Fallback Year Select */}
          <div className="chart-readout-strip" aria-live="polite">
            <div className="num" style={{ display: 'flex', flexWrap: 'wrap', gap: '0.85rem', alignItems: 'center' }}>
              <strong>{formatYearWithEst(metric, activeYear)}:</strong>
              {regionSeriesList.map((s) => {
                const pt = s.points.find((p) => p.year === activeYear);
                return (
                  <span key={s.region.id} style={{ color: s.style.color, fontWeight: 600 }}>
                    {s.region.code}:{' '}
                    {s.isExcludedIlocos
                      ? 'n/a'
                      : effectiveIndexed && pt?.plotVal !== null && pt?.plotVal !== undefined
                        ? `${pt.plotVal.toFixed(1)} (${formatMetricValue(metric, pt.raw)})`
                        : formatMetricValue(metric, pt?.raw ?? null)}
                  </span>
                );
              })}
              <span style={{ color: 'var(--accent-cobalt)', fontWeight: 600 }}>
                Avg:{' '}
                {(() => {
                  const m = meanSeries.find((p) => p.year === activeYear);
                  if (!m) return 'n/a';
                  return effectiveIndexed
                    ? m.plotVal.toFixed(1)
                    : formatMetricValue(metric, m.raw);
                })()}
              </span>
            </div>
            <div className="control-group" style={{ gap: '0.4rem' }}>
              <label
                htmlFor="compare-year-inspect"
                style={{ fontSize: '0.82rem', color: 'var(--ink-muted)' }}
              >
                Year fallback
              </label>
              <select
                id="compare-year-inspect"
                className="year-select"
                style={{ minHeight: '36px', padding: '0.2rem 0.45rem', fontSize: '0.84rem' }}
                value={activeYear}
                onChange={(e) => setInspectYear(Number(e.target.value))}
              >
                {years.map((y) => (
                  <option key={y} value={y}>
                    {y}
                  </option>
                ))}
              </select>
            </div>
          </div>
        </FigurePlate>
      </div>
    </section>
  );
}
