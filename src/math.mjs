// Equations in the quick format: $...$ within a line, $$...$$ on their own. KaTeX turns them into plain
// HTML here, so a page needs no script for them.
import { readFileSync } from 'node:fs';
import katex from '../vendor/katex/katex.min.js';
import { Trouble } from './common.mjs';

const FOLDER = new URL('../vendor/katex/', import.meta.url);

let style = null;
/** KaTeX's styles with its fonts inside. About 370 KB, so only pages with equations get them. */
export function mathStyle() {
  style ??= readFileSync(new URL('katex.min.css', FOLDER), 'utf8').replace(/src:url\((fonts\/[\w-]+\.woff2)\)[^;}]*/g, (_, font) => {
    const data = readFileSync(new URL(font, FOLDER), 'base64');
    return `src:url(data:font/woff2;base64,${data}) format("woff2")`;
  });
  return style;
}

export function drawMath(source, isBlock) {
  try {
    return katex.renderToString(source, { displayMode: isBlock, strict: 'ignore' });
  } catch (error) {
    if (!(error instanceof katex.ParseError)) throw error;
    // KaTeX underlines the spot with characters that a terminal garbles.
    throw new Trouble(error.message.replace(/^KaTeX parse error: /, '').replace(/\u0332/g, ''));
  }
}

const BLOCK = /^ {0,3}\$\$((?:\\[^\n]|(?!\n[ \t]*\n|\$\$)[^\\]|\\(?=\n))+)\$\$[ \t]*(?:\n+|$)/;
const DISPLAY = /^\$\$((?:\\.|[^\\$])+)\$\$/s;
// Prices are not equations: "$5 and $10" has a space before its second $, and "$5-$10" a digit after it.
const INLINE = /^\$(?!\s)((?:\\.|[^\\$`])+)(?<!\s)\$(?!\d)/s;

/** What Marked needs to find equations. `draw(source, isBlock)` gives their HTML. */
export const mathExtensions = (draw) => [
  {
    name: 'mathBlock',
    level: 'block',
    start: (text) => /(?:^|\n) {0,3}\$\$/.exec(text)?.index,
    tokenizer(text) {
      const found = BLOCK.exec(text);
      return found ? { type: 'mathBlock', raw: found[0], text: found[1].trim() } : undefined;
    },
    renderer: (token) => `<div class="equation">${draw(token.text, true)}</div>\n`,
  },
  {
    name: 'math',
    level: 'inline',
    start: (text) => /\$/.exec(text)?.index,
    tokenizer(text) {
      const display = DISPLAY.exec(text);
      const found = display ?? INLINE.exec(text);
      return found ? { type: 'math', raw: found[0], text: found[1].trim(), isBlock: Boolean(display) } : undefined;
    },
    renderer: (token) => draw(token.text, token.isBlock),
  },
];
