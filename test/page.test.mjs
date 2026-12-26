import assert from 'node:assert/strict';
import { test } from 'node:test';
import { drawChart } from '../src/chart.mjs';
import { NAME } from '../src/common.mjs';
import { buildPage } from '../src/page.mjs';

const ORIGIN = 'http://127.0.0.1:1';
const chart = (type, table, options = '') => drawChart(`type: ${type}\n${options}\n${table}`);
const count = (text, part) => text.split(part).length - 1;

test('a quick page takes its title from the first heading, without Markdown', () => {
  const { title, html, errors } = buildPage('# The `login` *flow* & more\n\nText', 'quick', ORIGIN);
  assert.equal(title, 'The login flow & more');
  assert.match(html, /<title>The login flow &amp; more<\/title>/);
  assert.deepEqual(errors, []);
});

test('a quick page loads only the scripts it needs, and marks those a kept copy leaves out', () => {
  const plain = buildPage('# A\n\nText', 'quick', ORIGIN).html;
  assert.ok(!plain.includes('mermaid.min.js') && !plain.includes('pointermove'));
  const full = buildPage('# A\n```mermaid\nflowchart LR\n  A --> B\n```\n```chart\n| a | b |\n| x | 1 |\n```', 'quick', ORIGIN).html;
  assert.match(full, /<figure class="diagram">flowchart LR\n {2}A --&gt; B<\/figure>/);
  assert.match(full, /<script data-live src="[^"]*mermaid.min.js">/);
  assert.match(full, /pointermove/);
});

test('a chart that cannot be drawn is reported by number, and the page still has the rest', () => {
  const { html, errors } = buildPage('# A\n```chart\n| a | b |\n| x | 1 |\n```\n```chart\n| a | b |\n| x | many |\n```\n\nThe end', 'quick', ORIGIN);
  assert.deepEqual(errors, ['Chart 2: Row 1, column "b": "many" is not a number.']);
  assert.match(html, /could not be drawn/);
  assert.match(html, /The end/);
});

const quick = (source) => buildPage(source, 'quick', ORIGIN);

test('a kept copy says its name and version, which the live page leaves to the frame', () => {
  assert.match(NAME, /^Estampes \d+\.\d+\.\d+$/);
  const { html } = quick('# A');
  assert.ok(html.includes(`<footer class="made">${NAME}</footer>`));
  assert.match(html, /<style data-live>\.made \{ display: none; \}<\/style>/);
});

test('equations are drawn in lines, in tables and on their own', () => {
  const { title, html, errors } = quick('# The $E$ law\n\nSo $E = mc^2$, or the $n$th.\n$$\n\\int_0^1 x\\,dx\n$$\nAfter it.\n\n| a |\n| --- |\n| $\\alpha \\vert \\beta$ |\n');
  assert.equal(title, 'The E law');
  assert.deepEqual(errors, []);
  assert.equal(count(html, 'class="katex"'), 5);
  assert.equal(count(html, 'class="equation"'), 1);
  assert.match(html, /<p>After it\.<\/p>/);
  // Its fonts are inside, and only there when they are needed.
  assert.match(html, /font-family:KaTeX_Main;[^}]*src:url\(data:font\/woff2/);
  assert.ok(!html.includes('url(fonts/'));
  assert.ok(!quick('# A').html.includes('KaTeX'));
});

test('prices, code and escaped signs are not equations', () => {
  for (const text of ['It costs $5 and $10.', 'From $5-$10 a month.', 'Use `$a` and `$b`.', '\\$x\\$ stays.', 'Run $a `b$`.', 'Only $$ here.', '```\n$$\nx\n$$\n```']) {
    assert.ok(!quick(text).html.includes('KaTeX'), text);
  }
});

