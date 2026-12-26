"""Make a stream of external practice strips from a pinned Dotify source ZIP.

Only use an archive from the given upstream commit. No downloads or extraction.
Each XML row contributes its explicit pattern only. No implicit page padding.
The independent oracle views the row as a row of cells on transparent paper.
SPDX-License-Identifier: Apache-2.0
"""
import collections
import hashlib
import json
import re
import sys
import zipfile
import xml.etree.ElementTree as ET
from pathlib import Path

REV = 'f9347f64bb576f21815eba7964a8f058da329417'
PREFIX = 'dotify.library-' + REV + '/integrationtest/'
PEF = '{http://www.daisy.org/ns/2008/pef}'
SHAPE = ((1, 4), (2, 5), (3, 6), (7, 8))


def reflect(pattern, height):
    # Turn the physical grid left to right, across all cells and both columns.
    result = [0] * len(pattern)
    for pair in SHAPE[:height]:
        line = [(ord(c) - 0x2800) & (1 << (d - 1)) != 0 for c in pattern for d in pair]
        for x, occupied in enumerate(reversed(line)):
            if occupied:
                result[x // 2] += 1 << (pair[x % 2] - 1)
    return result


def read_archive(path, held=False, pages=None):
    rows = collections.Counter()
    skips = collections.Counter()
    digest = hashlib.sha256()
    with zipfile.ZipFile(path) as folder:
        if held:
            files = sorted(n for n in folder.namelist() if n.startswith('dotify.library-' + REV + '/test/')
                           and n.endswith('.pef') and 'notvalid' not in n.lower())
        else:
            files = sorted(n for n in folder.namelist() if n.startswith(PREFIX) and n.endswith('-expected.pef'))
        if len(files) != (25 if held else 251) or len(set(files)) != len(files):
            raise ValueError('Unexpected Dotify fixtures at ' + REV)
        for name in files:
            if folder.getinfo(name).file_size > 400_000:
                raise ValueError('Unexpected fixture size')
            data = folder.read(name)
            if b'<!' + b'DOCTYPE' in data.upper() or b'\x00' in data:
                raise ValueError('Expected simple UTF-8 XML')
            digest.update(name.encode('utf-8') + b'\0' + hashlib.sha256(data).digest())
            root = ET.fromstring(data)
            if root.tag != PEF + 'pef':
                raise ValueError('Unexpected XML vocabulary')
            if pages is not None:
                page = 0
                for volume in root.findall(PEF + 'body/' + PEF + 'volume'):
                    for section in volume.findall(PEF + 'section'):
                        cols = int(section.get('cols', volume.get('cols')))
                        for sheet in section.findall(PEF + 'page'):
                            page += 1
                            group = []
                            for i, item in enumerate(sheet.findall(PEF + 'row'), 1):
                                value = item.text or ''
                                if (not len(item) and len(value) <= cols and
                                        re.fullmatch(r'[\u2800-\u28ff]{1,64}', value)):
                                    group.append(dict(page=page, row=i, value=value, back=reflect(value, 4)))
                            if group:
                                pages.append(group)
            for item in root.iter(PEF + 'row'):
                pattern = item.text or ''
                if len(item) or re.search(r'[^\u2800-\u28ff]', pattern):
                    skips['nonPattern'] += 1
                elif not pattern:
                    skips['empty'] += 1
                elif len(pattern) > 64:
                    skips['overWidth'] += 1
                else:
                    rows[pattern] += 1
    summary = dict(revision=REV, files=len(files), sourceDigest=digest.hexdigest(),
                   skipped=dict(skips), included=sum(rows.values()), distinct=len(rows))
    return rows, summary


def run(path, held=False):
    rows, info = read_archive(path)
    expected = Path(__file__).with_name('results.json')
    if expected.is_file() and json.loads(expected.read_text(encoding='utf-8'))['source'] != info:
        raise ValueError('Source set changed. Review the source before comparing results.')
    if held:
        known = set(rows)
        rows, info = read_archive(path, True)
        overlap = known.intersection(rows)
        info['overlapDistinct'] = len(overlap)
        info['overlapOccurrences'] = sum(rows.pop(k) for k in overlap)
        info['distinct'], info['included'] = len(rows), sum(rows.values())
    print(json.dumps(info))
    for row, count in sorted(rows.items()):
        dots = 8 if max(map(ord, row)) >= 0x2840 else 6
        print(json.dumps(dict(front=row, count=count, dots=dots, scan=reflect(row, dots // 2))))


def emit_pages(path):
    pages = []
    for held, saved in ((False, 'results.json'), (True, 'held.json')):
        _, source = read_archive(path, held, pages)
        expected = json.loads(Path(__file__).with_name(saved).read_bytes())
        if expected['source']['sourceDigest'] != source['sourceDigest']:
            raise ValueError('Unexpected PEF sources')
    for page in pages:
        print(json.dumps(page, separators=(',', ':')))


if __name__ == '__main__':
    if len(sys.argv) == 3 and sys.argv[2] == '--pages':
        emit_pages(sys.argv[1])
    elif len(sys.argv) == 2 or (len(sys.argv) == 3 and sys.argv[2] == '--held'):
        run(sys.argv[1], len(sys.argv) == 3)
    else:
        raise SystemExit('Usage: python study/fixtures.py dotify.zip [--held | --pages]')
