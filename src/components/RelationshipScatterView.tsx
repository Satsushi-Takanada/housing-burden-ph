import { useMemo, useRef, useState, type KeyboardEvent, type ReactNode } from 'react';
import { extent } from 'd3-array';
import { scaleBand, scaleLinear, scaleLog } from 'd3-scale';
import { thesisConfig } from '../content/thesisConfig';
import { housingDataset } from '../lib/dataset';
import {
  formatAxisTick,
  formatCorrelationR,
  formatExactTableValue,
  formatMetricValue,
  formatPanelCountLabel,
  formatRegionLabel,
  formatYearWithEst,
  getScatterDataset,
  isEstimatedYear,
} from '../lib/dataSelectors';
import type { ScatterScale, ScatterScope } from '../lib/router';
import type { IslandGroup, MetricKey, PanelYear, RegionId } from '../types/data';
import { FigurePlate } from './FigurePlate';

type CovariateKey = Exclude<MetricKey, 'housingBurden'>;

interface RelationshipScatterViewProps {
  covariate: CovariateKey;
  scale: ScatterScale;
  scope: ScatterScope;
  selectedRegionId: RegionId;
  activeGlobalYear: number;
  excludeNcr: boolean;
  highlighted?: boolean;
  onChangeCovariate: (cov: CovariateKey) => void;
  onChangeScale: (scale: ScatterScale) => void;
  onChangeScope: (scope: ScatterScope) => void;
  onSelectRegion: (regionId: RegionId) => void;
}

const COVARIATE_TABS: Array<{ key: CovariateKey; label: string }> = [
  { key: 'grdpPerCapita', label: 'GRDP per Capita' },
  { key: 'realGrdp', label: 'Real GRDP' },
  { key: 'inflation', label: 'Regional Inflation' },
  { key: 'population', label: 'Total Population' },
];

// Color-blind-safe island group palette paired with distinct shapes (cobalt reserved for average/all-regions reference)
const GROUP_STYLE: Record<IslandGroup, { color: string; label: string }> = {
  Luzon: { color: '#333940', label: 'Luzon (circle)' },
  Visayas: { color: '#1B6B5A', label: 'Visayas (square)' },
  Mindanao: { color: '#6A3D9A', label: 'Mindanao (triangle)' },
};

/**
 * Generates clean 1-2-5 logarithmic tick candidates thinned by minimum pixel gap
 * so ticks never overlap (e.g., 200M, 500M, 1B, 2B, 5B on Real GRDP).
 */
function buildReadableLogTicks(
  domainMin: number,
  domainMax: number,
  xScale: (v: number) => number,
  minPixelGap = 58
): number[] {
  const candidates: number[] = [];
  const minExp = Math.floor(Math.log10(Math.max(1, domainMin)));
  const maxExp = Math.ceil(Math.log10(Math.max(10, domainMax)));
  for (let exp = minExp; exp <= maxExp; exp += 1) {
    const base = 10 ** exp;
    for (const mult of [1, 2, 5]) {
      const val = mult * base;
      if (val >= domainMin * 0.99 && val <= domainMax * 1.01) {
        candidates.push(val);
      }
    }
  }
  const thinned: number[] = [];
  let lastPx = -Infinity;
  for (const val of candidates) {
    const px = xScale(val);
    if (px - lastPx >= minPixelGap) {
      thinned.push(val);
      lastPx = px;
    }
  }
  return thinned;
}

function ScatterGlyph({
  islandGroup,
  isNcr,
  hollow,
  cx,
  cy,
  r,
  fill,
  stroke,
  opacity,
}: {
  islandGroup: IslandGroup;
  isNcr: boolean;
  hollow: boolean;
  cx: number;
  cy: number;
  r: number;
  fill: string;
  stroke: string;
  opacity: number;
}): ReactNode {
  const actualFill = hollow ? '#FFFDF9' : fill;
  const actualStroke = hollow ? fill : stroke;
  const sw = hollow ? 1.7 : 1.1;
  if (isNcr) {
    return (
      <rect
        x={cx - r}
        y={cy - r}
        width={r * 2}
        height={r * 2}
        transform={`rotate(45 ${cx} ${cy})`}
        fill={actualFill}
        stroke={actualStroke}
        strokeWidth={hollow ? 1.9 : 1.3}
        fillOpacity={hollow ? 0.95 : opacity}
        strokeOpacity={opacity}
      />
    );
  }
  if (islandGroup === 'Luzon') {
    return (
      <circle
        cx={cx}
        cy={cy}
        r={r}
        fill={actualFill}
        stroke={actualStroke}
        strokeWidth={sw}
        fillOpacity={hollow ? 0.95 : opacity}
        strokeOpacity={opacity}
      />
    );
  }
  if (islandGroup === 'Visayas') {
    return (
      <rect
        x={cx - r}
        y={cy - r}
        width={r * 2}
        height={r * 2}
        fill={actualFill}
        stroke={actualStroke}
        strokeWidth={sw}
        fillOpacity={hollow ? 0.95 : opacity}
        strokeOpacity={opacity}
      />
    );
  }
  return (
    <polygon
      points={`${cx},${cy - r - 1} ${cx - r - 1},${cy + r} ${cx + r + 1},${cy + r}`}
      fill={actualFill}
      stroke={actualStroke}
      strokeWidth={sw}
      fillOpacity={hollow ? 0.95 : opacity}
      strokeOpacity={opacity}
    />
  );
}

