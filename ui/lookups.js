// SPDX-License-Identifier: Apache-2.0
// Display the exact public bundles used by proof.mjs compare. No row input
// reaches this dialog. The browser compares saved reads, without running MCP.
function lookupData(key) {
  const pair = spotBundle.reads[key];
  const data = pair.map((x) => JSON.parse(new TextDecoder().decode(assetBytes(spotBundle.files[x.file]))));
  const decision = compareReads(...data);
  return { pair, data, decision };
}
function readMessage(status) {
  const warning = l(
    '0.2.2 found Paired observation. 0.2.5 found Blank advances.',
    '首条结果从 0.2.2 的「双点观察」变成了 0.2.5 的「保留空方」。'
  );
  const info = {
    'review-return': [
      warning,
      l(
        'The newer tool drops the question mark. Its top card explains how to count blanks. It cannot choose two sites, so the host pauses.',
        '新版去掉了问号。排在第一的卡只说明如何计入空方，无法选出两个观察点。程序暂停出题。'
      ),
    ],
    'same-read': [
      l('Both find the paired check.', '两次都找到了双点观察规则。'),
      l(
        'This rule picks the first pair. Two more cards select an independent pair and check for a counting slip. Try them on the same strip.',
        '这条规则选出第一组观察点。另外两张卡负责独立复核和排查计数偏移。用三条规则一起检查同一张模拟纸。'
      ),
    ],
    'review-plan': [
      l('Different search terms returned the same Counting drift card.', '末尾的检索词变了，取回的卡片相同'),
      l(
        'Removing the question mark also changes this plan. Both tools still return the same section on counting one cell off.',
        '这次去掉问号也改变了检索计划，两边仍然取回同一段关于数偏一方的说明。'
      ),
    ],
  };
  return info[status];
}
function showLookup(key) {
  show('readNext', key !== 'short');
  show('applyRules', key === 'short');
  const next = $(key === 'short' ? 'applyRules' : 'readNext');
  next.dataset.key = key;
  next.removeAttribute('aria-disabled');
  text('readState', '');
  text(
    next.id,
    {
      tools: l('Try “paired observation” →', '改搜「paired observation」→'),
      short: l('Check the simulated paper →', '用三条规则核对模拟纸 →'),
      control: l('Back to the full question', '返回完整提问'),
    }[key]
  );
  const { pair, data, decision } = lookupData(key);
  const titles = { spots: '双点观察', blank: '保留空方', drift: '数偏一方' };
  for (const k of Object.keys(spotBundle.reads)) rated($('choose-' + k), k === key);
  text('searchPhrase', data[0].receipt.query);
  const cards = $('readCards');
  const files = $('readFiles');
  cards.replaceChildren();
  files.replaceChildren();
  const list = data.map((d) => d.receipt.queryResult.plan.textQuery.terms);
  for (const [i, capture] of data.entries()) {
    const card = el('div', 'lookupCard');
    const note = capture.receipt;
    const id = note.returned[0].objectId;
    const [k, entry] = Object.entries(spotBundle.evidence).find(([, e]) => e.objectId === id);
    const relevant = k === (key === 'control' ? 'drift' : 'spots');
    const caption = el('div', 'firstCaption', l('First card', '首条结果'));
    caption.append(
      el('strong', relevant ? 'ruleFits' : 'ruleHold', relevant ? l('Use', '可用') : l('Hold', '暂停'))
    );
    const terms = el('div', 'terms');
    terms.lang = 'en';
    for (const [j, token] of list[i].entries()) {
      const changed = !sameResult(token, list[1 - i][j]);
      terms.append(el('code', changed ? 'termDiff' : '', token.text));
    }
    card.append(
      el('strong', 'toolVersion', '@knolo/tools ' + pair[i].tools),
      terms,
      caption,
      el('h3', '', l(entry.title.split(' · ')[0], titles[k])),
      el('code', 'objectRange', id.slice(7, 19) + '…  ·  ' + note.returned[0].end + l(' bytes', ' 字节'))
    );
    cards.append(card);
    files.append(publicDownload(pair[i].file, 'saveRead' + i));
  }
  const result = $('readFinding');
  const [title, why] = readMessage(decision.status);
  result.dataset.result = decision.status;
  text('readHeadline', title);
  text('readWhy', why);
  files.append(publicDownload('files.v5', 'saveReadPack'));
  text('compareCommand', 'node proof.mjs compare files.v5 ' + pair.map((x) => 'study/' + x.file).join(' '));
}
for (const key of Object.keys(spotBundle.reads))
  $('choose-' + key).addEventListener('click', () => showLookup(key));
