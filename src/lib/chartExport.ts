/**
 * Publication-grade SVG & PNG Chart Exporter
 * ---------------------------------------------------------------------------
 * Wraps any chart SVG in a self-contained Manila Broadsheet plate containing:
 *  - Heavy top print rule
 *  - Figure number, title, and subtitle
 *  - Full chart SVG content (with resolved font families & colors)
 *  - Bottom rule, flag note (if any), and source citation line
 */

export interface ChartExportMetadata {
  filenameBase: string;
  figureNumber: string;
  title: string;
  subtitle: string;
  sourceLine: string;
}

function escapeXml(str: string): string {
  return str
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function wrapTextLines(text: string, maxChars: number): string[] {
  const words = text.split(/\s+/).filter(Boolean);
  const lines: string[] = [];
  let current = '';
  for (const w of words) {
    if (!current) {
      current = w;
    } else if (current.length + 1 + w.length <= maxChars) {
      current = `${current} ${w}`;
    } else {
      lines.push(current);
      current = w;
    }
  }
  if (current) lines.push(current);
  return lines;
}

function buildStandaloneSvgString(
  chartSvg: SVGSVGElement,
  meta: ChartExportMetadata
): { svgString: string; width: number; height: number } {
  const vb = chartSvg.viewBox.baseVal;
  const chartW = vb && vb.width > 0 ? vb.width : chartSvg.getBoundingClientRect().width || 800;
  const chartH = vb && vb.height > 0 ? vb.height : chartSvg.getBoundingClientRect().height || 420;

  const padX = 32;
  const topPad = 24;
  const bottomPad = 22;
  const totalW = Math.max(720, Math.round(chartW + padX * 2));
  const maxCharsTitle = Math.floor((totalW - padX * 2) / 10.5);
  const maxCharsSub = Math.floor((totalW - padX * 2) / 7.2);
  const maxCharsFooter = Math.floor((totalW - padX * 2) / 6.3);

  const titleLines = wrapTextLines(meta.title, maxCharsTitle);
  const subLines = wrapTextLines(meta.subtitle, maxCharsSub);
  const sourceLines = wrapTextLines(meta.sourceLine, maxCharsFooter);

  const headerHeight =
    topPad + 20 + titleLines.length * 24 + subLines.length * 17 + 16;
  const footerHeight = 18 + sourceLines.length * 15 + bottomPad;

  const totalH = Math.round(headerHeight + chartH + 20 + footerHeight);

  // Clone inner chart markup and normalize any CSS variable strings to hex fallbacks
  const clone = chartSvg.cloneNode(true) as SVGSVGElement;
  clone.removeAttribute('class');
  const innerMarkup = new XMLSerializer()
    .serializeToString(clone)
    .replace(/var\(--ink-primary\)/g, '#111315')
    .replace(/var\(--ink-secondary\)/g, '#3F464E')
    .replace(/var\(--ink-muted\)/g, '#485059')
    .replace(/var\(--bg-paper\)/g, '#FAF8F4')
    .replace(/var\(--bg-plate\)/g, '#FFFDF9')
    .replace(/var\(--bg-band\)/g, '#F1EDE4')
    .replace(/var\(--rule-strong\)/g, '#111315')
    .replace(/var\(--rule-medium\)/g, '#766F63')
    .replace(/var\(--rule-hairline\)/g, '#D6CFC2')
    .replace(/var\(--accent-cobalt\)/g, '#1D4E89')
    .replace(/var\(--accent-vermilion\)/g, '#B33A1A')
    .replace(/var\(--accent-flag\)/g, '#944B00')
    .replace(/var\(--accent-flag-border\)/g, '#C4761C')
    .replace(/var\(--font-serif\)/g, "Georgia, 'Times New Roman', serif")
    .replace(/var\(--font-sans\)/g, "'Helvetica Neue', Arial, sans-serif")
    .replace(/var\(--font-mono\)/g, "Menlo, Monaco, monospace");

  const chartOffsetX = Math.round((totalW - chartW) / 2);
  const chartOffsetY = headerHeight + 8;
  const footerTopY = chartOffsetY + chartH + 12;

  const parts: string[] = [];
  parts.push(
    `<svg xmlns="http://www.w3.org/2000/svg" width="${totalW}" height="${totalH}" viewBox="0 0 ${totalW} ${totalH}">`
  );
  parts.push(
    `<style>text { font-family: 'Public Sans', 'Helvetica Neue', Arial, sans-serif; font-variant-numeric: tabular-nums; } .exp-serif { font-family: 'Source Serif 4', Georgia, serif; } .exp-mono { font-family: 'JetBrains Mono', Menlo, monospace; }</style>`
  );
  parts.push(`<rect x="0" y="0" width="${totalW}" height="${totalH}" fill="#FFFDF9" />`);
  // Broadsheet top heavy rule
  parts.push(`<rect x="${padX}" y="12" width="${totalW - padX * 2}" height="3" fill="#111315" />`);

  // Figure number
  let cursorY = topPad + 12;
  parts.push(
    `<text x="${padX}" y="${cursorY}" font-size="12" font-weight="700" fill="#485059">${escapeXml(meta.figureNumber)}</text>`
  );
  cursorY += 22;

  // Title lines
  for (const line of titleLines) {
    parts.push(
      `<text x="${padX}" y="${cursorY}" class="exp-serif" font-size="19" font-weight="700" fill="#111315">${escapeXml(line)}</text>`
    );
    cursorY += 24;
  }

  // Subtitle lines
  for (const line of subLines) {
    parts.push(
      `<text x="${padX}" y="${cursorY}" font-size="12.5" fill="#3F464E">${escapeXml(line)}</text>`
    );
    cursorY += 17;
  }

  // Divider below header
  parts.push(
    `<line x1="${padX}" y1="${headerHeight}" x2="${totalW - padX}" y2="${headerHeight}" stroke="#D6CFC2" stroke-width="1" />`
  );

  // Embedded chart SVG nested cleanly at (chartOffsetX, chartOffsetY)
  parts.push(`<g transform="translate(${chartOffsetX}, ${chartOffsetY})">`);
  parts.push(innerMarkup);
  parts.push(`</g>`);

  // Footer band
  parts.push(
    `<line x1="${padX}" y1="${footerTopY}" x2="${totalW - padX}" y2="${footerTopY}" stroke="#D6CFC2" stroke-width="1" />`
  );
  let footY = footerTopY + 18;
  for (const line of sourceLines) {
    parts.push(
      `<text x="${padX}" y="${footY}" font-size="11" font-style="italic" fill="#485059">${escapeXml(line)}</text>`
    );
    footY += 15;
  }

  parts.push(
    `<rect x="${padX}" y="${totalH - 12}" width="${totalW - padX * 2}" height="1" fill="#111315" />`
  );
  parts.push(`</svg>`);

  return { svgString: parts.join('\n'), width: totalW, height: totalH };
}

function triggerDownload(blob: Blob, filename: string): void {
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = filename;
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  window.setTimeout(() => URL.revokeObjectURL(url), 1500);
}

export interface FigureCsvData {
  headers: string[];
  rows: Array<Array<string | number | null>>;
}

function escapeCsvCell(value: string | number | null | undefined): string {
  if (value === null || value === undefined) return '';
  const str = String(value);
  if (/[",\n\r]/.test(str)) {
    return `"${str.replace(/"/g, '""')}"`;
  }
  return str;
}

export function exportRowsAsCsv(filenameBase: string, csvData: FigureCsvData): void {
  const lines = [
    csvData.headers.map(escapeCsvCell).join(','),
    ...csvData.rows.map((row) => row.map(escapeCsvCell).join(',')),
  ];
  const blob = new Blob([`${lines.join('\n')}\n`], { type: 'text/csv;charset=utf-8' });
  triggerDownload(blob, `${filenameBase}.csv`);
}

export function exportChartAsSvg(chartSvg: SVGSVGElement, meta: ChartExportMetadata): void {
  const { svgString } = buildStandaloneSvgString(chartSvg, meta);
  const blob = new Blob([svgString], { type: 'image/svg+xml;charset=utf-8' });
  triggerDownload(blob, `${meta.filenameBase}.svg`);
}

export async function exportChartAsPng(
  chartSvg: SVGSVGElement,
  meta: ChartExportMetadata
): Promise<void> {
  const { svgString, width, height } = buildStandaloneSvgString(chartSvg, meta);
  const svgBlob = new Blob([svgString], { type: 'image/svg+xml;charset=utf-8' });
  const url = URL.createObjectURL(svgBlob);

  try {
    const img = await new Promise<HTMLImageElement>((resolve, reject) => {
      const image = new Image();
      image.onload = () => resolve(image);
      image.onerror = () => reject(new Error('Failed to rasterize SVG for PNG export'));
      image.src = url;
    });

    const scale = 2; // Crisp retina / print resolution
    const canvas = document.createElement('canvas');
    canvas.width = width * scale;
    canvas.height = height * scale;
    const ctx = canvas.getContext('2d');
    if (!ctx) {
      throw new Error('Canvas 2D context unavailable');
    }
    ctx.scale(scale, scale);
    ctx.fillStyle = '#FFFDF9';
    ctx.fillRect(0, 0, width, height);
    ctx.drawImage(img, 0, 0, width, height);

    const pngBlob = await new Promise<Blob>((resolve, reject) => {
      canvas.toBlob((blob) => {
        if (blob) resolve(blob);
        else reject(new Error('Canvas PNG export failed'));
      }, 'image/png');
    });

    triggerDownload(pngBlob, `${meta.filenameBase}.png`);
  } finally {
    URL.revokeObjectURL(url);
  }
}