export function RelationshipScatterView({
  covariate,
  scale,
  scope,
  selectedRegionId,
  activeGlobalYear,
  excludeNcr,
  highlighted = false,
  onChangeCovariate,
  onChangeScale,
  onChangeScope,
  onSelectRegion,
}: RelationshipScatterViewProps): ReactNode {
  const svgRef = useRef<SVGSVGElement | null>(null);
  const scatterDotRefs = useRef<Record<string, SVGGElement | null>>({});
  const barRefs = useRef<Partial<Record<PanelYear, SVGGElement | null>>>({});
  const [hoveredKey, setHoveredKey] = useState<string | null>(null);
  const logX = scale === 'log';

  const varDoc = thesisConfig.variables[covariate];

  const scatter = useMemo(
    () => getScatterDataset(covariate, scope, excludeNcr),
    [covariate, scope, excludeNcr]
  );

  // Guardrail for NCR 2015 inflation (-0.1): log scale disabled cleanly when non-positive values exist
  const canUseLogX = covariate !== 'inflation' && !scatter.hasNonPositiveX;
  const effectiveLogX = canUseLogX && logX;

  const activeR = excludeNcr ? scatter.activeCorr.rExclNcr : scatter.activeCorr.rAllValid;
  const activeN = excludeNcr ? scatter.activeCorr.nExclNcr : scatter.activeCorr.nAllValid;
  const pooledR = excludeNcr ? scatter.pooledCorr.rExclNcr : scatter.pooledCorr.rAllValid;
  const ncrEffectOnR = scatter.activeCorr.rAllValid - scatter.activeCorr.rExclNcr;

  const strengthLabel = useMemo(() => {
    const absR = Math.abs(activeR);
    if (absR < 0.2) return 'almost no linear';
    const dir = activeR >= 0 ? 'positive' : 'negative';
    if (absR >= 0.7) return `a strong ${dir}`;
    if (absR >= 0.4) return `a moderate ${dir}`;
    return `a weak ${dir}`;
  }, [activeR]);

  const scatterFindingTitle = `${varDoc.label} shows ${strengthLabel} correlation with housing burden (r = ${formatCorrelationR(activeR)}, ${scope === 'pooled' ? '2013–2023' : scope}${excludeNcr ? ', without NCR' : ''})`;
  const activeFilterBadge = excludeNcr ? 'Without NCR' : 'All 17 regions';

  // Unified two-panel SVG: Top = Scatter Plot, Bottom = Year-by-Year Correlation Strip (2013–2023)
  const svgW = 800;
  const scatterTop = 24;
  const scatterH = 320;
  const padL = 70;
  const padR = 112; // Generous right margin for direct trendline labels at 12px+
  const scatterBottomY = scatterTop + scatterH;

  const stripHeaderY = scatterBottomY + 68;
  const stripTop = stripHeaderY + 32;
  const stripH = 138;
  const svgH = stripTop + stripH + 38;

  // Compute X and Y domains
  const [rawXMin, rawXMax] = extent(scatter.points, (d) => d.x);
  const [rawYMin, rawYMax] = extent(scatter.points, (d) => d.y);

  const xLo = rawXMin ?? 1;
  const xHi = rawXMax ?? 100;
  const xSpan = Math.max(xHi - xLo, 1);

  const yMin = Math.max(50, Math.floor(((rawYMin ?? 65) - 6) / 10) * 10);
  const yMax = Math.ceil(((rawYMax ?? 185) + 6) / 10) * 10;

  const isInflation = covariate === 'inflation';
  const linXMin = isInflation
    ? Math.min(-0.5, Math.floor(xLo - 0.5))
    : Math.max(0, xLo - xSpan * 0.06);
  const linXMax = xHi + xSpan * 0.06;
  const needsXBreak = !effectiveLogX && !isInflation && linXMin > 0;

  const xScale = useMemo(() => {
    if (effectiveLogX) {
      return scaleLog()
        .domain([Math.max(1, xLo * 0.88), xHi * 1.12])
        .range([padL + 10, svgW - padR]);
    }
    return scaleLinear()
      .domain([linXMin, linXMax])
      .range([padL + (needsXBreak ? 24 : 0), svgW - padR]);
  }, [effectiveLogX, xLo, xHi, linXMin, linXMax, needsXBreak]);

  const yScale = useMemo(
    () => scaleLinear().domain([yMin, yMax]).range([scatterBottomY - 14, scatterTop]),
    [yMin, yMax, scatterBottomY]
  );

  const xTicks = useMemo(() => {
    if (effectiveLogX) {
      const [dMin, dMax] = xScale.domain();
      return buildReadableLogTicks(dMin ?? 1, dMax ?? 10, xScale, 58);
    }
    return (xScale as ReturnType<typeof scaleLinear>).ticks(6);
  }, [effectiveLogX, xScale]);

  const yTicks = useMemo(() => yScale.ticks(5), [yScale]);

  // Two labeled trendlines (All regions & Without NCR) — clipped to the visible X domain
  const dualTrends = useMemo(() => {
    if (effectiveLogX) return null;
    const x1All = xLo;
    const x2All = xHi;

    const makeSegment = (
      fit: { slope: number; intercept: number } | null,
      xStart: number,
      xEnd: number
    ): { x1: number; y1: number; x2: number; y2: number; rawEndY: number } | null => {
      if (!fit) return null;
      const y1 = fit.intercept + fit.slope * xStart;
      const y2 = fit.intercept + fit.slope * xEnd;
      const clampedY1 = Math.max(yMin, Math.min(yMax, y1));
      const clampedY2 = Math.max(yMin, Math.min(yMax, y2));
      return {
        x1: xScale(xStart),
        y1: yScale(clampedY1),
        x2: xScale(xEnd),
        y2: yScale(clampedY2),
        rawEndY: yScale(clampedY2),
      };
    };

    const nonNcrPoints = scatter.allPoints.filter((p) => p.region.id !== 13);
    const [nnMin, nnMax] = extent(nonNcrPoints, (p) => p.x);

    const allSeg = makeSegment(scatter.trendAll, x1All, x2All);
    const noNcrSeg = makeSegment(
      scatter.trendExclNcr,
      Math.max(xLo, nnMin ?? xLo),
      Math.min(xHi, nnMax ?? xHi)
    );

    // Prevent label collision at right ends
    let allLabelY = allSeg?.y2 ?? scatterTop;
    let noNcrLabelY = noNcrSeg?.y2 ?? scatterTop + 20;
    if (allSeg && noNcrSeg && Math.abs(allLabelY - noNcrLabelY) < 16) {
      if (allLabelY <= noNcrLabelY) {
        allLabelY -= 8;
        noNcrLabelY += 8;
      } else {
        allLabelY += 8;
        noNcrLabelY -= 8;
      }
    }

    return { allSeg, noNcrSeg, allLabelY, noNcrLabelY };
  }, [effectiveLogX, scatter.trendAll, scatter.trendExclNcr, scatter.allPoints, xLo, xHi, yMin, yMax, xScale, yScale]);

  // Year-by-year correlation chart scales: 0 to 1 unless any value is negative
  const hasNegativeCorr = useMemo(
    () => scatter.yearlyCorrs.some((c) => c.rAllValid < 0 || c.rExclNcr < 0),
    [scatter.yearlyCorrs]
  );

  const rDomain: [number, number] = useMemo(() => {
    if (!hasNegativeCorr) return [0, 1];
    const minR = Math.min(...scatter.yearlyCorrs.flatMap((c) => [c.rAllValid, c.rExclNcr]));
    const maxR = Math.max(...scatter.yearlyCorrs.flatMap((c) => [c.rAllValid, c.rExclNcr]));
    const lo = Math.min(-0.5, Math.floor(minR * 2) / 2);
    const hi = Math.max(0.5, Math.ceil(maxR * 2) / 2);
    return [Math.max(-1, lo), Math.min(1, hi)];
  }, [hasNegativeCorr, scatter.yearlyCorrs]);

  const rGridTicks = useMemo(() => {
    if (!hasNegativeCorr) return [0, 0.5, 1];
    const [lo, hi] = rDomain;
    const out: number[] = [];
    for (let v = lo; v <= hi + 0.001; v += 0.5) {
      out.push(Math.round(v * 10) / 10);
    }
    return out;
  }, [hasNegativeCorr, rDomain]);

  const rBandScale = useMemo(
    () =>
      scaleBand<number>()
        .domain(housingDataset.metadata.panelYears)
        .range([padL, svgW - 24])
        .padding(0.24),
    []
  );

  const rYScale = useMemo(
    () => scaleLinear().domain(rDomain).range([stripTop + stripH, stripTop]),
    [rDomain, stripTop]
  );

  const hoveredPoint =
    scatter.points.find((p) => p.key === hoveredKey) ??
    scatter.points.find((p) => p.region.id === selectedRegionId && p.year === 2023) ??
    scatter.points.find((p) => p.region.id === selectedRegionId);

  const focusablePoints = useMemo(
    () =>
      scatter.points
        .filter((pt) => !(scope === 'pooled' && pt.year !== 2023 && pt.region.id !== selectedRegionId))
        .sort((a, b) => a.x - b.x),
    [scatter.points, scope, selectedRegionId]
  );

  const figureCsvData = useMemo(
    () => ({
      headers: [
        'Year',
        'Code',
        'Region',
        'Island Group',
        `${varDoc.shortLabel} (${varDoc.unitDisplay})`,
        'Housing Burden',
      ],
      rows: scatter.points.map((pt) => [
        formatYearWithEst('housingBurden', pt.year),
        pt.region.code,
        pt.region.name,
        pt.region.islandGroup,
        pt.x,
        pt.y,
      ]),
    }),
    [scatter.points, varDoc.shortLabel, varDoc.unitDisplay]
  );

  const tableView = (
    <div
      className="table-scroll"
      tabIndex={0}
      role="region"
      aria-label={`Figure 5 data table: Housing Burden vs. ${varDoc.label}`}
    >
      <table className="broadsheet-table">
        <caption>
          Figure 5 data: Housing Burden vs. {varDoc.label} (
          {scope === 'pooled' ? '2013–2023' : `Year ${scope}`}
          {excludeNcr ? ', without NCR' : ''}).
        </caption>
        <thead>
          <tr>
            <th scope="col">Year</th>
            <th scope="col">Code</th>
            <th scope="col">Region</th>
            <th scope="col">Island Group</th>
            <th scope="col" className="num">
              {varDoc.shortLabel} ({varDoc.unitDisplay})
            </th>
            <th scope="col" className="num">
              Housing Burden
            </th>
          </tr>
        </thead>
        <tbody>
          {scatter.points.map((pt) => (
            <tr
              key={pt.key}
              className={pt.region.id === selectedRegionId ? 'row-selected' : undefined}
            >
              <th scope="row" className="mono">
                {formatYearWithEst('housingBurden', pt.year)}
              </th>
              <td className="mono">{pt.region.code}</td>
              <td>{pt.region.name}</td>
              <td>{pt.region.islandGroup}</td>
              <td className="num">{formatExactTableValue(covariate, pt.x)}</td>
              <td className="num">{formatExactTableValue('housingBurden', pt.y)}</td>
            </tr>
          ))}
        </tbody>
      </table>
      <p className="table-footnote">
        Note: Within 2013–2023, FIES housing burden survey years are 2015, 2018, and 2021; other
        years are marked est. (2022–2023 identical across all 17 regions). Real GRDP workbook values
        are in thousand ₱ (constant 2018 prices); GRDP per capita is in ₱ (current prices).
      </p>
    </div>
  );

  return (
    <section id="relationships" className="content-section" aria-labelledby="relationships-heading">
      <div className="container">
        <div className="section-header-row">
          <div>
            <div className="section-kicker">Economic Relationships</div>
            <h2 id="relationships-heading" className="section-title" tabIndex={-1}>
              How Housing Burden Relates to Regional Economy, Inflation, and Population
            </h2>
            <p className="section-lead">
              See how housing burden moves alongside regional income, total economic output,
              inflation, and population from 2013 to 2023. Use the <strong>NCR Filter</strong> at
              the top to compare correlations with and without Metro Manila.
            </p>
          </div>
        </div>

        <FigurePlate
          id="figure-5"
          figureNumber="Figure 5"
          headingLevel="h3"
          title={scatterFindingTitle}
          subtitle={`Each point represents one region-year (${
            effectiveLogX ? 'log scale' : 'regular scale'
          }). Correlation (r) is computed on raw (untransformed) values and does not change when toggling Regular vs. Log Scale. Click any year bar below to isolate that year.`}
          sourceLine="Source: PSA FIES, Regional Accounts, CPI, and Census series compiled in All Data for Housing Burden.xlsx."
          filenameBase={`figure-5-scatter-${covariate}-${scope}${excludeNcr ? '-excl-ncr' : ''}`}
          svgRef={svgRef}
          csvData={figureCsvData}
          highlighted={highlighted}
          toolbar={
            <div className="cartogram-toolbar">
              <div className="cartogram-toolbar-row">
                <div className="control-group">
                  <span className="control-label" id="scatter-cov-label">
                    Compare Against
                  </span>
                  <div className="segmented" role="group" aria-labelledby="scatter-cov-label">
                    {COVARIATE_TABS.map((tab) => (
                      <button
                        key={tab.key}
                        type="button"
                        className="segmented-btn"
                        aria-pressed={covariate === tab.key}
                        onClick={() => onChangeCovariate(tab.key)}
                      >
                        {tab.label}
                      </button>
                    ))}
                  </div>
                </div>
              </div>

              <div className="cartogram-toolbar-row">
                <div className="control-group">
                  <label htmlFor="scatter-scope-select" className="control-label">
                    Years Shown
                  </label>
                  <select
                    id="scatter-scope-select"
                    className="year-select"
                    value={String(scope)}
                    onChange={(e) =>
                      onChangeScope(
                        e.target.value === 'pooled'
                          ? 'pooled'
                          : (Number(e.target.value) as PanelYear)
                      )
                    }
                  >
                    <option value="pooled">All Years (2013–2023)</option>
                    {housingDataset.metadata.panelYears.map((yr) => (
                      <option key={yr} value={String(yr)}>
                        Single Year: {yr}
                      </option>
                    ))}
                  </select>
                  {activeGlobalYear >= 2013 && scope !== activeGlobalYear && (
                    <button
                      type="button"
                      className="btn btn-sm btn-subtle"
                      onClick={() => onChangeScope(activeGlobalYear as PanelYear)}
                    >
                      Match Year ({activeGlobalYear})
                    </button>
                  )}
                </div>

                <div className="control-group">
                  <span className="control-label" id="scatter-scale-label">
                    Scale
                  </span>
                  <div className="segmented" role="group" aria-labelledby="scatter-scale-label">
                    <button
                      type="button"
                      className="segmented-btn"
                      aria-pressed={!effectiveLogX}
                      onClick={() => onChangeScale('linear')}
                    >
                      Regular
                    </button>
                    <button
                      type="button"
                      className="segmented-btn"
                      aria-pressed={effectiveLogX}
                      disabled={!canUseLogX}
                      title={
                        canUseLogX
                          ? 'Switch horizontal axis to logarithmic scale'
                          : 'Log scale is unavailable when values include zero or negative numbers'
                      }
                      onClick={() => onChangeScale('log')}
                    >
                      Log Scale
                    </button>
                  </div>
                </div>
              </div>
            </div>
          }
          tableView={tableView}
        >
          {/* Three Distinct Non-Duplicated Correlation Summary Cells */}
          <div className="scatter-meta-strip" role="region" aria-label="Correlation summary">
            <div className="scatter-meta-cell">
              <div className="ledger-label">
                All Regions ({scope === 'pooled' ? '2013–23' : scope})
              </div>
              <div
                className="ledger-value"
                style={{
                  color: !excludeNcr ? 'var(--accent-cobalt)' : 'var(--ink-muted)',
                  fontSize: '1.35rem',
                }}
              >
                r = {formatCorrelationR(scatter.activeCorr.rAllValid)}
              </div>
              <div className="ledger-sub num">
                {formatPanelCountLabel(scatter.activeCorr.nAllValid, scope)}
              </div>
            </div>

            <div className="scatter-meta-cell">
              <div className="ledger-label">
                Without NCR ({scope === 'pooled' ? '2013–23' : scope})
              </div>
              <div
                className="ledger-value"
                style={{
                  color: excludeNcr ? 'var(--accent-vermilion)' : 'var(--ink-secondary)',
                  fontSize: '1.35rem',
                }}
              >
                r = {formatCorrelationR(scatter.activeCorr.rExclNcr)}
              </div>
              <div className="ledger-sub num">
                {formatPanelCountLabel(scatter.activeCorr.nExclNcr, scope)}
              </div>
            </div>

            <div className="scatter-meta-cell">
              <div className="ledger-label">Effect of NCR on r</div>
              <div className="ledger-value" style={{ fontSize: '1.35rem' }}>
                {formatCorrelationR(ncrEffectOnR)}
              </div>
              <div className="ledger-sub">
                {ncrEffectOnR >= 0
                  ? `Including NCR raises r by +${Math.abs(ncrEffectOnR).toFixed(2)}`
                  : `Including NCR lowers r by ${Math.abs(ncrEffectOnR).toFixed(2)}`}
              </div>
            </div>
          </div>

          {/* Shape + color legend + Active NCR filter badge beside scatter plot */}
          <div
            style={{
              display: 'flex',
              flexWrap: 'wrap',
              justifyContent: 'space-between',
              alignItems: 'center',
              gap: '0.5rem 1.25rem',
              marginBottom: '0.5rem',
              fontSize: '0.78rem',
              color: 'var(--ink-secondary)',
            }}
          >
            <div style={{ display: 'flex', flexWrap: 'wrap', gap: '0.5rem 1.1rem' }}>
              {!excludeNcr && (
                <span>
                  <strong style={{ color: '#B33A1A' }}>◆</strong> NCR (diamond)
                </span>
              )}
              <span>
                <strong style={{ color: GROUP_STYLE.Luzon.color }}>●</strong> {GROUP_STYLE.Luzon.label}
              </span>
              <span>
                <strong style={{ color: GROUP_STYLE.Visayas.color }}>■</strong>{' '}
                {GROUP_STYLE.Visayas.label}
              </span>
              <span>
                <strong style={{ color: GROUP_STYLE.Mindanao.color }}>▲</strong>{' '}
                {GROUP_STYLE.Mindanao.label}
              </span>
              <span>
                <strong>●</strong> Solid = Survey year · <strong>○</strong> Hollow = Estimated year
              </span>
            </div>
            <span className="chart-filter-badge" aria-label={`Active NCR filter: ${activeFilterBadge}`}>
              Filter: <strong>{activeFilterBadge}</strong>
            </span>
          </div>

          {/* Unified SVG: Top = Scatter Plot with 2 Labeled Trendlines, Bottom = Year-by-Year Correlation Strip */}
          <div className="chart-scroll-x">
            <svg
              ref={svgRef}
              viewBox={`0 0 ${svgW} ${svgH}`}
              width="100%"
              className="dotstrip-svg"
              role="img"
              aria-label={`Scatter plot of Housing Burden versus ${varDoc.label} (${
                scope === 'pooled' ? '2013 to 2023' : scope
              }), correlation r = ${formatCorrelationR(activeR)} (${activeN} region-years), followed by an annual 2013 to 2023 correlation comparison bar chart.`}
              style={{ display: 'block', width: '100%', height: 'auto' }}
            >
              {/* === PANEL A: SCATTER PLOT === */}
              {yTicks.map((tick, idx) => (
                <g key={idx}>
                  <line
                    x1={padL}
                    y1={yScale(tick)}
                    x2={svgW - padR}
                    y2={yScale(tick)}
                    stroke="#ECE7DC"
                    strokeWidth={1}
                  />
                  <text
                    x={padL - 8}
                    y={yScale(tick) + 4}
                    textAnchor="end"
                    fontSize={12.5}
                    fill="#333940"
                    className="tick-label"
                  >
                    {tick}
                  </text>
                </g>
              ))}

              {xTicks.map((tick, idx) => (
                <g key={idx}>
                  <line
                    x1={xScale(tick)}
                    y1={scatterTop}
                    x2={xScale(tick)}
                    y2={scatterBottomY}
                    stroke="#ECE7DC"
                    strokeWidth={1}
                  />
                  <text
                    x={xScale(tick)}
                    y={scatterBottomY + 20}
                    textAnchor="middle"
                    fontSize={12.5}
                    fill="#333940"
                    className="tick-label"
                  >
                    {formatAxisTick(covariate, tick)}
                  </text>
                </g>
              ))}

              {/* Explicit x = 0 vertical rule on Inflation */}
              {isInflation && (
                <line
                  x1={xScale(0)}
                  y1={scatterTop}
                  x2={xScale(0)}
                  y2={scatterBottomY}
                  stroke="#111315"
                  strokeWidth={1.1}
                  strokeDasharray="3 3"
                />
              )}

              {/* Y-axis spine with non-zero break (//) */}
              <line
                x1={padL}
                y1={scatterTop}
                x2={padL}
                y2={scatterBottomY - 14}
                stroke="#111315"
                strokeWidth={1.1}
              />
              <path
                d={`M ${padL - 5} ${scatterBottomY - 5} L ${padL + 5} ${scatterBottomY - 9} M ${padL - 5} ${scatterBottomY - 10} L ${padL + 5} ${scatterBottomY - 14}`}
                stroke="#111315"
                strokeWidth={1.3}
                fill="none"
              />
              <text
                x={padL - 8}
                y={scatterBottomY + 4}
                textAnchor="end"
                fontSize={12}
                fill="#333940"
                className="tick-label"
              >
                0
              </text>

              {/* X-axis spine + optional non-zero break */}
              {needsXBreak ? (
                <>
                  <line
                    x1={padL}
                    y1={scatterBottomY}
                    x2={padL + 8}
                    y2={scatterBottomY}
                    stroke="#111315"
                    strokeWidth={1.1}
                  />
                  <path
                    d={`M ${padL + 7} ${scatterBottomY + 4} L ${padL + 11} ${scatterBottomY - 4} M ${padL + 12} ${scatterBottomY + 4} L ${padL + 16} ${scatterBottomY - 4}`}
                    stroke="#111315"
                    strokeWidth={1.3}
                    fill="none"
                  />
                  <line
                    x1={padL + 16}
                    y1={scatterBottomY}
                    x2={svgW - padR}
                    y2={scatterBottomY}
                    stroke="#111315"
                    strokeWidth={1.1}
                  />
                </>
              ) : (
                <line
                  x1={padL}
                  y1={scatterBottomY}
                  x2={svgW - padR}
                  y2={scatterBottomY}
                  stroke="#111315"
                  strokeWidth={1.1}
                />
              )}

              {/* Axis labels */}
              <text
                transform={`translate(18, ${(scatterTop + scatterBottomY) / 2}) rotate(-90)`}
                textAnchor="middle"
                fontSize={13}
                fontWeight={600}
                fill="#333940"
              >
                Housing burden
              </text>
              <text
                x={(padL + svgW - padR) / 2}
                y={scatterBottomY + 40}
                textAnchor="middle"
                fontSize={13}
                fontWeight={600}
                fill="#333940"
              >
                {varDoc.label} ({varDoc.unitDisplay}
                {effectiveLogX ? ' — log scale' : ''})
              </text>

              {/* Two Labeled Trendlines: All Regions & Without NCR */}
              {dualTrends?.allSeg && (
                <g>
                  <line
                    x1={dualTrends.allSeg.x1}
                    y1={dualTrends.allSeg.y1}
                    x2={dualTrends.allSeg.x2}
                    y2={dualTrends.allSeg.y2}
                    stroke="#1D4E89"
                    strokeWidth={excludeNcr ? 1.4 : 2}
                    strokeDasharray="6 4"
                    opacity={excludeNcr ? 0.55 : 0.9}
                  />
                  <text
                    x={dualTrends.allSeg.x2 + 6}
                    y={dualTrends.allLabelY + 4}
                    fontSize={12}
                    fontWeight={700}
                    fill="#1D4E89"
                  >
                    All regions
                  </text>
                </g>
              )}

              {dualTrends?.noNcrSeg && (
                <g>
                  <line
                    x1={dualTrends.noNcrSeg.x1}
                    y1={dualTrends.noNcrSeg.y1}
                    x2={dualTrends.noNcrSeg.x2}
                    y2={dualTrends.noNcrSeg.y2}
                    stroke="#B33A1A"
                    strokeWidth={excludeNcr ? 2 : 1.7}
                    strokeDasharray="3 3"
                    opacity={0.9}
                  />
                  <text
                    x={Math.min(dualTrends.noNcrSeg.x2 + 6, svgW - padR + 6)}
                    y={dualTrends.noNcrLabelY + 4}
                    fontSize={12}
                    fontWeight={700}
                    fill="#B33A1A"
                    style={{
                      paintOrder: 'stroke',
                      stroke: '#FAF8F4',
                      strokeWidth: 4,
                      strokeLinejoin: 'round',
                    }}
                  >
                    Without NCR
                  </text>
                </g>
              )}

              {/* Scatter Points */}
              {scatter.points.map((pt) => {
                const cx = xScale(pt.x);
                const cy = yScale(pt.y);
                const isNcr = pt.region.id === 13;
                const isSelectedReg = pt.region.id === selectedRegionId;
                const isHovered = pt.key === hoveredKey;
                const isNegInf = covariate === 'inflation' && pt.x < 0;

                const fill = isNcr ? '#B33A1A' : GROUP_STYLE[pt.region.islandGroup].color;
                const baseR =
                  scope === 'pooled' ? (isSelectedReg ? 4.8 : 3.6) : isSelectedReg ? 6.5 : 5.4;
                const radius = isHovered ? baseR + 1.8 : baseR;
                const opacity =
                  scope === 'pooled'
                    ? isSelectedReg || isHovered || isNcr
                      ? 0.92
                      : 0.45
                    : 0.88;

                const handleDotKeyDown = (e: KeyboardEvent<SVGGElement>): void => {
                  if (e.key === 'Enter' || e.key === ' ') {
                    e.preventDefault();
                    onSelectRegion(pt.region.id);
                  } else if (e.key === 'Escape') {
                    e.preventDefault();
                    setHoveredKey(null);
                    (e.currentTarget as SVGGElement).blur();
                  } else if (e.key === 'ArrowRight' || e.key === 'ArrowLeft') {
                    const idx = focusablePoints.findIndex((p) => p.key === pt.key);
                    const nextPt = focusablePoints[idx + (e.key === 'ArrowRight' ? 1 : -1)];
                    if (nextPt) {
                      e.preventDefault();
                      setHoveredKey(nextPt.key);
                      scatterDotRefs.current[nextPt.key]?.focus();
                    }
                  }
                };

                return (
                  <g
                    key={pt.key}
                    ref={(el) => {
                      scatterDotRefs.current[pt.key] = el;
                    }}
                    className="dot-btn-group"
                    role="button"
                    tabIndex={scope === 'pooled' && pt.year !== 2023 && !isSelectedReg ? -1 : 0}
                    aria-pressed={isSelectedReg}
                    aria-label={`${formatRegionLabel(pt.region, 'full')}, ${pt.year}: ${varDoc.shortLabel} ${formatMetricValue(covariate, pt.x)}, Housing Burden ${formatMetricValue('housingBurden', pt.y)}. Use left or right arrow keys to move across points, Enter to select.`}
                    onClick={() => onSelectRegion(pt.region.id)}
                    onMouseEnter={() => setHoveredKey(pt.key)}
                    onMouseLeave={() => setHoveredKey(null)}
                    onFocus={() => setHoveredKey(pt.key)}
                    onBlur={() => setHoveredKey(null)}
                    onKeyDown={handleDotKeyDown}
                  >
                    <circle cx={cx} cy={cy} r={14} fill="transparent" />
                    <circle
                      className="dot-focus-ring"
                      cx={cx}
                      cy={cy}
                      r={radius + 5}
                      fill="none"
                      stroke="transparent"
                      strokeWidth={2.5}
                    />
                    <ScatterGlyph
                      islandGroup={pt.region.islandGroup}
                      isNcr={isNcr}
                      hollow={isEstimatedYear('housingBurden', pt.year)}
                      cx={cx}
                      cy={cy}
                      r={radius}
                      fill={fill}
                      stroke={isSelectedReg || isHovered ? '#111315' : '#FFFDF9'}
                      opacity={opacity}
                    />
                    {(scope !== 'pooled' || isHovered || isNegInf) && (
                      <text
                        x={cx + (cx > svgW - padR - 55 ? -8 : 8)}
                        y={cy + 3.5}
                        textAnchor={cx > svgW - padR - 55 ? 'end' : 'start'}
                        fontSize={9.5}
                        fontWeight={isSelectedReg || isHovered || isNcr ? 700 : 500}
                        fill="#111315"
                        style={{
                          paintOrder: 'stroke',
                          stroke: '#FFFDF9',
                          strokeWidth: 3,
                          strokeLinejoin: 'round',
                          pointerEvents: 'none',
                        }}
                      >
                        {isNegInf ? 'NCR 15 (-0.1%)' : pt.region.code}
                      </text>
                    )}
                  </g>
                );
              })}

              {/* === PANEL B: YEAR-BY-YEAR CORRELATION CHART (2013–2023) === */}
              <line
                x1={padL}
                y1={stripHeaderY - 14}
                x2={svgW - 24}
                y2={stripHeaderY - 14}
                stroke="#D6CFC2"
                strokeWidth={1}
              />
              {/* Title + Active Filter Tag + Clear Legend + Non-overlapping Overall r readout */}
              <text x={padL} y={stripHeaderY} fontSize={13} fontWeight={700} fill="#111315">
                Year-by-year correlation (r), 2013–2023
              </text>
              <text
                x={svgW - 24}
                y={stripHeaderY}
                textAnchor="end"
                fontSize={12}
                fontWeight={600}
                fill={excludeNcr ? '#B33A1A' : '#1D4E89'}
              >
                Active filter: {activeFilterBadge}
              </text>

              {/* Inline SVG Legend right-aligned above chart (zero overlap with 2023 bar!) */}
              <g transform={`translate(${padL}, ${stripHeaderY + 18})`}>
                <rect x={0} y={-9} width={11} height={10} fill="#1D4E89" />
                <text x={16} y={0} fontSize={12} fill="#333940">
                  Bar = All regions
                </text>

                <circle cx={136} cy={-4} r={4.5} fill="#FFFDF9" stroke="#B33A1A" strokeWidth={1.8} />
                <text x={146} y={0} fontSize={12} fill="#333940">
                  Dot = Without NCR
                </text>

                <line
                  x1={284}
                  y1={-4}
                  x2={308}
                  y2={-4}
                  stroke={excludeNcr ? '#B33A1A' : '#1D4E89'}
                  strokeWidth={1.8}
                  strokeDasharray="4 3"
                />
                <text
                  x={314}
                  y={0}
                  fontSize={12}
                  fontWeight={700}
                  fill={excludeNcr ? '#B33A1A' : '#1D4E89'}
                  className="data-num"
                >
                  Overall r ({excludeNcr ? 'without NCR' : 'all regions'}) ={' '}
                  {formatCorrelationR(pooledR)}
                </text>
              </g>

              {/* Dynamic r-axis gridlines (0 to 1 unless negative values exist) */}
              {rGridTicks.map((rv) => (
                <g key={rv}>
                  <line
                    x1={padL}
                    y1={rYScale(rv)}
                    x2={svgW - 24}
                    y2={rYScale(rv)}
                    stroke={rv === 0 ? '#111315' : '#ECE7DC'}
                    strokeWidth={rv === 0 ? 1.1 : 1}
                  />
                  <text
                    x={padL - 8}
                    y={rYScale(rv) + 4}
                    textAnchor="end"
                    fontSize={12}
                    fill="#333940"
                    className="tick-label"
                  >
                    {rv > 0 ? `+${rv.toFixed(1)}` : rv.toFixed(1)}
                  </text>
                </g>
              ))}

              {/* Overall r dashed horizontal reference line (label lives cleanly in legend above!) */}
              <line
                x1={padL}
                y1={rYScale(pooledR)}
                x2={svgW - 24}
                y2={rYScale(pooledR)}
                stroke={excludeNcr ? '#B33A1A' : '#1D4E89'}
                strokeWidth={1.4}
                strokeDasharray="4 3"
              />

              {/* 11 Interactive Year Bars (All regions) + Dots (Without NCR) with BOTH values labeled */}
              {scatter.yearlyCorrs.map((item, barIdx) => {
                const bx = rBandScale(item.year) ?? padL;
                const bw = rBandScale.bandwidth();
                const cx = bx + bw / 2;

                const y0 = rYScale(0);
                const yAll = rYScale(item.rAllValid);
                const yNoNcr = rYScale(item.rExclNcr);

                const barY = Math.min(y0, yAll);
                const barH = Math.max(2, Math.abs(yAll - y0));
                const isSelectedYr = scope === item.year;

                // Position bar label & dot label cleanly so they never collide
                const barLabelY = item.rAllValid >= 0 ? barY - 4 : barY + barH + 10;
                const dotTooCloseToBarLbl = Math.abs(yNoNcr - barLabelY) < 13;
                const dotLabelY =
                  item.rExclNcr <= item.rAllValid
                    ? Math.min(stripTop + stripH - 3, yNoNcr + 13)
                    : dotTooCloseToBarLbl
                      ? yNoNcr - 14
                      : yNoNcr - 7;

                const handleBarKeyDown = (e: KeyboardEvent<SVGGElement>): void => {
                  if (e.key === 'Enter' || e.key === ' ') {
                    e.preventDefault();
                    onChangeScope(isSelectedYr ? 'pooled' : item.year);
                  } else if (e.key === 'Escape') {
                    e.preventDefault();
                    onChangeScope('pooled');
                  } else if (e.key === 'ArrowRight' || e.key === 'ArrowLeft') {
                    const nextItem = scatter.yearlyCorrs[barIdx + (e.key === 'ArrowRight' ? 1 : -1)];
                    if (nextItem) {
                      e.preventDefault();
                      barRefs.current[nextItem.year]?.focus();
                    }
                  }
                };

                return (
                  <g
                    key={item.year}
                    ref={(el) => {
                      barRefs.current[item.year] = el;
                    }}
                    className="dot-btn-group"
                    role="button"
                    tabIndex={0}
                    aria-pressed={isSelectedYr}
                    aria-label={`${item.year} correlation for ${varDoc.shortLabel}: all regions r = ${formatCorrelationR(item.rAllValid)}, without NCR r = ${formatCorrelationR(item.rExclNcr)}. Press Enter to isolate ${item.year}, Escape for all years, or arrow keys to move years.`}
                    onClick={() => onChangeScope(isSelectedYr ? 'pooled' : item.year)}
                    onKeyDown={handleBarKeyDown}
                  >
                    <rect
                      x={bx - 3}
                      y={stripTop}
                      width={bw + 6}
                      height={stripH + 22}
                      fill={isSelectedYr ? '#E7EFF7' : 'transparent'}
                    />
                    <rect
                      className="bar-focus-ring"
                      x={bx - 4}
                      y={stripTop - 2}
                      width={bw + 8}
                      height={stripH + 24}
                      fill="none"
                      stroke="transparent"
                      strokeWidth={2.5}
                      opacity={0}
                    />

                    {/* Bar = All regions */}
                    <rect
                      x={bx}
                      y={barY}
                      width={bw}
                      height={barH}
                      fill={item.rAllValid >= 0 ? '#1D4E89' : '#6E7781'}
                      fillOpacity={excludeNcr ? 0.35 : 0.88}
                      stroke={isSelectedYr ? '#111315' : 'none'}
                      strokeWidth={isSelectedYr ? 1.8 : 0}
                    />

                    {/* All-regions bar value */}
                    <text
                      x={cx}
                      y={barLabelY}
                      textAnchor="middle"
                      fontSize={11}
                      fontWeight={!excludeNcr || isSelectedYr ? 700 : 500}
                      fill="#111315"
                      className="data-num"
                    >
                      {item.rAllValid.toFixed(2)}
                    </text>

                    {/* Dot = Without NCR */}
                    <circle
                      cx={cx}
                      cy={yNoNcr}
                      r={excludeNcr ? 4.8 : 3.8}
                      fill={excludeNcr ? '#B33A1A' : '#FFFDF9'}
                      stroke={excludeNcr ? '#FFFDF9' : '#B33A1A'}
                      strokeWidth={1.8}
                    />

                    {/* Without-NCR dot value */}
                    <text
                      x={cx}
                      y={dotLabelY}
                      textAnchor="middle"
                      fontSize={10.5}
                      fontWeight={excludeNcr ? 700 : 600}
                      fill={excludeNcr ? '#94280E' : '#111315'}
                      className="data-num"
                      style={{
                        paintOrder: 'stroke',
                        stroke: '#FAF8F4',
                        strokeWidth: 3.5,
                        strokeLinejoin: 'round',
                      }}
                    >
                      {item.rExclNcr.toFixed(2)}
                    </text>

                    {/* Year label */}
                    <text
                      x={cx}
                      y={stripTop + stripH + 20}
                      textAnchor="middle"
                      fontSize={12}
                      fontWeight={isSelectedYr ? 700 : 500}
                      fill={isSelectedYr ? '#111315' : '#333940'}
                      className="tick-label"
                    >
                      {item.year}
                    </text>
                  </g>
                );
              })}
            </svg>
          </div>

          {/* Live Hovered / Focused Point Readout */}
          {hoveredPoint && (
            <div className="chart-readout-strip" aria-live="polite">
              <div>
                <strong>
                  {formatRegionLabel(hoveredPoint.region, 'full')} ·{' '}
                  {formatYearWithEst('housingBurden', hoveredPoint.year)}
                </strong>{' '}
                <span style={{ color: 'var(--ink-muted)' }}>
                  ({hoveredPoint.region.islandGroup})
                </span>
              </div>
              <div className="num" style={{ display: 'flex', flexWrap: 'wrap', gap: '0.85rem' }}>
                <span>
                  {varDoc.shortLabel}:{' '}
                  <strong>{formatMetricValue(covariate, hoveredPoint.x)}</strong>
                </span>
                <span>
                  Housing burden:{' '}
                  <strong>{formatMetricValue('housingBurden', hoveredPoint.y)}</strong>
                </span>
              </div>
            </div>
          )}

          {/* Single Non-Duplicated Correlation Note */}
          <div className="causation-note" role="note">
            <strong>Note:</strong> Correlation (<em>r</em>) measures how closely two indicators move
            together on a scale from −1 to +1. A strong correlation does not prove that one factor
            causes the other.
          </div>
        </FigurePlate>
      </div>
    </section>
  );
}
