// SPDX-License-Identifier: Apache-2.0
import { byId, button, makeDetails, node } from './lab-editor.mjs';

// Never build a shell command from a user-entered path or mount name.
export function orderLine(digest, target) {
  const args = target === 'slate' ?
    'windows.v5 1be1d3583d0fc9fbb7d34923d611a2a752edf2600672b55b3746b991a5edf501 skills' :
    target === 'skills' ?
      'files.v5 9bd0f6c0649229f1d5f5b2b4e94ab12b4403ac86dfca3c0ae084fafc3a9e80c8 slate' :
      'OTHER.v5 OTHER_SHA256 OTHER_ID';
  return 'node proof.mjs order check ' + digest + ' ' + args;
}

function orderHelp(t, digest, target) {
  const box = makeDetails(t('Try both orders over MCP', '用 MCP 比较两种顺序'));
  const setup = t('From the project root, use the two installs, extracted check folder and approved run digest above. ',
    '在项目根目录使用已安装的两套依赖、解压后的 check 目录和已审的单包摘要。');
  const other = target ? '' : t('Replace OTHER.v5, OTHER_SHA256 and OTHER_ID with a trusted second image, independent digest and distinct ID. The policy and principal must match. ',
    '将 OTHER.v5、OTHER_SHA256 和 OTHER_ID 换成可信的第二份镜像、独立摘要和不同的挂载名。两份镜像须支持相同的策略和身份。');
  box.append(node('p', 'fine', setup + other + t('See ORDER.md.', '详见 ORDER.md。')),
    node('pre', '', orderLine(digest, target)),
    node('p', 'fine', t('The extra pack goes first by default. Exit 1 holds that order even if another works. Exit 0 means it passes. Exit 2 means incomplete.',
      '默认先查第二份资料。退出码 1 表示该顺序未通过，即便其他顺序可行。0 表示通过，2 表示未完成。')));
  return box;
}

const content = () => byId('content');
const title = (label) => {
  const h = node('h2', '', label);
  h.id = 'outhead';
  return h;
};
const literal = (tag, style, value) => {
  const el = node(tag, style, value);
  el.dir = 'auto';
  return el;
};
const bytes = (n) => n.toLocaleString('en-US') + ' B';
const range = (p) => '[' + p.start + ', ' + p.end + ')';
const heading = (line, name) => content().replaceChildren(node('p', 'eyebrow', line), title(name));

function pinned(t, p) {
  const rank = p.byRank ? t(' · by rank ', ' · 最迟第 ') + p.byRank + t('', ' 条') : '';
  return bytes(p.end - p.start) + ' · ' + range(p) + rank;
}

export function preview(t, questions, answer, savePlan) {
  byId('deck').className = 'panel results';
  const plan = answer?.author.plan;
  heading(plan ? t('Plan checked · no searches yet', '计划已核对 · 尚未检索') :
    t('Before the search', '检索之前'), plan ? t('Review the pinned passages', '核对已定位的原文') :
    t('What must come back?', '检索必须找回什么？'));
  content().append(node('p', 'muted prelude', plan ?
    t('Each quote has one exact location. These ranges count UTF-8 bytes from zero and exclude the end.',
      '指定的原文都能唯一定位。范围按 UTF-8 字节从零计算，不含结束位置。') :
    t('Each question is checked separately. You can change the questions and specify different passages before running.',
      '每道题都单独核对。可以先修改问题，指定自己要找回的原文。')));
  for (const [i, q] of questions.cases.entries()) {
    const item = node('div', 'goal');
    const box = node('div');
    box.append(literal('h3', '', q.query || t('Enter your question', '请填写检索问题')));
    if (q.need === 'empty') {
      box.append(node('p', 'muted', t('No-hit control · expect zero results', '空白对照 · 应当没有命中')));
    } else {
      for (const [j, need] of q.need.entries()) {
        const what = need.whole ? t('Whole chunk containing this quote', '要求包含以下文字的完整片段') :
          t('Require this exact passage', '要求以下原文');
        const deadline = need.byRank ? t(' · by rank ', ' · 最迟第 ') + need.byRank + t('', ' 条') : '';
        box.append(node('p', 'muted', what + deadline),
          literal('span', 'quote', need.quote || t('Paste exact text from your source', '请粘贴资料中的原文')));
        if (plan) {
          const p = plan.cases[i].need[j];
          box.append(node('p', '', pinned(t, p)), node('code', '', p.objectId));
        }
      }
    }
    item.append(node('span', 'num', String(i + 1).padStart(2, '0')), box);
    content().append(item);
  }
  if (plan) {
    const part = node('div', 'export');
    part.append(node('h3', '', t('Plan file · SHA-256', '计划文件 · SHA-256')),
      node('code', '', answer.author.planHash),
      node('p', 'fine', t('The plan includes queries, principal and ranges. Save the exact bytes for an independent check.',
        '计划包含问题、主体和范围。请保留文件原件，以便独立复查。')),
      button(t('Save plan.json', '保存 plan.json'), savePlan));
    content().append(part);
  }
}

