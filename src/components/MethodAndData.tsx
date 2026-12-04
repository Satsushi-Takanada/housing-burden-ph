import { useState, type ReactNode } from 'react';
import { thesisConfig } from '../content/thesisConfig';
import { housingDataset } from '../lib/dataset';
import { phRegionsGeo } from '../lib/geoProject';

export function buildSiteCitation(): string {
  const buildDate = housingDataset.metadata.generatedAt.slice(0, 10);
  const year = buildDate.slice(0, 4);
  const origin =
    typeof window !== 'undefined' && window.location.origin
      ? window.location.origin
      : 'https://housing-burden-ph.vercel.app';
  return `${thesisConfig.meta.thesisTitle} (${year}). Interactive 2013–2023 regional panel compiled from Philippine Statistics Authority series (FIES, Regional Accounts, and Census of Population). Last updated ${buildDate}. ${origin}`;
}

export function MethodAndData(): ReactNode {
  const [copied, setCopied] = useState(false);
  const buildDate = housingDataset.metadata.generatedAt.slice(0, 10);
  const citation = buildSiteCitation();

  const handleCopy = async (): Promise<void> => {
    try {
      await navigator.clipboard.writeText(citation);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 2400);
    } catch {
      setCopied(false);
    }
  };

  return (
    <section id="method" className="content-section" aria-labelledby="method-heading">
      <div className="container">
        <div className="section-header-row">
          <div>
            <div className="section-kicker">Method and data</div>
            <h2 id="method-heading" className="section-title" tabIndex={-1}>
              Method, Data Sources &amp; Limitations
            </h2>
            <p className="section-lead">
              Active variable definitions, confirmed units, geographic boundary licensing, survey
              vs. estimated years, data limitations, and downloadable CSV files for the balanced
              2013–2023 panel (17 regions × 11 years = 187 observations per variable).
            </p>
          </div>
        </div>

        <div className="method-grid">
          <div className="method-card">
            <h3>Active Variables, Units &amp; Sources (2013–2023)</h3>
            <dl className="method-dl">
              <div>
                <dt>Housing Burden Index (2013–2023)</dt>
                <dd>
                  Regional housing burden index across all 17 Philippine regions (FIES region codes
                  1–17), derived from Philippine Statistics Authority (PSA) Family Income and
                  Expenditure Survey (FIES) series. Higher index values indicate heavier housing
                  burden.
                </dd>
              </div>
              <div>
                <dt>GRDP per Capita (2013–2023)</dt>
                <dd>
                  Regional economic output per person from PSA Regional Accounts in{' '}
                  <strong>Philippine pesos (₱) at current prices</strong> (n = 16 regions; Region I
                  excluded due to placeholder +1/year workbook entries).
                </dd>
              </div>
              <div>
                <dt>Real GRDP (2013–2023)</dt>
                <dd>
                  Total Gross Regional Domestic Product from PSA Regional Accounts in{' '}
                  <strong>Philippine pesos (₱) at constant 2018 prices</strong> (stored in thousand
                  pesos in the source workbook; e.g., 4,339,858,704 thousand pesos = ₱4.34 trillion).
                </dd>
              </div>
              <div>
                <dt>Total Population (2013–2023)</dt>
                <dd>
                  Projected mid-year regional population (persons), benchmarked to the 2015 and 2020
                  PSA Population Censuses within the 2013–2023 study window.
                </dd>
              </div>
              <div>
                <dt>Geographic Boundaries (Figure 2 Map)</dt>
                <dd>
                  Locally bundled simplified GeoJSON (<code>src/data/phRegions17.geo.json</code>)
                  from{' '}
                  <a
                    href={phRegionsGeo.metadata.sourceUrl}
                    target="_blank"
                    rel="noreferrer"
                  >
                    faeldon/philippines-json-maps (release 2023-4q)
                  </a>
                  , derived from NAMRIA &amp; PSA via{' '}
                  <a
                    href={phRegionsGeo.metadata.upstreamUrl}
                    target="_blank"
                    rel="noreferrer"
                  >
                    UN OCHA Philippines COD-AB
                  </a>
                  . <strong>License:</strong> {phRegionsGeo.metadata.license}. Mapped cleanly to all
                  17 pre-NIR FIES regions (excluding NIR).
                </dd>
              </div>
            </dl>
          </div>

          <div className="method-card">
            <h3>Survey Years, Study Scope &amp; Limitations</h3>
            <ul className="method-list">
              <li>
                <strong>Excluded variables &amp; period standardization:</strong> All views are
                standardized to the balanced <strong>2013–2023</strong> panel (187 observations per
                variable). Regional Inflation was omitted from the site and active exports because
                it was statistically insignificant in the study.
              </li>
              <li>
                <strong>Survey vs. estimated years:</strong> Within 2013–2023, FIES survey years are{' '}
                <strong>2015, 2018, and 2021</strong> (solid markers). Inter-survey years and{' '}
                <strong>2022–2023</strong> (identical across all 17 regions: e.g., NCR 174.43,
                average 108.60) are marked <code>est.</code> (hollow markers).
              </li>
              <li>
                <strong>Active 2013–2023 workbook flags:</strong> Ilocos GRDP per capita (+1/yr
                placeholder, 59,312–59,322) is excluded from GRDP per capita stats; Ilocos housing
                burden repeats 2018–2019 in 2020–2021 (93.43, 96.55); MIMAROPA records a 2014 spike
                (94.20 vs. 85.45 in 2013 and 83.10 in 2015); Caraga (86.68), MIMAROPA (83.94), and
                BARMM (77.91) repeat identical values across 2016–2017.
              </li>
              <li>
                <strong>Population interpolation &amp; NIR boundary caveat:</strong> Non-census years
                are linearly interpolated between 2015 and 2020 Census benchmarks. Population uses
                post-NIR 2024 boundaries, giving Western Visayas (−40.4%) and Central Visayas
                (−18.6%) smaller footprints than their pre-NIR Housing Burden and GRDP series.
              </li>
              <li>
                <strong>Regional averages &amp; correlation:</strong> All regional averages are
                unweighted simple means across all valid regions (n = 17; n = 16 for GRDP per
                capita). Pearson <em>r</em> is computed on raw values and measures linear
                association, not causation.
              </li>
            </ul>
          </div>
        </div>

        <div className="method-actions-row">
          <div className="method-download-box">
            <h3>Download Cleaned Data (2013–2023)</h3>
            <p style={{ fontSize: '0.92rem', color: 'var(--ink-secondary)', marginBottom: '0.75rem' }}>
              Compiled directly from <code>All Data for Housing Burden.xlsx</code> (last updated{' '}
              <span className="num">{buildDate}</span>) for the four active study variables.
            </p>
            <div style={{ display: 'flex', flexWrap: 'wrap', gap: '0.5rem' }}>
              <a
                href="/data/housing-burden-2013-2023.csv"
                download="housing-burden-2013-2023.csv"
                className="btn btn-sm"
              >
                Housing Burden CSV (2013–2023)
              </a>
              <a
                href="/data/panel-dataset-2013-2023.csv"
                download="panel-dataset-2013-2023.csv"
                className="btn btn-sm"
              >
                Full Panel CSV (2013–2023)
              </a>
              <a
                href="/data/housing-burden-cleaned.json"
                download="housing-burden-cleaned.json"
                className="btn btn-sm btn-subtle"
              >
                Structured JSON
              </a>
            </div>
          </div>

          <div className="method-cite-box">
            <div
              style={{
                display: 'flex',
                justifyContent: 'space-between',
                alignItems: 'center',
                gap: '0.5rem',
                marginBottom: '0.45rem',
              }}
            >
              <h3>Cite This Site</h3>
              <button type="button" className="btn btn-sm no-print" onClick={() => void handleCopy()}>
                {copied ? 'Copied' : 'Copy citation'}
              </button>
            </div>
            <p className="method-cite-text">{citation}</p>
            <span className="sr-only" role="status" aria-live="polite">
              {copied ? 'Citation copied to clipboard.' : ''}
            </span>
          </div>
        </div>
      </div>
    </section>
  );
}
