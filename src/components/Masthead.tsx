import { useEffect, useState, type MouseEvent, type ReactNode } from 'react';
import { thesisConfig } from '../content/thesisConfig';
import { getRegionMeta } from '../lib/dataset';
import { formatRegionLabel } from '../lib/dataSelectors';
import type { SectionId, UrlAppState } from '../lib/router';

interface MastheadProps {
  state: UrlAppState;
  onSelectSection: (section: SectionId) => void;
  onToggleNcr: (excludeNcr: boolean) => void;
}

const SECTION_LINKS: Array<{ id: SectionId; label: string }> = [
  { id: 'overview', label: 'Overview' },
  { id: 'findings', label: 'Findings' },
  { id: 'map', label: 'Map' },
  { id: 'explorer', label: 'Explorer' },
  { id: 'compare', label: 'Compare' },
  { id: 'relationships', label: 'Relationships' },
  { id: 'method', label: 'Method' },
];

export function Masthead({ state, onSelectSection, onToggleNcr }: MastheadProps): ReactNode {
  const selectedRegion = getRegionMeta(state.regionId);
  const [visibleSection, setVisibleSection] = useState<SectionId>(state.section);

  useEffect(() => {
    setVisibleSection(state.section);
  }, [state.section]);

  useEffect(() => {
    if (typeof IntersectionObserver === 'undefined') return;
    const observer = new IntersectionObserver(
      (entries) => {
        for (const entry of entries) {
          if (entry.isIntersecting && entry.target.id) {
            setVisibleSection(entry.target.id as SectionId);
          }
        }
      },
      { rootMargin: '-18% 0px -65% 0px', threshold: 0 }
    );

    for (const item of SECTION_LINKS) {
      const el = document.getElementById(item.id);
      if (el) observer.observe(el);
    }
    return () => observer.disconnect();
  }, []);

  const handleSectionClick =
    (sectionId: SectionId) =>
    (e: MouseEvent<HTMLAnchorElement>): void => {
      e.preventDefault();
      setVisibleSection(sectionId);
      onSelectSection(sectionId);
      const target = document.getElementById(sectionId);
      if (target) {
        const prefersReduced = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
        target.scrollIntoView({
          behavior: prefersReduced ? 'auto' : 'smooth',
          block: 'start',
        });
        // Move focus to the section heading for screen-reader & keyboard orientation
        const heading = target.querySelector<HTMLElement>('h1, h2');
        if (heading) {
          if (!heading.hasAttribute('tabindex')) heading.setAttribute('tabindex', '-1');
          heading.focus({ preventScroll: true });
        }
      }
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
                    href={`?section=${item.id}`}
                    className="nav-link"
                    aria-current={visibleSection === item.id ? 'page' : undefined}
                    onClick={handleSectionClick(item.id)}
                  >
                    {item.label}
                  </a>
                </li>
              ))}
            </ul>
          </nav>

          {/* Active NCR filter indicator always visible inside sticky bar */}
          <button
            type="button"
            className="sticky-filter-pill"
            aria-pressed={state.excludeNcr}
            title="Toggle between All 17 regions and Without NCR"
            onClick={() => onToggleNcr(!state.excludeNcr)}
          >
            <span
              className="sticky-filter-dot"
              style={{
                backgroundColor: state.excludeNcr ? 'var(--accent-vermilion)' : 'var(--accent-cobalt)',
              }}
              aria-hidden="true"
            />
            <span>{state.excludeNcr ? 'Without NCR' : 'All 17 regions'}</span>
          </button>
        </div>
      </header>

      {/* Analytical Control Strip */}
      <div className="control-ribbon" role="region" aria-label="Global analytical controls">
        <div className="container control-ribbon-inner">
          <div className="control-group">
            <span className="control-label" id="ncr-switch-label">
              NCR filter
            </span>
            <div className="segmented" role="group" aria-labelledby="ncr-switch-label">
              <button
                type="button"
                className="segmented-btn"
                aria-pressed={!state.excludeNcr}
                onClick={() => onToggleNcr(false)}
              >
                All 17 regions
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
              Year: <strong className="num">{state.year}</strong>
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