function outcome(t, task, row, view) {
  const status = node('span');
  if (row.ok) {
    status.append(node('b', 'hit', task.need === 'empty' ? t('No hits', '无命中') : t('Delivered', '已送达')));
  } else {
    const reasons = new Set(row.issues.map((i) => i.reason));
    const labels = {
      absent: t('Missing', '未返回'), short: t('Cut short', '被截断'),
      late: t('Too late', '名次太靠后'), 'unexpected-hit': t('Unexpected hit', '意外命中'),
    };
    status.append(node('b', 'miss', [...reasons].map((name) => labels[name]).join(' · ')));
  }
  if (task.need === 'empty') {
    status.append(node('small', '', row.hits + t(' hits', ' 条命中')));
  } else {
    for (const [j, need] of task.need.entries()) {
      const issue = row.issues.find((i) => i.item === j + 1);
      const size = need.end - need.start;
      const rank = row.ranks[j];
      const pos = rank ? '#' + rank + ' · ' : '';
      status.append(node('small', '', pos + (size - (issue?.missing ?? 0)) + '/' + size + ' B'));
    }
  }
  if (!view.terms) status.append(node('small', '', t('No searchable terms', '无有效检索词')));
  return status;
}

function trace(t, task, row, view, version) {
  const group = node('div');
  group.append(node('h3', '', 'Tools ' + version + ' · ' + t('hits ', '命中 ') + row.hits));
  if (task.need !== 'empty') {
    for (const [i, requirement] of task.need.entries()) {
      const failure = row.issues.find((x) => x.item === i + 1);
      const position = row.ranks[i];
      const missing = failure?.missing || 0;
      const size = requirement.end - requirement.start;
      const line = t('Passage ', '原文 ') + (i + 1) + ' · ' + (position ? '#' + position : t('absent', '未返回'));
      group.append(node('p', '', line), node('p', 'fine',
        (size - missing) + ' / ' + size + t(' B received', ' 字节已收到') +
        (missing ? t(' · missing ', ' · 缺 ') + bytes(missing) : '') +
        (failure?.reason === 'late' ? t(' · past the rank deadline', ' · 超出名次要求') : '')));
    }
  }
  for (const [k, hit] of view.hits.entries()) {
    const info = makeDetails('#' + (k + 1) + ' · ' + bytes(hit.end - hit.start));
    info.append(node('code', '', hit.objectId));
    if (hit.excerpt !== undefined) {
      const snippet = node('pre', 'snippet');
      snippet.tabIndex = 0;
      // Highlight only the part actually delivered, using byte offsets
      // even when CJK characters or emoji span multiple bytes.
      const data = new TextEncoder().encode(hit.excerpt);
      const ranges = task.need === 'empty' ? [] : task.need.filter((r) =>
        r.objectId === hit.objectId && r.start < hit.end).sort((a, b) => a.start - b.start);
      const decode = (a, b) => new TextDecoder('utf8', { fatal: true, ignoreBOM: true }).decode(data.subarray(a, b));
      let previous = hit.start;
      for (const r of ranges) {
        const start = Math.max(previous, r.start), end = Math.min(hit.end, r.end);
        if (start >= end) continue;
        snippet.append(decode(previous, start), node('mark', '', decode(start, end)));
        previous = end;
      }
      snippet.append(decode(previous, hit.end));
      info.append(snippet);
    }
    group.append(info);
  }
  const proof = makeDetails(t('Receipt hashes', '回执摘要'));
  proof.append(node('p', 'fine', row.file));
  for (const key of ['bundleSha256', 'planRoot', 'resultRoot']) proof.append(node('p', 'fine', key), node('code', '', row[key]));
  group.append(proof);
  return group;
}

