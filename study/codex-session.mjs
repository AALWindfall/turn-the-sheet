// SPDX-License-Identifier: Apache-2.0
// Optional smoke test for a locally installed Codex CLI. No model requests.
// Use the app-server's own MCP connection in an ephemeral, read-only thread.
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { once } from 'node:events';
import { mkdirSync, statSync, writeFileSync } from 'node:fs';
import { basename, dirname, isAbsolute, join, resolve } from 'node:path';
import { createInterface } from 'node:readline';
import { RowError } from '../slate.mjs';

const name = 'sheet_offline';
const expected = ['knolo_get', 'knolo_search', 'knolo_status', 'knolo_verify'];

export function codexSession(exe, isolated) {
  if (
    !isAbsolute(exe) ||
    !/^codex(?:\.exe)?$/i.test(basename(exe)) ||
    !statSync(exe, { throwIfNoEntry: false })?.isFile()
  )
    throw new RowError('Supply the absolute path to a trusted Codex executable.', 'wording');
  return async function appServer(config, run, program) {
    const cwd = dirname(config);
    const home = join(cwd, 'client');
    mkdirSync(home, { mode: 0o700 });
    const settings = [
      'check_for_update_on_startup = false',
      'cli_auth_credentials_store = "file"',
      '[analytics]',
      'enabled = false',
      '[mcp_servers.' + name + ']',
      'command = ' + JSON.stringify(process.execPath),
      'args = ' + JSON.stringify([program, '--config', config]),
      'cwd = ' + JSON.stringify(cwd),
      'startup_timeout_sec = 25',
    ];
    writeFileSync(join(home, 'config.toml'), settings.join('\n') + '\n', { flag: 'wx', mode: 0o600 });
    const env = {
      ...isolated,
      CODEX_HOME: home,
      HOME: home,
      USERPROFILE: home,
      APPDATA: home,
      LOCALAPPDATA: home,
    };
    const child = spawn(exe, ['app-server', '--stdio'], {
      cwd,
      env,
      windowsHide: true,
      stdio: ['pipe', 'pipe', 'ignore'],
    });
    const stop = once(child, 'close').catch(() => null);
    const lines = createInterface({ input: child.stdout, crlfDelay: Infinity })[Symbol.asyncIterator]();
    const send = (packet) => child.stdin.write(JSON.stringify(packet) + '\n');
    child.stdin.on('error', () => child.kill());
    let id = 0;
    async function rpc(method, params) {
      send({ method, params, id: ++id });
      const timer = setTimeout(() => child.kill(), 45000);
      try {
        for (;;) {
          const line = await lines.next();
          if (line.done) throw Error('Codex stopped during ' + method);
          const msg = JSON.parse(line.value);
          if (msg.method && msg.id != null) throw Error('Unexpected server request');
          if (msg.id !== id) continue;
          if (msg.error) throw Error('Codex rejected ' + method);
          return msg.result;
        }
      } finally {
        clearTimeout(timer);
      }
    }
    try {
      const init = await rpc('initialize', {
        clientInfo: { name: 'sheet_check', title: 'Sheet check', version: '1.0.0' },
        capabilities: { experimentalApi: true },
      });
      if (init.codexHome) assert.equal(resolve(init.codexHome), resolve(home));
      send({ method: 'initialized', params: {} });
      const opened = await rpc('thread/start', { ephemeral: true, cwd, sandbox: 'read-only' });
      const threadId = opened.thread.id;
      const inventory = await rpc('mcpServerStatus/list', { threadId, serverName: name, limit: 10 });
      assert.equal(inventory.data.length, 1);
      assert.deepEqual(Object.keys(inventory.data[0].tools).sort(), expected);
      await run(async (tool, args) => {
        assert.ok(expected.includes(tool));
        const reply = await rpc('mcpServer/tool/call', { threadId, server: name, tool, arguments: args });
        assert.ok(!reply.isError && reply.content.length === 1 && reply.content[0].type === 'text');
        assert.deepEqual(JSON.parse(reply.content[0].text), reply.structuredContent);
        return reply.structuredContent;
      });
    } finally {
      child.stdin.end();
      const timer = setTimeout(() => child.kill(), 7000);
      try {
        await stop;
      } finally {
        clearTimeout(timer);
      }
    }
  };
}
