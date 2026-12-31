// SPDX-License-Identifier: Apache-2.0
// Only use a trusted checkout. Its code runs with your account's permissions.
import { execFileSync } from 'node:child_process';
import { lstatSync, mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { file } from '../read-window.mjs';
import { encode, parse } from '../receipt-map/files.mjs';
import { check, shape } from '../window-logic.mjs';
import { checkQuote } from './inspect.mjs';
import { fromConfig } from './config.mjs';
import { printedPair } from './packet.mjs';

const MiB = 1024 * 1024;
const framework = 'microsoft_agent_framework_python';
const hosts = ['mcp-stdio-client', 'ai-sdk', 'mastra', 'openai_agents_js', framework];
const orders = ['policy-only', 'windows-first', 'policy-first'];
let hint = 'Use node quote/collect.mjs TRUSTED_CHECKOUT HOST [--python PATH] [--order ORDER] ' +
  '[--out NEW_DIR | --pair NEW.zip]. Hosts: ' + hosts.join(', ') + '. Orders: ' + orders.join(', ') + '.';

async function collect(root, host, order, python) {
  hint = 'Check the trusted knolo-core checkout and the temporary directory.';
  check(parse(file(join(root, 'package.json'), MiB)).name === 'knolo-monorepo');
  const dir = mkdtempSync(resolve(tmpdir(), 'sheet-quote-'));
  try {
    const config = join(dir, 'knolo-mcp.json');
    const settings = order === 'policy-only' ? config : join(dir, 'two.json');
    const env = {
      HOME: dir, USERPROFILE: dir, APPDATA: dir, LOCALAPPDATA: dir,
      TMP: dir, TEMP: dir, TMPDIR: dir, KNOLO_MCP_CONFIG: settings,
      KNOLO_MCP_COMMAND: process.execPath, OPENAI_AGENTS_DISABLE_TRACING: '1',
      KNOLO_MCP_ARGS: JSON.stringify([join(root, 'packages/mcp/bin/knolo-mcp.mjs')]),
    };
    if (process.platform === 'win32') env.SystemRoot = process.env.SystemRoot;
    const options = {
      cwd: dir, env, windowsHide: true, timeout: 60000, maxBuffer: 4 * MiB, stdio: 'pipe',
    };
    const run = (script, ...args) => execFileSync(process.execPath, [
      ...(script.endsWith('.ts') ? ['--experimental-strip-types'] : []), join(root, script), ...args,
    ], options);

    hint = 'Build the upstream workspaces and check the synthetic support fixture.';
    run('examples/google_adk_python/prepare-fixture.mjs', dir);
    const image = file(join(dir, 'support.v5'), 16 * MiB);
    check(image.equals(file(new URL('./support-policy.v5', import.meta.url), 16 * MiB)));
    if (settings !== config) {
      const plan = parse(file(config, MiB));
      const win = join(root, 'examples/windows-node-ci-pack/verification');
      check(file(join(win, 'skills.v5'), 16 * MiB).equals(file(new URL('../windows.v5', import.meta.url), 16 * MiB)));
      const { sha256, stateRoot } = parse(file(join(win, 'pins.json'), MiB)).scopes.skills;
      const mount = { id: 'skills', path: join(win, 'skills.v5'), policyPath: join(win, 'policy.json'),
        sha256, stateRoot, agents: [plan.agentId], principal: 'box:reader' };
      if (order === 'windows-first') plan.mounts.unshift(mount);
      else plan.mounts.push(mount);
      writeFileSync(settings, encode(plan), { flag: 'wx', mode: 0o600 });
    }

    hint = 'Check the upstream example and dependencies. For openai_agents_js install its own lockfile too.';
    const sdk = host === 'openai_agents_js';
    // Use the given environment directly. Do not discover an interpreter,
    // run an activation script, or import the user's site packages.
    if (python) hint = 'Use a trusted Python executable with the example requirements installed. Check the local build.';
    const stdout = python ? execFileSync(python, [
      '-E', '-s', '-B', '-X', 'utf8', join(root, 'examples', framework, 'smoke.py'),
    ], options) : run('examples/' + host + (sdk ? '/smoke.ts' : '/smoke.mjs'));
    const quote = parse(stdout);
    const extra = python ? ['objectId', 'verified'] : sdk ? ['quoteCheck'] : [];
    shape(quote, ['modelCalled', 'tools', 'excerpt', 'receiptId', ...extra]);
    check(quote.modelCalled === false && Array.isArray(quote.tools) &&
      quote.tools.every(name => typeof name === 'string' && /^knolo_[a-z_]+$/.test(name)));
    if (python) check(quote.verified === true && typeof quote.objectId === 'string');
    if (sdk) check(quote.quoteCheck.originalMatches === true && quote.quoteCheck.editedMatches === false &&
      quote.quoteCheck.imageVerified === true);
    const evidence = await fromConfig(stdout, settings, text => { hint = text; });
    return { stdout, ...evidence };
  } finally {
    try {
      rmSync(dir, { recursive: true, force: true, maxRetries: 3 });
    } catch {
      hint = 'Could not remove the temporary sheet-quote- folder. Check your system temporary directory.';
      throw Error();
    }
  }
}

try {
  const [checkout, host, ...flags] = process.argv.slice(2);
  check(checkout && !checkout.startsWith('-') && hosts.includes(host));
  let python;
  if (host === framework) {
    hint = 'For microsoft_agent_framework_python give --python PATH before the other options.';
    check(flags[0] === '--python' && flags[1] && !flags[1].startsWith('-'));
    python = resolve(flags.splice(0, 2)[1]);
  }
  hint = 'Check --order, then optionally supply --out NEW_DIR or --pair NEW.zip.';
  const order = flags[0] === '--order' ? flags.splice(0, 2)[1] : 'policy-only';
  check(orders.includes(order));
  const pair = flags[0] === '--pair';
  check(!flags.length || (flags.length === 2 && (pair || flags[0] === '--out') && flags[1] && !flags[1].startsWith('-')));
  if (pair) check(/\.zip$/i.test(flags[1]));
  const out = flags.length && resolve(flags[1]);
  hint = 'Choose a new output inside an existing writable folder.';
  if (out) check(!lstatSync(out, { throwIfNoEntry: false }));
  const inputs = await collect(resolve(checkout), host, order, python);
  const result = checkQuote(inputs, text => { hint = text; });
  if (pair) {
    // Explicit forensic copy of this synthetic run. A mismatch still exits
    // 1 and carries the original receipt. Never substitute a matching one.
    hint = 'Check the ZIP destination. Discard any partial file and choose a new path.';
    const read = name => file(new URL('../' + name, import.meta.url), MiB);
    const packet = printedPair(inputs, host + ' / ' + order, read('LICENSE'), read('NOTICE'));
    writeFileSync(out, new Uint8Array(await packet.arrayBuffer()), { flag: 'wx', mode: 0o600 });
  } else if (out && result.matched) {
    hint = 'Check the destination. Discard any partial copy and choose a new directory.';
    mkdirSync(out, { mode: 0o700 });
    const save = (name, data) => writeFileSync(join(out, name), data, { flag: 'wx', mode: 0o600 });
    save('stdout.json', inputs.stdout);
    save('support.v5', inputs.image);
    save('receipt.json', inputs.bundle);
  }
  console.log(JSON.stringify(result, null, 2));
  if (!result.matched) process.exitCode = 1;
} catch {
  console.error('Quote collection stopped. ' + hint);
  process.exitCode = 2;
}
