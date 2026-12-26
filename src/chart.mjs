// Draws a ```chart block: a few options, then a table whose first column holds the labels and
// whose other columns are the series.
//
//   type: bar | stack | line
//   title: Response time
//   unit: ms
//   | endpoint | p50 | p95 |
//   | /login   | 40  | 180 |
import { escapeHtml, Trouble } from './common.mjs';

const WIDTH = 760;
const FONT_SIZE = 15;
const MOST_SERIES = 8;
const OPTIONS = ['type', 'title', 'unit'];

// --- Reading the block

function readNumber(cell, unit, where) {
  if (/^[-–—]?$/.test(cell)) return null;
  const text = cell.replace(unit, '').replace('−', '-').replace(/[\s,$€£%]/g, '');
  const value = text === '' ? NaN : Number(text);
  if (!Number.isFinite(value)) throw new Trouble(`${where}: "${cell}" is not a number.`);
  return value;
}

function readChart(source) {
  const options = { type: 'bar', title: '', unit: '' };
  const table = [];
  for (const line of source.split('\n').map((text) => text.trim()).filter(Boolean)) {
    if (line.startsWith('|')) {
      const cells = line.replace(/^\||(?<!\\)\|$/g, '').split(/(?<!\\)\|/);
      table.push(cells.map((cell) => cell.trim().replaceAll('\\|', '|')));
      continue;
    }
    const [, name, value] = /^(\w+)\s*:\s*(.*)$/.exec(line) ?? [];
    if (!OPTIONS.includes(name)) throw new Trouble(`"${line}" is neither an option (${OPTIONS.join(', ')}) nor a table row, which starts with "|".`);
    options[name] = value;
  }
  if (!Object.hasOwn(DRAW, options.type)) throw new Trouble(`"${options.type}" is not a chart type. Use ${Object.keys(DRAW).join(', ')}.`);

  const [head, ...rest] = table;
  const body = rest.filter((cells, i) => i > 0 || !cells.every((cell) => /^:?-+:?$/.test(cell)));
  if (!head || head.length < 2 || body.length === 0) throw new Trouble('It needs a table with a header, a column of labels, a column of numbers and at least one row.');
  if (head.length - 1 > MOST_SERIES) throw new Trouble(`It has ${head.length - 1} series, and ${MOST_SERIES} is the most that can be told apart. Group the rest as "Other".`);

  const rows = body.map((cells, i) => {
    if (cells.length !== head.length) throw new Trouble(`Row ${i + 1} has ${cells.length} cells and the header has ${head.length}.`);
    const values = cells.slice(1).map((cell, s) => readNumber(cell, options.unit, `Row ${i + 1}, column "${head[s + 1]}"`));
    return { label: cells[0], values };
  });
  if (rows.every((row) => row.values.every((value) => value === null))) throw new Trouble('It has no numbers.');
  return { ...options, head, series: head.slice(1), rows };
}

// --- Numbers and text

const EXACT = { maximumFractionDigits: 20 };
const SHORT = { notation: 'compact', maximumFractionDigits: 1 };

function write(value, unit, style) {
  const text = Math.abs(value).toLocaleString('en-US', style);
  const sign = value < 0 ? '−' : '';
  if (/^[$€£]$/.test(unit)) return `${sign}${unit}${text}`;
  return `${sign}${text}${unit === '%' ? '%' : unit && ` ${unit}`}`;
}

/** A value beside its mark: 1,234.57, 45.33, 0.0012. */
const writeNumber = (value, unit) => write(value, unit, Math.abs(value) < 100 ? { maximumSignificantDigits: 4 } : { maximumFractionDigits: 2 });

/** The numbers along an axis, all in one style: $0, $5K, $10K. In full if they are small, or if a short one would be rounded. */
function writeMarks(ticks, unit) {
  const isExact = (tick) => tick.toLocaleString('en-US', SHORT) === tick.toLocaleString('en-US', { ...SHORT, ...EXACT });
  const style = ticks.some((tick) => Math.abs(tick) >= 10_000) && ticks.every(isExact) ? SHORT : EXACT;
  return ticks.map((tick) => write(tick, unit, style));
}