function breakdown(t, answer) {
  const { report, author, views } = answer;
  const section = node('div', 'cases');
  const head = node('div', 'line head');
  for (const label of [t('Open for evidence', '展开查看依据'), t('Old · 0.2.2', '旧版 · 0.2.2'), t('New · 0.2.5', '新版 · 0.2.5')]) {
    head.append(node('span', '', label));
  }
  section.append(head);
  const selected = (side) => report.runs.find((r) =>
    r.side === side && r.limit === report.selected[side]);
  const old = selected('before'), next = selected('after');
  for (const [i, task] of author.plan.cases.entries()) {
    const pair = [[old, old.rows[i]], [next, next.rows[i]]];
    const details = makeDetails('', 'row');
    const visible = node('span', 'line');
    const left = node('span');
    left.append(literal('span', 'query', task.query));
    const lost = old.rows[i].ok && !next.rows[i].ok;
    const gained = !old.rows[i].ok && next.rows[i].ok;
    const word = lost ? t('Lost', '丢失') : gained ? t('Gained', '新增') :
      next.rows[i].ok ? t('Kept', '保留') : t('Both missed', '两版均未达标');
    left.append(document.createTextNode(' '), node('span', 'chip ' +
      (lost ? 'warn' : gained || next.rows[i].ok ? 'good' : 'warn'), word));
    visible.append(left);
    const body = node('div', 'trace');
    if (task.need === 'empty') body.append(node('p', '', t('Expected no hits', '要求无命中')));
    else for (const [j, need] of task.need.entries()) {
      body.append(node('p', '', t('Required ', '原文 ') + (j + 1) + ' · ' + pinned(t, need)),
        node('code', '', need.objectId));
    }
    const sides = node('div', 'pair');
    for (const [run, row] of pair) {
      const view = views.find((v) => v.file === row.file);
      const result = outcome(t, task, row, view);
      result.prepend(node('span', 'sr', 'Tools ' + run.version + ' '));
      visible.append(result);
      sides.append(trace(t, task, row, view, run.version));
    }
    body.append(sides);
    details.firstChild.append(visible);
    details.append(body);
    section.append(details);
  }
  return section;
}

function lineOf(table, values, tag, selected = false) {
  const tr = node('tr', selected ? 'chosen' : '');
  values.forEach((value, i) => {
    const cell = node(tag === 'th' || i === 0 ? 'th' : 'td', '', String(value));
    if (tag === 'th' || i === 0) cell.scope = tag === 'th' ? 'col' : 'row';
    tr.append(cell);
  });
  table.append(tr);
}
function trials(t, report) {
  const sizes = makeDetails(t('Compare all measured limits', '查看实测的各档上限'), 'stats');
  const table = node('table');
  table.append(node('caption', '', t('At old limit ', '固定旧版条数 ') + report.selected.before));
  const head = node('thead'), body = node('tbody');
  lineOf(head, [t('New limit', '新版条数'), t('Passed', '通过'), t('Lost', '丢失'), t('Gained', '新增'), t('Bytes', '字节')], 'th');
  for (const p of report.matrix.filter((r) => r.before === report.selected.before)) {
    lineOf(body, [p.after, p.newPass, p.lost.length, p.gained.length, p.newBytes], 'td', p.after === report.selected.after);
  }
  table.append(head, body);
  sizes.append(table);
  const first = report.firstPassing;
  sizes.append(node('p', 'fine', first === null ?
    t('None of the tested limits meet this plan.', '已测各档均未满足本计划。') :
    t('Smallest tested limit meeting this plan is ', '符合本计划的最小实测条数为 ') + first + t('.', '。')),
    node('p', 'fine', t('Byte totals count all delivered excerpts, including irrelevant hits. Each limit was run separately. Untested limits are unknown.',
      '字节合计包含所有已送达摘录，包括无关命中。每一档均独立运行，未测档位没有结论。')));
  return sizes;
}

