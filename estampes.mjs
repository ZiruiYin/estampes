// Estampes: temporary pages that go beside Claude's answers.
//
//   node estampes.mjs open <session> <project>   prepare the session's folder, say where to write
//   node estampes.mjs show <file>                show a page, say what went wrong in it if anything did
//   node estampes.mjs keep <file> [name]         save a page into the project
//   node estampes.mjs end                        delete the session's pages (the SessionEnd hook)
//
// Claude reads what this prints. It always ends without an error code: a skill whose command
// fails never reaches Claude, so the reason would be lost.
//
// ESTAMPES_BROWSER=none never opens a browser. Any other value is the program to open pages with.
import { spawn } from 'node:child_process';
import { existsSync, mkdirSync, readFileSync, readdirSync, realpathSync, rmSync, statSync, writeFileSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { alive, readJson, Trouble } from './src/common.mjs';

const SERVER = fileURLToPath(new URL('./src/server.mjs', import.meta.url));
const DAY = 24 * 60 * 60 * 1000;

/** Holds one folder for each session. The skill's frontmatter lets Claude write here without asking. */
function baseFolder() {
  const wanted = process.env.ESTAMPES_DIR ?? (process.platform === 'win32' ? path.join(os.tmpdir(), 'estampes') : `/tmp/estampes-${process.getuid()}`);
  mkdirSync(wanted, { recursive: true, mode: 0o700 });
  return realpathSync.native(wanted);
}

function sessionFolder(session) {
  if (!/^[\w-]+$/.test(session ?? '')) throw new Trouble('The session has no usable id.');
  return path.join(baseFolder(), session);
}

/** Forward slashes work in every tool and shell Claude may use. */
const forClaude = (file) => file.replaceAll('\\', '/');

/** Removes what a crash or a restart left behind. */
function sweep(base) {
  for (const name of readdirSync(base)) {
    const folder = path.join(base, name);
    try {
      const { claude } = readJson(path.join(folder, 'session.json')) ?? {};
      if (Date.now() - statSync(folder).mtimeMs > DAY && !(claude && alive(claude))) rmSync(folder, { recursive: true, force: true });
    } catch {
      // In use, or already gone.
    }
  }
}

function open(session, project) {
  const folder = sessionFolder(session);
  sweep(path.dirname(folder));
  mkdirSync(folder, { recursive: true });
  const claude = Number(process.env.CLAUDE_PID) || null;
  writeFileSync(path.join(folder, 'session.json'), JSON.stringify({ project: realpathSync.native(project || process.cwd()), claude }));
  const used = readdirSync(folder).map((name) => Number(/^(\d+)\.(md|html)$/.exec(name)?.[1] ?? 0));
  const next = forClaude(path.join(folder, String(Math.max(0, ...used) + 1)));
  console.log(`Quick format: ${next}.md`);
  console.log(`Free HTML:    ${next}.html`);
}

/** The page's file and its session's folder. */
function locate(given) {
  if (!given) throw new Trouble('Say which page: the path of its .md or .html file.');
  const file = path.resolve(given);
  if (!existsSync(file)) throw new Trouble(`There is no file at ${forClaude(file)}. Pages are deleted when their session ends.`);
  if (!/^\d+\.(md|html)$/.test(path.basename(file)) || !existsSync(path.join(path.dirname(file), 'session.json'))) {
    throw new Trouble(`${forClaude(file)} is not one of this session's pages. Use the path that Estampes gave you.`);
  }
  return { file, folder: path.dirname(file) };
}

async function ask(server, what, body, wait) {
  const response = await fetch(`http://127.0.0.1:${server.port}/${what}`, {
    method: 'POST',
    headers: { 'content-type': 'application/json', 'x-estampes': server.token },
    body: JSON.stringify(body),
    signal: AbortSignal.timeout(wait),
  });
  if (!response.ok) throw new Trouble(await response.text());
  return response.json();
}

function runningServer(folder) {
  const server = readJson(path.join(folder, 'server.json'));
  return server && alive(server.pid) ? server : null;
}

/** Starts the session's server and waits until it listens. It outlives this command. */
function startServer(folder) {
  return new Promise((resolve, reject) => {
    const child = spawn(process.execPath, [SERVER, folder], {
      // Not the plugin's folder: Windows could not update the plugin while a program runs in it.
      cwd: os.homedir(),
      detached: true,
      windowsHide: true,
      stdio: ['ignore', 'ignore', 'ignore', 'ipc'],
    });
    const fail = (reason) => {
      clearTimeout(timer);
      reject(new Trouble(`The page's server did not start: ${reason}`));
    };
    const timer = setTimeout(() => {
      child.kill();
      fail('it gave no answer within 10 seconds.');
    }, 10_000);
    child.on('error', (error) => fail(error.message));
    child.on('exit', (code) => fail(`it stopped with code ${code}.`));
    child.on('message', (message) => {
      if (message.error) return fail(message.error);
      clearTimeout(timer);
      child.removeAllListeners('exit');
      child.disconnect();
      child.unref();
      resolve(message);
    });
  });
}

async function show(given) {
  const { file, folder } = locate(given);
  const server = runningServer(folder) ?? (await startServer(folder));
  const { title, errors, how } = await ask(server, 'show', { file }, 60_000);
  const url = `http://127.0.0.1:${server.port}/`;
  const where = {
    opened: `Opened "${title}" in the browser, at ${url}`,
    replaced: `"${title}" replaced the page in the tab that was already open, at ${url}`,
    unopened: `"${title}" is ready at ${url}, but no browser was opened.`,
    silent: `"${title}" is ready at ${url}, but no browser has shown it yet. Give the person that address.`,
  };
  console.log(where[how]);
  if (errors.length > 0) {
    console.log(`\nParts of the page did not work. Fix them in ${forClaude(file)} and show it again:`);
    for (const error of errors) console.log(`- ${error}`);
  }
}

function keep(given, name) {
  const { file, folder } = locate(given);
  const number = path.parse(file).name;
  // A quick page is kept as the browser drew it, so the copy needs no scripts for its diagrams.
  const source = file.endsWith('.md') ? path.join(folder, `${number}.drawn`) : file;
  if (!existsSync(source)) throw new Trouble('That page has not been shown in a browser yet. Show it first, then keep it.');
  const html = readFileSync(source, 'utf8');
  const title = name || /<title>([^<]*)<\/title>/i.exec(html)?.[1] || 'page';
  const slug = title.replace(/&\w+;/g, ' ').toLowerCase().replace(/[^\p{L}\p{N}]+/gu, '-').slice(0, 60).replace(/^-+|-+$/g, '') || 'page';
  const now = new Date();
  const date = [now.getFullYear(), now.getMonth() + 1, now.getDate()].map((part) => String(part).padStart(2, '0')).join('-');
  const target = path.join(readJson(path.join(folder, 'session.json')).project, 'estampes');
  // Only with a new folder: one that was there may hold something else, or its .gitignore was deleted on purpose.
  const isNew = mkdirSync(target, { recursive: true }) !== undefined;
  if (isNew) writeFileSync(path.join(target, '.gitignore'), '# Keeps these pages out of git. Delete this file to commit them.\n*\n');
  for (let copy = 1; ; copy++) {
    const kept = path.join(target, `${date}-${slug}${copy > 1 ? `-${copy}` : ''}.html`);
    try {
      writeFileSync(kept, html, { flag: 'wx' });
      console.log(`Saved as ${forClaude(kept)}`);
      return;
    } catch (error) {
      if (error.code !== 'EEXIST') throw error;
    }
  }
}

async function end() {
  const folder = sessionFolder(JSON.parse(readFileSync(0, 'utf8')).session_id);
  if (!existsSync(folder)) return;
  const server = runningServer(folder);
  if (server) await ask(server, 'end', {}, 2_000).catch(() => undefined);
  rmSync(folder, { recursive: true, force: true, maxRetries: 3 });
}

const [command, ...given] = process.argv.slice(2);
const commands = { open, show, keep, end };
try {
  if (!Object.hasOwn(commands, command ?? '')) throw new Trouble(`Use one of: ${Object.keys(commands).join(', ')}.`);
  await commands[command](...given);
} catch (error) {
  console.log(`Estampes could not do that. ${error instanceof Trouble ? error.message : error.stack}`);
}