/** The page's font: how wide its characters are, in hundredths of its size. There is no browser here to measure in. */
const WIDTHS = new Map(
  Object.entries({
    24: " ',.:;·i",
    31: 'l!Ij"(/[\\]{}°f)-J|',
    37: 'rt?*s',
    42: '`czL^v£',
    46: '$Fyx_aek',
    49: '0123456789S+<=>E~−–€×Tgo',
    53: 'bpqu#CPdhnYZ',
    58: 'BKRVA…',
    63: 'XGU',
    69: 'OQDwHN&',
    82: 'Mm%',
    93: '@W—',
  }).flatMap(([width, characters]) => [...characters].map((c) => [c, Number(width)])),
);
/** An accented letter is as wide as its plain one. Other scripts come from another font, so they get plenty. */
const charWidth = (c) => WIDTHS.get(c) ?? WIDTHS.get(c.normalize('NFD')[0]) ?? (c.codePointAt(0) > 0x2e7f ? 100 : 70);
const textWidth = (text) => ([...text].reduce((sum, c) => sum + charWidth(c), 0) * FONT_SIZE) / 100;

function shorten(text, width) {
  if (textWidth(text) <= width) return text;
  let short = [...text];
  while (short.length > 1 && textWidth(`${short.join('')}…`) > width) short = short.slice(0, -1);
  return `${short.join('').trimEnd()}…`;
}

/** Round steps that cover the values: 0, 50, 100, 150. */
function ticksFor(low, high) {
  if (low === high) high = low + 1;
  const rough = (high - low) / 4;
  const power = 10 ** Math.floor(Math.log10(rough));
  const step = [1, 2, 2.5, 5, 10].map((n) => n * power).find((n) => n >= rough * 0.999);
  const ticks = [];
  for (let i = Math.floor(low / step + 1e-9); ; i++) {
    ticks.push(Number((i * step).toPrecision(12)));
    if (i * step >= high - step * 1e-9) return ticks;
  }
}

// --- Pieces

const round = (n) => Math.round(n * 10) / 10;
const text = (x, y, content, anchor = 'start', className = '') =>
  `<text x="${round(x)}" y="${round(y)}" text-anchor="${anchor}" dominant-baseline="central"${className && ` class="${className}"`}>${escapeHtml(content)}</text>`;
const line = (x1, y1, x2, y2, className) => `<line x1="${round(x1)}" y1="${round(y1)}" x2="${round(x2)}" y2="${round(y2)}" class="${className}"/>`;

/** A bar that is square where it starts and round where the value is. */
function bar(from, to, y, height, slot, isEnd = true) {
  const way = Math.sign(to - from);
  const r = isEnd ? Math.min(4, Math.abs(to - from), height / 2) : 0;
  const turn = round(to - way * r);
  return `<path class="s${slot}" d="M${round(from)},${y}H${turn}Q${round(to)},${y} ${round(to)},${y + r}V${y + height - r}Q${round(to)},${y + height} ${turn},${y + height}H${round(from)}Z"/>`;
}

const tipFor = (chart, row, extra = []) => {
  const rows = row.values.flatMap((value, s) => (value === null ? [] : [[writeNumber(value, chart.unit), chart.series[s], s + 1]]));
  return escapeHtml(JSON.stringify({ label: row.label, rows: [...rows, ...extra] }));
};

const svg = (chart, height, content) => `<svg viewBox="0 0 ${WIDTH} ${round(height)}" role="group" aria-label="${escapeHtml(chart.title || 'Chart')}">${content}</svg>`;

