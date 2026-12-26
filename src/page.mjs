// Turns the file Claude wrote into the page the browser gets.
import { readFileSync } from 'node:fs';
import { Marked } from '../vendor/marked.esm.mjs';
import { drawChart } from './chart.mjs';
import { escapeHtml, NAME, Trouble } from './common.mjs';
import { drawMath, mathExtensions, mathStyle } from './math.mjs';

const read = (file, encoding = 'utf8') => readFileSync(new URL(file, import.meta.url), encoding);

const FONTS = [
  ['400', 'normal'],
  ['400', 'italic'],
  ['700', 'normal'],
  ['800', 'normal'],
].map(([weight, style]) => {
  const data = read(`../vendor/fonts/alegreya-sans-latin-${weight}-${style}.woff2`, 'base64');
  return `@font-face{font-family:"Alegreya Sans";font-weight:${weight};font-style:${style};src:url(data:font/woff2;base64,${data}) format("woff2")}`;
});
const STYLE = `${FONTS.join('\n')}\n${read('./browser/page.css')}`;
const TOOLTIPS = read('./browser/tooltips.js');

/** Markdown, with equations and ```mermaid and ```chart blocks drawn. What is marked data-live is left out of a kept copy. */
function buildQuick(source, origin) {
  const errors = [];
  let charts = 0;
  let diagrams = 0;
  let equations = 0;
  let title = null;
  const marked = new Marked({ gfm: true });
  marked.use({
    extensions: mathExtensions((source, isBlock) => {
      equations++;
      try {
        return drawMath(source, isBlock);
      } catch (error) {
        if (!(error instanceof Trouble)) throw error;
        errors.push(`Equation ${equations}: ${error.message}`);
        return `<code class="failed">${escapeHtml(source)}</code>`;
      }
    }),
    walkTokens(token) {
      if (token.type === 'heading') title ??= plainText(token);
    },
    renderer: {
      code({ text, lang }) {
        const kind = lang?.trim().split(/\s/)[0];
        if (kind === 'mermaid') {
          diagrams++;
          return `<figure class="diagram">${escapeHtml(text)}</figure>\n`;
        }
        if (kind !== 'chart') return false;
        charts++;
        try {
          return `${drawChart(text)}\n`;
        } catch (error) {
          if (!(error instanceof Trouble)) throw error;
          errors.push(`Chart ${charts}: ${error.message}`);
          return `<figure class="failed"><p>This chart could not be drawn. Here is its source.</p><pre>${escapeHtml(text)}</pre></figure>\n`;
        }
      },
      table(token) {
        const cells = (row, tag) => row.map((cell) => `<${tag}${cell.align ? ` style="text-align:${cell.align}"` : ''}>${this.parser.parseInline(cell.tokens)}</${tag}>`).join('');
        const body = token.rows.map((row) => `<tr>${cells(row, 'td')}</tr>`).join('');
        return `<div class="table"><table><thead><tr>${cells(token.header, 'th')}</tr></thead><tbody>${body}</tbody></table></div>\n`;
      },
    },
  });
  const body = marked.parse(source);
  title ||= 'Estampes';

  const html = `<!doctype html>
<html>
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>${escapeHtml(title)}</title>
<base target="_blank">
<script data-live src="${origin}/lib/report.js"></script>
<script data-live>window.estampes.quick = true;</script>
<style>
${equations > 0 ? `${mathStyle()}\n` : ''}${STYLE}
</style>
<style data-live>.made { display: none; }</style>
</head>
<body>
<main>
${body}<footer class="made">${NAME}</footer>
</main>
${charts > 0 ? `<script>\n${TOOLTIPS}</script>` : ''}
${diagrams > 0 ? `<script data-live src="${origin}/lib/mermaid.min.js"></script>\n<script data-live src="${origin}/lib/diagrams.js"></script>` : ''}
</body>
</html>
`;
  return { title, html, errors };
}

/** A heading's words without its Markdown. */
function plainText(token) {
  if (token.tokens) return token.tokens.map(plainText).join('');
  return token.type === 'html' ? '' : token.text ?? '';
}

/** Claude's own page as it is, with only the report added, on a line that is already there so line numbers hold. */
function buildFree(source, origin) {
  const title = /<title>([^<]*)<\/title>/i.exec(source)?.[1].trim() || 'Estampes';
  const report = `<script src="${origin}/lib/report.js"></script>`;
  const spot = /<head(\s[^>]*)?>/i.exec(source) ?? /<!doctype[^>]*>/i.exec(source);
  const at = spot ? spot.index + spot[0].length : 0;
  const doctype = /^\s*<!doctype/i.test(source) ? '' : '<!doctype html>';
  return { title, html: `${doctype}${source.slice(0, at)}${report}${source.slice(at)}`, errors: [] };
}

export const buildPage = (source, format, origin) => (format === 'quick' ? buildQuick : buildFree)(source, origin);
