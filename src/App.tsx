import { useCallback, useEffect, useRef, useState, type ReactNode } from 'react';
import { CompareView } from './components/CompareView';
import { DescriptiveFindings } from './components/DescriptiveFindings';
import { HeroGapLedger } from './components/HeroGapLedger';
import { Masthead } from './components/Masthead';
import { buildSiteCitation, MethodAndData } from './components/MethodAndData';
import { RegionExplorer } from './components/RegionExplorer';
import { RelationshipScatterView } from './components/RelationshipScatterView';
import { SchematicCartogram } from './components/SchematicCartogram';
import { thesisConfig } from './content/thesisConfig';
import { getRegionMeta, housingDataset } from './lib/dataset';
import { formatRegionLabel } from './lib/dataSelectors';
import { useAppRouter, type SectionId } from './lib/router';
import type { RegionId } from './types/data';

export function App(): ReactNode {
  const { state, updateState } = useAppRouter();
  const [highlightedFigure, setHighlightedFigure] = useState<string | null>(null);
  const [footerCopied, setFooterCopied] = useState(false);
  const [liveAnnouncement, setLiveAnnouncement] = useState('');
  const highlightTimerRef = useRef<number | null>(null);
  const mountedRef = useRef(false);

  useEffect(() => {
    if (!mountedRef.current) {
      mountedRef.current = true;
      return;
    }
    const region = getRegionMeta(state.regionId);
    setLiveAnnouncement(
      `Updated view: ${formatRegionLabel(region, 'full')}, year ${state.year}, ${
        state.excludeNcr ? 'Without NCR (16 regions)' : 'All 17 regions'
      }.`
    );
  }, [state.regionId, state.year, state.excludeNcr]);

  useEffect(() => {
    return () => {
      if (highlightTimerRef.current !== null) {
        window.clearTimeout(highlightTimerRef.current);
      }
    };
  }, []);

  const scrollAndHighlight = useCallback((sectionId: SectionId, figureId: string) => {
    setHighlightedFigure(figureId);
    if (highlightTimerRef.current !== null) {
      window.clearTimeout(highlightTimerRef.current);
    }
    highlightTimerRef.current = window.setTimeout(() => {
      setHighlightedFigure(null);
    }, 2000);

    window.requestAnimationFrame(() => {
      const target = document.getElementById(figureId) ?? document.getElementById(sectionId);
      if (target) {
        const prefersReduced = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
        target.scrollIntoView({
          behavior: prefersReduced ? 'auto' : 'smooth',
          block: 'start',
        });
        const heading =
          target.querySelector<HTMLElement>('h2, h1') ??
          document.getElementById(sectionId)?.querySelector<HTMLElement>('h2, h1');
        if (heading) {
          if (!heading.hasAttribute('tabindex')) heading.setAttribute('tabindex', '-1');
          heading.focus({ preventScroll: true });
        }
      }
    });
  }, []);

  const handleOpenInExplorer = useCallback(
    (regionId: RegionId) => {
      updateState({ section: 'explorer', regionId });
      scrollAndHighlight('explorer', 'figure-3');
    },
    [updateState, scrollAndHighlight]
  );

  const handleCopyFooterCitation = async (): Promise<void> => {
    try {
      await navigator.clipboard.writeText(buildSiteCitation());
      setFooterCopied(true);
      window.setTimeout(() => setFooterCopied(false), 2400);
    } catch {
      setFooterCopied(false);
    }
  };

  const lastUpdated = housingDataset.metadata.generatedAt.slice(0, 10);

  return (
    <div style={{ minHeight: '100vh', display: 'flex', flexDirection: 'column' }}>
      <Masthead
        state={state}
        onSelectSection={(section) => updateState({ section })}
        onToggleNcr={(excludeNcr) => updateState({ excludeNcr })}
      />

      <main id="main-content" tabIndex={-1} style={{ flex: 1 }}>
        <div className="sr-only" role="status" aria-live="polite" aria-atomic="true">
          {liveAnnouncement}
        </div>
        {/* 1. Overview */}
        <HeroGapLedger
          year={state.year}
          selectedRegionId={state.regionId}
          excludeNcr={state.excludeNcr}
          highlighted={highlightedFigure === 'figure-1'}
          onSelectYear={(year) => updateState({ year })}
          onSelectRegion={(regionId) => updateState({ regionId })}
        />

        {/* 2. Findings */}
        <DescriptiveFindings
          onJumpToMapLevel={(year, regionId) => {
            updateState({
              section: 'map',
              cartogramMode: 'level',
              year,
              regionId,
            });
            scrollAndHighlight('map', 'figure-2');
          }}
          onJumpToCartogramDelta={(deltaFrom, deltaTo, regionId) => {
            updateState({
              section: 'map',
              cartogramMode: 'delta',
              deltaFrom,
              deltaTo,
              ...(regionId ? { regionId } : {}),
            });
            scrollAndHighlight('map', 'figure-2');
          }}
          onJumpToCompare={(compareRegions, metric) => {
            updateState({ section: 'compare', compareRegions, metric });
            scrollAndHighlight('compare', 'figure-4');
          }}
          onJumpToScatter={(scatterCovariate) => {
            updateState({ section: 'relationships', scatterCovariate });
            scrollAndHighlight('relationships', 'figure-5');
          }}
        />

        {/* 3. Map */}
        <SchematicCartogram
          year={state.year}
          selectedRegionId={state.regionId}
          excludeNcr={state.excludeNcr}
          mode={state.cartogramMode}
          deltaFrom={state.deltaFrom}
          deltaTo={state.deltaTo}
          deltaUnit={state.deltaUnit}
          highlighted={highlightedFigure === 'figure-2'}
          onSelectYear={(year, replace) => updateState({ year }, { replace })}
          onSelectRegion={(regionId) => updateState({ regionId })}
          onChangeMode={(cartogramMode) => updateState({ cartogramMode })}
          onChangeDeltaSpan={(deltaFrom, deltaTo) => updateState({ deltaFrom, deltaTo })}
          onChangeDeltaUnit={(deltaUnit) => updateState({ deltaUnit })}
          onOpenInExplorer={handleOpenInExplorer}
        />

        {/* 4. Explorer */}
        <RegionExplorer
          regionId={state.regionId}
          year={state.year}
          excludeNcr={state.excludeNcr}
          highlighted={highlightedFigure === 'figure-3'}
          onSelectRegion={(regionId) => updateState({ regionId })}
          onSelectYear={(year) => updateState({ year })}
        />

        {/* 5. Compare */}
        <CompareView
          compareRegions={state.compareRegions}
          metric={state.metric}
          excludeNcr={state.excludeNcr}
          highlighted={highlightedFigure === 'figure-4'}
          onChangeCompareRegions={(compareRegions) => updateState({ compareRegions })}
          onChangeMetric={(metric) => updateState({ metric })}
        />

        {/* 6. Relationships */}
        <RelationshipScatterView
          covariate={state.scatterCovariate}
          scale={state.scatterScale}
          scope={state.scatterScope}
          selectedRegionId={state.regionId}
          activeGlobalYear={state.year}
          excludeNcr={state.excludeNcr}
          highlighted={highlightedFigure === 'figure-5'}
          onChangeCovariate={(scatterCovariate) => updateState({ scatterCovariate })}
          onChangeScale={(scatterScale) => updateState({ scatterScale })}
          onChangeScope={(scatterScope) => updateState({ scatterScope })}
          onSelectRegion={(regionId) => updateState({ regionId })}
        />

        {/* 7. Method and Data */}
        <MethodAndData />
      </main>

      <footer className="site-footer">
        <div className="container site-footer-inner">
          <div>
            <strong>{thesisConfig.meta.thesisTitle}</strong>
            <div style={{ marginTop: '0.2rem', color: 'var(--ink-muted)' }}>
              Data sources: Philippine Statistics Authority (FIES, Regional Accounts, CPI, Census
              of Population) via <code>All Data for Housing Burden.xlsx</code>.
            </div>
          </div>
          <div style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: '0.75rem' }}>
            <span className="num" style={{ color: 'var(--ink-muted)' }}>
              Last updated: {lastUpdated}
            </span>
            <button
              type="button"
              className="btn btn-sm no-print"
              onClick={() => void handleCopyFooterCitation()}
            >
              {footerCopied ? 'Citation copied' : 'Copy citation'}
            </button>
            <span className="sr-only" role="status" aria-live="polite">
              {footerCopied ? 'Site citation copied to clipboard.' : ''}
            </span>
          </div>
        </div>
      </footer>
    </div>
  );
}