/** The frame that both kinds of horizontal bars share. */
function horizontal(chart, { low, high, rowHeight, endLabel, hasAxis }, drawRow) {
  const labels = chart.rows.map((row) => shorten(row.label, 220));
  const left = Math.max(...labels.map(textWidth)) + 14;
  const ticks = hasAxis ? ticksFor(low, high) : [low, high];
  const marks = hasAxis ? writeMarks(ticks, chart.unit) : [];
  // Room for the numbers after the bars, and for the half of the last mark that is past its line.
  const ends = Math.max(endLabel ? Math.max(...chart.rows.map((row) => textWidth(endLabel(row)))) + 10 : 0, textWidth(marks.at(-1) ?? '') / 2 + 4);
  // A negative bar's number goes on its left.
  const start = left + (endLabel && low < 0 ? ends : 0);
  const [first, last] = [ticks[0], ticks.at(-1)];
  const x = (value) => start + ((value - first) / (last - first || 1)) * (WIDTH - ends - start);
  const top = hasAxis ? 28 : 4;
  const bottom = top + chart.rows.length * rowHeight;

  let content = '';
  if (hasAxis) {
    ticks.forEach((tick, i) => (content += text(x(tick), 10, marks[i], 'middle', 'quiet') + line(x(tick), top, x(tick), bottom, 'grid')));
  }
  chart.rows.forEach((row, i) => {
    const y = top + i * rowHeight;
    const middle = y + rowHeight / 2;
    content += `<g${hasAxis ? ` class="row" tabindex="0" data-tip="${tipFor(chart, row, drawRow.extra?.(row))}"` : ''}>`;
    if (hasAxis) content += `<rect class="hit" x="0" y="${y}" width="${WIDTH}" height="${rowHeight}"/>`;
    content += text(left - 14, middle, labels[i], 'end') + drawRow(row, x, y, middle) + '</g>';
  });
  return svg(chart, bottom + 4, content + line(x(0), top, x(0), bottom, 'axis'));
}

function legend(chart, shape) {
  const items = chart.series.map((name, s) => `<li><span class="key ${shape} s${s + 1}"></span>${escapeHtml(name)}</li>`);
  return `<ul class="legend">${items.join('')}</ul>`;
}

// --- The three types

function drawBars(chart) {
  const values = chart.rows.flatMap((row) => row.values).filter((value) => value !== null);
  const low = Math.min(0, ...values);
  const high = Math.max(0, ...values);

  if (chart.series.length === 1) {
    const endLabel = (row) => (row.values[0] === null ? 'no data' : writeNumber(row.values[0], chart.unit));
    return horizontal(chart, { low, high, rowHeight: 34, endLabel, hasAxis: false }, (row, x, y, middle) => {
      const value = row.values[0] ?? 0;
      const label = value < 0 ? text(x(value) - 8, middle, endLabel(row), 'end') : text(x(value) + 8, middle, endLabel(row));
      return (value === 0 ? '' : bar(x(0), x(value), middle - 10, 20, 1)) + label;
    });
  }

  const thick = chart.series.length > 4 ? 8 : 12;
  const group = chart.series.length * (thick + 2) - 2;
  const drawRow = (row, x, y, middle) =>
    row.values.map((value, s) => (value ? bar(x(0), x(value), middle - group / 2 + s * (thick + 2), thick, s + 1) : '')).join('');
  return legend(chart, 'block') + horizontal(chart, { low, high, rowHeight: group + 18, hasAxis: true }, drawRow);
}

function drawStacks(chart) {
  if (chart.rows.some((row) => row.values.some((value) => value < 0))) throw new Trouble('A stack cannot show negative numbers. Use type: bar.');
  const total = (row) => row.values.reduce((sum, value) => sum + (value ?? 0), 0);
  const endLabel = (row) => writeNumber(total(row), chart.unit);
  const drawRow = (row, x, y, middle) => {
    let sum = 0;
    const last = row.values.findLastIndex((value) => value > 0);
    const parts = row.values.map((value, s) => {
      if (!value) return '';
      const from = x(sum) + (sum > 0 ? 2 : 0);
      sum += value;
      return bar(from, Math.max(x(sum), from + 1), middle - 10, 20, s + 1, s === last);
    });
    return parts.join('') + text(x(sum) + 8, middle, endLabel(row));
  };
  drawRow.extra = (row) => [[endLabel(row), 'in total', 0]];
  return legend(chart, 'block') + horizontal(chart, { low: 0, high: Math.max(...chart.rows.map(total)), rowHeight: 36, endLabel, hasAxis: true }, drawRow);
}

