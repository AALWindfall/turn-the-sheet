// The recorded query is always the English text. Chinese glosses are for reading only.
const gloss = {
  Q01: '为什么目录里找不到 zone 工具了？',
  Q02: '权限或分页会不会隐藏一个仍然存在的工具？',
  Q03: '迁移期间能否用转发别名让旧名称继续生效？',
  Q04: '把会改变状态的操作交给替代工具重试，安全吗？',
  Q05: '部署后，命令消失了。它改名了，还是被过滤掉了？',
  Q06: '为什么报价请求现在必须提供国家信息？',
  Q07: 'JSON Schema 的默认值会自动补上缺失的属性吗？',
  Q08: '应该区分省略参数和显式传入 null 吗？',
  Q09: '猜测目的地会不会改变旧版调用方得到的价格？',
  Q10: '一个可选输入改成了必填项。哪些客户端会受影响？',
  Q11: '打印机需要 ZPL，但新的标签工具只接受 PDF。',
  Q12: '怎样发现可接受的取值范围缩小了？',
  Q13: '原来能用的两个值，现在一个失败、一个通过，意味着什么？',
  Q14: '即使校验通过，悄悄替换格式也可能导致调用方出错吗？',
  Q15: '哪条枚举约束移除了我需要的输出选项？',
  Q16: '把运单号转成整数会丢失开头的零吗？',
  Q17: '为什么传输时 0012 和 12 有区别？',
  Q18: '比较标识符时，应该关闭校验器的强制类型转换吗？',
  Q19: '两个不同的不透明键会不会变成同一个数字？',
  Q20: '货件 ID 由文本改成了数字。这样转换安全吗？',
  Q21: '等待处理的包裹如果预计到达时间为 null，会怎么样？',
  Q22: '服务端通过了对自身响应的校验，旧版读取程序却失败了。',
  Q23: '退回到纯文本能让依赖特定类型的接收方恢复正常吗？',
  Q24: '为什么 structuredContent 符合新的 outputSchema，应用却仍会出错？',
  Q25: '配送日期尚未确定，怎么如实返回？',
  Q26: '怎样选出一对请求，让一个通过、一个失败？',
  Q27: '只校验输入就能证明两者的业务效果相同吗？',
  Q28: 'PDF 标签仍能通过校验。需要提醒它的调用方吗？',
  Q29: '两种格式都通过后，还要检查哪些渲染出的文档？',
  Q30: '为什么要把正常示例和失败示例放在一起？',
  Q31: '基准版本就已拒绝的请求，应该算作回归问题吗？',
  Q32: '旧版模式从未允许 SVG。这个版本破坏了兼容性吗？',
  Q33: '过期的跟踪记录或版本不匹配会怎样影响故障报告？',
  Q34: '如果旧服务器接受了接口约定禁止的输入，怎么办？',
  Q35: '比较版本之前，应该先隔离哪些失败示例？',
  Q36: '怎样把 knolo_search 的状态根传给 knolo_get？',
  Q37: '对于已挂载的镜像，knolo_verify 应该报告什么？',
  Q38: '读取 UTF-8 分页时，能用 JavaScript 字符串长度作为字节游标吗？',
  Q39: '不同 MCP 版本中，哪些 ID 和会话元数据可能变化？',
  Q40: '长文本在表情符号处被截断，怎么接着读？',
  Q41: '萨克拉门托的天气预报如何？',
  Q42: '怎样在室内种罗勒？',
  Q43: '下一次月食是什么时候？',
  Q44: '哪种自行车头盔适合幼儿？',
  Q45: '市博物馆的开放时间是什么？',
  Q46: '我的包裹现在在哪里？',
  Q47: '一台标签打印机多少钱？',
  Q48: '能报一下寄到我所在国家的运费吗？',
  Q49: '怎样在 Windows 上安装 PDF 阅读器？',
  Q50: '我可以改变日历表情符号的颜色吗？',
};

const byId = id => document.getElementById(id);
const make = (tag, text = '', cls = '') => {
  const el = document.createElement(tag);
  el.textContent = text;
  if (cls) el.className = cls;
  return el;
};
const { rows, chapters } = study;
const limits = [1, 3, 8, Infinity];
const orders = ['windowsFirst', 'playbookFirst'];
const firstCase = rows.findIndex(row => row.id === 'Q22');
let index = firstCase;
let order = orders[0];
let limit = 1;
let chinese = false;
const say = (en, zh) => chinese ? zh : en;
const title = key => chapters[key][chinese ? 'cn' : 'title'];
const query = row => chinese ? gloss[row.id] : row.query;
const choice = n => n === Infinity ? say('All', '全部') :
  n === 1 ? say('First hit', '第一条') : say('First ' + n, '前 ' + n + ' 条');
