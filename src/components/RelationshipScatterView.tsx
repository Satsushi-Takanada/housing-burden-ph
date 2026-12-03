import { useMemo, useRef, useState, type ReactNode } from 'react';
import { extent } from 'd3-array';
import { scaleBand, scaleLinear, scaleLog } from 'd3-scale';
import { thesisConfig } from '../content/thesisConfig';
import { housingDataset } from '../lib/dataset';
import {
  formatAxisTick,
  formatCorrelationR,
  formatExactTableValue,
  formatMetricValue,
  getScatterDataset,
} from '../lib/dataSelectors';
import type { IslandGroup, MetricKey, PanelYear, RegionId } from '../types/data';
import { FigurePlate } from './FigurePlate';

type CovariateKey = Exclude<MetricKey, 'housingBurden'>;

interface RelationshipScatterViewProps {
  covariate: CovariateKey;
  selectedRegionId: RegionId;
  activeGlobalYear: number;
  excludeNcr: boolean;
  onChangeCovariate: (cov: CovariateKey) => void;
  onSelectRegion: (regionId: RegionId) => void;
}

const COVARIATE_TABS: Array<{ key: CovariateKey; label: string }> = [
  { key: 'grdpPerCapita', label: 'GRDP per Capita' },
  { key: 'realGrdp', label: 'Real GRDP' },
  { key: 'inflation', label: 'Regional Inflation' },
  { key: 'population', label: 'Total Population' },
];

// Color-blind-safe island group palette paired with distinct shapes
const GROUP_STYLE: Record<IslandGroup, { color: string; label: string }> = {
  Luzon: { color: '#1D4E89', label: 'Luzon (circle)' },
  Visayas: { color: '#1B6B5A', label: 'Visayas (square)' },
  Mindanao: { color: '#6A3D9A', label: 'Mindanao (triangle)' },
};

function ScatterGlyph({
  islandGroup,
  isNcr,
  cx,
  cy,
  r,
  fill,
  stroke,
  opacity,
}: {
  islandGroup: IslandGroup;
  isNcr: boolean;
  cx: number;
  cy: number;
  r: number;
  fill: string;
  stroke: string;
  opacity: number;
}): ReactNode {
  if (isNcr) {
    return (
      <rect
        x={cx - r}
        y={cy - r}
        width={r * 2}
        height={r * 2}
        transform={`rotate(45 ${cx} ${cy})`}
        fill={fill}
        stroke={stroke}
        strokeWidth={1.3}
        fillOpacity={opacity}
      />
    );
  }
  if (islandGroup === 'Luzon') {
    return (
      <circle
        cx={cx}
        cy={cy}
        r={r}
        fill={fill}
        stroke={stroke}
        strokeWidth={1.1}
        fillOpacity={opacity}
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
        fill={fill}
        stroke={stroke}
        strokeWidth={1.1}
        fillOpacity={opacity}
      />
    );
  }
  return (
    <polygon
      points={`${cx},${cy - r - 1} ${cx - r - 1},${cy + r} ${cx + r + 1},${cy + r}`}
      fill={fill}
      stroke={stroke}
      strokeWidth={1.1}
      fillOpacity={opacity}
    />
  );
}

