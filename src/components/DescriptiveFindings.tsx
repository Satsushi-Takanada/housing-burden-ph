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
  onJumpToCartogramDelta: (fromYear: BurdenYear, toYear: BurdenYear, regionId?: RegionId) => void;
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
  onJumpToCartogramDelta,
  onJumpToCompare,
  onJumpToScatter,
}: DescriptiveFindingsProps): ReactNode {
  const [visibleIds, setVisibleIds] = useState<ReadonlySet<string>>(() => new Set());
  const cardRefs = useRef<Record<string, HTMLElement | null>>({});

  const findings = useMemo<ComputedFinding[]>(() => {
    const agg09 = getBurdenAggregate(2009, false);
    const agg18 = getBurdenAggregate(2018, false);
    const agg21 = getBurdenAggregate(2021, false);
    const agg22 = getBurdenAggregate(2022, false);
    const agg23 = getBurdenAggregate(2023, false);
    const agg23NoNcr = getBurdenAggregate(2023, true);

    const ncr09 = getBurdenValue(13, 2009);
    const ncr21 = getBurdenValue(13, 2021);
    const ncr23 = getBurdenValue(13, 2023);
    const barmm23 = getBurdenValue(15, 2023);
    const socc09 = getBurdenValue(12, 2009);
    const ratio09 = ncr09 / socc09;
    const ratio23 = ncr23 / barmm23;
    const ncrMeanLift23 = agg23.simpleMean - agg23NoNcr.simpleMean;

    const meanPct09To23 = ((agg23.simpleMean - agg09.simpleMean) / agg09.simpleMean) * 100;
    const caraga09 = getBurdenValue(16, 2009);
    const caraga21 = getBurdenValue(16, 2021);
    const caraga23 = getBurdenValue(16, 2023);
    const caragaPct = ((caraga23 - caraga09) / caraga09) * 100;

    const evis09 = getBurdenValue(8, 2009);
    const evis23 = getBurdenValue(8, 2023);
    const evisPct = ((evis23 - evis09) / evis09) * 100;

    const car09 = getBurdenValue(14, 2009);
    const car23 = getBurdenValue(14, 2023);
    const carPct = ((car23 - car09) / car09) * 100;

    const surgePts = agg21.simpleMean - agg18.simpleMean;
    const surgePct = (surgePts / agg18.simpleMean) * 100;
    const pullbackPts = agg22.simpleMean - agg21.simpleMean;
    const rising18To21Count = housingDataset.regions.filter(
      (r) => getBurdenValue(r.id, 2021) > getBurdenValue(r.id, 2018)
    ).length;

    const corrReal = housingDataset.correlations.pooled.find((c) => c.metric === 'realGrdp')!;
    const corrPc = housingDataset.correlations.pooled.find((c) => c.metric === 'grdpPerCapita')!;
    const corrInf = housingDataset.correlations.pooled.find((c) => c.metric === 'inflation')!;
    const corrPop = housingDataset.correlations.pooled.find((c) => c.metric === 'population')!;

    return [
      {
        id: 'finding-1',
        number: 'FINDING 01',
        metricBadge: `Gap: ${ratio09.toFixed(2)}× → ${ratio23.toFixed(2)}×`,
        headline: 'Metro Manila remained highest every year, while the gap narrowed',
        body: `NCR ranked #1 in housing burden in every single year—starting at ${formatMetricValue('housingBurden', ncr09)} in 2009, reaching a high of ${formatMetricValue('housingBurden', ncr21)} in 2021, and standing at ${formatMetricValue('housingBurden', ncr23)} in 2022–2023. Even so, the gap between the highest and lowest regions narrowed from ${ratio09.toFixed(2)}× in 2009 (NCR vs. SOCCSKSARGEN at ${formatMetricValue('housingBurden', socc09)}) to ${ratio23.toFixed(2)}× in 2023 (NCR vs. BARMM at ${formatMetricValue('housingBurden', barmm23)}). Because NCR is much higher than other regions, including it raises the 2023 regional average by +${ncrMeanLift23.toFixed(2)} points (${formatMetricValue('housingBurden', agg23NoNcr.simpleMean)} to ${formatMetricValue('housingBurden', agg23.simpleMean)}).`,
        actionLabel: 'View NCR on Map',
        onAction: () => {
          onJumpToCartogramDelta(2009, 2023, 13);
          document.getElementById('figure-2')?.scrollIntoView({ behavior: 'smooth' });
        },
      },
      {
        id: 'finding-2',
        number: 'FINDING 02',
        metricBadge: `Caraga ${formatSignedDeltaPct(caragaPct)} · CAR ${formatSignedDeltaPct(carPct)}`,
        headline: 'Regions moved in very different directions from 2009 to 2023',
        body: `Across all 17 regions, average housing burden increased by ${formatSignedDeltaPct(meanPct09To23)} (${formatMetricValue('housingBurden', agg09.simpleMean)} to ${formatMetricValue('housingBurden', agg23.simpleMean)}), but regional paths differed sharply. Caraga experienced the largest increase (${formatMetricValue('housingBurden', caraga09)} to ${formatMetricValue('housingBurden', caraga23)}, ${formatSignedDeltaPct(caragaPct)}, peaking at ${formatMetricValue('housingBurden', caraga21)} in 2021), followed by Eastern Visayas (${formatMetricValue('housingBurden', evis09)} to ${formatMetricValue('housingBurden', evis23)}, ${formatSignedDeltaPct(evisPct)}). In contrast, CAR posted the largest decrease (${formatMetricValue('housingBurden', car09)} to ${formatMetricValue('housingBurden', car23)}, ${formatSignedDeltaPct(carPct)}), dropping from 2nd highest in 2009 to 5th in 2023.`,
        actionLabel: 'Compare NCR · Caraga · CAR',
        onAction: () => {
          onJumpToCompare([13, 16, 14], 'housingBurden');
          document.getElementById('figure-4')?.scrollIntoView({ behavior: 'smooth' });
        },
      },
      {
        id: 'finding-3',
        number: 'FINDING 03',
        metricBadge: `2018→21 Avg: +${surgePts.toFixed(2)} pts (${formatSignedDeltaPct(surgePct)})`,
        headline: 'Housing burden jumped nationwide between 2018 and 2021, then eased in 2022',
        body: `After staying relatively steady between 94 and 99 from 2009 to 2018 (dipping to ${formatMetricValue('housingBurden', agg18.simpleMean)} in 2018), the 17-region average climbed by +${surgePts.toFixed(2)} points (${formatSignedDeltaPct(surgePct)}) to its peak of ${formatMetricValue('housingBurden', agg21.simpleMean)} in 2021, with ${rising18To21Count} out of 17 regions increasing. In 2022, the average eased by ${pullbackPts.toFixed(2)} points to ${formatMetricValue('housingBurden', agg22.simpleMean)}.`,
        actionLabel: 'See 2018 → 2021 Map',
        onAction: () => {
          onJumpToCartogramDelta(2018, 2021, 16);
          document.getElementById('figure-2')?.scrollIntoView({ behavior: 'smooth' });
        },
      },
      {
        id: 'finding-4',
        number: 'FINDING 04',
        metricBadge: `Real GRDP r = ${formatCorrelationR(corrReal.rAllValid)} (${formatCorrelationR(corrReal.rExclNcr)} w/o NCR)`,
        headline: 'Regions with larger economies tend to have higher housing burden',
        body: `From 2013 to 2023, housing burden shows a strong positive correlation with both Real GRDP (r = ${formatCorrelationR(corrReal.rAllValid)}) and GRDP per capita (r = ${formatCorrelationR(corrPc.rAllValid)}). Removing NCR lowers both numbers—to r = ${formatCorrelationR(corrReal.rExclNcr)} for Real GRDP and r = ${formatCorrelationR(corrPc.rExclNcr)} for GRDP per capita—showing that Metro Manila has a major effect, though a clear positive link still remains across the rest of the country.`,
        actionLabel: 'View Real GRDP Chart',
        onAction: () => {
          onJumpToScatter('realGrdp');
          document.getElementById('figure-5')?.scrollIntoView({ behavior: 'smooth' });
        },
      },
      {
        id: 'finding-5',
        number: 'FINDING 05',
        metricBadge: `Inflation r = ${formatCorrelationR(corrInf.rAllValid)} (${formatCorrelationR(corrInf.rExclNcr)} w/o NCR)`,
        headline: 'Same-year regional inflation shows almost no direct link to housing burden',
        body: `Across 2013–2023, the overall correlation between annual regional inflation and housing burden is close to zero: r = ${formatCorrelationR(corrInf.rAllValid)} across all 17 regions and r = ${formatCorrelationR(corrInf.rExclNcr)} without NCR. This weak same-year link holds across both low-inflation years (2015) and high-inflation years (2018 and 2022–2023).`,
        actionLabel: 'View Inflation Chart',
        onAction: () => {
          onJumpToScatter('inflation');
          document.getElementById('figure-5')?.scrollIntoView({ behavior: 'smooth' });
        },
      },
      {
        id: 'finding-6',
        number: 'FINDING 06',
        metricBadge: `Population r = ${formatCorrelationR(corrPop.rAllValid)} (${formatCorrelationR(corrPop.rExclNcr)} w/o NCR)`,
        headline: 'More populated regions generally report higher housing burden',
        body: `Total regional population has a moderate-to-strong positive correlation with housing burden from 2013 to 2023: r = ${formatCorrelationR(corrPop.rAllValid)} across all 17 regions, and r = ${formatCorrelationR(corrPop.rExclNcr)} when excluding NCR.`,
        actionLabel: 'View Population Chart',
        onAction: () => {
          onJumpToScatter('population');
          document.getElementById('figure-5')?.scrollIntoView({ behavior: 'smooth' });
        },
      },
    ];
  }, [onJumpToCartogramDelta, onJumpToCompare, onJumpToScatter]);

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
            <div className="section-kicker">Key Takeaways</div>
            <h2 id="findings-heading" className="section-title">
              Six Key Findings from the Data
            </h2>
            <p className="section-lead">
              Main regional trends calculated directly from the thesis dataset (2009–2023).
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