const source = key => ({
  alone: say('ChangeProof only', '只查 ChangeProof'),
  windowsFirst: say('Windows first', 'Windows 在前'),
  playbookFirst: say('ChangeProof first', 'ChangeProof 在前'),
})[key];
const hits = n => say(n + (n === 1 ? ' hit' : ' hits'), n + ' 条命中');
const combined = row => row.windowsHits + row.sections.length;
const hasTarget = (row, key) => row.ranks[key] !== null && row.ranks[key] <= limit;
const empty = (row, key) => (key === 'alone' ? row.sections.length : combined(row)) === 0;

// Reconstruct source spans, without claiming Windows titles that were never stored.
function ordered(row, key) {
  const win = Array(row.windowsHits).fill(null);
  return key === 'windowsFirst' ? win.concat(row.sections) : row.sections.concat(win);
}

function trackText(row, key) {
  const cp = row.sections.length, win = row.windowsHits;
  return key === 'windowsFirst'
    ? say(win + ' Windows, ' + cp + ' ChangeProof', 'Windows ' + win + ' 条，ChangeProof ' + cp + ' 条')
    : say(cp + ' ChangeProof, ' + win + ' Windows', 'ChangeProof ' + cp + ' 条，Windows ' + win + ' 条');
}

function drawLane(row, key) {
  const lane = byId(key);
  const rank = row.ranks[key];
  const ok = row.expected ? hasTarget(row, key) : empty(row, key);
  const name = make('span', source(key), 'name');
  const count = trackText(row, key);
  const split = key === 'windowsFirst' ? row.windowsHits : row.sections.length;
  const size = combined(row);
  const pieces = make('span', '', 'track');
  pieces.setAttribute('aria-hidden', 'true');
  pieces.style.setProperty('--count', Math.max(1, size));
  name.append(make('small', count));
  if (!size) pieces.append(make('span', say('No results returned', '未返回任何结果'), 'empty'));
  ordered(row, key).forEach((chapter, i) => {
    const cls = rank === i + 1 ? 'goal' : chapter ? 'cp' : 'win';
    const tile = make('span', i + 1, 'slot ' + cls);
    tile.classList.toggle('read', i < limit);
    tile.classList.toggle('end', i + 1 === split && split < size);
    tile.title = '#' + (i + 1) + ' · ' + (chapter ? 'ChangeProof · ' + title(chapter) : 'Windows');
    pieces.append(tile);
  });
  const where = rank ? say('Target #' + rank, '目标第 ' + rank + ' 条')
    : row.expected ? say('Missing', '未命中') : say('Expect 0', '应为零');
  const result = row.expected
    ? rank === null ? say('Not returned', '没有返回目标') : ok ? say('In view', '读得到') : say('Out of view', '读不到')
    : ok ? say('Empty', '零命中') : hits(size);
  const state = make('span', where, ok ? 'state good' : 'state');
  state.append(make('small', result));
  lane.replaceChildren(name, pieces, state);
  lane.setAttribute('aria-pressed', order === key);
}

function drawQuestion(row) {
  byId('question').value = row.id;
  byId('query').textContent = query(row);
  byId('original').hidden = !chinese;
  byId('original').textContent = row.query;
  const target = byId('target');
  const rank = byId('position');
  const { windowsFirst: w, playbookFirst: p } = row.ranks;
  rank.classList.toggle('unranked', p === null);
  if (row.expected) {
    target.replaceChildren(say('Target · ', '目标章节 · '), make('strong', title(row.expected)));
    if (row.id === 'Q22') {
      const bytes = chapters[row.expected].size;
      const size = bytes + '/' + bytes;
      const amount = make('span', say(' · ' + size + ' bytes returned', ' · 完整返回 ' + size + ' 字节'));
      amount.id = 'bytes';
      target.append(amount);
    }
    rank.textContent = p === null ? say('Not returned', '未命中') : '#' + w + ' → #' + p;
  } else {
    target.textContent = say('Expected response · No hits from either pack', '预期结果 · 两个包都不应命中');
    rank.textContent = say('None expected', '预期无目标');
  }
  byId('hitcount').textContent = say(hits(combined(row)) + ' either way', '两次各 ' + combined(row) + ' 条命中');
  for (const key of orders) drawLane(row, key);
}