test('an equation that cannot be drawn is reported by number', () => {
  const { html, errors } = quick('# A\n\n$x$ and $\\frac{1$ and <b>on</b>');
  assert.equal(errors.length, 1);
  assert.match(errors[0], /^Equation 2: .*expected '}'.*frac/);
  assert.match(html, /<code class="failed">\\frac\{1<\/code>/);
});

test('free HTML stays as written, with the report added on an existing line', () => {
  const source = '<!doctype html>\n<html><head lang="en">\n<title>Mine</title></head>\n<body><header>Hi</header></body></html>';
  const { title, html } = buildPage(source, 'free', ORIGIN);
  assert.equal(title, 'Mine');
  assert.equal(html.replace(`<script src="${ORIGIN}/lib/report.js"></script>`, ''), source);
  assert.match(html, /<head lang="en"><script/);
  assert.match(buildPage('<header>Hi</header>', 'free', ORIGIN).html, /^<!doctype html><script[^>]*><\/script><header>/);
});

test('one series of bars prints each value, and several get a legend and tooltips', () => {
  const one = chart('bar', '| a | ms |\n| --- | ---: |\n| x | 1,200 |\n| y | 30 |', 'unit: ms');
  assert.match(one, />1,200 ms<\/text>/);
  assert.ok(!one.includes('legend') && !one.includes('data-tip'));
  const two = chart('bar', '| a | p50 | p95 |\n| x | 1 | 2 |\n| y | 3 | 4 |');
  assert.match(two, /class="legend"/);
  assert.equal(count(two, 'data-tip='), 2);
});

test('negative bars go left of zero', () => {
  const html = chart('bar', '| a | b |\n| up | 10 |\n| down | −5 |');
  const [up, down] = [...html.matchAll(/d="M([\d.]+),[\d.]+H([\d.]+)/g)].map(([, from, to]) => [Number(from), Number(to)]);
  assert.equal(up[0], down[0]);
  assert.ok(up[1] > up[0] && down[1] < down[0]);
  assert.match(html, />−5<\/text>/);
});

test('a stack adds up its parts and refuses negative ones', () => {
  assert.match(chart('stack', '| a | b | c |\n| x | 10 | 5 |', 'unit: $'), />\$15<\/text>/);
  assert.throws(() => chart('stack', '| a | b |\n| x | -1 |'), /cannot show negative/);
});

test('a line breaks where a number is missing', () => {
  const html = chart('line', '| day | n |\n| 1 | 1 |\n| 2 | 2 |\n| 3 | |\n| 4 | 2 |\n| 5 | 3 |');
  assert.equal(count(html, '<polyline'), 2);
  assert.ok(!html.includes('NaN'));
});

test('charts of odd numbers have no broken coordinates', () => {
  for (const type of ['bar', 'stack', 'line']) {
    for (const cells of ['0 | 0', '5 | 5', '0.001 | 0.002', '1000000 | 3', ' | 4']) {
      const html = chart(type, `| a | b | c |\n| x | ${cells} |`);
      assert.ok(!/NaN|Infinity|undefined/.test(html), `${type} of ${cells}`);
    }
  }
});

/** The numbers along a chart's axis. */
const marks = (values, unit = '$') => [...chart('line', `| x | v |\n${values.map((value, i) => `| p${i} | ${value} |`).join('\n')}`, `unit: ${unit}`).matchAll(/class="quiet"[^>]*>([^<p]*)</g)].map(([, text]) => text);

test('the numbers along an axis share one style, and none is rounded', () => {
  assert.deepEqual(marks([0, 14974]), ['$0', '$5K', '$10K', '$15K']);
  assert.deepEqual(marks([0, 4800]), ['$0', '$2,000', '$4,000', '$6,000']);
  assert.deepEqual(marks([10000, 11000]), ['$10,000', '$10,250', '$10,500', '$10,750', '$11,000']);
  assert.deepEqual(marks([100000, 100090]), ['$100,000', '$100,025', '$100,050', '$100,075', '$100,100']);
  assert.deepEqual(marks([-20000, 15000]), ['−$20K', '−$10K', '$0', '$10K', '$20K']);
  assert.deepEqual(marks([0.1, 0.3], '%'), ['0%', '0.1%', '0.2%', '0.3%']);
  for (const values of [[0.001, 0.004], [1.001, 1.004], [1e6, 1.9e6], [3, 7e9], [0, 1e-7]]) {
    const all = marks(values);
    assert.equal(new Set(all).size, all.length, all.join(' '));
  }
});

test('small numbers are not rounded away', () => {
  const html = chart('bar', '| a | b |\n| x | 0.001 |\n| y | 1.004 |\n| z | 45.33333 |');
  for (const text of ['0.001', '1.004', '45.33']) assert.ok(html.includes(`>${text}</text>`), text);
  // The table has them as they were given.
  assert.match(html, /<td>45\.33333<\/td>/);
});

test('labels of wide characters have enough room', () => {
  // As measured in a browser: two digits of 48 and a percent sign of 82, at 15 pixels.
  const [, x] = /<text x="([\d.]+)"[^>]*>10%</.exec(chart('bar', '| a | b |\n| 2% | 1 |\n| 10% | 2 |'));
  assert.ok(Number(x) >= ((48 + 48 + 82) * 15) / 100, x);
});

test('a chart says what is wrong with its block', () => {
  assert.throws(() => chart('pie', '| a | b |\n| x | 1 |'), /"pie" is not a chart type. Use bar, stack, line/);
  assert.throws(() => chart('bar', '| a | b |'), /at least one row/);
  assert.throws(() => chart('bar', '| a | b |\n| x | 1 | 2 |'), /Row 1 has 3 cells and the header has 2/);
  assert.throws(() => chart('bar', 'colour: red\n| a | b |\n| x | 1 |'), /"colour: red" is neither an option/);
  assert.throws(() => chart('bar', `| a |${' s |'.repeat(9)}\n| x |${' 1 |'.repeat(9)}`), /9 series/);
});

test('what is written in a chart cannot become markup', () => {
  const html = chart('bar', '| a | <b>one</b> | two |\n| "><script>x</script> | 1 | 2 |', 'title: <i>T</i>');
  assert.ok(!/<script|<b>|<i>/.test(html));
});
