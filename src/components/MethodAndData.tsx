import { useState, type ReactNode } from 'react';
import { thesisConfig } from '../content/thesisConfig';
import { housingDataset } from '../lib/dataset';

export function buildSiteCitation(): string {
  const buildDate = housingDataset.metadata.generatedAt.slice(0, 10);
  const year = buildDate.slice(0, 4);
  const origin =
    typeof window !== 'undefined' && window.location.origin
      ? window.location.origin
      : 'https://housing-burden-ph.vercel.app';
  return `${thesisConfig.meta.thesisTitle} (${year}). Interactive regional dataset compiled from Philippine Statistics Authority series (FIES, Regional Accounts, CPI, and Census of Population). Last updated ${buildDate}. ${origin}`;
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
              Method and Data Sources
            </h2>
            <p className="section-lead">
              Definitions, original statistical sources, confirmed units, survey vs. estimated
              years, key limitations, and downloadable CSV files.
            </p>
          </div>
        </div>

        <div className="method-grid">
          <div className="method-card">
            <h3>Indicators, Units, and Sources</h3>
            <dl className="method-dl">
              <div>
                <dt>Housing Burden Index (2009–2023)</dt>
                <dd>
                  Regional housing burden index across all 17 Philippine regions (FIES region codes
                  1–17), derived from Philippine Statistics Authority (PSA) Family Income and
                  Expenditure Survey (FIES) series. Higher index values indicate heavier housing
                  burden relative to other regions.
                </dd>
              </div>
              <div>
                <dt>Real GRDP (2013–2023)</dt>
                <dd>
                  Gross Regional Domestic Product from PSA Regional Accounts in{' '}
                  <strong>Philippine pesos (₱) at constant 2018 prices</strong> (stored in thousand
                  pesos in the source workbook; e.g., 4,339,858,704 thousand pesos = ₱4.34 trillion).
                </dd>
              </div>
              <div>
                <dt>GRDP per Capita (2013–2023)</dt>
                <dd>
                  Regional output per person from PSA Regional Accounts in{' '}
                  <strong>Philippine pesos (₱) at current prices</strong>.
                </dd>
              </div>
              <div>
                <dt>Regional Inflation Rate (2013–2023)</dt>
                <dd>
                  Annual regional headline CPI inflation rate in percent (%), from PSA CPI series.
                  Includes NCR 2015 (−0.1%).
                </dd>
              </div>
              <div>
                <dt>Total Population (2013–2023)</dt>
                <dd>
                  Projected mid-year regional population (persons), benchmarked to the 2010, 2015,
                  2020, and 2024 PSA Population Censuses.
                </dd>
              </div>
            </dl>
          </div>

          <div className="method-card">
            <h3>Survey vs. Estimated Years &amp; Limitations</h3>
            <ul className="method-list">
              <li>
                <strong>Housing burden survey years:</strong> 2009, 2012, 2015, 2018, and 2021
                (solid markers). Inter-survey years (2010–2011, 2013–2014, 2016–2017, 2019–2020)
                are estimated between surveys (hollow markers, marked <code>est.</code> in tables).
              </li>
              <li>
                <strong>2022–2023 values:</strong> Housing burden values for 2022 and 2023 are
                identical across all 17 regions (e.g., NCR 174.43; 17-region average 108.60) and
                are marked <code>est.</code> pending confirmation of whether 2023 was carried
                forward.
              </li>
              <li>
                <strong>Population interpolation &amp; boundaries:</strong> Non-census years are
                linearly interpolated between 2010, 2015, 2020, and 2024 Censuses. Population uses
                post-NIR 2024 Census boundaries, giving Western Visayas and Central Visayas smaller
                population footprints than their pre-NIR GRDP and housing burden series.
              </li>
              <li>
                <strong>Ilocos GRDP per capita omitted:</strong> Region I (Ilocos) increments by
                exactly +1 per year (59,312 to 59,322) in the source workbook and is excluded from
                GRDP per capita charts and averages (retained in Real GRDP).
              </li>
              <li>
                <strong>Regional averages &amp; correlation:</strong> All regional averages are
                unweighted simple averages across valid regions. Pearson <em>r</em> is always
                computed on raw values and measures linear association, not causation.
              </li>
            </ul>
          </div>
        </div>

        <div className="method-actions-row">
          <div className="method-download-box">
            <h3>Download Cleaned Data (CSV &amp; JSON)</h3>
            <p style={{ fontSize: '0.88rem', color: 'var(--ink-secondary)', marginBottom: '0.75rem' }}>
              Compiled directly from <code>All Data for Housing Burden.xlsx</code> (last updated{' '}
              <span className="num">{buildDate}</span>) with no external imputation.
            </p>
            <div style={{ display: 'flex', flexWrap: 'wrap', gap: '0.5rem' }}>
              <a
                href="/data/housing-burden-2009-2023.csv"
                download="housing-burden-2009-2023.csv"
                className="btn btn-sm"
              >
                Housing Burden CSV (2009–2023)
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
