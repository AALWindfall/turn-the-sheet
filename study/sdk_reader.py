# SPDX-License-Identifier: Apache-2.0
"""Optional Python MCP client. From the checkout run python -I study/sdk_reader.py [--study]."""
import asyncio
import json
import os
import shutil
import subprocess
import sys
from contextlib import asynccontextmanager
from hashlib import sha256
from importlib.metadata import version
from pathlib import Path
from tempfile import TemporaryDirectory

from mcp import ClientSession, StdioServerParameters
from mcp.client.stdio import stdio_client
from mcp.types import Implementation


def load(path):
    return json.loads(path.read_bytes())


def digest(path):
    return 'sha256-' + sha256(path.read_bytes()).hexdigest()


async def check(repo, tmp, alternate):
    node = shutil.which('node')
    if not node:
        raise SystemExit('Node.js 22.13+ must be on PATH.')
    modules = (repo / 'study' if alternate else repo) / 'node_modules/@knolo'
    server = modules / 'mcp/bin/knolo-mcp.mjs'
    cli, proof = repo / 'node_modules/@knolo/cli/bin/knolo.mjs', repo / 'proof.mjs'
    if not server.is_file() or not cli.is_file():
        raise SystemExit('Install the root lockfile and, for --study, the study lockfile.')
    image, cfg = repo / 'files.v5', tmp / 'config.json'
    pin, evidence = load(repo / 'pin.json'), load(repo / 'evidence.json')
    assert digest(image) == 'sha256-' + pin['sha256']
    root = pin['stateRoot']
    mount = dict(id='slate', path=str(image), sha256=pin['sha256'], stateRoot=root,
                 policyPath=str(repo / 'policy.json'), agents=['reader'], principal='box:reader')
    audit, packet = tmp / 'audit', tmp / 'packet'
    audit.mkdir()
    packet.mkdir()
    config = dict(agentId='reader', auditDir=str(audit), mounts=[mount])
    env = {k: str(tmp) for k in ('HOME', 'USERPROFILE', 'TMP', 'TEMP', 'TMPDIR', 'LOCALAPPDATA',
                                'APPDATA', 'XDG_CONFIG_HOME', 'XDG_CACHE_HOME')}
    if 'SystemRoot' in os.environ:
        env['SystemRoot'] = os.environ['SystemRoot']

    def run(*args, expected=0):
        result = subprocess.run([node, *args], env=env, cwd=tmp, stdout=subprocess.PIPE, timeout=40)
        assert result.returncode == expected, (args[-1] if len(args) == 1 else args[1], result.returncode)
        return result.stdout

    identity = Implementation(name='independent-python-reader', version='1.0')
    protocols, calls = [], []

    @asynccontextmanager
    async def connect(**options):
        cfg.write_text(json.dumps({**config, **options}), encoding='utf-8')
        params = StdioServerParameters(command=node, args=[str(server), '--config', str(cfg)], env=env, cwd=tmp)
        async with stdio_client(params) as (rx, tx), ClientSession(rx, tx, client_info=identity) as session:
            hello = await session.initialize()
            assert hello.serverInfo.name == 'knolo'
            protocols.append(hello.protocolVersion)
            tools = (await session.list_tools()).tools
            assert {t.name for t in tools if t.annotations and t.annotations.readOnlyHint} >= {
                'knolo_status', 'knolo_verify', 'knolo_search', 'knolo_get'}

            async def call(name, **args):
                result = await session.call_tool('knolo_' + name, args)
                assert not result.isError and len(result.content) == 1
                # Use the text channel, then compare with the structured output used by Node.
                value = json.loads(result.content[0].text)
                assert value == result.structuredContent
                calls.append(name)
                return value

            assert (await call('status'))['mounts'][0]['stateRoot'] == root
            checked = (await call('verify', imageId='slate'))['results'][0]
            assert checked['valid'] and checked['stateRoot'] == root
            yield session, call

    async def search(call, key, file):
        expected = evidence[key]
        found = await call('search', query=expected['query'], imageIds=['slate'], limit=1)
        hit, = found['hits']
        args = dict(imageId='slate', objectId=expected['objectId'], stateRoot=root)
        assert all(hit[k] == v for k, v in args.items())
        rid = found['receipts'][0]['receiptId']
        run(cli, 'receipt', 'export', rid, '--config', cfg, '--out', file, '--redact')
        assert identity.name.encode() not in file.read_bytes()
        end = len(hit['excerpt'].encode())
        assert hit['start'] == 0 and hit['end'] == end
        assert load(file)['receipt']['returned'] == [dict(objectId=args['objectId'], start=0, end=end)]
        return args, hit['excerpt'].encode(), rid

    # First hand off three full-search receipts to an independent Node process.
    files = {key: packet / f'receipt-{key}.json' for key in ('spots', 'cross', 'drift')}
    guide = (repo / 'field-guide.md').read_text(encoding='utf-8').strip().split('\n\n# ')
    ids, full = {}, {}
    async with connect() as (session, call):
        for i, (key, file) in enumerate(files.items(), start=6):
            args, excerpt, ids[key] = await search(call, key, file)
            doc = await call('get', **args)
            assert all(doc[k] == v for k, v in args.items())
            assert doc['start'] == 0 and doc['end'] == len(excerpt)
            assert doc['content'].partition('\n\n')[2].strip() == '# ' + guide[i].strip()
            full[key] = doc['content'].encode()
            assert full[key] == excerpt
        stale = await session.call_tool('knolo_get', {**args, 'stateRoot': 'sha256-' + '0' * 64})
        assert stale.isError and stale.content[0].text.startswith('STATE_ROOT_MISMATCH')
    live = json.loads(run(proof, 'audit', packet))['live']
    assert live.keys() == files.keys()
    for key, file in files.items():
        assert live[key]['verify']['receiptId'] == ids[key]
        assert live[key]['cite']['bundleSha256'] == digest(file)

    # Separate search. Only the server's excerpt ceiling changes. Never mix it into packet.
    short = tmp / 'limited.json'
    async with connect(maxExcerptBytes=256) as (_, call):
        args, first, rid = await search(call, 'spots', short)
        assert len(first) == 256 and full['spots'].startswith(first)
        before = digest(short)
        verified = json.loads(run(cli, 'receipt', 'verify', short, '--pack', image))
        assert verified['ok'] and verified['receiptId'] == rid and verified['decision'] == 'allow'
        assert verified['redactedCaller'] and verified['integrity'] == 'record-and-replay'
        gate = json.loads(run(proof, 'baseline', image, files['spots'], short, expected=1))
        comparison = gate['comparison']
        assert not gate['pass'] and gate['reason'] == 'review-return'
        assert comparison['changes'] == ['returned'] and comparison['details']['returnChange'] == 'range'
        assert comparison['citations'][0] == live['spots']['cite']
        assert comparison['citations'][1]['bundleSha256'] == before

        # Bounded by the earlier complete read. Follow server byte offsets, never character counts.
        data, offsets = first, [len(first)]
        while len(data) < len(full['spots']):
            page = await call('get', **args, start=len(data), end=len(full['spots']))
            assert all(page[k] == v for k, v in args.items())
            chunk = page['content'].encode()
            assert 0 < len(chunk) <= 256 and page['start'] == len(data)
            data += chunk
            assert page['end'] == len(data) and full['spots'].startswith(data)
            offsets.append(len(data))
        assert data == full['spots']
        after = tmp / 'reexport.json'
        run(cli, 'receipt', 'export', rid, '--config', cfg, '--out', after, '--redact')
        assert digest(short) == digest(after) == before
    return {
        'python': sys.version.split()[0], 'sdk': version('mcp'), 'protocol': protocols,
        'node': run('--version').decode().strip(), 'tools': load(modules / 'tools/package.json')['version'],
        'matchingChannels': len(calls),
        'handoff': dict(fullBytes={k: len(v) for k, v in full.items()},
                        matchingCitations=len(live), rejectedStaleRoot=True),
        'limited': dict(searchBytes=len(first), verified=True, baselineExit=1, reason=gate['reason'],
                        change='range', offsets=offsets, completeAfterGet=True, unchangedSearchReceipt=True),
    }


if __name__ == '__main__':
    if not __debug__ or sys.argv[1:] not in ([], ['--study']):
        raise SystemExit('Run python -I study/sdk_reader.py [--study] without -O from the checkout.')
    with TemporaryDirectory(prefix='sheet-sdk-') as folder:
        result = check(Path.cwd(), Path(folder), '--study' in sys.argv)
        print(json.dumps(asyncio.run(asyncio.wait_for(result, timeout=90)), indent=2))
