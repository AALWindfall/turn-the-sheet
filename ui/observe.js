// SPDX-License-Identifier: Apache-2.0
// The checker keeps its private file. A second reader gets only readerHTML(question).
const spotBundle = JSON.parse($('notes').textContent);
const bundleRules = reviewRules(...spotBundle.guide.slice(6));
const bundleRefs = reviewReferences(spotBundle.evidence);
let observationReport = null;
let selectedMarks = '';
function saveLocal(name, value, type) {
  const file = URL.createObjectURL(new Blob([value], { type }));
  const a = el('a');
  a.href = file;
  a.download = name;
  document.body.append(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(file), 5000);
}
function newID() {
  return Array.from(crypto.getRandomValues(new Uint8Array(16)), (x) => x.toString(16).padStart(2, '0')).join(
    ''
  );
}
function prepareReview({ back, dots, front }) {
  const strict = $('strict').checked;
  const plan = compileReview(parseRow(back, dots), dots, bundleRules, strict);
  const n = 4 + plan.question.guards.length;
  const first = [0, 5].some((i) => back === lessons[i][2] && front === lessons[i][1] && dots === 6);
  show('openTour', first);
  show('openSpots', plan.initial === 'ask');
  text(
    'spotIntro',
    {
      ask: l(
        n + ' positions. Share a separate page without either row.',
        n + ' 处观察。可分享不含两行记录的独立问题页。'
      ),
      indistinguishable: l(
        'Both ends read the same. Positions alone cannot reveal the order.',
        '两端读起来相同，无法根据点位判断方序。'
      ),
      limited: l(
        'Only one pair differs. Confirm the starting end with the recorder.',
        '只有一组不同的方，无法独立复核。请向记录者确认起点。'
      ),
      realign: strict
        ? l(
            'No stronger plan fits six positions. Ask the recorder to confirm the starting edge.',
            '六处以内无法满足加强核对要求，请向记录者确认起始边。'
          )
        : l(
            'A one-cell shift could look like the opposite order. Check both edges and ask where the log starts.',
            '整行偏一方也可能看起来像反向记录。请核查两端边界并确认记录起点。'
          ),
    }[plan.initial]
  );
}
$('strict').addEventListener('change', () => {
  observationReport = null;
  prepareReview(request());
});
function reviewProgress(values) {
  const total = readerPositions(observationReport.question).length;
  const count = values.filter(Boolean).length;
  text('spotProgress', l(count + ' of ' + total + ' answered', '已填 ' + count + ' / ' + total + ' 项'));
  $('checkPair').disabled = count !== total;
  selectedMarks = values.join('');
}
function openObservation(previous = null) {
  const { back, dots, front } = request();
  const report =
    previous ??
    openReview(
      { back, dots, front, ...($('strict').checked ? { strict: true } : {}) },
      bundleRules,
      bundleRefs,
      newID()
    );
  if (!report.reply && report.evaluation.decision !== 'ask') return;
  observationReport = report;
  const q = report.question;
  text(
    'spotTitle',
    report.input.strict ? l('Stronger check · Ask about the paper', '加强核对 · 请持纸人核对') : t('spotTitle')
  );
  text(
    'spotInstructions',
    l(
      'ID ' +
        q.id.slice(0, 8) +
        ' · ' +
        q.dots +
        '-dot grid. Back facing you, top edge up. Count all ' +
        q.width +
        ' cells from the left, including blanks.',
      '编号 ' +
        q.id.slice(0, 8) +
        ' · ' +
        q.dots +
        ' 点盲文。请让纸背朝向自己，顶边朝上。从左数共 ' +
        q.width +
        ' 方，空方也计入。'
    )
  );
  text('replyError', '');
  for (const id of ['handoff', 'questionActions', 'localAnswer']) show(id, !report.reply);
  show('spotResult', !!report.reply);
  show('answerActions', !!report.reply);
  if (!$('observation').open) $('observation').showModal();
  $('observation').scrollTop = 0;
  if (report.reply) presentObservation(report);
  else {
    renderPositions($('spotCards'), q, state.zh, null, reviewProgress);
    reviewProgress([]);
    $('closeSpots').focus({ preventScroll: true });
  }
}
function orderWord(order) {
  return {
    scan: l('Scan →', '从左抄录 →'),
    punch: l('Punch ←', '从右打点 ←'),
    conflict: l('Conflict', '有冲突'),
    wait: l('Unsure', '不确定'),
  }[order];
}
function presentObservation(report) {
  observationReport = report;
  const q = report.question;
  renderPositions($('spotCards'), q, state.zh, report.reply.marks, null);
  const { decision, comparison, findings, reason, revisit } = report.evaluation;
  // Derive this private explanation on each display, including old reports.
  const notice = explainPartial(report);
  const where = (points) =>
    points
      .map((p) => l('cell ' + p.cell + ' site ' + p.site, '第 ' + p.cell + ' 方位置 ' + p.site))
      .join(l(', ', '、'));
  for (const { cell, site, index } of readerPositions(q)) {
    const here = (points) => points?.some((x) => x.cell === cell && x.site === site);
    const kind = here(notice?.certain) ? 'fixed' : here(notice?.opposed) ? 'group' : 'recheck';
    if (kind === 'recheck' && !here(revisit)) continue;
    const line = $('s' + index + '-1').closest('fieldset');
    line.classList.add('checkAgain');
    line.dataset.review = kind;
    const label = {
      fixed: l('Neither order fits', '两种方序均不符'),
      group: l('Recheck together', '一起复查'),
      recheck: decision === 'wait' ? l('Still unclear', '仍待确认') : l('Recheck', '复查'),
    }[kind];
    line.querySelector('.probeWhere').append(el('span', 'coordinateAlert', label));
    line.querySelector('legend').append(' · ' + label);
  }
  const x = comparison?.interpretations[0];
  for (const id of ['handoff', 'questionActions', 'localAnswer']) show(id, false);
  for (const id of ['spotResult', 'answerActions']) show(id, true);
  show('inspectPair', Boolean(comparison));
  text(
    'spotVerdict',
    {
      punch: l('Supports punch order ←', '支持从右向左打点的记录'),
      scan: l('Supports a back scan →', '支持从左向右抄录的记录'),
      conflict: l('Observations conflict. Stop here.', '观察结果冲突，暂停判断。'),
      wait: notice
        ? l('The known answers already conflict.', '只补齐不确定项，冲突仍在。')
        : l('A position is unclear.', '还有不确定的位置。'),
    }[decision]
  );
  const detail = q.pairs.map(
    (p, i) =>
      l('Cells ' + p.left + ' & ' + p.right, '第 ' + p.left + '、' + p.right + ' 方') +
      ' · ' +
      orderWord(findings[i])
  );
  if (
    q.guards.length &&
    (comparison ||
      reason === 'guard' ||
      (reason === 'partial' && findings[0] === findings[1] && ['punch', 'scan'].includes(findings[0])))
  )
    detail.push(l('Offset check · ', '偏移核查 · ') + (comparison ? l('Agrees', '吻合') : orderWord(decision)));
  text('spotReason', detail.join('   /   '));
  const issue = {
    opposed: l(
      'The two pairs point in opposite directions. Check the starting edge and both pairs on the original paper.',
      '两组指向相反方向。请核对起始边，再从纸张两端复查这两组。'
    ),
    invalid: l(
      'At least one pair fits neither reading. Recheck the face, boundaries and original entries.',
      '至少一组不符合任一方序。请复查纸面、边界和原记录。'
    ),
    guard: l(
      'The pairs agree, but an extra site contradicts them. Count blanks too.',
      '两组虽然一致，补问位置却有冲突。请计入空方。'
    ),
    partial: l(
      'Return to the paper. Leave the order open until all positions are clear.',
      '请回看纸张。所有位置都确认清楚后再判断。'
    ),
  }[reason];
  if (notice) {
    const lines = [];
    if (notice.certain.length) {
      const sites = where(notice.certain);
      lines.push(l('Neither order fits at ' + sites + '.', sites + ' 的答复与两种方序都不符。'));
    }
    if (notice.opposed.length) {
      const sites = where(notice.opposed);
      lines.push(
        l(
          'Recheck ' + sites + ' together. These answers disagree.',
          '部分答复互相矛盾，请一起复查' + sites + '。'
        )
      );
    }
    lines.push(l('Still unclear at ' + where(revisit) + '.', where(revisit) + ' 仍待确认。'));
    text('spotSummary', lines.join('\n'));
  } else if (x) {
    text(
      'spotSummary',
      l(
        'Front ' +
          x.reconstructedFront +
          '. ' +
          (x.match ? 'All positions match.' : x.missing + ' missing, ' + x.extra + ' extra.'),
        '阅读面为 ' +
          x.reconstructedFront +
          '。' +
          (x.match ? '与目标逐点相符。' : '少 ' + x.missing + ' 点，多 ' + x.extra + ' 点。')
      )
    );
  } else text('spotSummary', issue + l(' Recheck ', '请复查') + where(revisit) + l('.', '。'));
  text(
    'spotLimit',
    l(
      'A complete left/right reversal can still fool the check. The log must be faithful.',
      '整行从错误的一端数仍可能误判。原始记录必须完整、准确。'
    )
  );
  $('spotResult').className = x ? (x.match ? 'match' : 'different') : 'stop';
  $('observation').scrollTop = 0;
  $('spotResult').focus({ preventScroll: true });
}
$('openSpots').addEventListener('click', () => openObservation(observationReport));
$('closeSpots').addEventListener('click', () => $('observation').close());
$('repeatSpots').addEventListener('click', () => openObservation());
$('getQuestion').addEventListener('click', () => {
  const q = observationReport.question;
  saveLocal('reader-' + q.id.slice(0, 8) + '.html', readerHTML(q, state.zh), 'text/html;charset=utf-8');
});
function keepPrivate() {
  if (!observationReport) return;
  const id = observationReport.question.id.slice(0, 8);
  const tag = observationReport.reply ? 'report' : 'pending';
  saveLocal(
    'sheet-private-' + tag + '-' + id + '.json',
    JSON.stringify(observationReport, null, 2) + '\n',
    'application/json'
  );
}
$('savePending').addEventListener('click', keepPrivate);
$('saveSpots').addEventListener('click', keepPrivate);
$('checkPair').addEventListener('click', () => {
  const answer = makeReply(observationReport.question, selectedMarks);
  presentObservation(acceptReply(observationReport, answer, bundleRules, bundleRefs));
});
$('loadReply').addEventListener('click', () => $('replyFile').click());
$('replyFile').addEventListener('change', async () => {
  const file = $('replyFile').files[0],
    before = observationReport;
  $('replyFile').value = '';
  if (!file) return;
  try {
    if (file.size > 524288) throw Error();
    const reply = JSON.parse((await file.text()).replace(/^\ufeff/, ''));
    if (before !== observationReport || !$('observation').open) return;
    presentObservation(acceptReply(before, reply, bundleRules, bundleRefs));
  } catch {
    if (before === observationReport)
      text(
        'replyError',
        l(
          'Reply rejected. Check the return ID, positions and file format. This question is unchanged.',
          '答复不匹配，请核对回传编号、位置和文件格式。当前问题已保留。'
        )
      );
  }
});
$('inspectPair').addEventListener('click', () => {
  const order = observationReport?.evaluation.decision;
  if (!['scan', 'punch'].includes(order)) return;
  $('observation').close();
  const idx = order === 'punch' ? 1 : 0;
  $('interpret' + idx).click();
  text(
    'warning',
    l(
      'The observations support this view. Confirm the recording order before editing.',
      '观察结果支持这一解释。修改记录前请先确认原始方序。'
    )
  );
  $('interpret' + idx).focus();
});