$('closeReads').addEventListener('click', () => $('readCase').close());
function openSearch(start = 'tools') {
  $('readModes').setAttribute('aria-label', l('Search example', '检索示例'));
  for (const k of Object.keys(spotBundle.reads)) {
    text('finding-' + k, readMessage(lookupData(k).decision.status)[0]);
  }
  $('compareFiles').open = false;
  showLookup(start);
  $('readCase').showModal();
  $('readCase').scrollTop = 0;
  $('closeReads').focus({ preventScroll: true });
}
$('openReads').addEventListener('click', () => openSearch());
$('backToSearch').addEventListener('click', () => {
  $('tour').close();
  openSearch('short');
});

// The static page has no MCP process. Reapply the host's decisions to the
// saved queries and slice whole cards from this edition's embedded image.
async function replaySearch(records) {
  if (!(await checkDigests(records))) throw Error('Different bytes');
  const pack = assetBytes(records.files['files.v5']);
  const decoder = new TextDecoder('utf-8', { fatal: true });
  const documents = Object.fromEntries(
    Object.entries(records.offsets).map(([id, [a, b]]) => [id, decoder.decode(pack.subarray(a, b))])
  );
  const catalog = { ...records, documents };
  const paths = [];
  for (const i of [0, 1]) {
    const route = await recoverRules((key) => {
      const shared = key === 'cross';
      const name = shared ? records.evidence.cross.filename : records.reads[key][i].file;
      const note = JSON.parse(decoder.decode(assetBytes(records.files[name])));
      const bundleSha256 = shared
        ? records.evidence.cross.cite.bundleSha256
        : 'sha256-' + records.reads[key][i].sha256;
      const file = shared ? name : 'study/' + name;
      return { note, doc: recordedGet(note, catalog), bundleSha256, file };
    }, catalog);
    if (route.status !== 'ready') throw Error('Missing required card');
    paths.push(route);
  }
  if (!sameResult(paths[0].rules, paths[1].rules)) throw Error('Different rules');
  return paths;
}

async function followSearch({ currentTarget: button }) {
  if (button.hidden || button.hasAttribute('aria-disabled')) return;
  const key = button.dataset.key;
  if (key === 'control') {
    showLookup('tools');
    $('choose-tools').focus();
    return;
  }
  button.setAttribute('aria-disabled', 'true');
  try {
    const paths = await replaySearch(spotBundle);
    if (!$('readCase').open || button.hidden || button.dataset.key !== key) return;
    if (key === 'tools') {
      const steps = paths[1].trace;
      if (steps[0].action !== 'retry') throw Error('Unexpected search');
      showLookup('short');
      text('readState', l('1 retry · 3 complete rules matched', '重试 1 次 · 3 张规则卡全文一致'));
      $('applyRules').focus();
    } else {
      $('readCase').close();
      showTour(2, paths[1]);
    }
  } catch {
    $('readFinding').dataset.result = 'review-return';
    text('readState', '');
    text('readHeadline', l('Replay stopped. Check the files with Knolo.', '回放已停止，请用 Knolo 复核文件。'));
    text(
      'readWhy',
      l(
        'No question was issued. Run npm run recover in the installed project.',
        '本次未出题。请在装好依赖的项目中运行 npm run recover。'
      )
    );
  } finally {
    button.removeAttribute('aria-disabled');
  }
}
for (const id of ['readNext', 'applyRules']) $(id).addEventListener('click', followSearch);
