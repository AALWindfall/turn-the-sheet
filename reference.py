"""Independent checks of the two-cell geometry, using Unicode character names.
Run python reference.py [path/to/UnicodeData.txt] with Node on PATH.
SPDX-License-Identifier: Apache-2.0
"""
from collections import Counter
from itertools import product
from pathlib import Path
import json
import subprocess
import sys
import unicodedata as ud

ROOT = Path(__file__).resolve().parent
if len(sys.argv) > 2:
    raise SystemExit(__doc__)
names = [ud.name(chr(i)) for i in range(0x2800, 0x2900)]
if len(sys.argv) == 2:
    lines = Path(sys.argv[1]).read_text(encoding='utf-8').splitlines()
    official = [s.split(';')[1] for s in lines if 0x2800 <= int(s.split(';')[0], 16) <= 0x28ff]
    if names != official:
        raise SystemExit('Unicode character names differ')

def decode(name):
    if name == 'BRAILLE PATTERN BLANK':
        return frozenset()
    return frozenset(map(int, name.split('-')[1]))

dots = [decode(name) for name in names]
inverse = {s: code for code, s in enumerate(dots)}
# Reading face as parallel rows of sites, top to bottom, no bit-shift mapping.
coords = ((1, 4), (2, 5), (3, 6), (7, 8))

def reflect(two):
    out = [set(), set()]
    for line in coords:
        strip = [dot in dots[code] for code in two for dot in line]
        for x, present in enumerate(reversed(strip)):
            if present:
                out[x // 2].add(line[x % 2])
    return [inverse[frozenset(s)] for s in out]

probe = """
import {transform,textRow,layouts} from './slate.mjs';
const dots=Array.from({length:256},(_,i)=>textRow([i]));
const pairs=[];
for(let a=0;a<256;a++)for(let b=0;b<256;b++){
  const ids=layouts.map(t=>transform([a,b],t).join(','));
  pairs.push([transform([a,b]),new Set(ids).size]);
}
console.log(JSON.stringify({dots,pairs}));
"""
result = subprocess.run(['node', '--input-type=module','-e',probe], cwd=ROOT,
                        check=True,capture_output=True,text=True,timeout=30)
engine = json.loads(result.stdout)
for i, cell in enumerate(dots):
    if (''.join(map(str, sorted(cell))) or '0') != engine['dots'][i]:
        raise SystemExit(f'Name mismatch at U+{0x2800+i:04X}')
print(f'Unicode names checked: {len(names)}')
for size in (6, 8):
    hist = Counter()
    for a, b in product(range(2**size), repeat=2):
        pair = (a, b)
        reflected = reflect(pair)
        seen, count = engine['pairs'][256 * a + b]
        unique = {pair, pair[::-1], tuple(reflected), tuple(reversed(reflected))}
        if seen != reflected or count != len(unique):
            raise SystemExit(f'Mismatch at {size} dots, {pair}')
        hist[count] += 1
    print(f'{size} dots: {sum(hist.values())} ordered pairs, distinct layouts {dict(sorted(hist.items()))}')

