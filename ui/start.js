function notes() {
  const d = JSON.parse($('notes').textContent);
  const dest = $('sources');
  dest.replaceChildren();
  dest.append(
    el('p', '', t('receiptHelp')),
    el('code', '', 'SHA-256  ' + d.pin.sha256),
    el('code', '', 'stateRoot  ' + d.pin.stateRoot)
  );
  const localTitles = [
    '顺序待确认',
    '点数相同，位置不同',
    '一个点的校验',
    '对称样例',
    '最下一排与八点盲文',
    '两端空方',
    '不看目标，检查两个位置',
    '预先选定另外两方',
    '整行数偏一方会怎样？',
  ];
  evidenceControls(dest);
  const localText = [
    '先确认纸背的第一方记录在左还是在右，保留所有空方。',
    '逐点比对，分别报告少打和多打，不能只数总点数。',
    '试条 1 0 的正确背面是 0 4。0 1 只反方序，4 0 只换列，1 0 原样照抄。',
    '1 4 完整翻面后仍是 1 4，只看成品无法判断有没有直接照抄。',
    '7 和 8 在最下一排，翻面时互换。六点模式不能忽略它们。',
    '空方占一方，未知方不能用空方代替。方数不同先停下核对。',
    '只看背面记录，从两端向中间寻找第一对不同的方。检查同一位置是否有凹点。一处错读会导致冲突，两处同时错读可能误判。',
    '从剩余的方中另选一组，两组都清楚且方向一致才能继续。同一行始终左右颠倒仍可能出错。',
    '分别模拟两种方序下左右偏一方。加强核对还要求每种错位都有两处证据，第二组选用不同的位置编号，并设一处两端预测相同的对照点。',
  ];
  for (const [i, [key, x]] of Object.entries(d.evidence).entries()) {
    const details = el('details'),
      heading = el('summary', '', l(x.title, localTitles[i]));
    heading.id = 'note-' + key;
    const paragraphs = d.guide[i]
      .split('\n\n')
      .slice(1)
      .filter(
        (s) =>
          !s.startsWith('Reference') &&
          !s.startsWith('Probe') &&
          !s.startsWith('Rule') &&
          !s.match(/[\u4e00-\u9fff]/u) &&
          !s.startsWith('|')
      );
    details.append(
      heading,
      el(
        'p',
        '',
        l(
          paragraphs.slice(0, 2).join(' ').replaceAll('**', '').replace(' Use the table below.', ''),
          localText[i]
        )
      )
    );
    details.append(
      el('code', '', 'knolo_search  ' + x.query),
      el('code', '', x.filename + ' · ' + x.verify.integrity + ' · ' + x.verify.decision),
      el('code', '', x.cite.bundleSha256),
      ruleActions(key, x)
    );
    dest.append(details);
  }
}
$('openHelp').addEventListener('click', () => $('help').showModal());
$('close').addEventListener('click', () => $('help').close());
$('lang').addEventListener('click', () => {
  const previous = observationReport;
  state.zh = !state.zh;
  initializeLanguage();
  render();
  observationReport = previous;
});
$('reset').addEventListener('click', () => loadSample(state.sample));
$('openRecord').addEventListener('click', () => $('record').click());
$('record').addEventListener('change', async () => {
  const file = $('record').files[0];
  $('record').value = '';
  if (!file) return;
  try {
    if (file.size > 524288) throw new RowError('too large', 'report');
    const raw = await file.text();
    let packet;
    try {
      packet = JSON.parse(raw.replace(/^\ufeff/u, ''));
    } catch {
      throw new RowError('expected JSON', 'report');
    }
    if (packet?.format === reviewFormat) {
      const checked = replayReview(packet, bundleRules, bundleRefs);
      if (!checked.input.front || (!checked.reply && checked.evaluation.decision !== 'ask'))
        throw new RowError('missing input', 'crosscheck');
      const { front, back, dots } = checked.input;
      $('front').value = front;
      $('back').value = back;
      $('order').value = 'unknown';
      $('strict').checked = checked.input.strict === true;
      $(dots === 6 ? 'six' : 'eight').checked = true;
      Object.assign(state, { idx: 0, trial: 0, hist: [], custom: true });
      render(true);
      openObservation(checked);
      $('restored').classList.remove('problem');
      text('restored', t('loaded'));
      return;
    }
    const saved = readReport(raw);
    if (!saved.rechecked) throw new RowError('version', 'report');
    const { front, back, dots, order } = saved.input;
    $('front').value = front;
    $('back').value = back;
    $('order').value = order;
    $('strict').checked = false;
    $(dots === 6 ? 'six' : 'eight').checked = true;
    Object.assign(state, { idx: 0, trial: 0, hist: [], custom: true });
    render(true);
    $('restored').classList.remove('problem');
    text('restored', t('loaded'));
  } catch (error) {
    $('restored').classList.add('problem');
    text(
      'restored',
      t(error.code === 'inconsistent' || error.code === 'different evidence' ? 'changedFile' : 'unreadable')
    );
  }
});
$('prev').addEventListener('click', () => focusCell(state.idx - 1));
$('next').addEventListener('click', () => focusCell(state.idx + 1));
$('first').addEventListener('click', () => {
  focusCell(current().changes[0].frontCell - 1);
  $('back-' + state.idx).focus();
});
$('undo').addEventListener('click', () => {
  if (!state.hist.length) return;
  const last = state.hist.pop();
  $('back').value = last.value;
  state.idx = last.idx;
  state.custom =
    JSON.stringify(request()) !==
    JSON.stringify({
      front: lessons[state.sample][1],
      back: lessons[state.sample][2],
      order: lessons[state.sample][3],
      dots: lessons[state.sample][4],
    });
  render();
});
$('save').addEventListener('click', () => {
  if (!state.r) return;
  const data = saveCheck(request());
  const file = URL.createObjectURL(
    new Blob([JSON.stringify(data, null, 2) + '\n'], { type: 'application/json' })
  );
  const anchor = el('a');
  anchor.href = file;
  anchor.download = 'sheet-check.json';
  document.body.append(anchor);
  anchor.click();
  anchor.remove();
  setTimeout(() => URL.revokeObjectURL(file), 5000);
});
for (const id of ['front', 'back', 'order', 'six', 'eight']) {
  $(id).addEventListener(['back', 'front'].includes(id) ? 'input' : 'change', () => {
    state.trial = 0;
    state.hist = [];
    state.custom = true;
    render(true);
  });
}
let resizeHandle;
window.addEventListener('resize', () => {
  cancelAnimationFrame(resizeHandle);
  resizeHandle = requestAnimationFrame(() => draw());
});
initializeLanguage();
loadSample(0);
