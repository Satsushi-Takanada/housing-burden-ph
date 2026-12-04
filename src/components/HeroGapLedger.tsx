import { useMemo, useRef, useState, type KeyboardEvent, type ReactNode } from 'react';
import { scaleLinear } from 'd3-scale';
import { thesisConfig } from '../content/thesisConfig';
import { getRegionMeta } from '../lib/dataset';
import {
  formatMetricValue,
  formatRegionLabel,
  formatSignedDeltaPts,
  formatYearWithEst,
  getBurdenValue,
  getRankedBurdenForYear,
  isEstimatedYear,
} from '../lib/dataSelectors';
import type { BurdenYear, IslandGroup, RegionId } from '../types/data';
import { FigurePlate } from './FigurePlate';

interface HeroGapLedgerProps {
  year: BurdenYear;
  selectedRegionId: RegionId;
  highlighted?: boolean;
  onSelectYear: (year: BurdenYear) => void;
  onSelectRegion: (regionId: RegionId) => void;
}

const MILESTONES: Array<{ year: BurdenYear; label: string; note: string }> = [
  { year: 2013, label: '2013', note: 'Baseline' },
  { year: 2018, label: '2018', note: 'Trough' },
  { year: 2021, label: '2021', note: 'Peak' },
  { year: 2023, label: '2023', note: 'Latest' },
];

