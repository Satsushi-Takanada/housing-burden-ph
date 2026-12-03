import { useMemo, useRef, useState, type KeyboardEvent, type ReactNode } from 'react';
import { extent } from 'd3-array';
import { scaleLinear } from 'd3-scale';
import { line } from 'd3-shape';
import { thesisConfig } from '../content/thesisConfig';
import { housingDataset, getRegionMeta } from '../lib/dataset';
import {
  FIES_BENCHMARK_YEARS,
  formatAxisTick,
  formatExactTableValue,
  formatMetricValue,
  formatRegionLabel,
  formatSignedDeltaPts,
  formatYearWithEst,
  getMetricValue,
  getRegionMetricSeries,
  isEstimatedYear,
} from '../lib/dataSelectors';
import type { BurdenYear, MetricKey, RegionId } from '../types/data';
import { FigurePlate } from './FigurePlate';

interface RegionExplorerProps {
  regionId: RegionId;
  year: BurdenYear;
  excludeNcr: boolean;
  highlighted?: boolean;
  onSelectRegion: (regionId: RegionId) => void;
  onSelectYear: (year: BurdenYear) => void;
}

const COVARIATE_KEYS: Array<Exclude<MetricKey, 'housingBurden'>> = [
  'grdpPerCapita',
  'realGrdp',
  'inflation',
  'population',
];

