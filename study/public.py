# SPDX-License-Identifier: Apache-2.0
"""Optional public fixtures. Only 'fetch' contacts GitHub. Never extract or run a publisher's project."""
import argparse
import hashlib
import io
import json
import re
import subprocess
import sys
import urllib.request
import zipfile
from collections import Counter, defaultdict
from pathlib import Path

HERE = Path(__file__).resolve().parent
MIB = 1024 * 1024
FILES = [('image', '.v5', 32 * MIB), ('receipt', '.json', MIB)]


def require(ok, message):
    if not ok:
        raise ValueError(message)


def bounded(stream, limit):
    data = stream.read(limit + 1)
    require(0 < len(data) <= limit, 'empty or oversized input')
    return data


def member(archive, name, limit):
    with archive.open(name) as stream:
        return bounded(stream, limit)


def inputs(case, cache, archive=None, prefix=''):
    for key, suffix, limit in FILES:
        digest = case[key + 'Sha256']
        require(re.fullmatch('[a-f0-9]{64}', digest), 'invalid digest')
        dest = cache / (digest + suffix)
        require(not dest.is_symlink(), 'expected ordinary file')
        if dest.exists():
            require(dest.is_file(), 'expected ordinary file')
            with dest.open('rb') as stream:
                raw = bounded(stream, limit)
        else:
            require(archive is not None, 'missing public fixture, run fetch first')
            raw = member(archive, prefix + case[key], limit)
        require(hashlib.sha256(raw).hexdigest() == digest, 'fixture digest mismatch')
        if not dest.exists():
            with dest.open('xb') as stream:
                stream.write(raw)
        yield dest


class NoRedirect(urllib.request.HTTPRedirectHandler):
    def redirect_request(self, *args):
        return None


def fetch(cases, cache):
    by_project = defaultdict(list)
    for _, case in cases:
        by_project[case['repository'], case['commit']].append(case)
    cache.mkdir(parents=True, exist_ok=True)
    client = urllib.request.build_opener(NoRedirect())
    for (repo, rev), group in by_project.items():
        require(re.fullmatch(r'[\w.-]+/[\w.-]+', repo, re.ASCII) and
                all(part not in ('.', '..') for part in repo.split('/')) and
                re.fullmatch('[a-f0-9]{40}', rev), 'invalid source')
        url = f'https://codeload.github.com/{repo}/zip/{rev}'
        print('Reading', repo, rev[:10], flush=True)
        with client.open(url, timeout=45) as response:
            data = bounded(response, 16 * MIB)
        with zipfile.ZipFile(io.BytesIO(data)) as z:
            prefix = z.namelist()[0].split('/')[0] + '/'
            for case in group:
                if 'archive' in case:
                    nested = member(z, prefix + case['archive'], 16 * MIB)
                    with zipfile.ZipFile(io.BytesIO(nested)) as inner:
                        list(inputs(case, cache, inner))
                else:
                    list(inputs(case, cache, z, prefix))
    print('Checked fixture digests for', len(cases), 'cases.')


def summary(result):
    return {key: result[key] for key in ('status', 'changes', 'firstDifference')} | {
        key: result['details'][key] for key in ('returned', 'returnChange')
    }


