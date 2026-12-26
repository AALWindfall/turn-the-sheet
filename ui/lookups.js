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
  const warning = l('First card changed from Paired observation to Blank advances', '首条结果从“双点观察”变成了“保留空方”');
  const info = {
    'review-return': [
      warning,
      l(
        'The second tool drops the question mark. Its top card explains how to count blanks. To choose two sites, try the short query.',
        '第二个版本去掉了问号，排在第一的卡变成了如何保留空方。要找出该检查的两个位置，请试试「固定短语」。'
      ),
    ],
    'same-read': [
      l('Both find the paired check', '两次都找到了双点观察规则'),
      l(
        'The checker uses this short query. Both plans return the same passage. The host checks the full card before using the rule.',
        '程序实际使用这条短语。两版检索计划与返回段落都一致，宿主还会核对卡片全文，再按规则提问。'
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
    const terms = el('div', 'terms');
    terms.lang = 'en';
    for (const [j, token] of list[i].entries()) {
      const changed = !sameResult(token, list[1 - i][j]);
      terms.append(el('code', changed ? 'termDiff' : '', token.text));
    }
    card.append(
      el('strong', 'toolVersion', '@knolo/tools ' + pair[i].tools),
      terms,
      el('div', 'firstCaption', l('First card', '首条结果')),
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
  text('compareCommand', 'node proof.mjs compare files.v5 ' + pair.map((x) => x.file).join(' '));
}
for (const key of Object.keys(spotBundle.reads))
  $('choose-' + key).addEventListener('click', () => showLookup(key));
$('closeReads').addEventListener('click', () => $('readCase').close());
$('openReads').addEventListener('click', () => {
  $('readModes').setAttribute('aria-label', l('Search example', '检索示例'));
  for (const k of Object.keys(spotBundle.reads)) {
    text('finding-' + k, readMessage(lookupData(k).decision.status)[0]);
  }
  $('compareFiles').open = false;
  showLookup('tools');
  $('readCase').showModal();
  $('readCase').scrollTop = 0;
  $('closeReads').focus({ preventScroll: true });
});