function showScopes(t, answer, tryControl) {
  const { author, scope } = answer;
  const [all, only] = scope.checks;
  const n = author.plan.cases.length;
  const changed = all.rows.filter((row, i) => !row.ok && only.rows[i].ok);
  const sheet = scope.target === 'slate';
  const unit = sheet ? t('Worksheet', '盲文练习') : 'Windows';
  const alone = sheet ? t('Worksheet only', '只查练习') : t('Windows only', '只查 Windows');
  const companion = sheet ? 'Windows' : t('Worksheet', '盲文练习');
  const other = r => r.sources.find(s => s.imageId !== scope.target);
  const stray = changed.find(row => row.control && other(row).hits > 0);
  const late = changed.find(row => row.issues.some(i => i.reason === 'late'));
  const slot = late ? late.issues.find(i => i.reason === 'late').item - 1 : null;
  const deadline = late && author.plan.cases[late.number - 1].need[slot].byRank;
  const main = late ? t('The reader stops at #', '助手只读到第 ') + deadline +
    t('. The passage ranked #', ' 条，原文排在第 ') + late.ranks[slot] + t('.', ' 条。') :
    stray ? t('An extra result came from ', '多出来的结果来自') + companion :
    changed.length ? t('The scope changed the result', '检索范围改变了结果') :
    all.passed === n && only.passed === n ? t('Both scopes passed every check', '两种范围都通过了全部检查') :
      t('One or more requirements failed', '还有要求未满足');
  const count = 3 * n;
  byId('deck').className = 'panel results ' + (all.passed === n && only.passed === n ? 'pass' : 'fail');
  heading(t('Search scope', '检索范围') + ' · Tools 0.2.5 · ' + count + t(' receipts verified', ' 份回执已核验'), main);
  const scores = node('div', 'scores scoped');
  for (const group of scope.checks) {
    const wide = group === all;
    const card = node('div', 'score ' + (group.passed === n ? 'good' : 'warn'));
    card.append(node('strong', '', wide ? t('Both packs', '全部资料') : alone),
      node('b', '', group.passed + ' / ' + n),
      node('span', '', group.passed === n ? t('All checks passed', '全部通过') :
        (n - group.passed) + t(' failed', ' 项未通过')));
    scores.append(card);
  }
  content().append(scores);
  if (late) {
    const item = author.plan.cases[late.number - 1];
    const { item: k, missing } = late.issues.find(i => i.reason === 'late');
    const { byRank } = item.need[k - 1];
    const pos = late.ranks[k - 1], single = only.rows[late.number - 1].ranks[k - 1];
    const box = node('div', 'focus-case rank-case');
    box.append(node('h3', '', t('Question ', '第 ') + late.number +
      t(' needed the passage by #', ' 题要求原文最迟出现在第 ') + byRank + t('', ' 条')),
      literal('strong', '', item.query));
    const list = node('ol', 'hit-strip');
    for (const [j, id] of late.positions.entries()) {
      const cell = node('li', (j + 1 === pos ? 'target ' : '') + (j < byRank ? 'seen' : 'beyond'));
      cell.append(node('b', '', '#' + (j + 1)), node('span', '', id === 'skills' ? 'Windows' : t('Sheet', '练习')),
        node('small', '', j + 1 === pos ? t('Required', '所需原文') :
          j < byRank ? t('Read', '已读') : t('Outside', '未读')));
      list.append(cell);
    }
    box.append(list, node('p', '', (missing === 0 ? t('All required bytes arrived. ', '所需字节完整。') : '') +
      t('Both packs · #', '全部资料 · 第 ') + pos + t(' in the response, #', ' 条，包内第 ') +
      late.sourceRanks[k - 1] + t(' within the pack. ', ' 条。') + alone + t(' · #', ' · 第 ') + single + t('.', ' 条。')));
    content().append(box);
  }
  if (stray) {
    const item = author.plan.cases[stray.number - 1];
    const box = node('div', 'focus-case');
    box.append(node('h3', '', t('Question ', '第 ') + stray.number + t(' needed zero hits', ' 题应当零命中')),
      literal('strong', '', item.query),
      node('p', '', unit + t(' returned no hits. ', ' 没有命中，') + companion + t(' returned ', ' 返回了 ') +
        other(stray).hits + t('. Limiting the search kept the response empty.', ' 条。限制检索范围后保持零命中。')));
    const hit = answer.companionHits.find(h => h.number === stray.number);
    if (hit) {
      const proof = makeDetails(t('Read the first hit from ', '查看第一条命中 · ') + companion);
      proof.append(literal('pre', 'quote', hit.excerpt),
        node('p', 'fine', other(stray).imageId + ' · ' + range(hit) + ' · ' + other(stray).file),
        node('code', '', hit.objectId));
      box.append(proof);
    }
    if (item.query !== 'quokka')
      box.append(button(t('Try a different control instead · “quokka”', '换一道对照题 “quokka” 重跑'),
        () => tryControl(stray.number - 1), 'quiet'));
    content().append(box);
  }
  content().append(node('p', 'muted', t(
    'Same questions, same mounts. The limit applies per pack. Only the requested source changed. The browser runs Knolo Tools directly. See below to repeat on a host.',
    '同样的问题和挂载，每份资料分别限制条数。第二次只改变请求的来源。网页直接运行 Knolo Tools，下方可查看实际宿主复验方法。')));
  const detail = makeDetails(t('See hits from each source', '逐题查看两份资料的命中数'));
  const list = node('ol', 'scopelog');
  for (const [i, task] of author.plan.cases.entries()) {
    const row = node('li');
    row.append(literal('b', '', (i + 1) + '. ' + task.query));
    for (const group of scope.checks) {
      const r = group.rows[i], counts = r.sources.map(s => s.hits);
      const name = group === all ? t('Both', '全部') : alone;
      const stats = group === all ? 'Windows ' + counts[0] + t(' · worksheet ', ' · 盲文练习 ') + counts[1] :
        unit + ' ' + counts[0];
      row.append(node('span', 'summary-count', name + ' · ' + stats + ' · ' + (r.ok ? t('pass', '通过') : t('failed', '未通过'))));
      if (!r.control) row.append(node('small', '', t('Required positions in response · ', '原文在结果中的位置 · ') +
        r.ranks.map(p => p ? '#' + p : t('missing', '缺失')).join(', ')));
    }
    list.append(row);
  }
  detail.append(list);
  content().append(detail);
}

