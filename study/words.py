"""Sample external six- and eight-dot strips without emitting spellings.

Run with the pinned Liblouis YAML file and Dotify archive. Only literal
two-field lines are in scope. This is not a general YAML reader.
SPDX-License-Identifier: Apache-2.0
"""
from collections import Counter
from pathlib import Path
from fixtures import read_archive, reflect
import hashlib
import json
import re
import sys

REV = 'f1aacd88bcf434e3b218d7dcc955f843c652ad6d'
SHA = 'e506560e8245151bd66d8581c5a3a174fc1b6b925724ced13cccfeabffb84002'
LITERAL = re.compile(r'  - \[[^,]+, ([\u2800-\u283f]{1,64})\]')
DANISH = re.compile(r'  - \[[^,]+, ([\u2800-\u28ff]{1,64})\]')
DK_SHA = '4fa3a413b31847ea32cdfd41c0ec328370fd2b3e34ffa5bcf42f89a4b61229c6'


def patterns(path, regex, expected):
    data = Path(path).read_bytes()
    if hashlib.sha256(data).hexdigest() != expected:
        raise ValueError('Expected the unmodified Liblouis dictionary file from ' + REV)
    lines = data.decode('utf-8').splitlines()
    return Counter(m[1] for line in lines if (m := regex.fullmatch(line))), len(lines)


def run(path, dotify, danish=None):
    rows, total = patterns(path, LITERAL, SHA)
    key, digest, dots = 'words', SHA, 6
    known = set()
    for held in (False, True):
        strips, _ = read_archive(dotify, held)
        known.update(strips)
    if danish:
        known.update(rows)
        key, digest, dots = 'danish', DK_SHA, 8
        rows, total = patterns(danish, DANISH, digest)
    matches = sum(rows.values())
    overlap = set(rows).intersection(known)
    removed = sum(rows.pop(k) for k in overlap)
    print(json.dumps(dict(kind=key, revision=REV, sourceDigest=digest,
                          lines=total, matched=matches, otherLines=total-matches,
                          overlapDistinct=len(overlap), overlapOccurrences=removed,
                          included=sum(rows.values()), distinct=len(rows))))
    for row, count in sorted(rows.items()):
        print(json.dumps(dict(front=row, dots=dots, scan=reflect(row, dots//2), count=count), separators=(',', ':')))


if __name__ == '__main__':
    if len(sys.argv) not in (3, 4):
        raise SystemExit('Usage: python study/words.py en-ueb-g2-dictionary_harness.yaml dotify.zip [da-dk-g28-dictionary_harness.yaml]')
    run(*sys.argv[1:])
