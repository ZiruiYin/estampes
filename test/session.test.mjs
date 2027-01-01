import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, realpathSync, rmSync, utimesSync, writeFileSync } from 'node:fs';
import http from 'node:http';
import os from 'node:os';
import path from 'node:path';
import { after, test } from 'node:test';
import { fileURLToPath } from 'node:url';
import { alive, NAME, readJson } from '../src/common.mjs';

const CLI = fileURLToPath(new URL('../estampes.mjs', import.meta.url));
const root = realpathSync.native(mkdtempSync(path.join(os.tmpdir(), 'estampes-test-')));
const project = path.join(root, 'project');
const base = path.join(root, 'pages');
mkdirSync(project);
after(() => rmSync(root, { recursive: true, force: true, maxRetries: 5 }));

function estampes(args, { input = '', claude = process.pid } = {}) {
  return new Promise((resolve) => {
    const child = spawn(process.execPath, [CLI, ...args], { env: { ...process.env, ESTAMPES_DIR: base, ESTAMPES_BROWSER: 'none', CLAUDE_PID: String(claude) } });
    let output = '';
    child.stdout.on('data', (data) => (output += data));
    child.on('close', () => resolve(output.trim()));
    child.stdin.end(input);
  });
}

async function until(check) {
  for (const end = Date.now() + 15_000; Date.now() < end; await new Promise((resolve) => setTimeout(resolve, 50))) if (check()) return true;
  return false;
}

/** Opens a session and writes its first page. */
async function session(name, extension, content, options) {
  const opened = await estampes(['open', name, project], options);
  const file = new RegExp(`: +(.*\\.${extension})$`, 'm').exec(opened)[1];
  writeFileSync(file, content);
  return { file, folder: path.dirname(file), server: () => readJson(path.join(path.dirname(file), 'server.json')) };
}

/** A request with any headers, which fetch does not allow. */
const request = (port, where, { method = 'GET', headers = {} } = {}) =>
  new Promise((resolve, reject) => {
    http.request({ host: '127.0.0.1', port, path: where, method, headers }, (response) => {
      response.resume();
      resolve(response);
    }).on('error', reject).end();
  });

test('a page is shown, kept in the project, and deleted with its session', async () => {
  const html = '<!doctype html><title>Login Flow: été</title><p>Hello</p>';
  const { file, folder, server } = await session('one', 'html', html);
  assert.match(file, /\/1\.html$/);
  assert.match(await estampes(['show', file]), /^"Login Flow: été" is ready at http:\/\/127\.0\.0\.1:\d+\//);
  const { port, pid } = server();
  const page = await (await fetch(`http://127.0.0.1:${port}/page/1`)).text();
  assert.match(page, /<p>Hello<\/p>/);
  const frame = await (await fetch(`http://127.0.0.1:${port}/`)).text();
  assert.ok(frame.includes(`<footer>${NAME}</footer>`) && !frame.includes('{{'));

  // The next page gets the next number, and the same server.
  assert.match(await estampes(['open', 'one', project]), /2\.md/);
  await estampes(['show', file]);
  assert.equal(server().pid, pid);

  const kept = /Saved as (.*)/.exec(await estampes(['keep', file]))[1];
  assert.match(kept, /\/project\/estampes\/\d{4}-\d\d-\d\d-login-flow-été\.html$/);
  assert.equal(readFileSync(kept, 'utf8'), html);

  // Git ignores the new folder, until the person deletes the file that says so.
  const ignore = path.join(path.dirname(kept), '.gitignore');
  assert.match(readFileSync(ignore, 'utf8'), /^\*$/m);
  rmSync(ignore);
  assert.match(await estampes(['keep', file]), /login-flow-été-2\.html/);
  assert.match(await estampes(['keep', file, '../../My page']), /\/project\/estampes\/[\d-]+-my-page\.html/);
  assert.ok(!existsSync(ignore));

  await estampes(['end'], { input: JSON.stringify({ session_id: 'one' }) });
  assert.ok(!existsSync(folder));
  assert.ok(await until(() => !alive(pid)));
  assert.ok(existsSync(kept));
});

test('the server ends and cleans up when Claude is gone without a word', async () => {
  const claude = spawn(process.execPath, ['-e', 'setInterval(() => {}, 1000)']);
  const { file, folder, server } = await session('two', 'html', '<title>T</title>', { claude: claude.pid });
  await estampes(['show', file]);
  const { pid } = server();
  claude.kill();
  assert.ok(await until(() => !existsSync(folder) && !alive(pid)));
});

test('other websites can neither read the server nor command it', async () => {
  const { file, server } = await session('three', 'html', '<title>T</title>');
  await estampes(['show', file]);
  const { port, token } = server();
  assert.equal((await request(port, '/', { headers: { host: 'evil.example' } })).statusCode, 403);
  assert.equal((await request(port, '/end', { method: 'POST' })).statusCode, 403);
  assert.equal((await request(port, '/end', { method: 'POST', headers: { 'x-estampes': 'wrong' } })).statusCode, 403);
  const page = await request(port, '/page/1');
  assert.equal(page.statusCode, 200);
  assert.match(page.headers['content-security-policy'], /default-src 'none'/);
  // Without this a page could go to another website and take data with it.
  assert.match((await request(port, '/')).headers['content-security-policy'], new RegExp(`frame-src http://127\\.0\\.0\\.1:${port}/page/;`));
  assert.ok(token.length > 30);
  await estampes(['end'], { input: JSON.stringify({ session_id: 'three' }) });
});

test('old leftovers are swept, and the rest is left alone', async () => {
  for (const name of ['old', 'recent', 'busy']) {
    mkdirSync(path.join(base, name), { recursive: true });
    writeFileSync(path.join(base, name, 'session.json'), JSON.stringify({ project, claude: name === 'busy' ? process.pid : 2 ** 22 + 1 }));
  }
  const longAgo = new Date(Date.now() - 3 * 24 * 60 * 60 * 1000);
  for (const name of ['old', 'busy']) utimesSync(path.join(base, name), longAgo, longAgo);
  await estampes(['open', 'four', project]);
  const left = readdirSync(base);
  assert.ok(!left.includes('old') && left.includes('recent') && left.includes('busy'));
});

test('problems are told in words', async () => {
  assert.match(await estampes(['open', '../up', project]), /could not do that. The session has no usable id/);
  assert.match(await estampes(['show', path.join(root, 'none.md')]), /There is no file at/);
  writeFileSync(path.join(root, '1.md'), '# Not a page');
  assert.match(await estampes(['show', path.join(root, '1.md')]), /not one of this session's pages/);
  const { file } = await session('five', 'md', '# A');
  assert.match(await estampes(['keep', file]), /has not been shown in a browser yet/);
  assert.match(await estampes(['dance']), /Use one of: open, show, keep, end/);
});
