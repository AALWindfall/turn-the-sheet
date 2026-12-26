# SPDX-License-Identifier: Apache-2.0
"""Fetch selected public data, or check a local cache. Only fetch uses the network."""
import argparse
import json
import runpy
import subprocess
import sys
from pathlib import Path

HERE = Path(__file__).resolve().parent


def main():
    cli = argparse.ArgumentParser(description=__doc__)
    cli.add_argument('mode', choices=['fetch', 'check'])
    choice = cli.add_mutually_exclusive_group()
    choice.add_argument('--case', type=int, metavar='N', help='one case (default runs 35, 39, 43 and 138 together)')
    choice.add_argument('--all', action='store_true')
    cli.add_argument('--cache', type=Path, default=HERE / 'sheet-evidence-public')
    args = cli.parse_args()
    public = runpy.run_path(str(HERE / 'study' / 'public.py'))
    cases = []
    for group in json.loads((HERE / 'delivery-index.json').read_bytes()):
        for name, digest in group.pop('receipts'):
            cases.append((len(cases) + 1, dict(group, receipt=name, receiptSha256=digest)))
    if args.case is not None:
        if not 1 <= args.case <= len(cases):
            cli.error(f'choose a case from 1 to {len(cases)}')
        cases = [cases[args.case - 1]]
    elif not args.all:
        cases = [cases[i - 1] for i in (35, 39, 43, 138)]
    if args.mode == 'fetch':
        public['fetch'](cases, args.cache)
        return
    for _, case in cases:
        list(public['inputs'](case, args.cache))
    command = ['node', str(HERE / 'delivery-study.mjs'), str(args.cache.resolve())]
    checked = subprocess.run(command, input=json.dumps(cases).encode('utf8'), timeout=1800)
    raise SystemExit(checked.returncode)


if __name__ == '__main__':
    if sys.version_info < (3, 9):
        raise SystemExit('Use Python 3.9 or later.')
    main()