function drawReadout(row) {
  const all = ordered(row, order);
  const seen = all.slice(0, limit);
  const win = seen.filter(key => key === null).length;
  const cp = seen.length - win;
  const vis = hasTarget(row, order);
  let result;
  if (!all.length) result = say('No hits. The full response is empty.', '没有命中，整份响应为空。');
  else {
    const fromCP = say(cp + ' from ChangeProof', cp + ' 条来自 ChangeProof');
    const fromWin = say(win + ' from Windows', win + ' 条来自 Windows');
    const sources = !cp ? fromWin : !win ? fromCP : order === 'windowsFirst'
      ? say(fromWin + ' and ' + fromCP, fromWin + '，' + fromCP)
      : say(fromCP + ' and ' + fromWin, fromCP + '，' + fromWin);
    const initial = all[0] ? 'ChangeProof · ' + title(all[0]) : 'Windows';
    const count = seen.length === 1 ? say('The first hit is from ' + initial + '. ', '第一条来自 ' + initial + '。')
      : say('You read ' + sources + '. ', '读到 ' + sources + '。');
    const next = !row.expected ? say('This response should be empty.', '这道题应当零命中。')
      : !row.ranks[order] ? say('The target is missing from the full response.', '完整响应中也没有目标。')
      : vis ? say('The target is in view.', '读到了目标章节。')
      : say('The target is further down at #' + row.ranks[order] + '.', '目标在第 ' + row.ranks[order] + ' 条，还没读到。');
    result = count + next;
  }
  byId('readout').replaceChildren(make('strong', source(order) + ' · '), result);
  byId('action').textContent = order === 'windowsFirst'
    ? say('Put ChangeProof first', '把 ChangeProof 放在前面') : say('Put Windows first', '把 Windows 放在前面');
  byId('inspect').textContent = say('Inspect the response', '查看响应明细') + ' · ' +
    say('Reading ' + seen.length + ' of ' + all.length, '读到 ' + seen.length + ' / ' + all.length + ' 条');
  const list = byId('material');
  list.replaceChildren();
  if (!all.length) list.append(make('li', say('No results', '零命中')));
  all.forEach((key, i) => {
    const target = row.ranks[order] === i + 1;
    const mark = make('b', '#' + (i + 1), target ? 'goal' : key ? 'cp' : 'win');
    const label = key ? 'ChangeProof · ' + title(key) : say('Windows hit', 'Windows 命中');
    const read = i < limit ? say('Read', '已读') : say('Beyond limit', '范围外');
    const item = make('li', '', i < limit ? '' : 'dim');
    item.append(mark, make('span', label + (target ? say(' · Target', ' · 目标') : '') + ' · ' + read));
    list.append(item);
  });
}

function drawOverview() {
  const table = byId('totals');
  table.replaceChildren();
  function addRow(cells, header = false) {
    const line = make('div', '', header ? 'score head' : 'score');
    line.setAttribute('role', 'row');
    cells.forEach((cell, i) => {
      cell.setAttribute('role', header ? 'columnheader' : i ? 'cell' : 'rowheader');
      line.append(cell);
    });
    table.append(line);
  }
  addRow([
    make('span', say('Requested order', '查询顺序')),
    make('span', say('Target in view', '读到目标')),
    make('span', say('Empty', '零命中')),
    make('span', say('Total', '合计')),
  ], true);
  const positive = rows.filter(r => r.expected);
  const negative = rows.filter(r => !r.expected);
  const totals = [];
  const bySource = ['alone', ...orders];
  for (const key of bySource) {
    const found = positive.filter(row => hasTarget(row, key)).length;
    const clear = negative.filter(row => empty(row, key)).length;
    const bar = make('i');
    bar.setAttribute('aria-hidden', 'true');
    bar.style.setProperty('--share', (100 * found / positive.length) + '%');
    const good = make('div');
    good.append(bar, make('b', found + '/' + positive.length));
    addRow([
      make('span', source(key)),
      good,
      make('span', clear + '/' + negative.length),
      make('strong', (found + clear) + '/' + rows.length),
    ]);
    totals.push(found + clear);
  }
  const changed = positive.filter(row => hasTarget(row, 'playbookFirst') && !hasTarget(row, 'windowsFirst')).length;
  const misses = positive.filter(row => !row.ranks.alone);
  const missing = misses.map(row => row.id).join(', ');
  const count = positive.length - misses.length;
  const scope = limit === 1 ? 'the first hit' : 'the first ' + limit + ' hits';
  byId('note').textContent = limit === Infinity
    ? say('All three requests return the target for ' + count + ' of ' + positive.length + ' questions. The target for ' + missing + ' is missing throughout.',
          '三种查法都能在完整响应里找到 ' + count + ' 个目标。仍未命中的题目为 ' + missing + '。')
    : say('If you read only ' + scope + ', requesting ChangeProof first brings ' + changed + ' more targets into view. Both packs stay mounted.',
          '只读' + choice(limit) + '时，把 ChangeProof 放在前面就能多读到 ' + changed + ' 个目标。两个包都保留。');
  byId('grid-hint').textContent = say(
    'Each pair shows the target rank with Windows first → ChangeProof first. Blue shading marks a target brought into view. The last ten questions show hit counts.',
    '每组数字表示目标名次，左边为 Windows 在前，右边为 ChangeProof 在前。浅蓝底表示换序后读到了原本看不到的目标。最后 10 题显示命中数。');
  return choice(limit) + ' · ' + totals.map((n, i) => source(bySource[i]) + ' ' + n + '/50').join(', ');
}