export function RelationshipScatterView({
  covariate,
  selectedRegionId,
  activeGlobalYear,
  excludeNcr,
  onChangeCovariate,
  onSelectRegion,
}: RelationshipScatterViewProps): ReactNode {
  const svgRef = useRef<SVGSVGElement | null>(null);
  const [scope, setScope] = useState<'pooled' | PanelYear>('pooled');
  const [logX, setLogX] = useState(false);
  const [hoveredKey, setHoveredKey] = useState<string | null>(null);

  const varDoc = thesisConfig.variables[covariate];

  const scatter = useMemo(
    () => getScatterDataset(covariate, scope, excludeNcr),
    [covariate, scope, excludeNcr]
  );

  // Guardrail for Flag 9 (NCR 2015 inflation = -0.1): never silently drop or produce NaN on log scale
  const canUseLogX = covariate !== 'inflation' && !scatter.hasNonPositiveX;
  const effectiveLogX = canUseLogX && logX;

  const activeR = excludeNcr ? scatter.activeCorr.rExclNcr : scatter.activeCorr.rAllValid;
  const activeN = excludeNcr ? scatter.activeCorr.nExclNcr : scatter.activeCorr.nAllValid;
  const pooledR = excludeNcr ? scatter.pooledCorr.rExclNcr : scatter.pooledCorr.rAllValid;

  // Unified two-panel SVG: Top = Bivariate Scatter, Bottom = Compact 2013–2023 Year-by-Year Pearson r Strip
  const svgW = 780;
  const scatterTop = 22;
  const scatterH = 310;
  const padL = 66;
  const padR = 32;
  const scatterBottomY = scatterTop + scatterH;

  const stripTop = scatterBottomY + 70;
  const stripH = 114;
  const svgH = stripTop + stripH + 34;

  // Compute X and Y domains
  const [rawXMin, rawXMax] = extent(scatter.points, (d) => d.x);
  const [rawYMin, rawYMax] = extent(scatter.points, (d) => d.y);

  const xLo = rawXMin ?? 1;
  const xHi = rawXMax ?? 100;
  const xSpan = Math.max(xHi - xLo, 1);

  const yMin = Math.max(50, Math.floor(((rawYMin ?? 65) - 6) / 10) * 10);
  const yMax = Math.ceil(((rawYMax ?? 185) + 6) / 10) * 10;

  const isInflation = covariate === 'inflation';
  const linXMin = isInflation ? Math.min(-0.5, Math.floor(xLo - 0.5)) : Math.max(0, xLo - xSpan * 0.06);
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
      return (xScale as ReturnType<typeof scaleLog>).ticks(4);
    }
    return (xScale as ReturnType<typeof scaleLinear>).ticks(6);
  }, [effectiveLogX, xScale]);

  const yTicks = useMemo(() => yScale.ticks(5), [yScale]);

  // Descriptive linear fit line (only on Linear X scale, strictly non-causal)
  const trendCoords = useMemo(() => {
    if (effectiveLogX || !scatter.trend) return null;
    const x1 = xLo;
    const x2 = xHi;
    const y1 = scatter.trend.intercept + scatter.trend.slope * x1;
    const y2 = scatter.trend.intercept + scatter.trend.slope * x2;
    return {
      x1: xScale(x1),
      y1: yScale(Math.max(yMin, Math.min(yMax, y1))),
      x2: xScale(x2),
      y2: yScale(Math.max(yMin, Math.min(yMax, y2))),
    };
  }, [effectiveLogX, scatter.trend, xLo, xHi, xScale, yScale, yMin, yMax]);

  // Year-by-year Pearson r bar strip scales (2013–2023)
  const rBandScale = useMemo(
    () =>
      scaleBand<number>()
        .domain(housingDataset.metadata.panelYears)
        .range([padL, svgW - padR])
        .padding(0.24),
    []
  );

  const rYScale = useMemo(
    () => scaleLinear().domain([-1, 1]).range([stripTop + stripH, stripTop]),
    [stripTop]
  );

  const hoveredPoint =
    scatter.points.find((p) => p.key === hoveredKey) ??
    scatter.points.find((p) => p.region.id === selectedRegionId && p.year === 2023) ??
    scatter.points.find((p) => p.region.id === selectedRegionId);

  const tableView = (
    <div className="table-scroll">
      <table className="broadsheet-table">
        <caption>
          Figure 5 underlying observations: Housing Burden vs. {varDoc.label} (
          {scope === 'pooled' ? 'Pooled 2013–2023' : `Year ${scope}`}
          {excludeNcr ? ', NCR excluded' : ''}).
        </caption>
        <thead>
          <tr>
            <th scope="col">Year</th>
            <th scope="col">Code</th>
            <th scope="col">Region</th>
            <th scope="col">Island Group</th>
            <th scope="col" className="num">
              {varDoc.shortLabel}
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
              <td className="mono">{pt.year}</td>
              <td className="mono">{pt.region.code}</td>
              <td>{pt.region.name}</td>
              <td>{pt.region.islandGroup}</td>
              <td className="num">{formatExactTableValue(covariate, pt.x)}</td>
              <td className="num">{formatExactTableValue('housingBurden', pt.y)}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );

  return (
    <section id="relationships" className="content-section" aria-labelledby="relationships-heading">
      <div className="container">
        <div className="section-header-row">
          <div>
            <div className="section-kicker">Economic Relationships</div>
            <h2 id="relationships-heading" className="section-title">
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
          title={`Housing Burden vs. ${varDoc.label} (${
            scope === 'pooled' ? '2013–2023' : scope
          })`}
          subtitle={`Each dot represents a region-year (${
            effectiveLogX ? 'log scale' : 'regular scale'
          }). Click any year bar below the chart to view that single year.`}
          sourceLine="Source: Thesis workbook (All Data for Housing Burden.xlsx). Correlation (r) ranges from -1 to +1 and measures how closely two indicators move together, not cause and effect."
          filenameBase={`figure-5-scatter-${covariate}-${scope}${excludeNcr ? '-excl-ncr' : ''}`}
          svgRef={svgRef}
          toolbar={
            <div className="cartogram-toolbar">
              {/* Row 1: Indicator selector */}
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

              {/* Row 2: Years shown + Regular / Log scale */}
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
                      setScope(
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
                      onClick={() => setScope(activeGlobalYear as PanelYear)}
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
                      onClick={() => setLogX(false)}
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
                      onClick={() => setLogX(true)}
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
          {/* Correlation Comparison Strip */}
          <div className="scatter-meta-strip" role="region" aria-label="Correlation summary">
            <div className="scatter-meta-cell">
              <div className="ledger-label">
                Correlation — All Regions ({scope === 'pooled' ? '2013–23' : scope})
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
              <div className="ledger-sub mono">
                {scatter.activeCorr.nAllValid} data points
              </div>
            </div>

            <div className="scatter-meta-cell">
              <div className="ledger-label">
                Correlation — Without NCR ({scope === 'pooled' ? '2013–23' : scope})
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
              <div className="ledger-sub mono">
                {scatter.activeCorr.nExclNcr} data points · Difference:{' '}
                {formatCorrelationR(
                  scatter.activeCorr.rExclNcr - scatter.activeCorr.rAllValid
                )}
              </div>
            </div>

            <div className="scatter-meta-cell">
              <div className="ledger-label">Overall 2013–2023 Correlation</div>
              <div className="ledger-value" style={{ fontSize: '1.35rem' }}>
                r = {formatCorrelationR(pooledR)}
              </div>
              <div className="ledger-sub">
                {excludeNcr ? 'Without NCR' : 'All regions'} (
                {excludeNcr ? scatter.pooledCorr.nExclNcr : scatter.pooledCorr.nAllValid} points)
              </div>
            </div>
          </div>

          {/* Shape + color legend (never color alone) */}
          <div
            style={{
              display: 'flex',
              flexWrap: 'wrap',
              gap: '0.75rem 1.25rem',
              marginBottom: '0.5rem',
              fontSize: '0.76rem',
              color: 'var(--ink-secondary)',
            }}
          >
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
          </div>

          {/* Unified SVG: Top = Scatter Plot, Bottom = Year-by-Year Pearson r Strip (2013–2023) */}
          <div className="chart-scroll-x">
            <svg
              ref={svgRef}
              viewBox={`0 0 ${svgW} ${svgH}`}
              width="100%"
              className="dotstrip-svg"
              role="img"
              aria-label={`Scatter plot of Housing Burden versus ${varDoc.label} (${
                scope === 'pooled' ? 'pooled 2013 to 2023' : scope
              }), Pearson r = ${formatCorrelationR(activeR)} (n = ${activeN}), followed by an annual 2013 to 2023 Pearson r comparison bar strip.`}
              style={{ display: 'block', width: '100%', height: 'auto' }}
            >
              {/* === PANEL A: SCATTER PLOT === */}
              {/* Horizontal Y gridlines */}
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
                    fontSize={10.5}
                    fill="#565E67"
                    className="tick-label"
                  >
                    {tick}
                  </text>
                </g>
              ))}

              {/* Vertical X gridlines */}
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
                    y={scatterBottomY + 17}
                    textAnchor="middle"
                    fontSize={10}
                    fill="#565E67"
                    className="tick-label"
                  >
                    {formatAxisTick(covariate, tick)}
                  </text>
                </g>
              ))}

              {/* Explicit x = 0 vertical reference rule on Inflation */}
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
                fontSize={9.5}
                fill="#565E67"
                className="tick-label"
              >
                0
              </text>

              {/* X-axis spine + optional non-zero break (//) */}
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
                transform={`translate(16, ${(scatterTop + scatterBottomY) / 2}) rotate(-90)`}
                textAnchor="middle"
                fontSize={11}
                fontWeight={600}
                fill="#3F464E"
              >
                Housing Burden Index
              </text>
              <text
                x={(padL + svgW - padR) / 2}
                y={scatterBottomY + 35}
                textAnchor="middle"
                fontSize={11}
                fontWeight={600}
                fill="#3F464E"
              >
                {varDoc.label} ({varDoc.unitDisplay}
                {effectiveLogX ? ' — Log₁₀ scale' : ''})
              </text>

              {/* Descriptive OLS linear reference line (non-causal) */}
              {trendCoords && (
                <line
                  x1={trendCoords.x1}
                  y1={trendCoords.y1}
                  x2={trendCoords.x2}
                  y2={trendCoords.y2}
                  stroke={excludeNcr ? '#B33A1A' : '#1D4E89'}
                  strokeWidth={1.8}
                  strokeDasharray="6 4"
                  opacity={0.85}
                />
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
                const baseR = scope === 'pooled' ? (isSelectedReg ? 4.8 : 3.6) : isSelectedReg ? 6.5 : 5.4;
                const radius = isHovered ? baseR + 1.8 : baseR;
                const opacity =
                  scope === 'pooled'
                    ? isSelectedReg || isHovered || isNcr
                      ? 0.92
                      : 0.45
                    : 0.88;

                return (
                  <g
                    key={pt.key}
                    className="dot-btn-group"
                    role="button"
                    tabIndex={scope === 'pooled' && pt.year !== 2023 && !isSelectedReg ? -1 : 0}
                    aria-label={`${pt.region.name} (${pt.region.code}), ${pt.year}: ${varDoc.shortLabel} ${formatMetricValue(covariate, pt.x)}, Housing Burden ${formatMetricValue('housingBurden', pt.y)}`}
                    onClick={() => onSelectRegion(pt.region.id)}
                    onMouseEnter={() => setHoveredKey(pt.key)}
                    onMouseLeave={() => setHoveredKey(null)}
                    onFocus={() => setHoveredKey(pt.key)}
                    onBlur={() => setHoveredKey(null)}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter' || e.key === ' ') {
                        e.preventDefault();
                        onSelectRegion(pt.region.id);
                      }
                    }}
                  >
                    <circle cx={cx} cy={cy} r={10} fill="transparent" />
                    <circle
                      className="dot-focus-ring"
                      cx={cx}
                      cy={cy}
                      r={radius + 4}
                      fill="none"
                      stroke="transparent"
                      strokeWidth={2.2}
                    />
                    <ScatterGlyph
                      islandGroup={pt.region.islandGroup}
                      isNcr={isNcr}
                      cx={cx}
                      cy={cy}
                      r={radius}
                      fill={fill}
                      stroke={isSelectedReg || isHovered ? '#111315' : '#FFFDF9'}
                      opacity={opacity}
                    />
                    {/* Direct code labels in single-year mode or for hovered/NCR-2015 */}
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

              {/* === PANEL B: YEAR-BY-YEAR PEARSON r STRIP (2013–2023) === */}
              <line
                x1={padL}
                y1={stripTop - 22}
                x2={svgW - padR}
                y2={stripTop - 22}
                stroke="#D6CFC2"
                strokeWidth={1}
              />
              <text
                x={padL}
                y={stripTop - 8}
                fontSize={11}
                fontWeight={700}
                fill="#111315"
              >
                Year-by-Year Correlation (r), 2013–2023 —{' '}
                {excludeNcr ? 'Without NCR (bar) vs. All Regions (dot)' : 'All Regions (bar) vs. Without NCR (dot)'}
              </text>

              {/* r-axis gridlines (-1, 0, +1) */}
              {[-1, -0.5, 0, 0.5, 1].map((rv) => (
                <g key={rv}>
                  <line
                    x1={padL}
                    y1={rYScale(rv)}
                    x2={svgW - padR}
                    y2={rYScale(rv)}
                    stroke={rv === 0 ? '#111315' : '#ECE7DC'}
                    strokeWidth={rv === 0 ? 1.1 : 1}
                  />
                  {[-1, 0, 1].includes(rv) && (
                    <text
                      x={padL - 8}
                      y={rYScale(rv) + 3.5}
                      textAnchor="end"
                      fontSize={9.5}
                      fill="#565E67"
                      className="tick-label"
                    >
                      {rv > 0 ? '+1.0' : rv < 0 ? '-1.0' : '0.0'}
                    </text>
                  )}
                </g>
              ))}

              {/* Pooled r reference line across the 11 annual bars */}
              <line
                x1={padL}
                y1={rYScale(pooledR)}
                x2={svgW - padR}
                y2={rYScale(pooledR)}
                stroke={excludeNcr ? '#B33A1A' : '#1D4E89'}
                strokeWidth={1.3}
                strokeDasharray="4 3"
              />
              <text
                x={svgW - padR}
                y={rYScale(pooledR) - 4}
                textAnchor="end"
                fontSize={9.5}
                fontWeight={700}
                fill={excludeNcr ? '#B33A1A' : '#1D4E89'}
                className="data-num"
              >
                Overall r = {formatCorrelationR(pooledR)}
              </text>

              {/* 11 Interactive Year Bars */}
              {scatter.yearlyCorrs.map((item) => {
                const bx = rBandScale(item.year) ?? padL;
                const bw = rBandScale.bandwidth();
                const val = excludeNcr ? item.rExclNcr : item.rAllValid;
                const altVal = excludeNcr ? item.rAllValid : item.rExclNcr;
                const y0 = rYScale(0);
                const yVal = rYScale(val);
                const barY = Math.min(y0, yVal);
                const barH = Math.max(2, Math.abs(yVal - y0));
                const isSelectedYr = scope === item.year;

                const barFill =
                  val >= 0
                    ? excludeNcr
                      ? '#B33A1A'
                      : '#1D4E89'
                    : '#6E7781';

                return (
                  <g
                    key={item.year}
                    className="dot-btn-group"
                    role="button"
                    tabIndex={0}
                    aria-pressed={isSelectedYr}
                    aria-label={`${item.year} cross-sectional Pearson r for ${varDoc.shortLabel}: ${formatCorrelationR(val)} (${excludeNcr ? 'excl. NCR' : 'all valid'}; counterpart ${formatCorrelationR(altVal)}). Click to filter scatter to ${item.year}.`}
                    onClick={() => setScope(isSelectedYr ? 'pooled' : item.year)}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter' || e.key === ' ') {
                        e.preventDefault();
                        setScope(isSelectedYr ? 'pooled' : item.year);
                      }
                    }}
                  >
                    <rect
                      x={bx - 3}
                      y={stripTop}
                      width={bw + 6}
                      height={stripH + 22}
                      fill={isSelectedYr ? '#E7EFF7' : 'transparent'}
                    />
                    <rect
                      x={bx}
                      y={barY}
                      width={bw}
                      height={barH}
                      fill={barFill}
                      stroke={isSelectedYr ? '#111315' : 'none'}
                      strokeWidth={isSelectedYr ? 1.8 : 0}
                    />
                    {/* Counterpart NCR sensitivity hollow marker */}
                    <circle
                      cx={bx + bw / 2}
                      cy={rYScale(altVal)}
                      r={3.2}
                      fill="#FFFDF9"
                      stroke="#111315"
                      strokeWidth={1.3}
                    />
                    {/* Exact r numeric label */}
                    <text
                      x={bx + bw / 2}
                      y={val >= 0 ? barY - 4 : barY + barH + 10}
                      textAnchor="middle"
                      fontSize={8.8}
                      fontWeight={isSelectedYr ? 700 : 500}
                      fill="#111315"
                      className="data-num"
                    >
                      {val.toFixed(2)}
                    </text>
                    {/* Year label */}
                    <text
                      x={bx + bw / 2}
                      y={stripTop + stripH + 16}
                      textAnchor="middle"
                      fontSize={9.5}
                      fontWeight={isSelectedYr ? 700 : 500}
                      fill={isSelectedYr ? '#111315' : '#565E67'}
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
            <div
              aria-live="polite"
              style={{
                marginTop: '0.6rem',
                padding: '0.5rem 0.8rem',
                background: 'var(--bg-paper)',
                border: '1px solid var(--rule-hairline)',
                display: 'flex',
                flexWrap: 'wrap',
                justifyContent: 'space-between',
                gap: '0.45rem 1rem',
                fontSize: '0.82rem',
              }}
            >
              <div>
                <strong>
                  {hoveredPoint.region.name} ({hoveredPoint.region.code}) · {hoveredPoint.year}
                </strong>{' '}
                <span style={{ color: 'var(--ink-muted)' }}>
                  ({hoveredPoint.region.islandGroup})
                </span>
              </div>
              <div className="mono" style={{ display: 'flex', flexWrap: 'wrap', gap: '0.85rem' }}>
                <span>
                  {varDoc.shortLabel}: <strong>{formatMetricValue(covariate, hoveredPoint.x)}</strong>
                </span>
                <span>
                  Housing Burden:{' '}
                  <strong>{formatMetricValue('housingBurden', hoveredPoint.y)}</strong>
                </span>
              </div>
            </div>
          )}

          {/* Plain-English Correlation Note */}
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