def check(cases, cache, cap=None):
    totals, positions = Counter(), Counter()
    changed = Counter()
    for number, case in cases:
        image, receipt = inputs(case, cache)
        cmd = ['node', str(HERE / 'replay-one.mjs'), image, receipt]
        if cap:
            report = json.loads(subprocess.check_output([*cmd, '--cap', *map(str, cap)], timeout=180))
            print(json.dumps(report, indent=2))
            return
        cmd.append('--question')
        report = json.loads(subprocess.check_output(cmd, timeout=180))
        variant = report['appendedQuestionMark']
        before, after = variant['originalRanges']
        require(after == report['originalRanges'][1], f'case {number} changed required ranges on 0.2.5')
        if before['firstGap']:
            changed['missingOriginalRange022'] += 1
        if before['covered'] and before['at'] != sorted(before['at']):
            changed['coveredOutOfOrder022'] += 1
        if number in (1, 14, 20):
            print('Original positions on 0.2.2 with added question mark', before['at'], flush=True)
        for key in ('originalTo022', 'originalTo025', 'betweenVersions'):
            require(not report[key]['changes'], f'case {number} failed its original control')
        clean = summary(report['betweenVersions'])
        test = summary(variant['betweenVersions'])
        require(report['limit'] == case['limit'] and clean == case['original']
                and test == case['appendedQuestionMark'], f'case {number} differed')
        require(variant['within025']['changes'] == ['query'], f'case {number} changed on 0.2.5')
        require(variant['within022']['changes'] == ['query', *test['changes']],
                f'case {number} unexpected 0.2.2 control')
        query = json.loads(receipt.read_bytes())['receipt']['query']
        require(case['quoted'] == ('"' in query), f'case {number} quote mismatch')
        if case['quoted']:
            require(query.endswith('"') and not test['changes'], f'case {number} quoted control')
            changed['quotedControls'] += 1
        if 'plan' in test['changes']:
            changed['plan'] += 1
        totals[test['status']] += 1
        if test['firstDifference']:
            positions[test['firstDifference']] += 1
            changed['returned'] += 1
            if variant['betweenVersions']['reorderedRanges']:
                changed['sameRangesReordered'] += 1
            if test['firstDifference'] > 1:
                changed['sameFirstDifferentLater'] += 1
            elif 0 in test['returned']:
                changed['emptyTransition'] += 1
            else:
                changed['firstSubstitution'] += 1
        print(number, clean['status'], test['status'], test['returned'], test['firstDifference'], flush=True)
    print(json.dumps(dict(cases=len(cases), modified=totals, changes=changed, firstDifference=positions), indent=2))


def check_eql(cases, cache):
    for _, case in cases:
        image, receipt = inputs(case, cache)
        cmd = ['node', str(HERE / 'replay-one.mjs'), image, receipt, '--eql']
        report = json.loads(subprocess.check_output(cmd, timeout=180))
        eql = report['eql']
        term = eql['searchTermOnly']
        count = case['hitCount']
        require(eql['coreQueryResultMatched'] and eql['originalEnd'] == case['end'], 'EQL control')
        require(term['sameOrderedObjectIds'] == [True, True], 'object sequence changed')
        for result in (report, term):
            require(result['betweenVersions']['status'] == 'same-read', 'version disagreement')
        for key in ('originalTo022', 'originalTo025'):
            require(report[key]['details']['returned'] == [1, case['textResults']], 'whole query')
            require(report[key]['status'] == 'review-return', 'different interpretation expected')
            require(term[key]['status'] == 'different-context' and 'plan' in term[key]['changes']
                    and term[key]['details']['returned'] == [1, count], 'term only')
        require(all(r['covered'] for r in term['originalRanges']), 'required range missing')
        print(case['repository'], 'Core matched. Returned entries for original, whole text, term only',
              [1, case['textResults'], count], flush=True)


def main():
    index = json.loads((HERE / 'public-index.json').read_bytes())
    all_cases = index['cases']
    cli = argparse.ArgumentParser(description=__doc__)
    cli.add_argument('mode', choices=['fetch', 'check'])
    choose = cli.add_mutually_exclusive_group()
    choose.add_argument('--case', type=int, default=1, metavar='N')
    choose.add_argument('--all', action='store_true', help='all text cases')
    choose.add_argument('--eql', action='store_true', help='two separate structured-query controls')
    cli.add_argument('--cache', type=Path, default=HERE.parent / 'sheet-evidence-public')
    cli.add_argument('--cap', type=int, nargs=4, metavar=('BYTES', 'ENTRY', 'START', 'END'),
                     help='one case only, run a new excerpt limit and test a required byte interval')
    args = cli.parse_args()
    if not 1 <= args.case <= len(all_cases):
        cli.error(f'choose a case from 1 to {len(all_cases)}')
    cases = list(enumerate(all_cases, 1))
    if args.eql:
        cases = list(enumerate(index['eql'], 1))
    elif not args.all:
        cases = [cases[args.case - 1]]
    if args.cap and (args.all or args.eql or args.mode != 'check'):
        cli.error('--cap requires check on a single case')
    if args.mode == 'fetch':
        fetch(cases, args.cache)
    elif args.eql:
        check_eql(cases, args.cache)
    else:
        check(cases, args.cache, args.cap)


if __name__ == '__main__':
    if sys.version_info < (3, 9):
        raise SystemExit('Use Python 3.9 or later.')
    main()