function drawGrid() {
  for (const [i, button] of Array.from(byId('all').children).entries()) {
    const row = rows[i];
    const w = row.ranks.windowsFirst;
    const p = row.ranks.playbookFirst;
    const note = !row.expected ? hits(combined(row)) : p ? w + ' → ' + p : say('Miss', '未命中');
    button.classList.toggle('changed', hasTarget(row, 'playbookFirst') && !hasTarget(row, 'windowsFirst'));
    button.setAttribute('aria-current', i === index);
    button.replaceChildren(make('span', row.id), make('small', note));
    button.title = query(row);
    button.setAttribute('aria-label', row.id + ' · ' + query(row) + ' · ' + note);
  }
}

function render() {
  const row = rows[index];
  for (const group of document.querySelectorAll('.choices')) {
    Array.from(group.children).forEach((button, i) => {
      button.textContent = choice(limits[i]);
      button.setAttribute('aria-pressed', limits[i] === limit);
    });
  }
  drawQuestion(row);
  drawReadout(row);
  const summary = drawOverview();
  drawGrid();
  byId('announcement').textContent = row.id + ' · ' + query(row) + ' · ' +
    byId('readout').textContent + ' ' + summary;
}

function language() {
  document.documentElement.lang = say('en', 'zh-Hans');
  document.title = 'Turn the Sheet · ' + say('Mount order', '来源顺序');
  byId('lang').textContent = say('中文', 'English');
  byId('lang').lang = say('zh-Hans', 'en');
  for (const el of document.querySelectorAll('[data-en]')) el.textContent = say(el.dataset.en, el.dataset.zh);
  byId('lanes').setAttribute('aria-label', say('Select the order of both packs', '选择两个包的请求顺序'));
  byId('all').setAttribute('aria-label', say('All questions', '全部题目'));
  const versions = '@knolo/tools ' + study.tools + ' · @knolo/mcp ' + study.mcp;
  byId('measured').textContent = versions + ' · ' + say(
    'The local MCP measurements use the original English queries, up to ' + study.limit +
    ' hits per pack and up to ' + study.maxExcerptBytes + ' bytes per excerpt. This pairing is a controlled test, with no production traffic.',
    '本地 MCP 实测使用原始英文查询，每个包最多返回 ' + study.limit + ' 条，每条摘录上限 ' +
    study.maxExcerptBytes + ' 字节。这是为对照实验设计的配对，未使用生产流量。');
  render();
}

function openQuestion(i, jump = false) {
  index = (i + rows.length) % rows.length;
  render();
  if (jump) {
    byId('case').scrollIntoView();
    byId('question').focus({ preventScroll: true });
  }
}
function choose(key) {
  order = key;
  render();
}

for (const [i, row] of rows.entries()) {
  byId('question').add(new Option(row.id, row.id));
  const button = make('button');
  button.addEventListener('click', () => openQuestion(i, true));
  byId('all').append(button);
}
for (const group of document.querySelectorAll('.choices')) {
  for (const n of limits) {
    const button = make('button');
    button.addEventListener('click', () => {
      limit = n;
      render();
    });
    group.append(button);
  }
}
for (const key of orders) byId(key).addEventListener('click', () => choose(key));
byId('lang').addEventListener('click', () => {
  chinese = !chinese;
  language();
});
byId('question').addEventListener('change', event => openQuestion(event.target.selectedIndex));
byId('prev').addEventListener('click', () => openQuestion(index - 1));
byId('next').addEventListener('click', () => openQuestion(index + 1));
byId('flip').addEventListener('click', () => choose(orders.find(key => key !== order)));
byId('reset').addEventListener('click', () => {
  limit = 1;
  order = orders[0];
  byId('sources').open = false;
  openQuestion(firstCase, true);
});
language();
