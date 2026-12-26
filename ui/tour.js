// SPDX-License-Identifier: Apache-2.0
// Synthetic paper is independent of the selected front. The illustration,
// simulated answers and verdicts use the same physical cells.
const tourCases = [
  ['Clean count', '正常计数'],
  ['Two misreads', '首组读反'],
  ['One cell over', '数偏一方'],
  ['Wrong end', '从另一端数'],
  ['Shift + misread', '错位加误读'],
];
function drawTour(index, rules, references) {
  const mixed = index === 4;
  text(
    'tourLead',
    mixed
      ? l(
          'This five-cell record is a scan from the left. A stronger question can catch two mistakes at once.',
          '这份五方记录是从左向右抄的。加强核对能同时发现两种错误。'
        )
      : t('tourLead')
  );
  text(
    'tryHandoff',
    mixed ? l('Use stronger example', '使用加强示例') : l('Use standard example', '使用普通示例')
  );
  $('tryHandoff').dataset.sample = mixed ? '5' : '0';
  text(
    'tourTitle',
    [
      l('A clean count supports the log.', '计数无误，观察支持原记录。'),
      l('The two pairs disagree.', '另一组发现了首组误读。'),
      t('tourTitle'),
      l('What if the reader starts at the other end?', '如果始终从另一端数呢？'),
      l('One more check in the middle.', '再看正中一方。'),
    ][index]
  );
  const {
    paper,
    question: q,
    shifted,
    positions,
    marks,
    evaluation: check,
  } = simulatePaper(index, rules, references);
  const strip = $('paperStrip');
  strip.classList.toggle('mixed', mixed);
  strip.replaceChildren();
  const notes = [
    l('Read cells 1–4. The blank in cell 2 still takes one space.', '看第 1 至 4 方。第 2 方虽空，仍占一方。'),
    l('Only the answers at site 1 in cells 1 and 4 are inverted.', '只将第 1、4 方的左上位置读反。'),
    l(
      'Start one cell late. Read cells 2–5 as 1–4, including the neighbour.',
      '从第 2 方开始，把第 2 至 5 方当成第 1 至 4 方，误数了旁边的一方。'
    ),
    l(
      'Count the cells from right to left. Keep each cell’s columns unchanged.',
      '从右向左数方，每一方内部的左右列不变。'
    ),
    l(
      'Start one cell late, then mistake a clear site for a dent in the cell counted as 4. The red ring marks the misread.',
      '从第 2 方起数，又把当作第 4 方的一处空位看成凹点。红圈标出误读处。'
    ),
  ];
  for (let i = 0; i < paper.length; i++) {
    const outside = i === q.width;
    const ignored = shifted ? i === 0 : outside;
    const cell = el('div', 'paperCell' + (outside ? ' outside' : '') + (ignored ? ' ignored' : ' counted'));
    const shown = shifted ? i : index === 3 ? q.width - i : i + 1;
    const physical = outside ? l('Next', '隔壁') : l('Cell ' + (i + 1), '第 ' + (i + 1) + ' 方');
    const top = el('div', 'physical', physical);
    const mat = el('div', 'tourGrid');
    mat.setAttribute('aria-hidden', 'true');
    for (const d of [1, 4, 2, 5, 3, 6]) {
      const dent = (paper[i] & (1 << (d - 1))) !== 0;
      const spot = positions.find((p) => p.actual === i + 1 && p.site === d);
      const marked = spot?.inverted;
      const circle = el(
        'span',
        (dent ? 'embossed ' : '') + (spot ? 'observed ' : '') + (marked ? 'misread' : '')
      );
      mat.append(circle);
    }
    const label = shown < 1 || shown > q.width ? '—' : l('Read as ' + shown, '当作第 ' + shown + ' 方');
    cell.append(top, mat, el('span', 'countAs', label));
    strip.append(cell);
  }
  const accepted = check.comparison;
  const [a, b] = check.findings;
  const stageTwo = a === b ? a : 'conflict';
  text('paperNote', notes[index]);
  const steps = mixed
    ? [
        [l('First pair', '首组观察'), l('Cells 1 & 5 · site 1', '第 1、5 方 · 位置 1'), a, marks.slice(0, 2)],
        [l('Reserve pair', '另一组'), l('Cells 2 & 4 · site 2', '第 2、4 方 · 位置 2'), b, marks.slice(2, 4)],
        [
          l('Stronger check', '加强核对'),
          l('Cell 3 · site 4', '第 3 方 · 位置 4'),
          check.decision,
          marks.slice(4),
        ],
      ]
    : [
        [l('First pair', '首组观察'), l('Cells 1 & 4 · site 1', '第 1、4 方 · 位置 1'), a, marks.slice(0, 2)],
        [l('Reserve pair', '另一组'), l('Cells 2 & 3 · site 5', '第 2、3 方 · 位置 5'), b, marks.slice(2, 4)],
        [
          l('After offset check', '偏移核查后'),
          l('Cells 1 & 2 · site 4', '第 1、2 方 · 位置 4'),
          check.decision,
          marks.slice(4),
        ],
      ];
  $('stages').replaceChildren();
  for (const [i, [heading, where, decision, bits]] of steps.entries()) {
    const stage = el('section', 'stage ' + decision + (mixed ? ' mixed' : ''));
    const values = Array.from(bits, (c) => (c === '1' ? l('dent', '有') : l('clear', '无'))).join(
      l(' / ', '、')
    );
    const verdict = i === 2 && decision === 'conflict' ? l('Stop', '暂停') : orderWord(decision);
    stage.append(
      el('h3', '', heading),
      el('span', 'where', where),
      el('span', 'values', values),
      el('strong', '', verdict)
    );
    $('stages').append(stage);
  }
  const messages = [
    [
      l('Both pairs agree. The front matches.', '两组一致，正面吻合。'),
      l(
        'The extra positions agree too. The reconstructed front is 1 24 0 145.',
        '补充位置也一致。还原后的阅读面为 1 24 0 145。'
      ),
    ],
    [
      l('The first pair alone would be wrong.', '只看第一组就会误判。'),
      l(
        'The second pair contradicts it. Recheck the first and last cells before comparing the front.',
        '另一组给出了相反的方向。先复查首尾两方，暂停比对正面。'
      ),
    ],
    [
      l('The extra positions catch the slip.', '补问发现了错位。'),
      l(
        'Both pairs say scan. But site 4 in cell 1 should have a dent in either direction. The shifted reader reports clear. No front comparison is released.',
        '两组都支持从左抄录。但不管哪种方序，第 1 方的右上都应有凹点，错位后却读成了空。暂停正面比对。'
      ),
    ],
    [
      l('A full reversal still fools the checker.', '整行左右颠倒仍会误判。'),
      l(
        'These answers look exactly like a real scan. The comparison wrongly reports four missing and four extra marks. Verify the starting edge separately.',
        '这组观察与真实的从左抄录完全相同。系统会错报少四点、多四点。请另行确认起始边。'
      ),
    ],
    [
      l('The middle cell stays in the middle.', '无论方序如何，中间一方不变。'),
      l(
        'Four answers support the wrong direction. Site 4 in the middle should have a dent whichever end came first. A clear answer stops the comparison.',
        '前四次观察都支持错误方向。无论哪端在先，中间一方右上角都应有凹点。本次却读成空，暂停比对。'
      ),
    ],
  ];
  $('teaching').className = accepted ? (check.decision === 'punch' ? 'good' : 'bad') : 'paused';
  text('tourResult', messages[index][0]);
  text('tourWhy', messages[index][1]);
  // Give each simulation a short finding on focus, even on readers which
  // suppress the live change when a toggle reports its new pressed state.
  Array.from($('experiments').children).forEach((button, i) => {
    rated(button, index === i);
    const hint = 'tourHint' + i;
    if (!$(hint)) {
      const brief = el('span', '', messages[i][0]);
      brief.id = hint;
      brief.hidden = true;
      button.append(brief);
    }
    button.setAttribute('aria-describedby', index === i ? 'paperNote tourResult tourWhy' : hint);
  });
  if (index === 2 && (stageTwo !== 'scan' || check.reason !== 'guard')) throw Error('Inconsistent example');
  if (mixed && (marks !== '01010' || stageTwo !== 'punch' || check.reason !== 'guard'))
    throw Error('Inconsistent strict example');
}
function tourEvidence(route) {
  show('seeEvidence', !route);
  show('routeProof', Boolean(route));
  $('routeProof').open = false;
  const list = $('routeReads');
  list.replaceChildren();
  if (!route) return;
  const titles = { blank: '保留空方', spots: '双点观察', cross: '独立复核', drift: '数偏一方' };
  for (const { key, query, card, action, end, receipt } of route.trace) {
    const item = el('li', '');
    const choice = action === 'use' ? l('Use', '采用') : l('Reject and retry', '舍弃并重试');
    const title = l(spotBundle.evidence[card].title.split(' · ')[0], titles[card]);
    const phrase = el('span', '', query);
    phrase.lang = 'en';
    const name = receipt.file.split('/').pop();
    item.append(
      el('strong', '', choice + ' · ' + title),
      phrase,
      el('code', '', receipt.receiptId + ' · ' + end + l(' bytes', ' 字节')),
      publicDownload(name, 'route-' + key)
    );
    list.append(item);
  }
}
function showTour(pick, recovered) {
  const rules = recovered?.rules ?? bundleRules;
  const references = recovered?.references ?? bundleRefs;
  tourEvidence(recovered);
  text(
    'tourOrigin',
    recovered
      ? l('Knolo · Three rules from the image · Simulated paper', 'Knolo · 已从知识包取出三条规则 · 模拟纸张')
      : t('tourLabel')
  );
  show('backToSearch', Boolean(recovered));
  show('tryHandoff', !recovered);
  const dest = $('experiments');
  dest.replaceChildren();
  dest.setAttribute('aria-label', l('Simulated reader actions', '模拟观察方式'));
  tourCases.forEach((labels, i) => {
    const button = btn(l(...labels), () => drawTour(i, rules, references));
    button.id = 'tour' + i;
    dest.append(button);
  });
  drawTour(pick, rules, references);
  $('tour').showModal();
  $('tour').scrollTop = 0;
  $('tour' + pick).focus({ preventScroll: true });
}
$('openTour').addEventListener('click', () => showTour($('back').value === lessons[5][2] ? 4 : 2));
$('endTour').addEventListener('click', () => $('tour').close());
$('tryHandoff').addEventListener('click', () => {
  const sample = Number($('tryHandoff').dataset.sample);
  $('tour').close();
  if ($('back').value !== lessons[sample][2] || $('strict').checked !== (sample === 5)) loadSample(sample);
  $('openSpots').click();
});
