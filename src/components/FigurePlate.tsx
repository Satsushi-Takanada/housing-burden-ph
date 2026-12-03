import { useState, type ReactNode, type RefObject } from 'react';
import { exportChartAsPng, exportChartAsSvg } from '../lib/chartExport';

export interface FigurePlateProps {
  id?: string;
  figureNumber: string;
  title: string;
  subtitle: string;
  sourceLine: string;
  filenameBase: string;
  svgRef: RefObject<SVGSVGElement | null>;
  toolbar?: ReactNode;
  tableView: ReactNode;
  highlighted?: boolean;
  headingLevel?: 'h2' | 'h3';
  children: ReactNode;
}

/**
 * Manila Broadsheet publication-grade Figure Plate container.
 * Provides consistent numbered figure framing, accessible "View as table"
 * toggle, and standalone SVG/PNG export (with title, subtitle, and source baked in).
 */
export function FigurePlate({
  id,
  figureNumber,
  title,
  subtitle,
  sourceLine,
  filenameBase,
  svgRef,
  toolbar,
  tableView,
  highlighted = false,
  headingLevel = 'h2',
  children,
}: FigurePlateProps): ReactNode {
  const [showTable, setShowTable] = useState(false);
  const [exportStatus, setExportStatus] = useState<string | null>(null);

  const handleSvgExport = (): void => {
    const svg = svgRef.current;
    if (!svg) return;
    exportChartAsSvg(svg, {
      filenameBase,
      figureNumber,
      title,
      subtitle,
      sourceLine,
    });
    setExportStatus('SVG downloaded');
    window.setTimeout(() => setExportStatus(null), 2200);
  };

  const handlePngExport = async (): Promise<void> => {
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
      setExportStatus('PNG downloaded');
    } catch {
      setExportStatus('PNG export unavailable');
    }
    window.setTimeout(() => setExportStatus(null), 2400);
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
          className="figure-actions"
          role="group"
          aria-label={`${figureNumber} display and export controls`}
        >
          <button
            type="button"
            className="btn btn-sm"
            aria-pressed={showTable}
            onClick={() => setShowTable((prev) => !prev)}
          >
            {showTable ? 'View as chart' : 'View as table'}
          </button>
          <button
            type="button"
            className="btn btn-subtle btn-sm"
            disabled={showTable}
            title={
              showTable
                ? 'Switch back to chart view to export SVG'
                : 'Download standalone SVG graphic'
            }
            onClick={handleSvgExport}
          >
            Export SVG
          </button>
          <button
            type="button"
            className="btn btn-subtle btn-sm"
            disabled={showTable}
            title={
              showTable
                ? 'Switch back to chart view to export PNG'
                : 'Download high-resolution PNG graphic'
            }
            onClick={() => void handlePngExport()}
          >
            Export PNG
          </button>
          {exportStatus && (
            <span
              className="mono"
              role="status"
              aria-live="polite"
              style={{ fontSize: '0.72rem', color: 'var(--accent-cobalt)' }}
            >
              {exportStatus}
            </span>
          )}
        </div>
      </div>

      {toolbar}

      <div className="figure-body">{showTable ? tableView : children}</div>

      <figcaption className="figure-footer">
        <div className="figure-source">{sourceLine}</div>
      </figcaption>
    </figure>
  );
}
