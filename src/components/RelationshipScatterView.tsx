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
  activeGlobalYear: PanelYear;
  highlighted?: boolean;
  onChangeCovariate: (cov: CovariateKey) => void;
  onChangeScale: (scale: ScatterScale) => void;
  onChangeScope: (scope: ScatterScope) => void;
  onSelectRegion: (regionId: RegionId) => void;
}

const COVARIATE_TABS: Array<{ key: CovariateKey; label: string }> = [
  { key: 'grdpPerCapita', label: 'GRDP per Capita' },
  { key: 'realGrdp', label: 'Real GRDP' },
  { key: 'population', label: 'Total Population' },
];

// Color-blind-safe island group palette paired with distinct shapes (cobalt reserved for average/reference)
const GROUP_STYLE: Record<IslandGroup, { color: string; label: string }> = {
  Luzon: { color: '#333940', label: 'Luzon (circle)' },
  Visayas: { color: '#1B6B5A', label: 'Visayas (square)' },
  Mindanao: { color: '#6A3D9A', label: 'Mindanao (triangle)' },
};

/**
 * Generates clean 1-2-5 logarithmic tick candidates thinned by minimum pixel gap
 * so ticks never overlap on log X axes.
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
  const effectiveLogX = scale === 'log';

  const varDoc = thesisConfig.variables[covariate];

  const scatter = useMemo(() => getScatterDataset(covariate, scope), [covariate, scope]);

  const activeR = scatter.activeCorr.r;
  const activeN = scatter.activeCorr.n;
  const pooledR = scatter.pooledCorr.r;

  const annualMinMax = useMemo(() => {
    const vals = scatter.yearlyCorrs.map((c) => c.r);
    return {
      min: Math.min(...vals),
      max: Math.max(...vals),
    };
  }, [scatter.yearlyCorrs]);

  const strengthLabel = useMemo(() => {
    const absR = Math.abs(activeR);
    if (absR < 0.2) return 'almost no linear';
    const dir = activeR >= 0 ? 'positive' : 'negative';
    if (absR >= 0.7) return `a strong ${dir}`;
    if (absR >= 0.4) return `a moderate ${dir}`;
    return `a weak ${dir}`;
  }, [activeR]);

  const scatterFindingTitle = `${varDoc.label} shows ${strengthLabel} correlation with housing burden (r = ${formatCorrelationR(activeR)}, ${scope === 'pooled' ? '2013–2023' : scope})`;

  const svgW = 800;
  const scatterTop = 24;
  const scatterH = 320;
  const padL = 70;
  const padR = 104;
  const scatterBottomY = scatterTop + scatterH;

  const stripHeaderY = scatterBottomY + 68;
  const stripTop = stripHeaderY + 32;
  const stripH = 138;
  const svgH = stripTop + stripH + 38;

  const [rawXMin, rawXMax] = extent(scatter.points, (d) => d.x);
  const [rawYMin, rawYMax] = extent(scatter.points, (d) => d.y);

  const xLo = rawXMin ?? 1;
  const xHi = rawXMax ?? 100;
  const xSpan = Math.max(xHi - xLo, 1);

  const yMin = Math.max(50, Math.floor(((rawYMin ?? 65) - 6) / 10) * 10);
  const yMax = Math.ceil(((rawYMax ?? 185) + 6) / 10) * 10;

  const linXMin = Math.max(0, xLo - xSpan * 0.06);
  const linXMax = xHi + xSpan * 0.06;
  const needsXBreak = !effectiveLogX && linXMin > 0;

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

  const trendSegment = useMemo(() => {
    if (effectiveLogX || !scatter.trend) return null;
    const y1 = Math.max(yMin, Math.min(yMax, scatter.trend.intercept + scatter.trend.slope * xLo));
    const y2 = Math.max(yMin, Math.min(yMax, scatter.trend.intercept + scatter.trend.slope * xHi));
    return {
      x1: xScale(xLo),
      y1: yScale(y1),
      x2: xScale(xHi),
      y2: yScale(y2),
    };
  }, [effectiveLogX, scatter.trend, xLo, xHi, yMin, yMax, xScale, yScale]);

  const hasNegativeCorr = useMemo(
    () => scatter.yearlyCorrs.some((c) => c.r < 0),
    [scatter.yearlyCorrs]
  );

  const rDomain: [number, number] = useMemo(() => {
    if (!hasNegativeCorr) return [0, 1];
    const minR = Math.min(...scatter.yearlyCorrs.map((c) => c.r));
    const maxR = Math.max(...scatter.yearlyCorrs.map((c) => c.r));
    return [
      Math.max(-1, Math.min(-0.5, Math.floor(minR * 2) / 2)),
      Math.min(1, Math.max(0.5, Math.ceil(maxR * 2) / 2)),
    ];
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
          {scope === 'pooled' ? '2013–2023' : `Year ${scope}`}, all valid regions).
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
        are in thousand ₱ (constant 2018 prices); GRDP per capita is in ₱ (current prices; Region I
        omitted).
      </p>
    </div>
  );

  return (
    <section id="relationships" className="content-section" aria-labelledby="relationships-heading">
      <div className="container">
        <div className="section-header-row">
          <div>
            <div className="section-kicker">Economic relationships</div>
            <h2 id="relationships-heading" className="section-title" tabIndex={-1}>
              How Housing Burden Relates to Regional Economy and Population
            </h2>
            <p className="section-lead">
              Explore how regional housing burden moves alongside GRDP per capita, Real GRDP, and
              Total Population across all valid Philippine regions from 2013 to 2023.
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
          }). Correlation (r) is always computed on raw (untransformed) values and does not change when toggling Regular vs. Log Scale. Click any year bar below to isolate that year.`}
          sourceLine="Source: PSA FIES, Regional Accounts, and Census series (2013–2023) compiled in All Data for Housing Burden.xlsx."
          filenameBase={`figure-5-scatter-${covariate}-${scope}`}
          svgRef={svgRef}
          csvData={figureCsvData}
          highlighted={highlighted}
          toolbar={
            <div className="cartogram-toolbar">
              <div className="cartogram-toolbar-row">
                <div className="control-group">
                  <span className="control-label" id="scatter-cov-label">
                    Compare against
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
                    Years shown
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
                  {scope !== activeGlobalYear && (
                    <button
                      type="button"
                      className="btn btn-sm btn-subtle"
                      onClick={() => onChangeScope(activeGlobalYear)}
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
          {/* Three Non-Duplicated Correlation Summary Cells */}
          <div className="scatter-meta-strip" role="region" aria-label="Correlation summary">
            <div className="scatter-meta-cell">
              <div className="ledger-label">
                {scope === 'pooled' ? 'Pooled correlation (2013–23)' : `Single-year correlation (${scope})`}
              </div>
              <div
                className="ledger-value"
                style={{ color: 'var(--accent-cobalt)', fontSize: '1.35rem' }}
              >
                r = {formatCorrelationR(activeR)}
              </div>
              <div className="ledger-sub num">{formatPanelCountLabel(activeN, scope)}</div>
            </div>

            <div className="scatter-meta-cell">
              <div className="ledger-label">Overall pooled r (2013–23)</div>
              <div className="ledger-value" style={{ fontSize: '1.35rem' }}>
                r = {formatCorrelationR(pooledR)}
              </div>
              <div className="ledger-sub num">
                {covariate === 'grdpPerCapita'
                  ? '16 regions (Ilocos excluded)'
                  : 'All 17 Philippine regions'}
              </div>
            </div>

            <div className="scatter-meta-cell">
              <div className="ledger-label">Annual r range (2013–23)</div>
              <div className="ledger-value" style={{ fontSize: '1.35rem' }}>
                {formatCorrelationR(annualMinMax.min)} to {formatCorrelationR(annualMinMax.max)}
              </div>
              <div className="ledger-sub">Across 11 annual cross-sections</div>
            </div>
          </div>

          {/* Contextual variable caveat (Ilocos exclusion / NIR boundary mismatch) */}
          {covariate === 'grdpPerCapita' && (
            <div className="causation-note" role="note" style={{ marginTop: 0, marginBottom: '0.75rem' }}>
              <strong>Sample note:</strong> Region I (Ilocos Region) is omitted from GRDP per capita
              charts and correlations (n = 16 regions, 176 region-years) because its workbook series
              increments by +1/year (59,312 to 59,322). Ilocos is retained in Real GRDP.
            </div>
          )}
          {covariate === 'population' && (
            <div className="causation-note" role="note" style={{ marginTop: 0, marginBottom: '0.75rem' }}>
              <strong>Boundary caveat:</strong> Regional population uses post-NIR 2024 Census
              boundaries, giving Western Visayas (−40.4%) and Central Visayas (−18.6%) smaller
              population footprints than their pre-NIR Housing Burden and GRDP series.
            </div>
          )}

          {/* Shape + color legend */}
          <div
            style={{
              display: 'flex',
              flexWrap: 'wrap',
              justifyContent: 'space-between',
              alignItems: 'center',
              gap: '0.5rem 1.25rem',
              marginBottom: '0.5rem',
              fontSize: '0.82rem',
              color: 'var(--ink-secondary)',
            }}
          >
            <div style={{ display: 'flex', flexWrap: 'wrap', gap: '0.5rem 1.1rem' }}>
              <span>
                <strong style={{ color: '#B33A1A' }}>◆</strong> NCR (diamond)
              </span>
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
                <strong>●</strong> Solid = Survey year (2015, 2018, 2021) · <strong>○</strong> Hollow = Est.
              </span>
            </div>
          </div>

          {/* Unified SVG: Top = Scatter Plot, Bottom = Year-by-Year Correlation Strip */}
          <div className="chart-scroll-x">
            <svg
              ref={svgRef}
              viewBox={`0 0 ${svgW} ${svgH}`}
              width="100%"
              className="dotstrip-svg"
              role="img"
              aria-label={`Scatter plot of Housing Burden versus ${varDoc.label} (${
                scope === 'pooled' ? '2013 to 2023' : scope
              }), correlation r = ${formatCorrelationR(activeR)} (${activeN} observations), followed by an annual 2013 to 2023 correlation bar chart.`}
              style={{ display: 'block', width: '100%', height: 'auto' }}
            >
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

              {/* Linear trendline (all valid regions) */}
              {trendSegment && (
                <g>
                  <line
                    x1={trendSegment.x1}
                    y1={trendSegment.y1}
                    x2={trendSegment.x2}
                    y2={trendSegment.y2}
                    stroke="#1D4E89"
                    strokeWidth={2}
                    strokeDasharray="6 4"
                    opacity={0.9}
                  />
                  <text
                    x={trendSegment.x2 + 6}
                    y={trendSegment.y2 + 4}
                    fontSize={12}
                    fontWeight={700}
                    fill="#1D4E89"
                  >
                    Linear fit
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
                    {(scope !== 'pooled' || isHovered) && (
                      <text
                        x={cx + (cx > svgW - padR - 55 ? -8 : 8)}
                        y={cy + 3.5}
                        textAnchor={cx > svgW - padR - 55 ? 'end' : 'start'}
                        fontSize={10.5}
                        fontWeight={isSelectedReg || isHovered || isNcr ? 700 : 500}
                        fill="#111315"
                        style={{
                          paintOrder: 'stroke',
                          stroke: '#FFFDF9',
                          strokeWidth: 3.5,
                          strokeLinejoin: 'round',
                          pointerEvents: 'none',
                        }}
                      >
                        {pt.region.code}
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
              <text x={padL} y={stripHeaderY} fontSize={13} fontWeight={700} fill="#111315">
                Year-by-year correlation (r), 2013–2023
              </text>

              <g transform={`translate(${padL}, ${stripHeaderY + 18})`}>
                <rect x={0} y={-9} width={11} height={10} fill="#1D4E89" />
                <text x={16} y={0} fontSize={12} fill="#333940">
                  Annual r ({covariate === 'grdpPerCapita' ? '16 regions' : '17 regions'})
                </text>

                <line
                  x1={206}
                  y1={-4}
                  x2={230}
                  y2={-4}
                  stroke="#1D4E89"
                  strokeWidth={1.8}
                  strokeDasharray="4 3"
                />
                <text
                  x={236}
                  y={0}
                  fontSize={12}
                  fontWeight={700}
                  fill="#1D4E89"
                  className="data-num"
                >
                  Overall pooled r = {formatCorrelationR(pooledR)}
                </text>
              </g>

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

              <line
                x1={padL}
                y1={rYScale(pooledR)}
                x2={svgW - 24}
                y2={rYScale(pooledR)}
                stroke="#1D4E89"
                strokeWidth={1.5}
                strokeDasharray="4 3"
              />

              {scatter.yearlyCorrs.map((item, barIdx) => {
                const bx = rBandScale(item.year) ?? padL;
                const bw = rBandScale.bandwidth();
                const cx = bx + bw / 2;

                const y0 = rYScale(0);
                const yVal = rYScale(item.r);
                const barY = Math.min(y0, yVal);
                const barH = Math.max(2, Math.abs(yVal - y0));
                const isSelectedYr = scope === item.year;
                const barLabelY = item.r >= 0 ? barY - 5 : barY + barH + 12;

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
                    aria-label={`${item.year} correlation for ${varDoc.shortLabel}: r = ${formatCorrelationR(item.r)} (${item.n} regions). Press Enter to isolate ${item.year}, Escape for all years, or arrow keys to move years.`}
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
                    <rect
                      x={bx}
                      y={barY}
                      width={bw}
                      height={barH}
                      fill="#1D4E89"
                      fillOpacity={isSelectedYr ? 1 : 0.85}
                      stroke={isSelectedYr ? '#111315' : 'none'}
                      strokeWidth={isSelectedYr ? 1.8 : 0}
                    />
                    <text
                      x={cx}
                      y={barLabelY}
                      textAnchor="middle"
                      fontSize={11.5}
                      fontWeight={700}
                      fill="#111315"
                      className="data-num"
                    >
                      {item.r.toFixed(2)}
                    </text>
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