function hostGuide(t, digest, target, limit, maxBytes) {
  const both = !!target;
  const box = makeDetails(t('Optional · test a configured adapter with PR #4170', '可选 · 用 PR #4170 测试实际适配器配置'));
  const config = both ? 'both.json' : 'knolo-mcp.json';
  box.append(node('p', 'fine', t(
    'Use the built checkout in RECEIVE.md. Run from the project root. Keep your own trusted configuration outside the extracted folder.',
    '按 RECEIVE.md 准备好配套主仓，在项目根目录运行。请在解压目录之外准备自己的可信配置。')));
  const cmd = 'node receive.mjs check ' + digest + ' ../core mcp ' + config;
  const commands = both ? [
    'node lab-config.mjs both ' + limit + ' ' + maxBytes + ' both.json',
    cmd + ' both-result --visible skills slate',
    cmd + ' selected-result --only ' + target,
  ] : [cmd + ' host-result'];
  box.append(node('pre', '', commands.join('\n')), node('p', 'fine', t(
    'Exit 1 holds the whole plan, even when two of three checks pass. Evidence files contain your queries and policy.',
    '即使三道题已经通过两道，退出码 1 也表示整批暂缓交付。保存的证据会包含问题和策略。')));
  return box;
}

export function results(t, answer, elapsed, retry, exportZip, local, version, tryControl) {
  const { report, digest, author } = answer;
  const p = report.selected, n = author.plan.cases.length;
  const pass = report.accepted;
  const sheet = answer.scope?.target === 'slate';
  byId('deck').className = 'panel results ' + (pass ? 'pass' : 'fail');
  let main;
  if (!p.baseline) main = t('No working baseline', '旧版缺少有效基准');
  else if (p.lost.length && p.oldPass === p.newPass) main = t('Same score. Different passages.', '总分相同，找回的原文变了。');
  else if (p.lost.length) main = t('A previous pass was lost', '原本通过的题丢失了');
  else if (pass && p.newPass === n) main = t('Every new result meets the plan', '新版每道题都达标');
  else if (pass) main = t('Old passes kept. Gaps remain.', '旧版通过项都保住了，仍有缺口。');
  else main = t('The strict plan still has gaps', '尚未满足严格要求');
  heading((pass ? t('Pass', '通过') : t('Hold upgrade', '暂缓升级')) + ' · ' +
    report.searches + t(' verified receipts', ' 份回执已核验'), main);
  if (answer.scope) showScopes(t, answer, tryControl);
  const top = node('div', 'bar');
  top.append(content().firstChild, button(t('Recheck & save ↓', '复查和保存 ↓'), () => {
    const dest = content().querySelector('.export');
    dest.focus({ preventScroll: true });
    dest.scrollIntoView({ block: 'nearest' });
  }, 'quiet'));
  content().prepend(top);
  const scores = node('div', 'scores');
  for (const [version, limit, count, size] of [
    ['0.2.2', p.before, p.oldPass, p.oldBytes], ['0.2.5', p.after, p.newPass, p.newBytes],
  ]) {
    const card = node('div', 'score');
    card.append(node('strong', '', 'Tools ' + version + t(' · top ', ' · 前 ') + limit + t('', ' 条')),
      node('b', '', count + ' / ' + n), node('span', '', t('checks passed · ', '项通过 · 共 ') + bytes(size) + t(' returned', '')));
    scores.append(card);
  }
  const statement = node('div', 'result-line ' + (pass ? 'good' : 'warn'));
  const gap = p.lost.length + t(' lost · ', ' 丢失 · ') + p.gained.length + t(' gained · ', ' 新增 · ') +
    p.unmet.length + t(' missed by both', ' 两版均未达标');
  statement.append(node('span', '', gap));
  if (!pass && report.firstPassing !== null) {
    statement.append(button(t('Rerun with top ', '重新运行，取前 ') + report.firstPassing + t('', ' 条'),
      () => retry(report.firstPassing)));
  }
  if (answer.scope) content().append(node('h3', 'scope-caption', sheet ? t('Worksheet upgrade · one pack', '盲文练习版本对照 · 单份资料') : t('Windows upgrade · one pack', 'Windows 版本对照 · 单份资料')),
    node('p', 'fine prior', report.searches + t(' receipts verified across both versions', ' 份回执已核验，涵盖两个版本')));
  if (answer.deferred) content().append(node('p', 'warn result-line', t(
    'Scope comparison paused. Every new result on the single pack must pass first.',
    '尚未比较检索范围。新版在单包上的每道题都须先通过。')));
  content().append(scores, statement);
  if (!p.baseline) content().append(node('p', 'muted',
    t('A plan asking for text needs an old answer that delivered all its passages. A passing control alone cannot establish that.',
      '含文字要求的计划中，旧版至少要完整答对一道文字题。只有空白对照通过，无法确认升级保留了答案。')));
  if (local) content().append(node('p', 'fine', t('Your excerpts stay hidden. Expand a question to see IDs, ranges and ranks.',
    '自选资料的返回原文保持隐藏。展开问题可查看对象 ID、范围和名次。')));
  content().append(breakdown(t, answer), trials(t, report),
    node('p', 'fine', t('Local run ', '本机本次用时 ') + (elapsed / 1000).toFixed(2) +
      t(' s including setup and verification. Timing varies by device.', ' 秒，含准备和核验。耗时取决于设备。')));
  const output = node('div', 'export');
  output.tabIndex = -1;
  output.append(node('h3', '', t('Recheck this run in Node', '用 Node 独立复查本次结果')),
    node('p', 'fine', t('Keep this report SHA-256 separately. A digest that comes only from the download cannot identify the approved run.',
      '请另存下方报告的 SHA-256。单凭下载包内的摘要无法确认它就是已审的那次结果。')),
    node('p', 'fine proof-name', answer.scope ? 'scope/report.json' : 'run/report.json'),
    node('code', '', answer.scopeDigest ?? digest));
  if (answer.scope) {
    const verify = makeDetails(t('Verify both scopes and the original run', '同时复查检索范围与原始计划'));
    verify.append(node('p', 'fine', t(
      'Install the root and study dependencies and extract into check. This command verifies every saved receipt and repeats both scopes. Exit 0 means the observations match.',
      '安装根目录与 study 的依赖，将 ZIP 解压到 check。此命令重跑两种检索范围，核对每一份回执。退出码 0 表示结果与保存记录相同。')),
      node('pre', '', 'node verify-scope.mjs check ' + answer.scopeDigest),
      node('p', 'fine', t('To repeat the two scopes over a local MCP 0.2.4 connection with the same two installs, use this command instead.',
        '也可以用相同的两套依赖，改用这条命令，通过本机 MCP 0.2.4 连接复查两个范围。')),
      node('pre', '', 'node proof.mjs scopes check ' + answer.scopeDigest));
    const upgrade = node('div', 'upgrade-pin');
    upgrade.append(node('p', 'fine proof-name', t('For the single pack, order test and PR #4170 · ', '复查单包、顺序和 PR #4170 时使用 · ') + 'run/report.json'),
      node('code', 'upgrade-digest', digest));
    output.append(verify, upgrade);
  }
  const help = makeDetails(answer.scope ? t('Single-pack plan only', '仅复查单包计划') : t('Commands and expected exit', '复查命令与预期退出码'));
  const files = 'image.v5 policy.json ';
  help.append(node('p', 'fine', 'Turn the Sheet ' + version + ' · ' + t('Install the locked root and study dependencies. Unpack into a new folder named check. ',
      '先在项目内安装根目录和 study 的锁定依赖。将 ZIP 解压到新建的 check 目录。') +
    (local ? t('Put your two original files there as image.v5 and policy.json.', '将两份原始输入放入该目录，命名为 image.v5 和 policy.json。') : '')),
    node('pre', '', 'cd check\nnode ../pin-passages.mjs ' + files + 'questions.json --check plan.json\n' +
      'node ../read-window.mjs ' + files + 'plan.json ' + (report.strict ? '--require-all ' : '') +
      '--recheck run ' + digest),
    node('p', 'fine', t('Expected exit ', '预期退出码为 ') + (pass ? 0 : 1) +
      t(' after all receipts are rechecked. Exit 2 means the check did not complete.',
        '，须看到全部回执复验完成的提示。退出码 2 表示复查未完成。')));
  output.append(help);
  const baseline = report.runs.find((r) => r.side === 'before' && r.limit === p.before);
  const index = baseline.rows.findIndex((row) => row.ok && !row.empty);
  if (pass && p.newPass === n) output.append(orderHelp(t, digest, answer.scope?.target),
    hostGuide(t, digest, answer.scope?.target, p.after, report.maxExcerptBytes));
  if (index >= 0 && !answer.scope) {
    const next = makeDetails(t('Investigate one original passage', '单独排查一道旧版通过的文字题'));
    next.append(node('p', 'fine', t('To prepare question ', '如需将第 ') + (index + 1) +
      t(' for MCP, append these options to the recheck command. Keep the approved receipt below.',
        ' 题交给 MCP，请在复查命令末尾加上下列参数。保留下方对应的已审回执。')),
      node('code', '', '--review ' + (index + 1) + ' mcp review.json'),
      node('code', '', 'run/' + baseline.rows[index].file),
      node('p', 'fine', t('See LAB.md for the separate search-preflight branch and a trusted local config. You can also use ai-sdk, mastra or openai-agents. This page does not run the host.',
        '请参照 LAB.md 使用单独的 search-preflight 分支和可信的本地配置。也支持 ai-sdk、mastra 和 openai-agents。网页未运行宿主。')));
    output.append(next);
  }
  const text = t('ZIP includes your queries, quotes, context, principal, policy and receipts. ',
    'ZIP 包含问题、引文、前后文、主体、策略和回执。') + (local ?
    t('The private image is omitted. Keep this ZIP private.', '不含自选镜像。请妥善保管。') :
    sheet ? t('The worksheet is in the ZIP. Use windows.v5 from the matching project for Windows.',
      'ZIP 包含盲文练习镜像。Windows 请用对应版本项目中的 windows.v5。') :
    answer.scope ? t('Windows is in the ZIP. Use files.v5 from the matching project for the worksheet.',
      'ZIP 包含 Windows 镜像。盲文练习请用对应版本项目中的 files.v5。') :
    t('The public example files are included.', '包含公开示例文件。'));
  output.append(node('p', 'fine', text));
  const buttons = node('div', 'actions');
  buttons.append(button(t('Save evidence ZIP', '保存复查包 ZIP'), exportZip, 'primary'));
  output.append(buttons);
  content().append(output);
}