const ISLAND_LANES: Array<{ group: IslandGroup; y: number; countLabel: string }> = [
  { group: 'Luzon', y: 66, countLabel: 'Luzon (8)' },
  { group: 'Visayas', y: 142, countLabel: 'Visayas (3)' },
  { group: 'Mindanao', y: 218, countLabel: 'Mindanao (6)' },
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

interface PlacedLabel {
  regionId: RegionId;
  text: string;
  dotX: number;
  dotY: number;
  labelX: number;
  labelY: number;
  anchor: 'start' | 'middle' | 'end';
  needsLeader: boolean;
  bold: boolean;
}

interface RectBox {
  x1: number;
  y1: number;
  x2: number;
  y2: number;
}

function boxesOverlap(a: RectBox, b: RectBox): boolean {
  return !(a.x2 < b.x1 || a.x1 > b.x2 || a.y2 < b.y1 || a.y1 > b.y2);
}

export function HeroGapLedger({
  year,
  selectedRegionId,
  highlighted = false,
  onSelectYear,
  onSelectRegion,
}: HeroGapLedgerProps): ReactNode {
  const svgRef = useRef<SVGSVGElement | null>(null);
  const dotRefs = useRef<Partial<Record<RegionId, SVGGElement | null>>>({});
  const [hoveredId, setHoveredId] = useState<RegionId | null>(null);

  const { rows, aggregate } = useMemo(() => getRankedBurdenForYear(year), [year]);

  const highestRegion = getRegionMeta(aggregate.max.regionId);
  const lowestRegion = getRegionMeta(aggregate.min.regionId);
  const spreadRatio = aggregate.max.value / aggregate.min.value;
  const spreadPoints = aggregate.max.value - aggregate.min.value;
  const ncrValue = getBurdenValue(13, year);

  const domainMin = 60;
  const domainMax = 190;

  const svgWidth = 700;
  const svgHeight = 320;
  const margin = { top: 32, right: 24, bottom: 56, left: 108 };
  const plotLeft = margin.left;
  const plotRight = svgWidth - margin.right;
  const axisY = svgHeight - margin.bottom;

  const xScale = useMemo(
    () => scaleLinear().domain([domainMin, domainMax]).range([plotLeft + 34, plotRight]),
    [plotLeft, plotRight]
  );

  const ticks = useMemo(() => {
    const out: number[] = [];
    for (let v = domainMin; v <= domainMax; v += 20) {
      out.push(v);
    }
    return out;
  }, []);

  const positionedDots = useMemo<PositionedDot[]>(() => {
    const out: PositionedDot[] = [];
    for (const lane of ISLAND_LANES) {
      const laneItems = rows
        .filter((r) => r.region.islandGroup === lane.group)
        .sort((a, b) => a.value - b.value);

      const placed: Array<{ cx: number; offset: number }> = [];
      const offsets = [0, -11, 11, -21, 21];

      for (const item of laneItems) {
        const cx = xScale(item.value);
        let chosenOffset = 0;
        for (const cand of offsets) {
          const collides = placed.some(
            (p) => Math.abs(p.cx - cx) < 15 && Math.abs(p.offset - cand) < 10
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
          rank: item.rank,
          cx,
          cy: lane.y + chosenOffset,
        });
      }
    }
    return out;
  }, [rows, xScale]);

  const placedLabels = useMemo<PlacedLabel[]>(() => {
    const targetIds: RegionId[] = [];
    const addTarget = (id: RegionId | null): void => {
      if (id !== null && !targetIds.includes(id)) targetIds.push(id);
    };

    addTarget(13);
    addTarget(aggregate.max.regionId);
    addTarget(aggregate.min.regionId);
    addTarget(selectedRegionId);
    addTarget(hoveredId);
    const secondHighest = rows.find((r) => r.rank === 2);
    if (secondHighest) addTarget(secondHighest.region.id);
    for (const grp of ['Visayas', 'Mindanao'] as IslandGroup[]) {
      const grpHigh = rows.find((r) => r.region.islandGroup === grp);
      if (grpHigh) addTarget(grpHigh.region.id);
    }

    const mustLabel = new Set<RegionId>([
      13,
      aggregate.max.regionId,
      aggregate.min.regionId,
      selectedRegionId,
      ...(hoveredId !== null ? [hoveredId] : []),
    ]);

    const dotBoxes: RectBox[] = positionedDots.map((d) => ({
      x1: d.cx - 8,
      y1: d.cy - 8,
      x2: d.cx + 8,
      y2: d.cy + 8,
    }));
    const labelBoxes: RectBox[] = [];
    const out: PlacedLabel[] = [];

    for (const rid of targetIds) {
      const dot = positionedDots.find((d) => d.regionId === rid);
      if (!dot) continue;

      const text = `${dot.code} ${formatMetricValue('housingBurden', dot.value)}`;
      const estW = text.length * 7.2 + 8;
      const estH = 16;

      const candidates: Array<{
        lx: number;
        ly: number;
        anchor: 'start' | 'middle' | 'end';
        needsLeader: boolean;
      }> = [
        { lx: dot.cx, ly: dot.cy - 18, anchor: 'middle', needsLeader: true },
        { lx: dot.cx, ly: dot.cy + 24, anchor: 'middle', needsLeader: true },
        { lx: dot.cx - 12, ly: dot.cy + 4, anchor: 'end', needsLeader: false },
        { lx: dot.cx + 12, ly: dot.cy + 4, anchor: 'start', needsLeader: false },
        { lx: dot.cx - 14, ly: dot.cy - 20, anchor: 'end', needsLeader: true },
        { lx: dot.cx + 14, ly: dot.cy - 20, anchor: 'start', needsLeader: true },
        { lx: dot.cx - 14, ly: dot.cy + 26, anchor: 'end', needsLeader: true },
        { lx: dot.cx + 14, ly: dot.cy + 26, anchor: 'start', needsLeader: true },
      ];

      let bestCand = candidates[0]!;
      let bestPenalty = Infinity;

      for (const cand of candidates) {
        let clampedX = cand.lx;
        if (cand.anchor === 'middle') {
          clampedX = Math.max(plotLeft + estW / 2 + 4, Math.min(plotRight - estW / 2 - 2, clampedX));
        } else if (cand.anchor === 'start') {
          clampedX = Math.min(plotRight - estW - 2, clampedX);
        } else {
          clampedX = Math.max(plotLeft + estW + 4, clampedX);
        }
        const clampedY = Math.max(margin.top + 12, Math.min(axisY - 6, cand.ly));

        const x1 =
          cand.anchor === 'start'
            ? clampedX
            : cand.anchor === 'end'
              ? clampedX - estW
              : clampedX - estW / 2;
        const box: RectBox = {
          x1,
          y1: clampedY - estH + 2,
          x2: x1 + estW,
          y2: clampedY + 2,
        };

        let penalty = 0;
        for (const db of dotBoxes) {
          if (boxesOverlap(box, db)) penalty += 10;
        }
        for (const lb of labelBoxes) {
          if (boxesOverlap(box, lb)) penalty += 50;
        }
        const lane = ISLAND_LANES.find((l) => l.group === dot.islandGroup);
        if (lane && (clampedY < lane.y - 34 || clampedY > lane.y + 34)) {
          penalty += 8;
        }

        if (penalty < bestPenalty) {
          bestPenalty = penalty;
          bestCand = { ...cand, lx: clampedX, ly: clampedY };
        }
        if (penalty === 0) break;
      }

      if (!mustLabel.has(rid) && bestPenalty >= 50) continue;

      const finalX1 =
        bestCand.anchor === 'start'
          ? bestCand.lx
          : bestCand.anchor === 'end'
            ? bestCand.lx - estW
            : bestCand.lx - estW / 2;
      labelBoxes.push({
        x1: finalX1 - 2,
        y1: bestCand.ly - estH,
        x2: finalX1 + estW + 2,
        y2: bestCand.ly + 4,
      });

      out.push({
        regionId: rid,
        text,
        dotX: dot.cx,
        dotY: dot.cy,
        labelX: bestCand.lx,
        labelY: bestCand.ly,
        anchor: bestCand.anchor,
        needsLeader: bestCand.needsLeader,
        bold: rid === selectedRegionId || rid === 13 || rid === hoveredId,
      });
    }
    return out;
  }, [positionedDots, rows, aggregate.max.regionId, aggregate.min.regionId, selectedRegionId, hoveredId, plotLeft, plotRight, margin.top, axisY]);

  const figureCsvData = useMemo(
    () => ({
      headers: [
        'Rank',
        'Code',
        'Region',
        'Island Group',
        `Housing Burden (${formatYearWithEst('housingBurden', year)})`,
        `Diff vs Regional Avg (${formatMetricValue('housingBurden', aggregate.simpleMean)})`,
      ],
      rows: rows.map((r) => [
        r.rank,
        r.region.code,
        r.region.name,
        r.region.islandGroup,
        r.value,
        Number(r.diffFromMean.toFixed(2)),
      ]),
    }),
    [rows, year, aggregate.simpleMean]
  );

  const hoveredDot =
    hoveredId !== null ? positionedDots.find((d) => d.regionId === hoveredId) ?? null : null;

  const activeInspectId = hoveredId ?? selectedRegionId;
  const inspectedRow = rows.find((r) => r.region.id === activeInspectId) ?? rows[0];
  const isEstYear = isEstimatedYear('housingBurden', year);
  const meanX = xScale(aggregate.simpleMean);

  const heroHeadline = `NCR has the highest housing burden in ${year} at ${formatMetricValue('housingBurden', ncrValue)}, or ${spreadRatio.toFixed(2)} times ${lowestRegion.shortName}'s level`;

  const tableView = (
    <div
      className="table-scroll"
      tabIndex={0}
      role="region"
      aria-label={`Figure 1 data table: ${year} regional housing burden`}
    >
      <table className="broadsheet-table">
        <caption>
          Figure 1 data: Housing burden across all 17 Philippine regions in {year}.
        </caption>
        <thead>
          <tr>
            <th scope="col">Rank</th>
            <th scope="col">Code</th>
            <th scope="col">Region</th>
            <th scope="col">Island Group</th>
            <th scope="col" className="num">
              Housing Burden ({formatYearWithEst('housingBurden', year)})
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
              className={row.region.id === selectedRegionId ? 'row-selected' : undefined}
            >
              <td className="mono">#{row.rank}</td>
              <td className="mono">{row.region.code}</td>
              <th scope="row">
                <button
                  type="button"
                  onClick={() => onSelectRegion(row.region.id)}
                  style={{
                    all: 'unset',
                    cursor: 'pointer',
                    textDecoration: 'underline',
                    textUnderlineOffset: '2px',
                    minHeight: '28px',
                    display: 'inline-flex',
                    alignItems: 'center',
                  }}
                >
                  {row.region.name}
                </button>
              </th>
              <td>{row.region.islandGroup}</td>
              <td className="num">{formatMetricValue('housingBurden', row.value)}</td>
              <td className="num">{formatSignedDeltaPts(row.diffFromMean)}</td>
            </tr>
          ))}
        </tbody>
      </table>
      <p className="table-footnote">
        Note: Within the 2013–2023 study window, FIES survey years are 2015, 2018, and 2021. Other
        years are estimated (est.), and 2022–2023 values are identical across all 17 regions.
      </p>
    </div>
  );

  const handleDotKeyDown =
    (dot: PositionedDot) =>
    (e: KeyboardEvent<SVGGElement>): void => {
      if (e.key === 'Enter' || e.key === ' ') {
        e.preventDefault();
        onSelectRegion(dot.regionId);
        return;
      }
      if (e.key === 'Escape') {
        e.preventDefault();
        setHoveredId(null);
        (e.currentTarget as SVGGElement).blur();
        return;
      }
      const laneOrder: IslandGroup[] = ['Luzon', 'Visayas', 'Mindanao'];
      const sameLane = positionedDots.filter((d) => d.islandGroup === dot.islandGroup);
      const laneIdx = sameLane.findIndex((d) => d.regionId === dot.regionId);

      let targetDot: PositionedDot | undefined;
      if (e.key === 'ArrowRight') {
        targetDot = sameLane[laneIdx + 1];
      } else if (e.key === 'ArrowLeft') {
        targetDot = sameLane[laneIdx - 1];
      } else if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
        const curGroupIdx = laneOrder.indexOf(dot.islandGroup);
        const nextGroup = laneOrder[curGroupIdx + (e.key === 'ArrowDown' ? 1 : -1)];
        if (nextGroup) {
          const nextLaneDots = positionedDots.filter((d) => d.islandGroup === nextGroup);
          targetDot = nextLaneDots.reduce<PositionedDot | undefined>((best, cand) => {
            if (!best) return cand;
            return Math.abs(cand.cx - dot.cx) < Math.abs(best.cx - dot.cx) ? cand : best;
          }, undefined);
        }
      }
      if (targetDot) {
        e.preventDefault();
        setHoveredId(targetDot.regionId);
        dotRefs.current[targetDot.regionId]?.focus();
      }
    };

  return (
    <section id="overview" className="hero-section" aria-labelledby="hero-thesis-title">
      <div className="container">
        <h1 id="hero-thesis-title" className="hero-headline" tabIndex={-1}>
          {thesisConfig.meta.thesisTitle}
        </h1>
        <p className="hero-standfirst">
          <strong>{heroHeadline}.</strong> From 2013 to 2023, the simple average across all 17
          regions rose from <span className="num">99.06</span> to a peak of{' '}
          <span className="num">114.23</span> in 2021 before settling at{' '}
          <span className="num">108.60</span> in 2022–2023. Over the 11-year panel, regional shifts
          ranged from <span className="num">+36.9%</span> in Cagayan Valley and{' '}
          <span className="num">+30.7%</span> in Caraga to <span className="num">−11.8%</span> in
          CAR.
        </p>

        {/* How to read this block */}
        <aside className="how-to-read" aria-label="How to read this site">
          <div className="how-to-read-title">How to read this</div>
          <dl className="how-to-read-grid">
            <div>
              <dt>What the index measures</dt>
              <dd>
                Regional housing burden across all 17 Philippine regions (2013–2023). Higher values
                indicate heavier housing burden.
              </dd>
            </div>
            <div>
              <dt>What 100 means</dt>
              <dd>
                Values near 100 sit close to the typical regional level (the 17-region simple
                average was <span className="num">99.06</span> in 2013 and{' '}
                <span className="num">108.60</span> in 2023).
              </dd>
            </div>
            <div>
              <dt>Survey vs. estimated years</dt>
              <dd>
                Solid markers show FIES survey years (<span className="num">2015, 2018, 2021</span>).
                Hollow markers and <code>est.</code> labels mark inter-survey estimates and{' '}
                <span className="num">2022–2023</span> (identical across all 17 regions).
              </dd>
            </div>
            <div>
              <dt>Active study variables</dt>
              <dd>
                Balanced 2013–2023 panel (<span className="num">187</span> region-years): Housing
                Burden, GRDP per capita, Real GRDP, and Total Population across all 17 regions.
              </dd>
            </div>
          </dl>
        </aside>

        {/* National Gap Ledger Summary Strip */}
        <div className="hero-ledger-strip" role="region" aria-label={`Key ${year} housing burden statistics`}>
          <div className="ledger-cell">
            <div className="ledger-label">Highest region ({year})</div>
            <div className="ledger-value ledger-value--accent">
              {formatMetricValue('housingBurden', aggregate.max.value)}
            </div>
            <div className="ledger-sub">{formatRegionLabel(highestRegion, 'full')}</div>
          </div>

          <div className="ledger-cell">
            <div className="ledger-label">Regional average (17 regions)</div>
            <div className="ledger-value ledger-value--cobalt">
              {formatMetricValue('housingBurden', aggregate.simpleMean)}
            </div>
            <div className="ledger-sub">
              Middle value: <span className="num">{formatMetricValue('housingBurden', aggregate.median)}</span> ·
              Simple average
            </div>
          </div>

          <div className="ledger-cell">
            <div className="ledger-label">Lowest region ({year})</div>
            <div className="ledger-value">
              {formatMetricValue('housingBurden', aggregate.min.value)}
            </div>
            <div className="ledger-sub">{formatRegionLabel(lowestRegion, 'full')}</div>
          </div>

          <div className="ledger-cell">
            <div className="ledger-label">Highest vs. lowest ({year})</div>
            <div className="ledger-value">{spreadRatio.toFixed(2)}×</div>
            <div className="ledger-sub">
              {spreadRatio.toFixed(2)} times {lowestRegion.shortName}&apos;s level (
              <span className="num">{formatMetricValue('housingBurden', spreadPoints)}</span>-pt gap)
            </div>
          </div>
        </div>

        {/* Figure 1: National Gap Ledger Dot-Strip */}
        <FigurePlate
          id="figure-1"
          figureNumber="Figure 1"
          title={`NCR's burden is ${spreadRatio.toFixed(2)} times ${lowestRegion.shortName}'s level, ${year}`}
          subtitle="All 17 Philippine regions grouped by island compared against the 17-region simple average. Click or focus any dot to inspect that region."
          sourceLine="Source: PSA FIES series (2013–2023) compiled in All Data for Housing Burden.xlsx. Solid markers = FIES survey years (2015, 2018, 2021); hollow markers = estimated/carried-forward years (2022–2023 are identical across all 17 regions)."
          filenameBase={`figure-1-housing-burden-distribution-${year}`}
          svgRef={svgRef}
          csvData={figureCsvData}
          highlighted={highlighted}
          toolbar={
            <div className="milestone-bar">
              <div className="control-group">
                <span className="control-label">Key years</span>
                <div className="milestone-buttons" role="group" aria-label="Jump to key year">
                  {MILESTONES.map((m) => (
                    <button
                      key={m.year}
                      type="button"
                      className="btn btn-sm"
                      aria-pressed={year === m.year}
                      onClick={() => onSelectYear(m.year)}
                    >
                      <span className="num">{m.label}</span>
                      <span style={{ fontWeight: 400, opacity: 0.85 }}>{m.note}</span>
                    </button>
                  ))}
                </div>
              </div>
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
                aria-label={`Horizontal dot plot showing ${year} housing burden across all 17 Philippine regions grouped by Luzon, Visayas, and Mindanao. Highest: ${highestRegion.name} at ${formatMetricValue('housingBurden', aggregate.max.value)}; regional average: ${formatMetricValue('housingBurden', aggregate.simpleMean)}; lowest: ${lowestRegion.name} at ${formatMetricValue('housingBurden', aggregate.min.value)}.`}
                style={{ display: 'block', width: '100%', height: 'auto', overflow: 'visible' }}
              >
                {ISLAND_LANES.map((lane, idx) => (
                  <g key={lane.group}>
                    <rect
                      x={plotLeft}
                      y={lane.y - 38}
                      width={plotRight - plotLeft}
                      height={76}
                      fill={idx % 2 === 0 ? '#FAF8F4' : '#F4F1EA'}
                    />
                    <line
                      x1={plotLeft}
                      y1={lane.y + 38}
                      x2={plotRight}
                      y2={lane.y + 38}
                      stroke="#D6CFC2"
                      strokeWidth={1}
                    />
                    <text
                      x={plotLeft - 12}
                      y={lane.y + 4}
                      textAnchor="end"
                      fontSize={13}
                      fontWeight={700}
                      fill="#333940"
                    >
                      {lane.countLabel}
                    </text>
                  </g>
                ))}

                {ticks.map((tick) => {
                  const tx = xScale(tick);
                  return (
                    <g key={tick}>
                      <line
                        x1={tx}
                        y1={margin.top}
                        x2={tx}
                        y2={axisY}
                        stroke="#E2DCD0"
                        strokeWidth={1}
                      />
                      <line
                        x1={tx}
                        y1={axisY}
                        x2={tx}
                        y2={axisY + 5}
                        stroke="#111315"
                        strokeWidth={1}
                      />
                      <text
                        x={tx}
                        y={axisY + 21}
                        textAnchor="middle"
                        fontSize={12.5}
                        fill="#333940"
                        className="tick-label"
                      >
                        {tick}
                      </text>
                    </g>
                  );
                })}

                <line
                  x1={plotLeft}
                  y1={axisY}
                  x2={plotLeft + 11}
                  y2={axisY}
                  stroke="#111315"
                  strokeWidth={1.25}
                />
                <path
                  d={`M ${plotLeft + 10} ${axisY + 5} L ${plotLeft + 15} ${axisY - 5} M ${plotLeft + 15} ${axisY + 5} L ${plotLeft + 20} ${axisY - 5}`}
                  stroke="#111315"
                  strokeWidth={1.4}
                  fill="none"
                />
                <line
                  x1={plotLeft + 20}
                  y1={axisY}
                  x2={plotRight}
                  y2={axisY}
                  stroke="#111315"
                  strokeWidth={1.25}
                />
                <text
                  x={plotLeft + 2}
                  y={axisY + 21}
                  textAnchor="start"
                  fontSize={12}
                  fill="#333940"
                  className="tick-label"
                >
                  0
                </text>
                <text
                  x={plotLeft + 15}
                  y={axisY + 21}
                  textAnchor="middle"
                  fontSize={12}
                  fill="#333940"
                  className="tick-label"
                >
                  //
                </text>
                <text
                  x={(plotLeft + plotRight) / 2}
                  y={svgHeight - 8}
                  textAnchor="middle"
                  fontSize={13}
                  fontWeight={600}
                  fill="#333940"
                >
                  Housing burden index (scale starts at {domainMin})
                </text>

                <line
                  x1={meanX}
                  y1={margin.top - 4}
                  x2={meanX}
                  y2={axisY}
                  stroke="#1D4E89"
                  strokeWidth={2}
                  strokeDasharray="5 3"
                />
                <text
                  x={meanX}
                  y={margin.top - 10}
                  textAnchor="middle"
                  fontSize={12.5}
                  fontWeight={700}
                  fill="#1D4E89"
                  className="data-num"
                >
                  Regional avg (17): {formatMetricValue('housingBurden', aggregate.simpleMean)}
                </text>

                {positionedDots.map((dot) => {
                  const isSelected = dot.regionId === selectedRegionId;
                  const isHovered = dot.regionId === hoveredId;
                  const isNcr = dot.regionId === 13;

                  const fill = isNcr ? '#B33A1A' : isSelected ? '#111315' : '#485059';
                  const radius = isSelected || isHovered ? 7.5 : isNcr ? 6.5 : 5.5;

                  return (
                    <g
                      key={dot.regionId}
                      ref={(el) => {
                        dotRefs.current[dot.regionId] = el;
                      }}
                      className="dot-btn-group"
                      role="button"
                      tabIndex={0}
                      aria-pressed={isSelected}
                      aria-label={`${dot.name}, ${dot.islandGroup}: housing burden ${formatMetricValue('housingBurden', dot.value)} in ${year}, rank ${dot.rank} of 17. Use arrow keys to move between dots, Enter to select, Escape to clear.`}
                      style={{ cursor: 'pointer' }}
                      onClick={() => onSelectRegion(dot.regionId)}
                      onMouseEnter={() => setHoveredId(dot.regionId)}
                      onMouseLeave={() => setHoveredId(null)}
                      onFocus={() => setHoveredId(dot.regionId)}
                      onBlur={() => setHoveredId(null)}
                      onKeyDown={handleDotKeyDown(dot)}
                    >
                      <circle cx={dot.cx} cy={dot.cy} r={16} fill="transparent" />
                      <circle
                        className="dot-focus-ring"
                        cx={dot.cx}
                        cy={dot.cy}
                        r={radius + 6.5}
                        fill="none"
                        stroke="transparent"
                        strokeWidth={2.5}
                      />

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

                      {isNcr ? (
                        <rect
                          x={dot.cx - radius}
                          y={dot.cy - radius}
                          width={radius * 2}
                          height={radius * 2}
                          transform={`rotate(45 ${dot.cx} ${dot.cy})`}
                          fill={isEstYear ? '#FFFDF9' : fill}
                          stroke={isEstYear ? fill : '#FFFDF9'}
                          strokeWidth={isEstYear ? 2.2 : 1.4}
                        />
                      ) : (
                        <circle
                          cx={dot.cx}
                          cy={dot.cy}
                          r={radius}
                          fill={isEstYear ? '#FFFDF9' : fill}
                          stroke={isEstYear ? fill : '#FFFDF9'}
                          strokeWidth={isEstYear ? 2.2 : 1.4}
                        />
                      )}
                    </g>
                  );
                })}

                {placedLabels.map((lbl) => {
                  const leaderEndY = lbl.labelY < lbl.dotY ? lbl.labelY + 3 : lbl.labelY - 11;
                  return (
                    <g key={`lbl-${lbl.regionId}`} style={{ pointerEvents: 'none' }}>
                      {lbl.needsLeader && (
                        <line
                          x1={lbl.dotX}
                          y1={lbl.dotY + (lbl.labelY < lbl.dotY ? -7 : 7)}
                          x2={lbl.labelX}
                          y2={leaderEndY}
                          stroke="#485059"
                          strokeWidth={1}
                        />
                      )}
                      <text
                        x={lbl.labelX}
                        y={lbl.labelY}
                        textAnchor={lbl.anchor}
                        fontSize={12.5}
                        fontWeight={lbl.bold ? 700 : 600}
                        fill="#111315"
                        className="data-num"
                        style={{
                          paintOrder: 'stroke',
                          stroke: '#FAF8F4',
                          strokeWidth: 4.5,
                          strokeLinejoin: 'round',
                        }}
                      >
                        {lbl.text}
                      </text>
                    </g>
                  );
                })}

                {hoveredDot && (() => {
                  const tipW = 198;
                  const tipH = 44;
                  const flipLeft = hoveredDot.cx + tipW + 18 > plotRight;
                  const tx = flipLeft ? hoveredDot.cx - tipW - 14 : hoveredDot.cx + 14;
                  const ty = Math.max(margin.top + 2, Math.min(axisY - tipH - 4, hoveredDot.cy - tipH / 2));
                  const diff = hoveredDot.value - aggregate.simpleMean;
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
                      <text x={tx + 8} y={ty + 17} fontSize={12} fontWeight={700} fill="#111315">
                        {hoveredDot.shortName} ({hoveredDot.islandGroup})
                      </text>
                      <text x={tx + 8} y={ty + 34} fontSize={11.5} fill="#333940" className="data-num">
                        {formatMetricValue('housingBurden', hoveredDot.value)} · #{hoveredDot.rank} ({formatSignedDeltaPts(diff)} vs avg)
                      </text>
                    </g>
                  );
                })()}
              </svg>
            </div>

            {inspectedRow && (
              <div className="chart-readout-strip" aria-live="polite">
                <div>
                  <strong>{formatRegionLabel(inspectedRow.region, 'full')}</strong>{' '}
                  <span style={{ color: 'var(--ink-muted)' }}>
                    · {inspectedRow.region.islandGroup}
                  </span>
                </div>
                <div className="num" style={{ display: 'flex', flexWrap: 'wrap', gap: '0.85rem' }}>
                  <span>
                    {year}: <strong>{formatMetricValue('housingBurden', inspectedRow.value)}</strong>
                  </span>
                  <span>
                    Rank #{inspectedRow.rank} of 17 (
                    {formatSignedDeltaPts(inspectedRow.diffFromMean)} vs. avg)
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
