import { useEffect, useState, type MouseEvent, type ReactNode } from 'react';
import { thesisConfig } from '../content/thesisConfig';
import { getRegionMeta } from '../lib/dataset';
import { formatRegionLabel } from '../lib/dataSelectors';
import type { UrlAppState } from '../lib/router';

interface MastheadProps {
  state: UrlAppState;
  onToggleNcr: (excludeNcr: boolean) => void;
}

const SECTION_LINKS: Array<{ id: string; label: string }> = [
  { id: 'overview', label: 'Overview' },
  { id: 'map', label: 'Map' },
  { id: 'explorer', label: 'Explorer' },
  { id: 'compare', label: 'Compare' },
  { id: 'relationships', label: 'Relationships' },
  { id: 'findings', label: 'Findings' },
];

export function Masthead({ state, onToggleNcr }: MastheadProps): ReactNode {
  const selectedRegion = getRegionMeta(state.regionId);
  const [activeSection, setActiveSection] = useState<string>('overview');

  useEffect(() => {
    if (typeof IntersectionObserver === 'undefined') return;
    const observer = new IntersectionObserver(
      (entries) => {
        for (const entry of entries) {
          if (entry.isIntersecting && entry.target.id) {
            setActiveSection(entry.target.id);
          }
        }
      },
      { rootMargin: '-20% 0px -65% 0px', threshold: 0 }
    );

    for (const item of SECTION_LINKS) {
      const el = document.getElementById(item.id);
      if (el) observer.observe(el);
    }
    return () => observer.disconnect();
  }, []);

  const handleSectionClick =
    (sectionId: string) =>
    (e: MouseEvent<HTMLAnchorElement>): void => {
      const target = document.getElementById(sectionId);
      if (!target) return;
      e.preventDefault();
      setActiveSection(sectionId);
      const prefersReduced = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
      target.scrollIntoView({
        behavior: prefersReduced ? 'auto' : 'smooth',
        block: 'start',
      });
      window.history.replaceState(null, '', `${window.location.pathname}${window.location.search}#${sectionId}`);
    };

  return (
    <>
      <a href="#main-content" className="skip-link">
        Skip to main content
      </a>

      <header className="masthead-nav-bar">
        <div className="container masthead-nav-inner">
          <a
            href="#overview"
            className="brand-mark"
            onClick={handleSectionClick('overview')}
            aria-label={`${thesisConfig.meta.siteShortTitle} — Top`}
          >
            <span className="brand-mark-title">{thesisConfig.meta.siteShortTitle}</span>
            <span className="brand-mark-years">2009–2023</span>
          </a>

          <nav aria-label="Primary sections">
            <ul className="nav-links">
              {SECTION_LINKS.map((item) => (
                <li key={item.id}>
                  <a
                    href={`#${item.id}`}
                    className="nav-link"
                    aria-current={activeSection === item.id ? 'true' : undefined}
                    onClick={handleSectionClick(item.id)}
                  >
                    {item.label}
                  </a>
                </li>
              ))}
            </ul>
          </nav>
        </div>
      </header>

      {/* Analytical Control Strip */}
      <div className="control-ribbon" role="region" aria-label="Global analytical controls">
        <div className="container control-ribbon-inner">
          <div className="control-group">
            <span className="control-label" id="ncr-switch-label">
              NCR Filter
            </span>
            <div className="segmented" role="group" aria-labelledby="ncr-switch-label">
              <button
                type="button"
                className="segmented-btn"
                aria-pressed={!state.excludeNcr}
                onClick={() => onToggleNcr(false)}
              >
                All 17 Regions
              </button>
              <button
                type="button"
                className="segmented-btn"
                aria-pressed={state.excludeNcr}
                onClick={() => onToggleNcr(true)}
              >
                Without NCR (16)
              </button>
            </div>
          </div>

          <div className="control-group" aria-label="Active selection summary">
            <span className="status-pill" title="Active year">
              Year: <strong>{state.year}</strong>
            </span>
            <span className="status-pill" title="Selected region">
              Selected: <strong>{formatRegionLabel(selectedRegion, 'short')}</strong>
            </span>
          </div>
        </div>
      </div>
    </>
  );
}
