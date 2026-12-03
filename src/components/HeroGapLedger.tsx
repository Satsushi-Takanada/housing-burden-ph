import { useMemo, useRef, useState, type ReactNode } from 'react';
import { scaleLinear } from 'd3-scale';
import { thesisConfig } from '../content/thesisConfig';
import { getRegionMeta } from '../lib/dataset';
import {
  formatMetricValue,
  formatSignedDeltaPts,
  getBurdenValue,
  getRankedBurdenForYear,
} from '../lib/dataSelectors';
import type { BurdenYear, IslandGroup, RegionId } from '../types/data';
import { FigurePlate } from './FigurePlate';

interface HeroGapLedgerProps {
  year: BurdenYear;
  selectedRegionId: RegionId;
  excludeNcr: boolean;
  onSelectYear: (year: BurdenYear) => void;
  onSelectRegion: (regionId: RegionId) => void;
}

const MILESTONES: Array<{ year: BurdenYear; label: string; note: string }> = [
  { year: 2009, label: '2009', note: 'Start' },
  { year: 2018, label: '2018', note: 'Low' },
  { year: 2021, label: '2021', note: 'Peak' },
  { year: 2023, label: '2023', note: 'Latest' },
];

const ISLAND_LANES: Array<{ group: IslandGroup; y: number; countLabel: string }> = [
  { group: 'Luzon', y: 54, countLabel: 'Luzon (8)' },
  { group: 'Visayas', y: 120, countLabel: 'Visayas (3)' },
  { group: 'Mindanao', y: 186, countLabel: 'Mindanao (6)' },
];

interface PositionedDot {
  regionId: RegionId;
  code: string;
  shortName: string;
  name: string;
  islandGroup: IslandGroup;
  value: number;
  rank: number;
  cx: number;
  cy: number;
}