function MiniCovariateChart({
  metric,
  regionId,
  activeYear,
  excludeNcr,
}: {
  metric: Exclude<MetricKey, 'housingBurden'>;
  regionId: RegionId;
  activeYear: BurdenYear;
  excludeNcr: boolean;
}): ReactNode {
  const region = getRegionMeta(regionId);
  const varDoc = thesisConfig.variables[metric];
  const series = useMemo(
    () => getRegionMetricSeries(regionId, metric, excludeNcr),
    [regionId, metric, excludeNcr]
  );

  // Clamp panel display year to 2013..2023
  const panelYear = activeYear < 2013 ? 2023 : activeYear;
  const activePoint = series.find((p) => p.year === panelYear) ?? series[series.length - 1];

  // Ilocos GRDP per capita is not plotted
  if (metric === 'grdpPerCapita' && regionId === 1) {
    return (
      <div className="mini-chart-panel" aria-label={`${varDoc.label} — Unavailable for Ilocos Region`}>
        <div className="mini-chart-head">
          <h4 className="mini-chart-title">{varDoc.label}</h4>
          <span className="mini-chart-value" style={{ color: 'var(--ink-muted)' }}>
            Unavailable
          </span>
        </div>
        <div className="mini-chart-unit">{varDoc.yearsLabel}</div>
        <div
          style={{
            padding: '1.1rem 0.9rem',
            background: '#FFFDF9',
            border: '1px solid #E2DCD0',
            fontSize: '0.82rem',
            color: 'var(--ink-muted)',
            flex: 1,
            display: 'flex',
            alignItems: 'center',
          }}
        >
          GRDP per capita series is not available for Ilocos Region; see Real GRDP alongside.
        </div>
      </div>
    );
  }

  const w = 380;
  const h = 172;
  const pad = { top: 14, right: 16, bottom: 28, left: 64 };

  const allVals = series.flatMap((d) =>
    d.value !== null ? [d.value, d.simpleMean] : [d.simpleMean]
  );
  const [rawMin, rawMax] = extent(allVals);
  const minVal = rawMin ?? 0;
  const maxVal = rawMax ?? 100;
  const span = Math.max(maxVal - minVal, 1);

  const isInflation = metric === 'inflation';
  const domainMin = isInflation
    ? Math.min(0, Math.floor(minVal - 0.5))
    : Math.max(0, minVal - span * 0.1);
  const domainMax = maxVal + span * 0.1;

  const yScale = scaleLinear()
    .domain([domainMin, domainMax])
    .nice(4)
    .range([h - pad.bottom - (!isInflation && domainMin > 0 ? 10 : 0), pad.top]);

  const [niceMin] = yScale.domain();
  const needsAxisBreak = !isInflation && (niceMin ?? 0) > 0;
  if (!needsAxisBreak) {
    yScale.range([h - pad.bottom, pad.top]);
  }

  const xScale = scaleLinear().domain([2013, 2023]).range([pad.left, w - pad.right]);

  const validPoints = series.filter((d): d is typeof d & { value: number } => d.value !== null);

  const regPath =
    line<{ year: number; value: number }>()
      .x((d) => xScale(d.year))
      .y((d) => yScale(d.value))(validPoints) ?? '';

  const meanPath =
    line<{ year: number; simpleMean: number }>()
      .x((d) => xScale(d.year))
      .y((d) => yScale(d.simpleMean))(series) ?? '';

  // Rounded ticks from nice scale (consistent across all 4 small multiples)
  const yTicks = yScale.ticks(4);
  const sharedXTicks = [2013, 2015, 2017, 2019, 2021, 2023];

  return (
    <div className="mini-chart-panel">
      <div className="mini-chart-head">
        <h4 className="mini-chart-title">
          {varDoc.label}{' '}
          <span style={{ fontWeight: 400, fontSize: '0.82rem', color: 'var(--ink-muted)' }}>
            ({varDoc.unitDisplay})
          </span>
        </h4>
        <span className="mini-chart-value">
          {panelYear}: {formatMetricValue(metric, activePoint?.value ?? null)}
        </span>
      </div>
      <div className="mini-chart-unit">
        Regional avg ({panelYear}):{' '}
        <span className="num">
          {formatMetricValue(metric, activePoint?.simpleMean ?? null)}
        </span>
      </div>

      <svg
        viewBox={`0 0 ${w} ${h}`}
        width="100%"
        role="img"
        aria-label={`${varDoc.label} for ${region.name} from 2013 to 2023: ${panelYear} value is ${formatMetricValue(metric, activePoint?.value ?? null)} compared with regional average ${formatMetricValue(metric, activePoint?.simpleMean ?? null)}.`}
        style={{ display: 'block', background: '#FFFDF9', border: '1px solid #E2DCD0' }}
      >
        {/* Horizontal gridlines & ticks */}
        {yTicks.map((tick, idx) => (
          <g key={idx}>
            <line
              x1={pad.left}
              y1={yScale(tick)}
              x2={w - pad.right}
              y2={yScale(tick)}
              stroke="#ECE7DC"
              strokeWidth={1}
            />
            <text
              x={pad.left - 6}
              y={yScale(tick) + 4}
              textAnchor="end"
              fontSize={11.5}
              fill="#333940"
              className="tick-label"
            >
              {formatAxisTick(metric, tick)}
            </text>
          </g>
        ))}

        {/* Explicit zero baseline on inflation (handles NCR 2015 = -0.1 cleanly) */}
        {isInflation && (
          <line
            x1={pad.left}
            y1={yScale(0)}
            x2={w - pad.right}
            y2={yScale(0)}
            stroke="#111315"
            strokeWidth={1}
            strokeDasharray="2 2"
          />
        )}

        {/* Non-zero y-axis break marker */}
        {needsAxisBreak && (
          <g aria-hidden="true">
            <line
              x1={pad.left}
              y1={h - pad.bottom}
              x2={pad.left}
              y2={pad.top}
              stroke="#A9A193"
              strokeWidth={1}
            />
            <path
              d={`M ${pad.left - 4} ${h - pad.bottom - 2} L ${pad.left + 4} ${h - pad.bottom - 6} M ${pad.left - 4} ${h - pad.bottom - 6} L ${pad.left + 4} ${h - pad.bottom - 10}`}
              stroke="#111315"
              strokeWidth={1.2}
              fill="none"
            />
          </g>
        )}

        {/* Active year marker */}
        <line
          x1={xScale(panelYear)}
          y1={pad.top}
          x2={xScale(panelYear)}
          y2={h - pad.bottom}
          stroke="#B33A1A"
          strokeWidth={1}
          strokeDasharray="2 2"
          opacity={0.7}
        />

        {/* Unweighted simple mean dashed line */}
        <path
          d={meanPath}
          fill="none"
          stroke="#1D4E89"
          strokeWidth={1.6}
          strokeDasharray="4 3"
        />

        {/* Selected region solid line */}
        <path d={regPath} fill="none" stroke="#111315" strokeWidth={2.2} />

        {/* Population markers: solid = Census years (2015, 2020); hollow = interpolated (est.) */}
        {metric === 'population' &&
          validPoints.map((p) => {
            const est = isEstimatedYear('population', p.year);
            return (
              <circle
                key={p.year}
                cx={xScale(p.year)}
                cy={yScale(p.value)}
                r={est ? 2.4 : 3.2}
                fill={est ? '#FFFDF9' : '#111315'}
                stroke="#111315"
                strokeWidth={1.3}
              />
            );
          })}

        {/* Active year dot */}
        {activePoint && activePoint.value !== null && (
          <circle
            cx={xScale(activePoint.year)}
            cy={yScale(activePoint.value)}
            r={4}
            fill="#B33A1A"
            stroke="#FFFDF9"
            strokeWidth={1.4}
          />
        )}

        {/* X ticks — identical 2-year spacing across all four charts */}
        {sharedXTicks.map((yr) => (
          <text
            key={yr}
            x={xScale(yr)}
            y={h - 7}
            textAnchor="middle"
            fontSize={11.5}
            fill="#333940"
            className="tick-label"
          >
            {yr}
          </text>
        ))}
      </svg>
    </div>
  );
}