function drawLines(chart) {
  const { rows, series } = chart;
  const values = rows.flatMap((row) => row.values).filter((value) => value !== null);
  const [least, most] = [Math.min(...values), Math.max(...values)];
  // From zero, unless that would flatten the lines against the top.
  const ticks = ticksFor(least > 0 && least < most * 0.6 ? 0 : least, most);
  const marks = writeMarks(ticks, chart.unit);
  const [top, bottom] = [12, 272];
  const y = (value) => bottom - ((value - ticks[0]) / (ticks.at(-1) - ticks[0])) * (bottom - top);

  const ends = series.map((name, s) => {
    const at = rows.findLastIndex((row) => row.values[s] !== null);
    return at < 0 ? null : { at, value: rows[at].values[s], y: y(rows[at].values[s]) };
  });
  const heights = ends.filter(Boolean).map((end) => end.y).sort((a, b) => a - b);
  const isApart = series.length <= 4 && heights.every((height, i) => i === 0 || height - heights[i - 1] >= 18);
  const endLabels = isApart ? series.map((name, s) => (series.length > 1 ? shorten(name, 150) : ends[s] ? writeNumber(ends[s].value, chart.unit) : '')) : [];

  const left = Math.max(...marks.map(textWidth)) + 12;
  const right = WIDTH - Math.max(16, ...endLabels.map((label) => textWidth(label) + 16));
  const slot = (right - left) / rows.length;
  const x = (i) => left + slot * (i + 0.5);

  let content = ticks.map((tick, i) => text(left - 12, y(tick), marks[i], 'end', 'quiet') + line(left, y(tick), right, y(tick), 'grid')).join('');
  const labels = rows.map((row) => shorten(row.label, 140));
  const every = Math.ceil((Math.max(...labels.map(textWidth)) + 14) / slot);
  labels.forEach((label, i) => {
    if (i % every === 0) content += text(x(i), bottom + 20, label, 'middle', 'quiet');
  });
  content += `<line class="crosshair" y1="${top}" y2="${bottom}" visibility="hidden"/>`;

  series.forEach((name, s) => {
    // A missing number breaks the line instead of being guessed.
    const runs = [[]];
    rows.forEach((row, i) => (row.values[s] === null ? runs.push([]) : runs.at(-1).push([x(i), y(row.values[s])])));
    for (const run of runs) {
      if (run.length > 1) content += `<polyline class="line s${s + 1}" points="${run.map((point) => point.map(round).join(',')).join(' ')}"/>`;
      if (run.length === 1) content += `<circle class="dot s${s + 1}" cx="${round(run[0][0])}" cy="${round(run[0][1])}" r="5"/>`;
    }
  });
  ends.forEach((end, s) => {
    if (!end) return;
    content += `<circle class="dot s${s + 1}" cx="${round(x(end.at))}" cy="${round(end.y)}" r="5"/>`;
    if (isApart) content += text(x(end.at) + 12, end.y, endLabels[s]);
  });
  rows.forEach((row, i) => {
    content += `<rect class="hit" tabindex="0" x="${round(x(i) - slot / 2)}" y="${top}" width="${round(slot)}" height="${bottom - top}" data-x="${round(x(i))}" data-tip="${tipFor(chart, row)}"/>`;
  });
  return (isApart ? '' : legend(chart, 'stroke')) + svg(chart, bottom + 36, content);
}

const DRAW = { bar: drawBars, stack: drawStacks, line: drawLines };

/** The same numbers as a table, for whoever cannot read them off the picture. */
function numbers(chart) {
  const head = chart.head.map((name) => `<th>${escapeHtml(name)}</th>`).join('');
  const body = chart.rows.map((row) => {
    const cells = row.values.map((value) => `<td>${value === null ? '' : escapeHtml(write(value, chart.unit, EXACT))}</td>`);
    return `<tr><th>${escapeHtml(row.label)}</th>${cells.join('')}</tr>`;
  });
  return `<details><summary>Show the numbers</summary><table class="numbers"><thead><tr>${head}</tr></thead><tbody>${body.join('')}</tbody></table></details>`;
}

/** The chart as HTML. Throws a Trouble that says what is wrong with the block. */
export function drawChart(source) {
  const chart = readChart(source);
  const caption = chart.title && `<figcaption>${escapeHtml(chart.title)}</figcaption>`;
  return `<figure class="chart">${caption}${DRAW[chart.type](chart)}${numbers(chart)}</figure>`;
}
