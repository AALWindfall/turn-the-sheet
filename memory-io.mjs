// SPDX-License-Identifier: Apache-2.0
// Browser adapter for the file, path and digest operations used by the
// pinned Knolo readers and receipt CLI. One worker owns a single search
// at a time. No access to the host filesystem or persistent storage.
import { sha256Hex } from './node_modules/@knolo/core/dist/utils/sha256.js';

const utf8 = new TextEncoder();
const strict = new TextDecoder('utf8', { fatal: true, ignoreBOM: true });
const bytes = (value) => typeof value === 'string' ? utf8.encode(value) : value;
const valid = (ok) => { if (!ok) throw new Error('Unsupported local I/O operation.'); };
const files = new Map();
const audit = '/test/audit';
export const companionPath = '/test/other.v5';
export const imagePath = '/test/source.v5';
export const policyPath = '/test/policy.json';
export const auditDir = audit;
export const bundlePath = '/test/redacted.json';

export function clear() { files.clear(); }
export function mount(image, policy, companion) {
  clear();
  valid(image instanceof Uint8Array && policy instanceof Uint8Array);
  files.set(imagePath, image);
  files.set(policyPath, policy);
  if (companion !== undefined) {
    valid(companion instanceof Uint8Array);
    files.set(companionPath, companion);
  }
}

export function hash(data) {
  if (typeof data === 'string') return sha256Hex(utf8.encode(data));
  valid(data instanceof Uint8Array);
  return sha256Hex(data);
}

export function createHash(name) {
  valid(name === 'sha256');
  return { update(data) {
    const value = hash(data);
    return { digest(format) { valid(format === 'hex'); return value; } };
  } };
}
export const randomUUID = () => globalThis.crypto.randomUUID();
export const homedir = () => { throw new Error('No registry or home directory.'); };
export const isAbsolute = (s) => typeof s === 'string' && s.startsWith('/');
export function resolve(...parts) {
  let full = '';
  for (const part of parts) {
    valid(typeof part === 'string');
    full = isAbsolute(part) ? part : full + '/' + part;
  }
  valid(/^\/test(?:\/[A-Za-z0-9_.-]+)*$/.test(full));
  valid(full.split('/').every((s) => s !== '.' && s !== '..'));
  return full;
}
export const join = (...parts) => resolve(...parts);
export const dirname = (p) => resolve(p).slice(0, p.lastIndexOf('/'));
export const basename = (p) => resolve(p).split('/').pop();
export default { isAbsolute, resolve, join, dirname, basename };

// The CLI requests raw bytes and then decodes the bundle as utf8.
class LocalBytes extends Uint8Array {
  toString(encoding) { valid(encoding === 'utf8'); return strict.decode(this); }
}

function get(path) {
  const data = files.get(path);
  if (!data) throw Object.assign(new Error('File unavailable.'), { code: 'ENOENT' });
  return data;
}
export async function readFile(path, encoding) {
  valid(!encoding || encoding === 'utf8');
  const data = get(path);
  return encoding ? strict.decode(data) : new LocalBytes(data);
}
export async function stat(path, options) {
  const size = get(path).byteLength;
  return { size: options?.bigint ? BigInt(size) : size, mtimeNs: 1n, mtimeMs: 1, isFile: () => true };
}
export async function readdir(path, options) {
  valid(path === audit && options?.withFileTypes);
  return [...files.keys()].filter((p) => p.startsWith(audit + '/')).map((p) => ({
    name: basename(p), isFile: () => true,
  }));
}
export async function mkdir(path, options) { valid((path === audit || path === '/test') && options?.recursive); }
function writable(path) {
  resolve(path);
  valid(path.startsWith(audit + '/') || path === bundlePath || /^\/test\/\.redacted\.json\.\d+\.next$/.test(path));
}
export async function writeFile(path, value) {
  writable(path);
  const data = bytes(value);
  valid(!files.has(path) && data instanceof Uint8Array);
  if (data.length > 4 * 1024 * 1024) {
    throw Object.assign(new Error('In-memory file too large.'), { code: 'IO_LIMIT' });
  }
  files.set(path, new Uint8Array(data));
}
export async function rename(from, to) {
  writable(from);
  writable(to);
  valid(!files.has(to));
  files.set(to, get(from));
  files.delete(from);
}
export async function unlink(path) { writable(path); valid(files.delete(path)); }