export function RegionExplorer({
  regionId,
  year,
  excludeNcr,
  highlighted = false,
  onSelectRegion,
  onSelectYear,
}: RegionExplorerProps): ReactNode {
  const svgRef = useRef<SVGSVGElement | null>(null);
  const yearDotRefs = useRef<Partial<Record<BurdenYear, SVGGElement | null>>>({});
  const [hoveredYear, setHoveredYear] = useState<BurdenYear | null>(null);

  const region = getRegionMeta(regionId);
  const burdenSeries = useMemo(
    () => getRegionMetricSeries(regionId, 'housingBurden', excludeNcr),
    [regionId, excludeNcr]
  );

  const inspectYear = hoveredYear ?? year;
  const activePoint = burdenSeries.find((p) => p.year === inspectYear) ?? burdenSeries[burdenSeries.length - 1];

  // Main Housing Burden SVG geometry
  const svgW = 780;
  const svgH = 278;
  const pad = { top: 24, right: 102, bottom: 48, left: 60 };

  const allY = burdenSeries.flatMap((d) =>
    d.value !== null ? [d.value, d.simpleMean] : [d.simpleMean]
  );
  const yMinRaw = Math.min(...allY);
  const yMaxRaw = Math.max(...allY);
  const yMin = Math.max(50, Math.floor((yMinRaw - 8) / 10) * 10);
  const yMax = Math.ceil((yMaxRaw + 8) / 10) * 10;

  const xScale = scaleLinear().domain([2009, 2023]).range([pad.left, svgW - pad.right]);
  const yScale = scaleLinear().domain([yMin, yMax]).range([svgH - pad.bottom - 14, pad.top]);

  const validBurden = burdenSeries.filter(
    (d): d is typeof d & { value: number } => d.value !== null
  );
  const regionPath =
    line<{ year: number; value: number }>()
      .x((d) => xScale(d.year))
      .y((d) => yScale(d.value))(validBurden) ?? '';
  const meanPath =
    line<{ year: number; simpleMean: number }>()
      .x((d) => xScale(d.year))
      .y((d) => yScale(d.simpleMean))(burdenSeries) ?? '';

  const yTicks: number[] = [];
  const step = yMax - yMin > 80 ? 20 : 10;
  for (let v = yMin; v <= yMax; v += step) {
    yTicks.push(v);
  }

  const firstPt = validBurden[0];
  const lastPt = validBurden[validBurden.length - 1];
  const lastMean = burdenSeries[burdenSeries.length - 1];
  const pctChange09To23 =
    firstPt && lastPt && firstPt.value > 0
      ? ((lastPt.value - firstPt.value) / firstPt.value) * 100
      : 0;
  const explorerFindingTitle =
    firstPt && lastPt
      ? `${region.shortName}'s housing burden ${pctChange09To23 >= 0 ? 'rose' : 'fell'} ${Math.abs(pctChange09To23).toFixed(1)}% from 2009 to 2023 (${formatMetricValue('housingBurden', firstPt.value)} to ${formatMetricValue('housingBurden', lastPt.value)})`
      : `${formatRegionLabel(region, 'full')} housing burden and indicators (2009–2023)`;

  // Resolve right-edge label vertical collision between region and mean
  const regEndY = lastPt ? yScale(lastPt.value) : pad.top;
  const meanEndY = lastMean ? yScale(lastMean.simpleMean) : pad.top + 20;
  const labelsClose = Math.abs(regEndY - meanEndY) < 16;
  const adjRegEndY = labelsClose ? (regEndY <= meanEndY ? regEndY - 7 : regEndY + 7) : regEndY;
  const adjMeanEndY = labelsClose ? (meanEndY < regEndY ? meanEndY - 7 : meanEndY + 7) : meanEndY;

  const figureCsvData = useMemo(
    () => ({
      headers: [
        'Year',
        'Housing Burden',
        `Regional Avg (${excludeNcr ? 16 : 17})`,
        'GRDP per Capita (PHP, current)',
        'Real GRDP (thousand PHP, 2018)',
        'Inflation (%)',
        'Population (persons)',
      ],
      rows: housingDataset.metadata.burdenYears.map((yr) => [
        formatYearWithEst('housingBurden', yr),
        getMetricValue('housingBurden', regionId, yr),
        Number((burdenSeries.find((b) => b.year === yr)?.simpleMean ?? 0).toFixed(2)),
        yr < 2013 || regionId === 1 ? 'n/a' : getMetricValue('grdpPerCapita', regionId, yr),
        yr < 2013 ? 'n/a' : getMetricValue('realGrdp', regionId, yr),
        yr < 2013 ? 'n/a' : getMetricValue('inflation', regionId, yr),
        yr < 2013 ? 'n/a' : getMetricValue('population', regionId, yr),
      ]),
    }),
    [regionId, excludeNcr, burdenSeries]
  );

  const tableView = (
    <div
      className="table-scroll"
      tabIndex={0}
      role="region"
      aria-label={`Figure 3 data table for ${region.name}: housing burden and regional indicators`}
    >
      <table className="broadsheet-table">
        <caption>
          Figure 3 data for {formatRegionLabel(region, 'tableHeader')}: housing burden and regional
          indicators compared with the regional average.
        </caption>
        <thead>
          <tr>
            <th scope="col">Year</th>
            <th scope="col" className="num">
              Housing Burden
            </th>
            <th scope="col" className="num">
              Regional Avg ({excludeNcr ? 16 : 17})
            </th>
            <th scope="col" className="num">
              GRDP per Capita (₱, current)
            </th>
            <th scope="col" className="num">
              Real GRDP (thousand ₱, 2018)
            </th>
            <th scope="col" className="num">
              Inflation (%)
            </th>
            <th scope="col" className="num">
              Population (persons)
            </th>
          </tr>
        </thead>
        <tbody>
          {housingDataset.metadata.burdenYears.map((yr) => {
            const hb = getMetricValue('housingBurden', regionId, yr);
            const hbMean = burdenSeries.find((b) => b.year === yr)?.simpleMean ?? 0;
            const grdpPc = yr >= 2013 ? getMetricValue('grdpPerCapita', regionId, yr) : null;
            const realGrdp = yr >= 2013 ? getMetricValue('realGrdp', regionId, yr) : null;
            const inf = yr >= 2013 ? getMetricValue('inflation', regionId, yr) : null;
            const pop = yr >= 2013 ? getMetricValue('population', regionId, yr) : null;
            const popEst = yr >= 2013 && isEstimatedYear('population', yr);
            return (
              <tr key={yr} className={yr === year ? 'row-selected' : undefined}>
                <th scope="row" className="mono">
                  {formatYearWithEst('housingBurden', yr)}
                </th>
                <td className="num">{formatExactTableValue('housingBurden', hb)}</td>
                <td className="num">{formatExactTableValue('housingBurden', hbMean)}</td>
                <td className="num">
                  {yr < 2013
                    ? 'n/a'
                    : regionId === 1
                      ? 'n/a'
                      : formatExactTableValue('grdpPerCapita', grdpPc)}
                </td>
                <td className="num">
                  {yr < 2013 ? 'n/a' : formatExactTableValue('realGrdp', realGrdp)}
                </td>
                <td className="num">
                  {yr < 2013 ? 'n/a' : formatExactTableValue('inflation', inf)}
                </td>
                <td className="num">
                  {yr < 2013
                    ? 'n/a'
                    : `${formatExactTableValue('population', pop)}${popEst ? ' (est.)' : ''}`}
                </td>
              </tr>
            );
          })}
        </tbody>
      </table>
      <p className="table-footnote">
        Note: Indicators start in 2013 (n/a for 2009–2012). Housing burden survey years are 2009,
        2012, 2015, 2018, and 2021; other years are marked est. (2022–2023 values are identical
        across all 17 regions). Population is benchmarked to Census years (2015, 2020) and linearly
        interpolated in other years.
      </p>
    </div>
  );

  return (
    <section id="explorer" className="content-section" aria-labelledby="explorer-heading">
      <div className="container">
        <div className="section-header-row">
          <div>
            <div className="section-kicker">Region Details</div>
            <h2 id="explorer-heading" className="section-title" tabIndex={-1}>
              Region Explorer: {formatRegionLabel(region, 'full')}
            </h2>
            <p className="section-lead">
              View housing burden alongside regional income, total economic output, inflation, and
              population for one region compared against the regional average (dashed blue line).
            </p>
          </div>

          <div className="control-group">
            <label htmlFor="explorer-region-select" className="control-label">
              Choose Region
            </label>
            <select
              id="explorer-region-select"
              className="year-select"
              value={regionId}
              onChange={(e) => onSelectRegion(Number(e.target.value) as RegionId)}
            >
              {housingDataset.regions.map((r) => (
                <option key={r.id} value={r.id}>
                  {formatRegionLabel(r, 'full')} ({r.islandGroup})
                </option>
              ))}
            </select>
          </div>
        </div>

        <FigurePlate
          id="figure-3"
          figureNumber="Figure 3"
          headingLevel="h3"
          title={explorerFindingTitle}
          subtitle={`Solid black line = ${region.shortName}; dashed blue line = average of ${
            excludeNcr ? '16 regions (without NCR)' : 'all 17 regions'
          }. Click any year to highlight it.`}
          sourceLine="Source: PSA FIES, Regional Accounts, CPI, and Census series compiled in All Data for Housing Burden.xlsx. Housing burden covers 2009–2023; indicators cover 2013–2023."
          filenameBase={`figure-3-explorer-${region.code.toLowerCase()}${excludeNcr ? '-excl-ncr' : ''}`}
          svgRef={svgRef}
          csvData={figureCsvData}
          highlighted={highlighted}
          tableView={tableView}
        >
          {/* Primary Chart: Housing Burden 2009–2023 */}
          <div className="chart-scroll-x">
            <svg
              ref={svgRef}
              viewBox={`0 0 ${svgW} ${svgH}`}
              width="100%"
              className="dotstrip-svg"
              role="img"
              aria-label={`Line chart of housing burden for ${region.name} from 2009 to 2023: in ${inspectYear}, ${region.shortName} is ${formatMetricValue('housingBurden', activePoint?.value ?? null)} compared with the regional average of ${formatMetricValue('housingBurden', activePoint?.simpleMean ?? null)}.`}
              style={{ display: 'block', width: '100%', height: 'auto' }}
            >
              {/* Y-axis gridlines & labels */}
              {yTicks.map((tick) => (
                <g key={tick}>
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
                    {tick}
                  </text>
                </g>
              ))}

              {/* Y-axis spine + explicit non-zero break (//) */}
              <line
                x1={pad.left}
                y1={pad.top}
                x2={pad.left}
                y2={svgH - pad.bottom - 14}
                stroke="#111315"
                strokeWidth={1.1}
              />
              <path
                d={`M ${pad.left - 5} ${svgH - pad.bottom - 5} L ${pad.left + 5} ${svgH - pad.bottom - 9} M ${pad.left - 5} ${svgH - pad.bottom - 10} L ${pad.left + 5} ${svgH - pad.bottom - 14}`}
                stroke="#111315"
                strokeWidth={1.3}
                fill="none"
              />
              <line
                x1={pad.left}
                y1={svgH - pad.bottom}
                x2={svgW - pad.right}
                y2={svgH - pad.bottom}
                stroke="#111315"
                strokeWidth={1.1}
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

              {/* Active year hairline */}
              <line
                x1={xScale(inspectYear)}
                y1={pad.top}
                x2={xScale(inspectYear)}
                y2={svgH - pad.bottom}
                stroke="#B33A1A"
                strokeWidth={1.2}
                strokeDasharray="3 2"
              />

              {/* Unweighted simple mean dashed trajectory */}
              <path
                d={meanPath}
                fill="none"
                stroke="#1D4E89"
                strokeWidth={2}
                strokeDasharray="6 4"
              />

              {/* Selected region trajectory */}
              <path d={regionPath} fill="none" stroke="#111315" strokeWidth={2.6} />

              {/* Interactive year points: solid = survey year, hollow = estimated year */}
              {validBurden.map((pt, ptIdx) => {
                const yr = pt.year as BurdenYear;
                const est = isEstimatedYear('housingBurden', yr);
                const isActive = yr === inspectYear;
                const cx = xScale(yr);
                const cy = yScale(pt.value);
                const handleYearKeyDown = (e: KeyboardEvent<SVGGElement>): void => {
                  if (e.key === 'Enter' || e.key === ' ') {
                    e.preventDefault();
                    onSelectYear(yr);
                  } else if (e.key === 'Escape') {
                    e.preventDefault();
                    setHoveredYear(null);
                    (e.currentTarget as SVGGElement).blur();
                  } else if (e.key === 'ArrowRight' || e.key === 'ArrowLeft') {
                    const nextPt = validBurden[ptIdx + (e.key === 'ArrowRight' ? 1 : -1)];
                    if (nextPt) {
                      e.preventDefault();
                      const nextYr = nextPt.year as BurdenYear;
                      setHoveredYear(nextYr);
                      yearDotRefs.current[nextYr]?.focus();
                    }
                  }
                };
                return (
                  <g
                    key={yr}
                    ref={(el) => {
                      yearDotRefs.current[yr] = el;
                    }}
                    className="dot-btn-group"
                    role="button"
                    tabIndex={0}
                    aria-pressed={yr === year}
                    aria-label={`${region.name}, ${formatYearWithEst('housingBurden', yr)}: housing burden ${formatMetricValue('housingBurden', pt.value)}, regional average ${formatMetricValue('housingBurden', pt.simpleMean)}. Use left or right arrow keys to move years, Enter to select.`}
                    onClick={() => onSelectYear(yr)}
                    onMouseEnter={() => setHoveredYear(yr)}
                    onMouseLeave={() => setHoveredYear(null)}
                    onFocus={() => setHoveredYear(yr)}
                    onBlur={() => setHoveredYear(null)}
                    onKeyDown={handleYearKeyDown}
                  >
                    <circle cx={cx} cy={cy} r={15} fill="transparent" />
                    <circle
                      className="dot-focus-ring"
                      cx={cx}
                      cy={cy}
                      r={9}
                      fill="none"
                      stroke="transparent"
                      strokeWidth={2.5}
                    />
                    <circle
                      cx={cx}
                      cy={cy}
                      r={isActive ? 5.2 : est ? 3.2 : 4}
                      fill={isActive ? (est ? '#FFFDF9' : '#B33A1A') : est ? '#FFFDF9' : '#111315'}
                      stroke={isActive ? '#B33A1A' : '#111315'}
                      strokeWidth={isActive ? 2.2 : 1.6}
                    />
                  </g>
                );
              })}

              {/* Direct right-edge endpoint labels */}
              {lastPt && (
                <text
                  x={svgW - pad.right + 8}
                  y={adjRegEndY + 4}
                  fontSize={12.5}
                  fontWeight={700}
                  fill="#111315"
                  className="data-num"
                >
                  {region.code} {formatMetricValue('housingBurden', lastPt.value)}
                </text>
              )}
              {lastMean && (
                <text
                  x={svgW - pad.right + 8}
                  y={adjMeanEndY + 4}
                  fontSize={12}
                  fontWeight={600}
                  fill="#1D4E89"
                  className="data-num"
                >
                  Avg {formatMetricValue('housingBurden', lastMean.simpleMean)}
                </text>
              )}

              {/* X-axis year ticks */}
              {[2009, 2011, 2013, 2015, 2017, 2019, 2021, 2023].map((yr) => (
                <text
                  key={yr}
                  x={xScale(yr)}
                  y={svgH - pad.bottom + 20}
                  textAnchor="middle"
                  fontSize={12.5}
                  fontWeight={FIES_BENCHMARK_YEARS.has(yr) ? 700 : 400}
                  fill={FIES_BENCHMARK_YEARS.has(yr) ? '#111315' : '#333940'}
                  className="tick-label"
                >
                  {yr}
                </text>
              ))}
              <text
                x={(pad.left + svgW - pad.right) / 2}
                y={svgH - 6}
                textAnchor="middle"
                fontSize={12}
                fill="#333940"
              >
                Year (solid dots = FIES survey years: 2009, 2012, 2015, 2018, 2021 · hollow dots = estimated)
              </text>
            </svg>
          </div>

          {/* Live Year Readout Bar */}
          {activePoint && activePoint.value !== null && (
            <div className="chart-readout-strip" aria-live="polite">
              <div>
                <strong>
                  {region.name} · {formatYearWithEst('housingBurden', inspectYear)}
                </strong>
              </div>
              <div className="num" style={{ display: 'flex', flexWrap: 'wrap', gap: '0.85rem' }}>
                <span>
                  Housing burden: <strong>{formatMetricValue('housingBurden', activePoint.value)}</strong>
                </span>
                <span>
                  Regional avg ({activePoint.meanN}):{' '}
                  <strong>{formatMetricValue('housingBurden', activePoint.simpleMean)}</strong>
                </span>
                <span>
                  Difference: <strong>{formatSignedDeltaPts(activePoint.value - activePoint.simpleMean)}</strong>
                </span>
              </div>
            </div>
          )}

          {/* Shared legend for the 2x2 regional indicator charts */}
          <div
            style={{
              display: 'flex',
              flexWrap: 'wrap',
              justifyContent: 'space-between',
              alignItems: 'center',
              gap: '0.5rem 1rem',
              marginTop: '1.1rem',
              paddingBottom: '0.35rem',
              borderBottom: '1px solid var(--rule-hairline)',
              fontSize: '0.78rem',
              color: 'var(--ink-secondary)',
            }}
          >
            <strong>Regional Indicators (2013–2023)</strong>
            <div style={{ display: 'flex', flexWrap: 'wrap', gap: '1rem', alignItems: 'center' }}>
              <span style={{ display: 'inline-flex', alignItems: 'center', gap: '0.35rem' }}>
                <svg width="20" height="8" aria-hidden="true">
                  <line x1="0" y1="4" x2="20" y2="4" stroke="#111315" strokeWidth="2.4" />
                </svg>
                {region.shortName}
              </span>
              <span style={{ display: 'inline-flex', alignItems: 'center', gap: '0.35rem' }}>
                <svg width="20" height="8" aria-hidden="true">
                  <line
                    x1="0"
                    y1="4"
                    x2="20"
                    y2="4"
                    stroke="#1D4E89"
                    strokeWidth="2"
                    strokeDasharray="4 3"
                  />
                </svg>
                Regional average ({excludeNcr ? '16 regions, without NCR' : 'all valid regions'})
              </span>
            </div>
          </div>

          {/* 2x2 Small-Multiples Indicators (2013–2023) */}
          <div
            className="explorer-covariates-grid"
            style={{ marginTop: '0.75rem' }}
            aria-label="2013 to 2023 regional indicators"
          >
            {COVARIATE_KEYS.map((cov) => (
              <MiniCovariateChart
                key={cov}
                metric={cov}
                regionId={regionId}
                activeYear={year}
                excludeNcr={excludeNcr}
              />
            ))}
          </div>
        </FigurePlate>
      </div>
    </section>
  );
}
