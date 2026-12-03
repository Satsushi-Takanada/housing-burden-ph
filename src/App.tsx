import type { ReactNode } from 'react';
import { CompareView } from './components/CompareView';
import { DescriptiveFindings } from './components/DescriptiveFindings';
import { HeroGapLedger } from './components/HeroGapLedger';
import { Masthead } from './components/Masthead';
import { RegionExplorer } from './components/RegionExplorer';
import { RelationshipScatterView } from './components/RelationshipScatterView';
import { SchematicCartogram } from './components/SchematicCartogram';
import { thesisConfig } from './content/thesisConfig';
import { useAppRouter } from './lib/router';

export function App(): ReactNode {
  const { state, updateState } = useAppRouter();

  return (
    <div style={{ minHeight: '100vh', display: 'flex', flexDirection: 'column' }}>
      <Masthead
        state={state}
        onToggleNcr={(excludeNcr) => updateState({ excludeNcr })}
      />

      <main id="main-content" tabIndex={-1} style={{ flex: 1 }}>
        <HeroGapLedger
          year={state.year}
          selectedRegionId={state.regionId}
          excludeNcr={state.excludeNcr}
          onSelectYear={(year) => updateState({ year })}
          onSelectRegion={(regionId) => updateState({ regionId })}
        />

        <SchematicCartogram
          year={state.year}
          selectedRegionId={state.regionId}
          excludeNcr={state.excludeNcr}
          mode={state.cartogramMode}
          deltaFrom={state.deltaFrom}
          deltaTo={state.deltaTo}
          deltaUnit={state.deltaUnit}
          onSelectYear={(year) => updateState({ year })}
          onSelectRegion={(regionId) => updateState({ regionId })}
          onChangeMode={(cartogramMode) => updateState({ cartogramMode })}
          onChangeDeltaSpan={(deltaFrom, deltaTo) =>
            updateState({ deltaFrom, deltaTo })
          }
          onChangeDeltaUnit={(deltaUnit) => updateState({ deltaUnit })}
        />

        <RegionExplorer
          regionId={state.regionId}
          year={state.year}
          excludeNcr={state.excludeNcr}
          onSelectRegion={(regionId) => updateState({ regionId })}
          onSelectYear={(year) => updateState({ year })}
        />

        <CompareView
          compareRegions={state.compareRegions}
          metric={state.metric}
          excludeNcr={state.excludeNcr}
          onChangeCompareRegions={(compareRegions) => updateState({ compareRegions })}
          onChangeMetric={(metric) => updateState({ metric })}
        />

        <RelationshipScatterView
          covariate={state.scatterCovariate}
          selectedRegionId={state.regionId}
          activeGlobalYear={state.year}
          excludeNcr={state.excludeNcr}
          onChangeCovariate={(scatterCovariate) => updateState({ scatterCovariate })}
          onSelectRegion={(regionId) => updateState({ regionId })}
        />

        <DescriptiveFindings
          onJumpToCartogramDelta={(deltaFrom, deltaTo, regionId) =>
            updateState({
              cartogramMode: 'delta',
              deltaFrom,
              deltaTo,
              ...(regionId ? { regionId } : {}),
            })
          }
          onJumpToCompare={(compareRegions, metric) =>
            updateState({ compareRegions, metric })
          }
          onJumpToScatter={(scatterCovariate) => updateState({ scatterCovariate })}
        />
      </main>

      <footer className="site-footer">
        <div className="container site-footer-inner">
          <div>
            <strong>{thesisConfig.meta.thesisTitle}</strong>
          </div>
          <div className="mono">
            17 Philippine Regions · 2009–2023
          </div>
        </div>
      </footer>
    </div>
  );
}
