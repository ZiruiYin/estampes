import { readFileSync } from 'node:fs';

/** A problem worth telling in its own words, without a stack. */
export class Trouble extends Error {}

/** The file's JSON, or null if it is missing or half written. */
export function readJson(file) {
  try {
    return JSON.parse(readFileSync(file, 'utf8'));
  } catch {
    return null;
  }
}

/** The name and version that pages show. */
export const NAME = `Estampes ${readJson(new URL('../.claude-plugin/plugin.json', import.meta.url)).version}`;

/** Whether a process with this id is running. */
export function alive(pid) {
  try {
    process.kill(pid, 0);
    return true;
  } catch (error) {
    return error.code === 'EPERM';
  }
}

export const escapeHtml = (text) =>
  String(text).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
