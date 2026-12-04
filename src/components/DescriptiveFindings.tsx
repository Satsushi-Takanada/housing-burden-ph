import { useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { housingDataset } from '../lib/dataset';
import {
  formatCorrelationR,
  formatMetricValue,
  formatSignedDeltaPct,
  getBurdenAggregate,
  getBurdenValue,
} from '../lib/dataSelectors';
import type { BurdenYear, MetricKey, RegionId } from '../types/data';

interface DescriptiveFindingsProps {
  onJumpToMapLevel: (year: BurdenYear, regionId: RegionId) => void;
  onJumpToMapDelta: (fromYear: BurdenYear, toYear: BurdenYear, regionId?: RegionId) => void;
  onJumpToCompare: (regions: RegionId[], metric: MetricKey) => void;
  onJumpToScatter: (covariate: Exclude<MetricKey, 'housingBurden'>) => void;
}

interface ComputedFinding {
  id: string;
  number: string;
  metricBadge: string;
  headline: string;
  body: string;
  actionLabel: string;
  onAction: () => void;
}

export function DescriptiveFindings({
  onJumpToMapLevel,
  onJumpToMapDelta,
  onJumpToCompare,
  onJumpToScatter,
}: DescriptiveFindingsProps): ReactNode {
  const [visibleIds, setVisibleIds] = useState<ReadonlySet<string>>(() => new Set());
  const cardRefs = useRef<Record<string, HTMLElement | null>>({});

  const findings = useMemo<ComputedFinding[]>(() => {
    const agg13 = getBurdenAggregate(2013);
    const agg18 = getBurdenAggregate(2018);
    const agg21 = getBurdenAggregate(2021);
    const agg22 = getBurdenAggregate(2022);
    const agg23 = getBurdenAggregate(2023);

    const ncr13 = getBurdenValue(13, 2013);
    const ncr21 = getBurdenValue(13, 2021);
    const ncr23 = getBurdenValue(13, 2023);
    const cag13 = getBurdenValue(2, 2013);
    const cag23 = getBurdenValue(2, 2023);
    const barmm23 = getBurdenValue(15, 2023);
    const ratio13 = ncr13 / cag13;
    const ratio23 = ncr23 / barmm23;

    const meanPct13To23 = ((agg23.simpleMean - agg13.simpleMean) / agg13.simpleMean) * 100;
    const cagPct = ((cag23 - cag13) / cag13) * 100;

    const caraga13 = getBurdenValue(16, 2013);
    const caraga21 = getBurdenValue(16, 2021);
    const caraga23 = getBurdenValue(16, 2023);
    const caragaPct = ((caraga23 - caraga13) / caraga13) * 100;

    const car13 = getBurdenValue(14, 2013);
    const car23 = getBurdenValue(14, 2023);
    const carPct = ((car23 - car13) / car13) * 100;

    const surgePts = agg21.simpleMean - agg18.simpleMean;
    const surgePct = (surgePts / agg18.simpleMean) * 100;
    const pullbackPts = agg22.simpleMean - agg21.simpleMean;
    const rising18To21Count = housingDataset.regions.filter(
      (r) => getBurdenValue(r.id, 2021) > getBurdenValue(r.id, 2018)
    ).length;

    const corrReal = housingDataset.correlations.pooled.find((c) => c.metric === 'realGrdp')!;
    const corrPc = housingDataset.correlations.pooled.find((c) => c.metric === 'grdpPerCapita')!;
    const corrPop = housingDataset.correlations.pooled.find((c) => c.metric === 'population')!;

    return [
      {
        id: 'finding-1',
        number: 'Finding 1',
        metricBadge: `Ratio: ${ratio13.toFixed(2)}× → ${ratio23.toFixed(2)}×`,
        headline: 'NCR led every year from 2013 to 2023 while the regional ratio narrowed',
        body: `NCR ranked first in housing burden every year from 2013 to 2023. Its index stood at ${formatMetricValue('housingBurden', ncr13)} in 2013 and reached ${formatMetricValue('housingBurden', ncr21)} in 2021 before settling at ${formatMetricValue('housingBurden', ncr23)} in 2022 and 2023. Over the 11-year study window, the ratio between the highest and lowest regions narrowed from ${ratio13.toFixed(2)} times in 2013 (NCR vs. Cagayan Valley at ${formatMetricValue('housingBurden', cag13)}) to ${ratio23.toFixed(2)} times in 2023 (NCR vs. BARMM at ${formatMetricValue('housingBurden', barmm23)}).`,
        actionLabel: 'View NCR on Map',
        onAction: () => {
          onJumpToMapLevel(2023, 13);
        },
      },
      {
        id: 'finding-2',
        number: 'Finding 2',
        metricBadge: `Cagayan Valley ${formatSignedDeltaPct(cagPct)} · CAR ${formatSignedDeltaPct(carPct)}`,
        headline: 'Regional changes diverged widely between 2013 and 2023',
        body: `The 17-region simple average increased by ${formatSignedDeltaPct(meanPct13To23)} (${formatMetricValue('housingBurden', agg13.simpleMean)} to ${formatMetricValue('housingBurden', agg23.simpleMean)}) from 2013 to 2023. Cagayan Valley posted the largest increase (${formatMetricValue('housingBurden', cag13)} to ${formatMetricValue('housingBurden', cag23)}, ${formatSignedDeltaPct(cagPct)}), followed by Caraga (${formatMetricValue('housingBurden', caraga13)} to ${formatMetricValue('housingBurden', caraga23)}, ${formatSignedDeltaPct(caragaPct)}, peaking at ${formatMetricValue('housingBurden', caraga21)} in 2021). CAR recorded the largest decrease (${formatMetricValue('housingBurden', car13)} to ${formatMetricValue('housingBurden', car23)}, ${formatSignedDeltaPct(carPct)}).`,
        actionLabel: 'Compare NCR · Cagayan Valley · CAR',
        onAction: () => {
          onJumpToCompare([13, 2, 14], 'housingBurden');
        },
      },
      {
        id: 'finding-3',
        number: 'Finding 3',
        metricBadge: `2018→21 Avg: +${surgePts.toFixed(2)} pts (${formatSignedDeltaPct(surgePct)})`,
        headline: 'All 17 regions rose between 2018 and 2021, then eased in 2022',
        body: `From its 2018 trough of ${formatMetricValue('housingBurden', agg18.simpleMean)}, the 17-region average climbed by +${surgePts.toFixed(2)} points (${formatSignedDeltaPct(surgePct)}) to a peak of ${formatMetricValue('housingBurden', agg21.simpleMean)} in 2021 as ${rising18To21Count} out of 17 regions increased. In 2022, the regional average eased by ${pullbackPts.toFixed(2)} points to ${formatMetricValue('housingBurden', agg22.simpleMean)} and remained unchanged in 2023.`,
        actionLabel: 'See 2018 → 2021 Map',
        onAction: () => {
          onJumpToMapDelta(2018, 2021, 16);
        },
      },
      {
        id: 'finding-4',
        number: 'Finding 4',
        metricBadge: `Real GRDP r = ${formatCorrelationR(corrReal.r)} · GRDPpc r = ${formatCorrelationR(corrPc.r)}`,
        headline: 'Larger regional economies strongly correlate with higher housing burden',
        body: `Across the 2013–2023 balanced panel, housing burden shows a strong positive correlation with Real GRDP (r = ${formatCorrelationR(corrReal.r)}, n = ${corrReal.n}) and GRDP per capita (r = ${formatCorrelationR(corrPc.r)}, n = ${corrPc.n} excluding Region I placeholder entries). Correlation measures linear association rather than causation.`,
        actionLabel: 'View Real GRDP Chart',
        onAction: () => {
          onJumpToScatter('realGrdp');
        },
      },
      {
        id: 'finding-5',
        number: 'Finding 5',
        metricBadge: `Population r = ${formatCorrelationR(corrPop.r)} (n = ${corrPop.n})`,
        headline: 'More populated regions tend to have higher housing burden',
        body: `Total regional population shows a positive linear correlation with housing burden from 2013 to 2023 (r = ${formatCorrelationR(corrPop.r)}, n = ${corrPop.n}). Note that non-census years are linearly interpolated and population reflects post-NIR 2024 boundaries for Western Visayas and Central Visayas.`,
        actionLabel: 'View Population Chart',
        onAction: () => {
          onJumpToScatter('population');
        },
      },
    ];
  }, [onJumpToMapLevel, onJumpToMapDelta, onJumpToCompare, onJumpToScatter]);

  useEffect(() => {
    const prefersReduced =
      typeof window !== 'undefined' &&
      window.matchMedia('(prefers-reduced-motion: reduce)').matches;

    if (prefersReduced || typeof IntersectionObserver === 'undefined') {
      setVisibleIds(new Set(findings.map((f) => f.id)));
      return;
    }

    const observer = new IntersectionObserver(
      (entries) => {
        setVisibleIds((prev) => {
          let changed = false;
          const next = new Set(prev);
          for (const entry of entries) {
            const fid = entry.target.getAttribute('data-finding-id');
            if (entry.isIntersecting && fid && !next.has(fid)) {
              next.add(fid);
              changed = true;
            }
          }
          return changed ? next : prev;
        });
      },
      { threshold: 0.12, rootMargin: '0px 0px -30px 0px' }
    );

    for (const f of findings) {
      const el = cardRefs.current[f.id];
      if (el) observer.observe(el);
    }

    return () => observer.disconnect();
  }, [findings]);

  return (
    <section id="findings" className="content-section" aria-labelledby="findings-heading">
      <div className="container">
        <div className="section-header-row">
          <div>
            <div className="section-kicker">Key takeaways</div>
            <h2 id="findings-heading" className="section-title" tabIndex={-1}>
              Five Key Findings from the 2013–2023 Panel
            </h2>
            <p className="section-lead">
              Main regional trends calculated directly from the balanced 2013–2023 dataset (17
              regions × 11 years = 187 observations per variable).
            </p>
          </div>
        </div>

        <div className="findings-list">
          {findings.map((finding) => {
            const isVisible = visibleIds.has(finding.id);
            return (
              <article
                key={finding.id}
                ref={(el) => {
                  cardRefs.current[finding.id] = el;
                }}
                data-finding-id={finding.id}
                className={`finding-plate${isVisible ? ' is-visible' : ''}`}
              >
                <div>
                  <div className="finding-num-row">
                    <span className="finding-num">{finding.number}</span>
                    <span className="finding-metric-pill">{finding.metricBadge}</span>
                  </div>
                  <h3 className="finding-headline" style={{ marginTop: '0.45rem' }}>
                    {finding.headline}
                  </h3>
                  <p className="finding-body" style={{ marginTop: '0.55rem' }}>
                    {finding.body}
                  </p>
                </div>

                <div className="no-print" style={{ paddingTop: '0.25rem' }}>
                  <button
                    type="button"
                    className="btn btn-sm btn-subtle"
                    onClick={finding.onAction}
                  >
                    {finding.actionLabel} →
                  </button>
                </div>
              </article>
            );
          })}
        </div>
      </div>
    </section>
  );
}
