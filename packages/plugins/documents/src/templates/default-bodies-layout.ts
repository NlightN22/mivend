const STYLE =
    '<style>body{font-family:Arial,sans-serif;font-size:13px}td,th{padding:4px 8px;vertical-align:top;text-align:left}table.rows td,table.rows th{border:1px solid #000}td.label{width:38%}code{word-break:break-all}</style>';

export const page = (title: string, inner: string): string =>
    `<html><head><meta charset="utf-8">${STYLE}</head><body>\n<h2>${title}</h2>\n${inner}\n</body></html>`;

export const pairs = (rows: ReadonlyArray<readonly [string, string]>): string =>
    `<table>\n${rows.map(([label, value]) => `<tr><td class="label">${label}</td><td>${value}</td></tr>`).join('\n')}\n</table>`;

export const grid = (head: readonly string[], rowsPlaceholder: string): string =>
    `<table class="rows">\n<tr>${head.map(h => `<th>${h}</th>`).join('')}</tr>\n{{${rowsPlaceholder}}}\n</table>`;
