// Shows one session's pages in one browser tab. Started by `estampes.mjs show`, it runs until the
// session ends, then deletes the session's folder.
//
//   node server.mjs <session folder>
import { spawn } from 'node:child_process';
import { randomBytes } from 'node:crypto';
import { readFileSync, rmSync, writeFileSync } from 'node:fs';
import http from 'node:http';
import path from 'node:path';
import { alive, NAME, readJson, Trouble } from './common.mjs';
import { buildPage } from './page.mjs';

const folder = path.resolve(process.argv[2]);
const token = randomBytes(24).toString('hex');
const { claude } = readJson(path.join(folder, 'session.json')) ?? {};

/** How long an open tab gets to draw a page before a new tab is opened, and how long that one gets. */
const OPEN_TAB_WAIT = 6_000;
const NEW_TAB_WAIT = 25_000;

const ASSETS = {
  '/lib/mermaid.min.js': new URL('../vendor/mermaid.min.js', import.meta.url),
  '/lib/diagrams.js': new URL('./browser/diagrams.js', import.meta.url),
  '/lib/report.js': new URL('./browser/report.js', import.meta.url),
};
const SHELL = readFileSync(new URL('./browser/shell.html', import.meta.url), 'utf8').replace('{{name}}', NAME);

let origin;
/** The page on show: { rev, title, html, number }. */
let current = null;
/** The event streams of the open tabs. */
const tabs = new Set();
/** Takes the browser's report on the page being shown. */
let reported = () => undefined;

// --- Showing a page

function openBrowser(url) {
  const chosen = process.env.ESTAMPES_BROWSER;
  if (chosen === 'none') return false;
  const [command, ...args] = chosen
    ? [chosen, url]
    : process.platform === 'win32'
      ? ['rundll32', 'url.dll,FileProtocolHandler', url]
      : [process.platform === 'darwin' ? 'open' : 'xdg-open', url];
  const browser = spawn(command, args, { detached: true, stdio: 'ignore' });
  // Without a browser the page is still there, at the address Claude is given.
  browser.on('error', () => undefined);
  browser.unref();
  return true;
}

const tell = (tab, event, data) => tab.write(`event: ${event}\ndata: ${JSON.stringify(data)}\n\n`);
const announce = (tab) => tell(tab, 'page', { rev: current.rev, title: current.title });

/** Puts a page up and waits for the browser to say how it went. */
async function show(file) {
  const page = buildPage(readFileSync(file, 'utf8'), file.endsWith('.md') ? 'quick' : 'free', origin);
  current = { rev: (current?.rev ?? 0) + 1, title: page.title, html: page.html, number: path.parse(file).name };

  const report = new Promise((resolve) => (reported = resolve));
  const within = (time) => {
    let timer;
    return Promise.race([report, new Promise((resolve) => (timer = setTimeout(resolve, time, null)))]).finally(() => clearTimeout(timer));
  };

  let how = 'replaced';
  let drawn = null;
  if (tabs.size > 0) {
    tabs.forEach(announce);
    drawn = await within(OPEN_TAB_WAIT);
  }
  // No tab, or one the browser has put to sleep.
  if (!drawn) {
    how = openBrowser(`${origin}/`) ? 'opened' : 'unopened';
    if (how === 'opened') drawn = await within(NEW_TAB_WAIT);
    if (how === 'opened' && !drawn) how = 'silent';
  }
  return { title: page.title, errors: [...page.errors, ...(drawn?.errors ?? [])], how };
}

function receive({ rev, errors, drawn }) {
  if (rev !== current?.rev) return;
  if (drawn) writeFileSync(path.join(folder, `${current.number}.drawn`), drawn);
  reported({ errors });
}

// --- The end

function end() {
  for (const tab of tabs) {
    tell(tab, 'ended', {});
    tab.end();
  }
  try {
    rmSync(folder, { recursive: true, force: true, maxRetries: 3 });
  } catch {
    // Swept by a later session.
  }
  setTimeout(() => process.exit(0), 200);
}

// Covers what the SessionEnd hook cannot: a closed window, a crash.
if (claude) setInterval(() => alive(claude) || end(), 5_000);
else setTimeout(end, 12 * 60 * 60 * 1000);

// --- Requests

/** What a page may do: run its own scripts and styles, and load nothing from anywhere else. */
const pagePolicy = () =>
  [
    "default-src 'none'",
    `script-src 'unsafe-inline' 'unsafe-eval' data: blob: ${origin}/lib/`,
    "style-src 'unsafe-inline' data:",
    'img-src data: blob:',
    'font-src data:',
    'media-src data: blob:',
    'worker-src blob:',
    "form-action 'none'",
    "base-uri 'none'",
    `frame-ancestors ${origin}`,
  ].join('; ');

async function readBody(request) {
  const chunks = [];
  for await (const chunk of request) chunks.push(chunk);
  return JSON.parse(Buffer.concat(chunks).toString('utf8'));
}

async function answer(request, response) {
  const send = (status, type, body, headers = {}) => {
    response.writeHead(status, { 'content-type': `${type}; charset=utf-8`, 'cache-control': 'no-store', 'x-content-type-options': 'nosniff', ...headers });
    response.end(body);
  };
  // A website that points its own name at this computer would send that name here.
  if (request.headers.host !== new URL(origin).host) return send(403, 'text/plain', 'Not here.');
  const { pathname } = new URL(request.url, origin);

  if (request.method === 'POST') {
    if (request.headers['x-estampes'] !== token) return send(403, 'text/plain', 'Not allowed.');
    const body = await readBody(request);
    if (pathname === '/show') return send(200, 'application/json', JSON.stringify(await show(body.file)));
    if (pathname === '/report') {
      receive(body);
      return send(200, 'application/json', '{}');
    }
    if (pathname === '/end') {
      send(200, 'application/json', '{}');
      return end();
    }
  } else if (pathname === '/') {
    // A page's own policy cannot stop it from going to another website, with data in the address. This one can.
    return send(200, 'text/html', SHELL.replace('{{token}}', token), { 'content-security-policy': `frame-src ${origin}/page/; frame-ancestors 'none'` });
  } else if (pathname === '/events') {
    response.writeHead(200, { 'content-type': 'text/event-stream', 'cache-control': 'no-store' });
    response.write(': hello\n\n');
    tabs.add(response);
    response.on('close', () => tabs.delete(response));
    if (current) announce(response);
    return;
  } else if (current && pathname === `/page/${current.rev}`) {
    return send(200, 'text/html', current.html, { 'content-security-policy': pagePolicy() });
  } else if (Object.hasOwn(ASSETS, pathname)) {
    return send(200, 'text/javascript', readFileSync(ASSETS[pathname]));
  }
  send(404, 'text/plain', 'There is no such page.');
}

const server = http.createServer((request, response) => {
  answer(request, response).catch((error) => {
    if (!response.headersSent) response.writeHead(500, { 'content-type': 'text/plain; charset=utf-8' });
    response.end(error instanceof Trouble ? error.message : error.stack);
  });
});

const fail = (error) => process.send?.({ error: error.message }, () => process.exit(1));
server.on('error', fail);
server.listen(0, '127.0.0.1', () => {
  const { port } = server.address();
  origin = `http://127.0.0.1:${port}`;
  const about = { port, token, pid: process.pid };
  writeFileSync(path.join(folder, 'server.json'), JSON.stringify(about), { mode: 0o600 });
  process.send?.(about);
});
