// SPDX-License-Identifier: Apache-2.0
// The lists below render only fresh searches of the embedded, public packs.
import { reading, targetFor, worksheet } from './targets.mjs';
const id = name => document.getElementById(name);
export const say = (en, zh) => document.documentElement.lang === 'en' ? en : zh;
const el = (tag, text, cls) => {
  const n = document.createElement(tag);
  if (text !== undefined) n.textContent = text;
  if (cls) n.className = cls;
  return n;
};
function name(imageId) {
  return ({
    trialatlas: 'TrialAtlas', skills: 'Windows', mirror: say('Windows copy', 'Windows 副本'),
    slate: say('Worksheet', '盲文练习'),
  })[imageId];
}
const number = n => '#' + n;
const range = h => '[' + h.start + ', ' + h.end + ')';
const plural = n => say(n + (n === 1 ? ' hit' : ' hits'), n + ' 条命中');

function label(hit) {
  // Short labels for sections in the pinned public Windows guide.
  if (hit.imageId === 'skills' || hit.imageId === 'mirror') {
    const known = {
      '3722be13': ['Keeping fixtures byte-stable', '让测试文件的字节保持不变'],
      '4a8397a0': ['Why a Windows checkout changes the bytes', '为什么 Windows 检出会改变字节'],
      '73fae442': ['Check the line endings', '检查换行符'],
      '99cdef3f': ['Testing both npm wrappers', '同时测试两种 npm 包装脚本'],
      '2e07b51a': ['POSIX assumptions in Windows tests', 'Windows 测试中的 POSIX 假设'],
    }[hit.objectId.slice(7, 15)];
    if (known) return say(...known);
  }
  const title = hit.excerpt.split('\n').find(t => t.startsWith('#'));
  if (title) return title.replace(/^#+\s*/, '').slice(0, 98);
  const source = hit.excerpt.match(/^source: (.+)$/m)?.[1] ?? '';
  const stem = source.replace(/\/SKILL\.md$/, '').split('/').pop();
  return (stem || hit.objectId.slice(0, 20)).replace(/\.md$/, '').replace(/^windows-/, '').replaceAll('-', ' ').replace(/^./, s => s.toUpperCase());
}

function renderHits(run, report, task) {
  const list = id('hits');
  list.replaceChildren();
  if (!report.rows.length) list.append(el('p', say(
    'No hits. Did the host include a receipt for each search?',
    '没有命中。宿主是否为查过的每份资料附上了回执？'), 'empty'));
  for (const { rank, source, within, issue } of report.rows) {
    const hit = run.reference.response.hits[rank - 1];
    const badge = issue === 'ambiguous' ? say('Ambiguous', '无法区分') :
      issue ? say('Uncovered', '缺回执') :
      report.mode === 'paths' ? say('ID listed', '编号在内') : say('Matched', '已配对');
    const row = el('details', undefined, 'hit');
    const summary = el('summary');
    const desc = el('span', undefined, 'desc');
    desc.append(el('b', label(hit)), el('small', name(hit.imageId) + ' · ' +
      say('hit ', '包内 ') + number(within) + ' · ' + (hit.end - hit.start) + ' B'));
    summary.append(el('span', number(rank), 'rank'), desc, el('span', badge, 'badge' + (issue ? ' bad' : '')));
    const proof = el('div', undefined, 'evidence');
    const code = (key, value) => proof.append(el('b', key), el('code', value));
    const ref = run.reference.response.receipts[source - 1];
    code(say('Receipt for this hit', '该条结果所属回执'), ref.receiptId);
    if (report.mode === 'paths') code(say('ID printed by the host', '宿主展示的回执编号'), run.initial.receiptId);
    code(say('Object and UTF-8 byte range', '对象与 UTF-8 字节区间'), hit.objectId + ' ' + range(hit));
    proof.append(el('p', say('Excerpt from the search response', '本次检索返回的原文')));
    const quote = el('pre', hit.excerpt);
    if (task && task.imageId === hit.imageId && task.objectId === hit.objectId &&
        hit.start <= task.start && hit.end >= task.end) {
      const bytes = new TextEncoder().encode(hit.excerpt);
      const decode = new TextDecoder('utf-8', { fatal: true, ignoreBOM: true });
      const start = task.start - hit.start, end = task.end - hit.start;
      quote.replaceChildren(decode.decode(bytes.subarray(0, start)),
        el('mark', decode.decode(bytes.subarray(start, end))), decode.decode(bytes.subarray(end)));
      code(say('Required bytes', '所需字节'), range(task));
    }
    quote.tabIndex = 0;
    quote.lang = 'en';
    const save = el('button', say('Save this hit + receipt', '保存此条原文与回执'));
    save.type = 'button';
    save.dataset.hit = String(rank);
    const link = el('a', say('Check the files', '核验这组文件'));
    link.href = id('quote').href;
    const actions = el('div', undefined, 'one-hit');
    actions.append(save, link);
    proof.append(quote, actions, el('p', say(
      'This ZIP contains the original hit, its receipt, the query and the pack. Save the full search to check what the host sent.',
      '此包保存问题、原始命中、对应回执和知识包。要核对宿主实际交付的内容，请保存整次检索。'), 'fine'));
    row.append(summary, proof);
    list.append(row);
  }
}

function renderTickets(run, report) {
  const area = id('tickets');
  area.replaceChildren();
  for (const { index, attached, hits } of report.sources) {
    const receipt = run.reference.response.receipts[index - 1];
    const pins = run.reference.pins[index - 1];
    const ticket = el('div', undefined, attached ? 'ticket' : 'ticket missing');
    const caption = el('div', undefined, 'ticket-title');
    caption.append(el('b', name(receipt.imageId)), el('span',
      attached ? say('Attached', '已附上') : say('Left out', '未附上'), 'badge' + (attached ? '' : ' bad')));
    const counts = el('div', undefined, 'count');
    counts.append(el('span', '✓ ' + say('Verified locally', '本地验证通过')), el('b', plural(hits)));
    const more = el('details');
    const lines = el('div', undefined, 'evidence');
    const ids = report.rows.filter(r => r.source === index).map(r => number(r.rank));
    lines.append(el('b', say('Response positions', '对应的全局名次')),
      el('code', ids.join(', ') || say('None', '无')));
    for (const [key, value] of [['imageId', receipt.imageId], ['stateRoot', receipt.stateRoot],
      ['pack SHA-256', pins.image], ['bundle SHA-256', pins.bundle], ['resultRoot', receipt.resultRoot]]) {
      lines.append(el('b', key), el('code', value));
    }
    more.append(el('summary', say('Inspect receipt', '查看回执')), lines);
    ticket.append(caption, counts, el('code', receipt.receiptId), more);
    area.append(ticket);
  }
}

export function showOrder(companion, windowsFirst) {
  const names = [name(companion), 'Windows'];
  if (windowsFirst) names.reverse();
  id('order').textContent = names.join(' → ');
  id('swap').setAttribute('aria-label', say('Swap order. Currently ', '交换顺序。当前为 ') + id('order').textContent);
}

function explanation(data, mode) {
  const { full, only } = data;
  const [first, second] = full.reference.response.receipts.map(r => name(r.imageId));
  const [a, b] = full.before.sources.map(s => s.hits);
  if (mode === 'only') {
    const kept = only.after.expected;
    const excluded = full.after.expected - kept;
    const selected = name(only.reference.response.receipts[0].imageId);
    return say('A new search queried ' + selected + ' alone. It kept ' + plural(kept) + ' from that source and excluded ' +
      excluded + ' from the other.', '重新检索时只查 ' + selected + '。保留了它的 ' + kept + ' 条结果，排除另一来源的 ' + excluded + ' 条。');
  }
  if (mode === 'paired') return say(
    'Each source has its own receipt. ' +
    (a + b ? 'Open any hit to compare the ID and byte range.' : 'Both record zero hits.'),
    '两份资料都附上了对应回执。' + (a + b ? '点开任一结果，核对回执编号和字节区间。' : '两张回执都记录了零命中。'));
  if (a + b === 0) return say(
    'Both searches were empty. The host only shows that ' + first + ' returned nothing. The receipt for ' + second + ' is missing.',
    '两个来源都是零命中，但宿主只附了 ' + first + ' 的回执。缺少 ' + second + ' 的空结果记录。');
  if (full.before.rows.some(r => r.issue === 'ambiguous')) return say(
    'Both names point to the same pack. An object ID alone cannot tell you which search returned a hit.',
    '同一份资料用了两个挂载名。只看对象编号，分不出结果属于哪一次检索。');
  if (!a) return say(first + ' returned no hits. All ' + b + ' came from ' + second +
    ', but the host printed only the ' + first + ' receipt.', first + ' 没有命中。' + b + ' 条结果都来自 ' + second + '，宿主却只附了 ' + first + ' 的回执。');
  if (!b) return say('All the IDs are in the first receipt. The missing ' + second + ' receipt records a search with no hits.',
    '第一张回执包含全部结果编号，但缺少 ' + second + ' 的零命中回执。');
  return say('The first receipt covers ' + plural(a) + ' from ' + first + '. The other ' + b +
    ' came from ' + second + ' and need its receipt.', '第一张回执只覆盖 ' + first + ' 的 ' + a + ' 条。其他 ' + b + ' 条来自 ' + second + '，需要另一张回执。');
}

export function reader(data, mode) {
  const task = targetFor(data.query, data.companion);
  id('reader').hidden = !task;
  if (!task) return;
  const run = mode === 'only' ? data.only : data.full;
  const { ok, rank, missing } = reading(task, run.reference.response.hits, Number(id('cut').value));
  const title = task.imageId === 'slate' ? say('worksheet rule', '盲文规则') : say('Windows passage', 'Windows 原文');
  const bytes = task.end - task.start;
  id('arrival').textContent = !rank ? say('Required text missing.', '缺少所需原文。') :
    missing ? say('Hit #' + rank + ' is missing ' + missing + ' byte(s) of the required passage.',
      '第 ' + rank + ' 条还差 ' + missing + ' 字节。') :
    say('The ' + bytes + '-byte ' + title + ' is hit #' + rank + '.', title + '共 ' + bytes + ' 字节，排在第 ' + rank + ' 条。');
  id('met').textContent = ok ? say('Within reach', '读得到') : say('Missed', '读不到');
  id('met').className = ok ? 'pass' : 'fail';
  id('locate').hidden = !rank || !!missing;
  id('locate').textContent = say('Show required text', '查看所需原文');
  id('other').hidden = data.companion !== 'slate';
  id('other').textContent = data.query === worksheet ? say('Try a Windows task', '改问 Windows') :
    say('Try the worksheet', '改问盲文练习');
}

export function show(data, mode) {
  const { full, only } = data;
  const options = { first: full.before, paired: full.after, only: only.after };
  const run = mode === 'only' ? only : full;
  id('target').textContent = only.reference.response.receipts[0].imageId === 'slate' ?
    say('Worksheet only', '只查练习') : say('Windows only', '只查 Windows');
  reader(data, mode);
  const report = options[mode];
  for (const button of id('modes').children) {
    const kind = button.dataset.mode;
    const result = options[kind];
    const paths = kind === 'first';
    const empty = !result.expected;
    const n = empty ? result.sources.filter(s => s.attached).length : result.matched;
    const d = empty ? result.sources.length : result.expected;
    button.setAttribute('aria-pressed', mode === kind);
    button.querySelector('strong').textContent = n + '/' + d;
    button.querySelector('small').textContent = empty ? say('sources · 0 hits', '来源 · 0 条结果') :
      paths ? say('IDs · 1/2 sources', '编号 · 仅 1/2 来源') : say('rows matched', '逐条匹配');
  }
  id('reason').textContent = explanation(data, mode);
  const task = targetFor(data.query, data.companion);
  const next = mode !== 'paired' ? 'paired' : task ? 'only' :
    data.companion === 'trialatlas' && data.query === 'CRLF fixtures' ? 'git' : 'first';
  id('switch').dataset.next = next;
  id('switch').textContent = next === 'git' ? say('Try mixed hits', '试试混合结果') :
    next === 'only' ? id('target').textContent :
    next === 'first' ? say('Show first only', '只附第一张') :
    mode === 'first' ? say('Attach both receipts', '附上两张回执') :
    say('See both sources', '看完整双包结果');
  id('proof').textContent = mode === 'only' ? say('1 fresh receipt verified', '1 张新回执验证通过') :
    say('2 fresh receipts verified', '2 张新回执验证通过');
  showOrder(data.companion, data.windowsFirst);
  renderHits(run, report, task);
  renderTickets(run, report);
  id('digest').textContent = run.digest;
  id('limit').textContent = say(
    'Up to ' + data.limit + ' hits per pack. The first view compares object IDs only. Open a row for the original excerpt.',
    '每份资料最多返回 ' + data.limit + ' 条。第一种展示只比较对象编号。展开结果可查阅本次检索返回的摘录。');
}

export function describe(r) {
  const errors = {
    receipt: ['different receipt', '回执编号不同'], source: ['different source', '来源不同'],
    object: ['different object or order', '对象或顺序不同'], range: ['byte range changed', '字节区间变了'],
    text: ['excerpt changed', '原文被改动'], missing: ['missing row', '缺行'],
    'row-format': ['check row fields', '检查行字段'], ambiguous: ['ambiguous ID', '编号无法区分'],
    unattached: ['receipt missing or misplaced', '回执遗漏或次序有误'], format: ['check JSON fields', '检查 JSON 字段'],
    query: ['question changed', '问题变了'], length: ['different row count', '行数不同'],
    ledger: ['check the list of sources', '检查来源清单'], 'paths-only': ['IDs alone are insufficient', '只有编号，证据不足'],
  };
  if (r.ok) {
    const result = say('Matched ' + r.matched + ' rows and ' + r.sources.length + ' sources.',
      '全部匹配，共 ' + r.matched + ' 行、' + r.sources.length + ' 个来源。');
    if (!r.limits) return result;
    const { requested, maxHits, perSource } = r.limits;
    return result + say(' Requested ' + requested + ' per source. Supplied cap ' + maxHits +
      '. Search limit ' + perSource + '.', '每份资料请求 ' + requested + ' 条，提供的配置上限是 ' +
      maxHits + ' 条，回执记录的检索上限是 ' + perSource + ' 条。');
  }
  const row = r.rows.find(x => x.issue);
  const issue = row?.issue ?? r.issues[0];
  if (r.mode === 'rows' && (issue === 'ledger' || issue === 'unattached')) {
    const missing = r.sources.filter(s => !s.attached).map(s => s.index);
    if (!missing.length) return say('Extra source. Include only the ' + r.sources.length +
      ' sources in this search.', '来源多了。请只列出本次检索的 ' + r.sources.length + ' 个来源。');
    return say((missing.length === 1 ? 'Check source ' : 'Check sources ') + missing.join(', ') +
      '. Keep every source in the original order, even with no hits or no rows shown.',
      '请核对来源 ' + missing.join('、') + '。请按原顺序保留全部来源，包括零命中或未展示结果的来源。');
  }
  return (row ? say('Row ' + row.rank + ' · ', '第 ' + row.rank + ' 行 · ') : '') + say(...errors[issue]);
}
