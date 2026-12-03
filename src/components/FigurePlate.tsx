import { useEffect, useRef, useState, type ReactNode, type RefObject } from 'react';
import { thesisConfig } from '../content/thesisConfig';
import { housingDataset } from '../lib/dataset';
import {
  exportChartAsPng,
  exportChartAsSvg,
  exportRowsAsCsv,
  type FigureCsvData,
} from '../lib/chartExport';

export interface FigurePlateProps {
  id?: string;
  figureNumber: string;
  title: string;
  subtitle: string;
  sourceLine: string;
  filenameBase: string;
  svgRef: RefObject<SVGSVGElement | null>;
  csvData?: FigureCsvData;
  toolbar?: ReactNode;
  tableView: ReactNode;
  highlighted?: boolean;
  headingLevel?: 'h2' | 'h3';
  children: ReactNode;
}

/**
 * Manila Broadsheet publication-grade Figure Plate container.
 * Aligned flush with page headings & KPI strip, minimal chrome, with
 * Chart | Table segmented toggle, unified Download menu (CSV, PNG, SVG),
 * and one-click Cite this figure action.
 */
export function FigurePlate({
  id,
  figureNumber,
  title,
  subtitle,
  sourceLine,
  filenameBase,
  svgRef,
  csvData,
  toolbar,
  tableView,
  highlighted = false,
  headingLevel = 'h2',
  children,
}: FigurePlateProps): ReactNode {
  const [showTable, setShowTable] = useState(false);
  const [menuOpen, setMenuOpen] = useState(false);
  const [statusMessage, setStatusMessage] = useState<string | null>(null);
  const menuWrapRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    if (!menuOpen) return;
    const onPointerDown = (e: MouseEvent): void => {
      if (menuWrapRef.current && !menuWrapRef.current.contains(e.target as Node)) {
        setMenuOpen(false);
      }
    };
    const onKeyDown = (e: KeyboardEvent): void => {
      if (e.key === 'Escape') {
        setMenuOpen(false);
      }
    };
    document.addEventListener('mousedown', onPointerDown);
    document.addEventListener('keydown', onKeyDown);
    return () => {
      document.removeEventListener('mousedown', onPointerDown);
      document.removeEventListener('keydown', onKeyDown);
    };
  }, [menuOpen]);

  const flashStatus = (msg: string): void => {
    setStatusMessage(msg);
    window.setTimeout(() => setStatusMessage(null), 2400);
  };

  const handleCsvExport = (): void => {
    setMenuOpen(false);
    if (!csvData) return;
    exportRowsAsCsv(filenameBase, csvData);
    flashStatus('CSV downloaded');
  };

  const handleSvgExport = (): void => {
    setMenuOpen(false);
    const svg = svgRef.current;
    if (!svg) return;
    exportChartAsSvg(svg, {
      filenameBase,
      figureNumber,
      title,
      subtitle,
      sourceLine,
    });
    flashStatus('SVG downloaded');
  };

  const handlePngExport = async (): Promise<void> => {
    setMenuOpen(false);
    const svg = svgRef.current;
    if (!svg) return;
    try {
      await exportChartAsPng(svg, {
        filenameBase,
        figureNumber,
        title,
        subtitle,
        sourceLine,
      });
      flashStatus('PNG downloaded');
    } catch {
      flashStatus('PNG export unavailable');
    }
  };

  const handleCiteFigure = async (): Promise<void> => {
    const buildDate = housingDataset.metadata.generatedAt.slice(0, 10);
    const year = buildDate.slice(0, 4);
    const href =
      typeof window !== 'undefined' && window.location.href
        ? window.location.href
        : 'https://housing-burden-ph.vercel.app';
    const citeText = `${figureNumber}: ${title}. In ${thesisConfig.meta.thesisTitle} (${year}). ${sourceLine} Accessed ${buildDate}, ${href}`;
    try {
      await navigator.clipboard.writeText(citeText);
      flashStatus('Figure citation copied');
    } catch {
      flashStatus('Copy unavailable');
    }
  };

  return (
    <figure
      id={id}
      className={`figure-plate${highlighted ? ' is-highlighted' : ''}`}
      aria-labelledby={id ? `${id}-title` : undefined}
    >
      <div className="figure-header">
        <div className="figure-title-block">
          <div className="figure-eyebrow">
            <span className="figure-number">{figureNumber}</span>
          </div>
          {headingLevel === 'h3' ? (
            <h3 id={id ? `${id}-title` : undefined} className="figure-title" tabIndex={-1}>
              {title}
            </h3>
          ) : (
            <h2 id={id ? `${id}-title` : undefined} className="figure-title" tabIndex={-1}>
              {title}
            </h2>
          )}
          <p className="figure-subtitle">{subtitle}</p>
        </div>

        <div
          className="figure-actions no-print"
          role="group"
          aria-label={`${figureNumber} view, download, and citation controls`}
        >
          {/* Segmented Chart | Table toggle */}
          <div className="segmented segmented-compact" role="group" aria-label="Display mode">
            <button
              type="button"
              className="segmented-btn segmented-btn-sm"
              aria-pressed={!showTable}
              onClick={() => setShowTable(false)}
            >
              Chart
            </button>
            <button
              type="button"
              className="segmented-btn segmented-btn-sm"
              aria-pressed={showTable}
              onClick={() => setShowTable(true)}
            >
              Table
            </button>
          </div>

          {/* Single Download dropdown menu (CSV, PNG, SVG) */}
          <div className="dropdown-wrap" ref={menuWrapRef}>
            <button
              type="button"
              className="btn btn-sm btn-subtle"
              aria-haspopup="menu"
              aria-expanded={menuOpen}
              onClick={() => setMenuOpen((o) => !o)}
            >
              Download <span aria-hidden="true">▾</span>
            </button>
            {menuOpen && (
              <div className="dropdown-menu" role="menu" aria-label={`Download ${figureNumber}`}>
                {csvData && (
                  <button
                    type="button"
                    role="menuitem"
                    className="dropdown-item"
                    onClick={handleCsvExport}
                  >
                    Download CSV (data)
                  </button>
                )}
                <button
                  type="button"
                  role="menuitem"
                  className="dropdown-item"
                  disabled={showTable}
                  title={showTable ? 'Switch to Chart view to export PNG' : undefined}
                  onClick={() => void handlePngExport()}
                >
                  Download PNG (image)
                </button>
                <button
                  type="button"
                  role="menuitem"
                  className="dropdown-item"
                  disabled={showTable}
                  title={showTable ? 'Switch to Chart view to export SVG' : undefined}
                  onClick={handleSvgExport}
                >
                  Download SVG (vector)
                </button>
              </div>
            )}
          </div>

          {/* Cite this figure */}
          <button
            type="button"
            className="btn btn-sm btn-subtle"
            onClick={() => void handleCiteFigure()}
          >
            Cite this figure
          </button>

          {statusMessage && (
            <span
              role="status"
              aria-live="polite"
              style={{ fontSize: '0.8rem', color: 'var(--ink-secondary)', fontWeight: 600 }}
            >
              {statusMessage}
            </span>
          )}
        </div>
      </div>

      {toolbar && <div className="figure-controls-band">{toolbar}</div>}

      <div className="figure-body">{showTable ? tableView : children}</div>

      <figcaption className="figure-footer">
        <div className="figure-source">{sourceLine}</div>
      </figcaption>
    </figure>
  );
}