export function HeroGapLedger({
  year,
  selectedRegionId,
  excludeNcr,
  onSelectYear,
  onSelectRegion,
}: HeroGapLedgerProps): ReactNode {
  const svgRef = useRef<SVGSVGElement | null>(null);
  const [hoveredId, setHoveredId] = useState<RegionId | null>(null);

  const { rows, aggregate } = useMemo(
    () => getRankedBurdenForYear(year, excludeNcr),
    [year, excludeNcr]
  );

  const highestRegion = getRegionMeta(aggregate.max.regionId);
  const lowestRegion = getRegionMeta(aggregate.min.regionId);
  const spreadRatio = aggregate.max.value / aggregate.min.value;
  const spreadPoints = aggregate.max.value - aggregate.min.value;
  const ncrValue = getBurdenValue(13, year);

  // Domain shifts visibly when NCR is excluded so the non-NCR distribution expands cleanly
  const domainMin = 60;
  const domainMax = excludeNcr ? 155 : 190;

  const svgWidth = 680;
  const svgHeight = 272;
  const margin = { top: 26, right: 24, bottom: 52, left: 94 };
  const plotLeft = margin.left;
  const plotRight = svgWidth - margin.right;

  const xScale = useMemo(
    () => scaleLinear().domain([domainMin, domainMax]).range([plotLeft + 34, plotRight]),
    [domainMin, domainMax, plotLeft, plotRight]
  );

  const ticks = useMemo(() => {
    const out: number[] = [];
    const step = excludeNcr ? 15 : 20;
    for (let v = domainMin; v <= domainMax; v += step) {
      out.push(v);
    }
    return out;
  }, [domainMin, domainMax, excludeNcr]);

  // Compute non-overlapping dot coordinates within each island-group swimlane
  const positionedDots = useMemo<PositionedDot[]>(() => {
    const activeRows = rows.filter((r) => !r.excludedByToggle);
    const out: PositionedDot[] = [];

    for (const lane of ISLAND_LANES) {
      const laneItems = activeRows
        .filter((r) => r.region.islandGroup === lane.group)
        .sort((a, b) => a.value - b.value);

      // Assign deterministic small vertical stagger when dots sit within 14px horizontally
      const placed: Array<{ cx: number; offset: number }> = [];
      const offsets = [0, -12, 12, -22, 22];

      for (const item of laneItems) {
        const cx = xScale(item.value);
        let chosenOffset = 0;
        for (const cand of offsets) {
          const collides = placed.some(
            (p) => Math.abs(p.cx - cx) < 15 && Math.abs(p.offset - cand) < 11
          );
          if (!collides) {
            chosenOffset = cand;
            break;
          }
        }
        placed.push({ cx, offset: chosenOffset });
        out.push({
          regionId: item.region.id,
          code: item.region.code,
          shortName: item.region.shortName,
          name: item.region.name,
          islandGroup: lane.group,
          value: item.value,
          rank: item.rank ?? 0,
          cx,
          cy: lane.y + chosenOffset,
        });
      }
    }
    return out;
  }, [rows, xScale]);

  const activeInspectId = hoveredId ?? selectedRegionId;
  const inspectedRow = rows.find((r) => r.region.id === activeInspectId) ?? rows[0];

  const meanX = xScale(aggregate.simpleMean);

  const heroHeadline = excludeNcr
    ? `Outside Metro Manila, housing burden in ${year} is ${spreadRatio.toFixed(2)}× higher in ${highestRegion.shortName} than in ${lowestRegion.shortName}`
    : `NCR has the highest housing burden in ${year} at ${formatMetricValue('housingBurden', ncrValue)}—${spreadRatio.toFixed(2)}× higher than ${lowestRegion.shortName}`;

  const tableView = (
    <div className="table-scroll">
      <table className="broadsheet-table">
        <caption>
          Figure 1 data: Housing burden across Philippine regions in {year} (
          {excludeNcr ? 'excluding NCR from regional average and rank' : 'all 17 regions'}).
        </caption>
        <thead>
          <tr>
            <th scope="col">Rank</th>
            <th scope="col">Code</th>
            <th scope="col">Region</th>
            <th scope="col">Island Group</th>
            <th scope="col" className="num">
              Housing Burden ({year})
            </th>
            <th scope="col" className="num">
              vs. Regional Avg ({formatMetricValue('housingBurden', aggregate.simpleMean)})
            </th>
          </tr>
        </thead>
        <tbody>
          {rows.map((row) => (
            <tr
              key={row.region.id}
              className={
                row.excludedByToggle
                  ? 'row-excluded'
                  : row.region.id === selectedRegionId
                    ? 'row-selected'
                    : undefined
              }
            >
              <td className="mono">{row.excludedByToggle ? 'Excl.' : `#${row.rank}`}</td>
              <td className="mono">{row.region.code}</td>
              <td>
                <button
                  type="button"
                  onClick={() => onSelectRegion(row.region.id)}
                  style={{
                    all: 'unset',
                    cursor: 'pointer',
                    textDecoration: 'underline',
                    textUnderlineOffset: '2px',
                  }}
                >
                  {row.region.name}
                </button>
              </td>
              <td>{row.region.islandGroup}</td>
              <td className="num">{formatMetricValue('housingBurden', row.value)}</td>
              <td className="num">
                {row.excludedByToggle
                  ? 'Excluded by toggle'
                  : formatSignedDeltaPts(row.diffFromMean)}
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );

  return (
    <section id="overview" className="hero-section" aria-labelledby="hero-thesis-title">
      <div className="container">
        <h1 id="hero-thesis-title" className="hero-headline">
          {thesisConfig.meta.thesisTitle}
        </h1>
        <p className="hero-standfirst">
          <strong>{heroHeadline}.</strong> From 2009 to 2023, the average housing burden across
          all 17 regions rose from <span className="mono">98.45</span> to a peak of{' '}
          <span className="mono">114.23</span> in 2021 before settling at{' '}
          <span className="mono">108.60</span> in 2022–2023, with sharp regional differences—from
          Caraga (<span className="mono">+57.1%</span>) to CAR (<span className="mono">−24.1%</span>).
        </p>

        {/* National Gap Ledger Summary Strip */}
        <div className="hero-ledger-strip" role="region" aria-label={`Key ${year} housing burden statistics`}>
          <div className="ledger-cell">
            <div className="ledger-label">Highest Region ({year})</div>
            <div className="ledger-value ledger-value--accent">
              {formatMetricValue('housingBurden', aggregate.max.value)}
            </div>
            <div className="ledger-sub">
              {highestRegion.name} ({highestRegion.code})
              {excludeNcr ? ' · Without NCR' : ''}
            </div>
          </div>

          <div className="ledger-cell">
            <div className="ledger-label">
              Regional Average ({aggregate.n} regions)
            </div>
            <div className="ledger-value ledger-value--cobalt">
              {formatMetricValue('housingBurden', aggregate.simpleMean)}
            </div>
            <div className="ledger-sub">
              Middle value: <span className="mono">{formatMetricValue('housingBurden', aggregate.median)}</span> ·
              Simple average
            </div>
          </div>

          <div className="ledger-cell">
            <div className="ledger-label">Lowest Region ({year})</div>
            <div className="ledger-value">
              {formatMetricValue('housingBurden', aggregate.min.value)}
            </div>
            <div className="ledger-sub">
              {lowestRegion.name} ({lowestRegion.code})
            </div>
          </div>

          <div className="ledger-cell">
            <div className="ledger-label">Highest vs. Lowest ({year})</div>
            <div className="ledger-value">{spreadRatio.toFixed(2)}×</div>
            <div className="ledger-sub">
              <span className="mono">{formatMetricValue('housingBurden', spreadPoints)}</span>-point
              gap ({highestRegion.code} vs. {lowestRegion.code})
            </div>
          </div>
        </div>

        {/* Figure 1: National Gap Ledger Dot-Strip */}
        <FigurePlate
          id="figure-1"
          figureNumber="Figure 1"
          title={`Housing Burden Across Luzon, Visayas, and Mindanao (${year})`}
          subtitle={
            excludeNcr
              ? `16 regions without NCR (NCR = ${formatMetricValue('housingBurden', ncrValue)} hidden so other regions are easier to compare). Click any dot to view that region below.`
              : 'All 17 Philippine regions grouped by island compared against the regional average. Click any dot to view that region below.'
          }
          sourceLine="Source: Thesis workbook (All Data for Housing Burden.xlsx). Regional average is a simple average across included regions."
          filenameBase={`figure-1-housing-burden-distribution-${year}${excludeNcr ? '-excl-ncr' : ''}`}
          svgRef={svgRef}
          toolbar={
            <div className="milestone-bar">
              <div className="control-group">
                <span className="control-label">Key Years</span>
                <div className="milestone-buttons" role="group" aria-label="Jump to key year">
                  {MILESTONES.map((m) => (
                    <button
                      key={m.year}
                      type="button"
                      className="btn btn-sm"
                      aria-pressed={year === m.year}
                      onClick={() => onSelectYear(m.year)}
                    >
                      <span className="mono">{m.label}</span>
                      <span style={{ fontWeight: 400, opacity: 0.85 }}>{m.note}</span>
                    </button>
                  ))}
                </div>
              </div>
              {excludeNcr && (
                <span className="status-pill">
                  NCR ({formatMetricValue('housingBurden', ncrValue)}) hidden from chart &amp; average
                </span>
              )}
            </div>
          }
          tableView={tableView}
        >
          <div style={{ width: '100%' }}>
            <div className="chart-scroll-x">
            <svg
              ref={svgRef}
              viewBox={`0 0 ${svgWidth} ${svgHeight}`}
              width="100%"
              className="dotstrip-svg"
              role="img"
              aria-label={`Horizontal dot-strip showing ${year} housing burden index across ${aggregate.n} Philippine regions grouped by Luzon, Visayas, and Mindanao. Highest: ${highestRegion.name} at ${formatMetricValue('housingBurden', aggregate.max.value)}; unweighted simple mean: ${formatMetricValue('housingBurden', aggregate.simpleMean)}; lowest: ${lowestRegion.name} at ${formatMetricValue('housingBurden', aggregate.min.value)}.`}
              style={{ display: 'block', width: '100%', height: 'auto', overflow: 'visible' }}
            >
              {/* Subtle alternating lane tint */}
              {ISLAND_LANES.map((lane, idx) => (
                <g key={lane.group}>
                  <rect
                    x={plotLeft}
                    y={lane.y - 30}
                    width={plotRight - plotLeft}
                    height={60}
                    fill={idx % 2 === 0 ? '#FAF8F4' : '#F4F1EA'}
                  />
                  <line
                    x1={plotLeft}
                    y1={lane.y + 30}
                    x2={plotRight}
                    y2={lane.y + 30}
                    stroke="#D6CFC2"
                    strokeWidth={1}
                  />
                  <text
                    x={plotLeft - 12}
                    y={lane.y + 4}
                    textAnchor="end"
                    fontSize={12}
                    fontWeight={700}
                    fill="#3F464E"
                  >
                    {lane.countLabel}
                  </text>
                </g>
              ))}

              {/* Vertical gridlines */}
              {ticks.map((tick) => {
                const tx = xScale(tick);
                return (
                  <g key={tick}>
                    <line
                      x1={tx}
                      y1={margin.top}
                      x2={tx}
                      y2={svgHeight - margin.bottom}
                      stroke="#E2DCD0"
                      strokeWidth={1}
                    />
                    <line
                      x1={tx}
                      y1={svgHeight - margin.bottom}
                      x2={tx}
                      y2={svgHeight - margin.bottom + 5}
                      stroke="#111315"
                      strokeWidth={1}
                    />
                    <text
                      x={tx}
                      y={svgHeight - margin.bottom + 19}
                      textAnchor="middle"
                      fontSize={11}
                      fill="#565E67"
                      className="tick-label"
                    >
                      {tick}
                    </text>
                  </g>
                );
              })}

              {/* X-axis spine with explicit non-zero baseline break marker (//) */}
              <line
                x1={plotLeft}
                y1={svgHeight - margin.bottom}
                x2={plotLeft + 11}
                y2={svgHeight - margin.bottom}
                stroke="#111315"
                strokeWidth={1.25}
              />
              <path
                d={`M ${plotLeft + 10} ${svgHeight - margin.bottom + 5} L ${plotLeft + 15} ${svgHeight - margin.bottom - 5} M ${plotLeft + 15} ${svgHeight - margin.bottom + 5} L ${plotLeft + 20} ${svgHeight - margin.bottom - 5}`}
                stroke="#111315"
                strokeWidth={1.4}
                fill="none"
              />
              <line
                x1={plotLeft + 20}
                y1={svgHeight - margin.bottom}
                x2={plotRight}
                y2={svgHeight - margin.bottom}
                stroke="#111315"
                strokeWidth={1.25}
              />
              <text
                x={plotLeft + 2}
                y={svgHeight - margin.bottom + 19}
                textAnchor="start"
                fontSize={10.5}
                fill="#565E67"
                className="tick-label"
              >
                0
              </text>
              <text
                x={plotLeft + 15}
                y={svgHeight - margin.bottom + 19}
                textAnchor="middle"
                fontSize={10.5}
                fill="#565E67"
                className="tick-label"
              >
                //
              </text>
              <text
                x={(plotLeft + plotRight) / 2}
                y={svgHeight - 8}
                textAnchor="middle"
                fontSize={11.5}
                fontWeight={600}
                fill="#3F464E"
              >
                Housing Burden (scale starts at {domainMin})
              </text>

              {/* Regional Average vertical benchmark rule */}
              <line
                x1={meanX}
                y1={margin.top - 4}
                x2={meanX}
                y2={svgHeight - margin.bottom}
                stroke="#1D4E89"
                strokeWidth={2}
                strokeDasharray="5 3"
              />
              <text
                x={meanX}
                y={margin.top - 9}
                textAnchor="middle"
                fontSize={11}
                fontWeight={700}
                fill="#1D4E89"
                className="data-num"
              >
                Regional avg ({aggregate.n}): {formatMetricValue('housingBurden', aggregate.simpleMean)}
              </text>

              {/* Interactive Region Dots */}
              {positionedDots.map((dot) => {
                const isSelected = dot.regionId === selectedRegionId;
                const isHovered = dot.regionId === hoveredId;
                const isNcr = dot.regionId === 13;
                const isExtreme =
                  dot.regionId === aggregate.max.regionId ||
                  dot.regionId === aggregate.min.regionId;

                const fill = isNcr
                  ? '#B33A1A'
                  : isSelected
                    ? '#1D4E89'
                    : '#2B5B84';

                const radius = isSelected || isHovered ? 7.5 : isNcr ? 6.5 : 5.5;

                // Direct label for max, min, or selected region (never cluttered)
                const showDirectLabel = isExtreme || isSelected || isHovered;
                const labelAnchor = dot.cx > plotRight - 90 ? 'end' : 'start';
                const labelX = labelAnchor === 'end' ? dot.cx - 10 : dot.cx + 10;

                return (
                  <g
                    key={dot.regionId}
                    className="dot-btn-group"
                    role="button"
                    tabIndex={0}
                    aria-pressed={isSelected}
                    aria-label={`${dot.name} (${dot.code}), ${dot.islandGroup}: housing burden ${formatMetricValue('housingBurden', dot.value)} in ${year}, rank ${dot.rank} of ${aggregate.n}. Press Enter to select.`}
                    style={{ cursor: 'pointer' }}
                    onClick={() => onSelectRegion(dot.regionId)}
                    onMouseEnter={() => setHoveredId(dot.regionId)}
                    onMouseLeave={() => setHoveredId(null)}
                    onFocus={() => setHoveredId(dot.regionId)}
                    onBlur={() => setHoveredId(null)}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter' || e.key === ' ') {
                        e.preventDefault();
                        onSelectRegion(dot.regionId);
                      }
                    }}
                  >
                    {/* Invisible enlarged hit target for touch usability */}
                    <circle cx={dot.cx} cy={dot.cy} r={14} fill="transparent" />

                    {/* Keyboard focus halo */}
                    <circle
                      className="dot-focus-ring"
                      cx={dot.cx}
                      cy={dot.cy}
                      r={radius + 6.5}
                      fill="none"
                      stroke="transparent"
                      strokeWidth={2.5}
                    />

                    {/* Selected focus halo */}
                    {(isSelected || isHovered) && (
                      <circle
                        cx={dot.cx}
                        cy={dot.cy}
                        r={radius + 4}
                        fill="none"
                        stroke="#111315"
                        strokeWidth={1.8}
                      />
                    )}

                    {/* Core marker (diamond for NCR so identity is never color-only; circle for others) */}
                    {isNcr ? (
                      <rect
                        x={dot.cx - radius}
                        y={dot.cy - radius}
                        width={radius * 2}
                        height={radius * 2}
                        transform={`rotate(45 ${dot.cx} ${dot.cy})`}
                        fill={fill}
                        stroke="#FFFDF9"
                        strokeWidth={1.4}
                      />
                    ) : (
                      <circle
                        cx={dot.cx}
                        cy={dot.cy}
                        r={radius}
                        fill={fill}
                        stroke="#FFFDF9"
                        strokeWidth={1.4}
                      />
                    )}

                    {showDirectLabel && (
                      <text
                        x={labelX}
                        y={dot.cy + 4}
                        textAnchor={labelAnchor}
                        fontSize={11}
                        fontWeight={isSelected || isNcr ? 700 : 600}
                        fill="#111315"
                        className="data-num"
                        style={{
                          paintOrder: 'stroke',
                          stroke: '#FFFDF9',
                          strokeWidth: 3.5,
                          strokeLinejoin: 'round',
                        }}
                      >
                        {dot.code} {formatMetricValue('housingBurden', dot.value)}
                      </text>
                    )}
                  </g>
                );
              })}
            </svg>
            </div>

            {/* Accessible live readout strip for hovered/focused/selected region */}
            {inspectedRow && (
              <div
                aria-live="polite"
                style={{
                  marginTop: '0.65rem',
                  padding: '0.55rem 0.8rem',
                  background: 'var(--bg-paper)',
                  border: '1px solid var(--rule-hairline)',
                  display: 'flex',
                  flexWrap: 'wrap',
                  justifyContent: 'space-between',
                  alignItems: 'center',
                  gap: '0.5rem 1rem',
                  fontSize: '0.82rem',
                }}
              >
                <div>
                  <strong>
                    {inspectedRow.region.name} ({inspectedRow.region.code})
                  </strong>{' '}
                  <span style={{ color: 'var(--ink-muted)' }}>
                    · {inspectedRow.region.islandGroup}
                  </span>
                </div>
                <div className="mono" style={{ display: 'flex', flexWrap: 'wrap', gap: '0.85rem' }}>
                  <span>
                    {year}: <strong>{formatMetricValue('housingBurden', inspectedRow.value)}</strong>
                  </span>
                  <span>
                    {inspectedRow.excludedByToggle
                      ? 'Hidden by NCR filter'
                      : `Rank #${inspectedRow.rank} of ${aggregate.n} (${formatSignedDeltaPts(inspectedRow.diffFromMean)} vs. avg)`}
                  </span>
                </div>
              </div>
            )}
          </div>
        </FigurePlate>
      </div>
    </section>
  );
}
